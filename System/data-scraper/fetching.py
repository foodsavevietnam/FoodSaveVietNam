"""Public-page fetching with robots checks, pacing, and optional JS rendering."""

from dataclasses import dataclass
from time import monotonic, sleep
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup


class AccessBlocked(RuntimeError):
    """Stop this source; do not retry it with another identity or engine."""


def check_access(html: str, status: int, url: str) -> None:
    if status in (401, 403, 429):
        raise AccessBlocked(f"HTTP {status}: {url}")
    if status >= 400:
        raise RuntimeError(f"HTTP {status}: {url}")
    soup = BeautifulSoup(html, "html.parser")
    # Captcha library names in scripts are NOT evidence of a challenge.
    for element in soup.select("script, style"):
        element.decompose()
    text = soup.get_text(" ", strip=True).lower()
    title = soup.title.get_text(" ", strip=True).lower() if soup.title else ""
    iframe = soup.select_one(
        'iframe[title*="CAPTCHA"], iframe[src*="captcha-delivery.com"]'
    )
    if iframe or title in {"access denied", "just a moment...", "attention required! | cloudflare"}:
        raise AccessBlocked(f"Access challenge at {url}")
    if any(marker in text for marker in (
        "verify you are human", "please enable js and disable any ad blocker",
        "kết nối tới bachhoaxanh bị gián đoạn", "xác minh bạn là con người",
    )):
        raise AccessBlocked(f"Access/network challenge at {url}")


@dataclass
class Page:
    html: str
    url: str
    method: str
    page_number: int = 1
    stop_reason: str = ""


class PublicFetcher:
    def __init__(self, config: dict[str, Any]):
        self.config = config
        self.session = requests.Session()
        self.agent = config.get("user_agent", "FoodSaveResearchBot/0.2")
        self.session.headers.update({"User-Agent": self.agent, "Accept-Language": "vi,en;q=0.8"})
        self.robots: dict[str, RobotFileParser] = {}
        self.last_request: dict[str, float] = {}
        self.playwright = None
        self.browser = None
        self.contexts: dict[str, Any] = {}
        self.requests_used = 0
        self.last_failure_page = None

    def pace(self, url: str, delay: float) -> None:
        host = urlparse(url).netloc
        remaining = self.last_request.get(host, 0) + max(1.0, delay) - monotonic()
        if remaining > 0:
            sleep(remaining)
        self.last_request[host] = monotonic()

    def permitted(self, url: str, source: dict[str, Any]) -> float:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username:
            raise ValueError(f"Expected a public HTTP(S) URL without credentials: {url}")
        allowed_hosts = source.get("allowed_hosts", [])
        if allowed_hosts and parsed.netloc not in allowed_hosts:
            raise AccessBlocked(f"Host outside source allowlist: {url}")
        origin = f"{parsed.scheme}://{parsed.netloc}"
        delay = max(1.0, float(source.get("delay_seconds", self.config.get("delay_seconds", 2))))
        if origin not in self.robots:
            self.pace(url, delay)
            response = self.session.get(
                origin + "/robots.txt", timeout=20, allow_redirects=False
            )
            self.requests_used += 1
            parser = RobotFileParser()
            parser.set_url(origin + "/robots.txt")
            if response.status_code == 404:
                parser.parse(["User-agent: *", "Allow: /"])
            else:
                # Fail closed on an unavailable or redirected robots response.
                if response.status_code != 200:
                    raise AccessBlocked(f"Cannot verify robots.txt: HTTP {response.status_code} at {origin}")
                check_access(response.text, response.status_code, response.url)
                if response.text.lstrip().startswith("<"):
                    raise AccessBlocked(f"robots.txt returned HTML at {origin}")
                parser.parse(response.text.splitlines())
            self.robots[origin] = parser
        parser = self.robots[origin]
        if not parser.can_fetch(self.agent, url):
            raise AccessBlocked(f"robots.txt disallows {url}")
        crawl_delay = parser.crawl_delay(self.agent) or parser.crawl_delay("*") or 0
        request_rate = parser.request_rate(self.agent)
        rate_delay = request_rate.seconds / request_rate.requests if request_rate else 0
        return max(delay, crawl_delay, rate_delay)

    def get(self, url: str, source: dict[str, Any], kind: str) -> Page:
        self.last_failure_page = None
        delay = self.permitted(url, source)
        self.pace(url, delay)
        self.requests_used += 1
        engine = source.get("engine", "http")
        if engine == "http":
            # Inspect each redirect rather than automatically following login or
            # unrelated destinations. No fallback to browser after a denial.
            for _ in range(6):
                response = self.session.get(
                    url, timeout=float(source.get("timeout_seconds", self.config.get("timeout_seconds", 30))),
                    allow_redirects=False,
                )
                if response.status_code in (301, 302, 303, 307, 308):
                    target = urljoin(url, response.headers.get("Location", ""))
                    if target == url:
                        raise RuntimeError(f"Invalid redirect at {url}")
                    delay = self.permitted(target, source)
                    self.pace(target, delay)
                    self.requests_used += 1
                    url = target
                    continue
                check_access(response.text, response.status_code, url)
                if "html" not in response.headers.get("Content-Type", "").lower():
                    raise ValueError(f"Expected HTML at {url}")
                # Some servers omit charset even though their HTML is UTF-8.
                if "charset=" not in response.headers.get("Content-Type", "").lower():
                    response.encoding = response.apparent_encoding
                return Page(response.text, url, "http")
            raise RuntimeError(f"Too many redirects at {url}")
        if engine != "browser":
            raise ValueError(f"Unknown engine: {engine}")
        return self.render(url, source, kind)

    def render(self, url: str, source: dict[str, Any], kind: str) -> Page:
        pages = self.render_pages(url, source, kind, max_pages=1)
        try:
            return next(pages)
        finally:
            pages.close()

    def listing_pages(self, url: str, source: dict[str, Any], max_pages: int = 3):
        """Yield bounded snapshots, including virtualized grids with constant card count."""
        self.last_failure_page = None
        if source.get("engine", "http") == "http":
            yield self.get(url, source, "listing")
            return
        delay = self.permitted(url, source)
        self.pace(url, delay)
        self.requests_used += 1
        yield from self.render_pages(url, source, "listing", max_pages=max_pages)

    def render_pages(self, url: str, source: dict[str, Any], kind: str, max_pages: int):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise RuntimeError("Browser engine needs: pip install -r requirements-browser.txt") from exc
        if self.playwright is None:
            self.playwright = sync_playwright().start()
            channel = self.config.get("browser_channel")
            self.browser = self.playwright.chromium.launch(
                headless=True, **({"channel": channel} if channel else {})
            )
        source_id = source["source_id"]
        if source_id not in self.contexts:
            self.contexts[source_id] = self.browser.new_context(
                user_agent=self.agent, locale="vi-VN", service_workers="block"
            )
        page = self.contexts[source_id].new_page()
        page.set_default_timeout(float(source.get("render_timeout_seconds", 35)) * 1000)
        blocked_navigations = []
        # Check document redirects before following them. Asset/API calls made
        # by the site's own UI are not crawler API replay.
        def navigation_guard(route):
            request = route.request
            if request.is_navigation_request() and request.frame == page.main_frame:
                try:
                    self.permitted(request.url, source)
                except (AccessBlocked, ValueError) as exc:
                    blocked_navigations.append(str(exc))
                    route.abort("blockedbyclient")
                    return
            route.continue_()
        page.route("**/*", navigation_guard)
        try:
            response_path = source.get(f"{kind}_response_path")
            if response_path:
                # Observe completion of the page's own public UI request, never
                # replay tokens, call private endpoints, or scrape response bodies.
                with page.expect_response(lambda response: response_path in response.url) as ready:
                    response = page.goto(url, wait_until="domcontentloaded")
                    if response:
                        check_access(page.content(), response.status, page.url)
                ready.value.finished()
                if ready.value.status in (401, 403, 429):
                    raise AccessBlocked(f"UI data request denied: HTTP {ready.value.status} at {url}")
            else:
                response = page.goto(url, wait_until="domcontentloaded")
            if response is None:
                raise RuntimeError(f"No document response at {url}")
            check_access(page.content(), response.status, page.url)
            # Verify final document URL too; never use cookies from a personal profile.
            self.permitted(page.url, source)
            selector = source.get(
                "listing_ready_selector" if kind == "listing" else "product_ready_selector"
            )
            if selector:
                selector = selector.replace("{url}", page.url)
                try:
                    page.locator(selector).first.wait_for(state="attached")
                except Exception:
                    check_access(page.content(), response.status, page.url)
                    raise
            if kind == "product" and source.get("require_product_schema"):
                # Some sites briefly render a price section for sku=0. Wait for
                # the main product schema, not just the existence of that section.
                page.wait_for_function("""() => {
                  const visit = value => {
                    if (Array.isArray(value)) return value.flatMap(visit);
                    if (!value || typeof value !== 'object') return [];
                    return [value, ...['@graph','mainEntity','itemListElement','item'].flatMap(k => visit(value[k]))];
                  };
                  return [...document.querySelectorAll('script[type="application/ld+json"]')].some(el => {
                    try {
                      return visit(JSON.parse(el.textContent)).some(p => {
                        const types = Array.isArray(p['@type']) ? p['@type'] : [p['@type']];
                        const url = p.url || p.offers?.url || p['@id'];
                        return types.includes('Product') && p.sku && String(p.sku) !== '0'
                          && p.name && !['Sản phẩm','Product'].includes(p.name)
                          && url && new URL(url, location.href).pathname === location.pathname;
                      });
                    } catch { return false; }
                  });
                }""")
            if kind != "listing":
                html = page.content()
                check_access(html, response.status, page.url)
                yield Page(html, page.url, "browser")
                return

            link_selector = source.get("product_link_selector", "")
            pagination = source.get("pagination", {})
            # Identity of links, rather than card count, handles virtualized lists.
            seen_signatures = set()
            for number in range(1, max_pages + 1):
                html = page.content()
                check_access(html, response.status, page.url)
                signature = tuple(page.locator(link_selector).evaluate_all(
                    "els => [...new Set(els.map(el => el.href))].sort()"
                )) if link_selector else ()
                if signature in seen_signatures and number > 1:
                    return
                seen_signatures.add(signature)
                snapshot = Page(html, page.url, "browser", number)
                yield snapshot
                if number == max_pages:
                    snapshot.stop_reason = "page_limit"
                    return
                mode = pagination.get("mode", "none")
                if mode == "none":
                    snapshot.stop_reason = "no_pagination_configured"
                    return
                # Only configured navigation controls; never generic "click any button".
                delay = self.permitted(page.url, source)
                self.pace(page.url, delay)
                action = None
                for key in ("next_selector", "load_more_selector"):
                    selector = pagination.get(key)
                    if not selector:
                        continue
                    for locator in page.locator(selector).all():
                        if locator.is_visible() and locator.is_enabled() and locator.get_attribute("aria-disabled") != "true":
                            action = locator
                            break
                    if action is not None:
                        break
                if action is not None:
                    self.dismiss_overlays(page, source)
                    from playwright.sync_api import TimeoutError as BrowserTimeout
                    try:
                        action.click(timeout=5000)
                    except BrowserTimeout:
                        check_access(page.content(), response.status, page.url)
                        self.dismiss_overlays(page, source)
                        action.click(timeout=5000)
                    self.requests_used += 1
                elif mode == "scroll":
                    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
                    self.requests_used += 1
                else:
                    snapshot.stop_reason = "no_next_control"
                    return
                from playwright.sync_api import TimeoutError as BrowserTimeout
                try:
                    page.wait_for_function(
                        """({selector, before}) => {
                          const now = [...new Set([...document.querySelectorAll(selector)].map(el => el.href))].sort();
                          return now.length > 0 && JSON.stringify(now) !== JSON.stringify(before);
                        }""",
                        arg={"selector": link_selector, "before": list(signature)},
                        timeout=float(pagination.get("change_timeout_seconds", 10)) * 1000,
                    )
                except BrowserTimeout:
                    check_access(page.content(), response.status, page.url)
                    snapshot.stop_reason = "no_new_products"
                    return
        except Exception:
            if blocked_navigations:
                raise AccessBlocked(blocked_navigations[0])
            if not page.is_closed():
                self.last_failure_page = Page(page.content(), page.url, "browser", 999, "error_snapshot")
                check_access(page.content(), 200, page.url)
            raise
        finally:
            page.close()

    def close(self) -> None:
        if self.browser is not None:
            self.browser.close()
        if self.playwright is not None:
            self.playwright.stop()
        self.session.close()

    @staticmethod
    def dismiss_overlays(page, source: dict[str, Any]) -> None:
        """Click only explicitly audited normal close controls, never force/remove overlays."""
        from playwright.sync_api import TimeoutError as BrowserTimeout
        for selector in source.get("dismiss_selectors", []):
            for control in page.locator(selector).all():
                if control.is_visible() and control.is_enabled():
                    try:
                        control.click(timeout=2000)
                    except BrowserTimeout:
                        # Another ordinary overlay may be above it. Leave it
                        # intact; no CSS hiding or forced/script clicks.
                        continue
