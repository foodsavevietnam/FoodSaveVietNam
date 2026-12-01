"""Bounded category crawling and checkpointed collection on the existing parser."""

import json
import logging
import re
from pathlib import Path
from urllib.parse import urljoin, urlparse, parse_qs

from bs4 import BeautifulSoup

from crawl_state import CrawlState, canonical_url
from fetching import AccessBlocked, PublicFetcher
from scrape_products import (
    FIELDS, iter_jsonld_nodes, listing_links_from_html,
    normalize_price, record_from_page, selector_value,
)

LOG = logging.getLogger("foodsaver.scraper")


def allowed_url(url: str, source: dict) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or parsed.username:
        return False
    if parsed.netloc not in source.get("allowed_hosts", []):
        return False
    if source.get("store_code"):
        return parse_qs(parsed.query).get("storeCode") == [str(source["store_code"])]
    return True


def category_links(html: str, base: str, source: dict) -> list[str]:
    selector = source.get("category_link_selector")
    pattern = source.get("category_url_pattern")
    if not selector or not pattern:
        return []
    soup = BeautifulSoup(html, "html.parser")
    candidates = []
    # Read schema before anchors: some GO anchors duplicate "-i.<id>" in href.
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or script.get_text())
        except (TypeError, ValueError):
            continue
        for node in iter_jsonld_nodes(data):
            if isinstance(node.get("url"), str):
                candidates.append(node["url"])
    candidates += [a["href"] for a in soup.select(selector) if a.get("href")]
    result = []
    identities = set()
    for href in candidates:
        url = canonical_url(urljoin(base, href))
        identity = category_identity(url, source)
        if allowed_url(url, source) and re.fullmatch(pattern, urlparse(url).path) and identity not in identities:
            result.append(url)
            identities.add(identity)
    return result


def category_identity(url: str, source: dict) -> str:
    pattern = source.get("category_identity_pattern")
    match = re.search(pattern, urlparse(url).path) if pattern else None
    return match.group(1) if match else canonical_url(url)


def card_prices(html: str, base: str, source: dict) -> dict:
    if not source.get("card_selector"):
        return {}
    soup = BeautifulSoup(html, "html.parser")
    result = {}
    for card in soup.select(source["card_selector"]):
        prices = {
            "sale": normalize_price(selector_value(card, source.get("card_sale_selector"))),
            "original": normalize_price(selector_value(card, source.get("card_original_selector"))),
        }
        for anchor in card.select("a[href]"):
            url = canonical_url(urljoin(base, anchor["href"]))
            if allowed_url(url, source):
                result[url] = prices
    return result


def run_expanded(config: dict, source_filter, output: Path, max_products=100,
                 max_per_source=10, max_categories=3, max_listing_pages=3,
                 discover=False, resume=False, fetcher_factory=PublicFetcher) -> int:
    sources = [source for source in config["sources"] if source.get("enabled")
               and (not source_filter or source["source_id"] == source_filter)]
    if not sources:
        raise ValueError("No enabled source selected")
    if not resume and (output.exists() or output.with_suffix(".run.json").exists()):
        raise ValueError(f"Output already exists: {output}; choose a new file or --resume")
    source_ids = [source["source_id"] for source in sources]
    # Limits may be increased on resume; source identity/parser config must stay fixed.
    state = CrawlState(output.with_suffix(".state"), config, source_ids, resume)
    fetcher = None
    output.parent.mkdir(parents=True, exist_ok=True)
    interrupted = False
    done = 0
    try:
        for source in sources:
            sid = source["source_id"]
            for url in source.get("product_urls", []):
                if not allowed_url(url, source):
                    raise ValueError(f"Source product URL outside host/store allowlist: {url}")
                state.enqueue(sid, "product", url)
            for url in source.get("listing_urls", []):
                if state.category_count(sid) >= max_categories:
                    break
                if not allowed_url(url, source):
                    raise ValueError(f"Source listing URL outside host/store allowlist: {url}")
                state.enqueue(sid, "listing", url)
            if discover:
                for url in source.get("discovery_urls", [])[:2]:
                    if not allowed_url(url, source):
                        raise ValueError(f"Discovery URL outside host/store allowlist: {url}")
                    state.enqueue(sid, "discovery", url)

        fetcher = fetcher_factory(config)
        for source in sources:
            sid = source["source_id"]
            if state.is_stopped(sid):
                LOG.warning("Source %s is stopped in checkpoint; not retrying automatically", sid)
                continue
            attempts = 0
            consecutive_errors = 0
            while state.count() < max_products and state.count(sid) < max_per_source:
                task = state.claim(sid)
                if not task:
                    break
                LOG.info("%s %s %s", sid, task["kind"], task["url"])
                try:
                    if task["kind"] == "product":
                        attempts += 1
                        page = fetcher.get(task["url"], source, "product")
                        evidence = state.snapshot(task, page)
                        payload = task["payload"]
                        record = record_from_page(page, source, payload.get("listing_url", ""), payload.get("rank", 0))
                        record["evidence_file"] = str(state.directory / evidence)
                        record["listing_page"] = str(payload.get("page", "")) if payload.get("listing_url") else ""
                        record["rank_scope"] = "loaded_snapshot_deduplicated_links" if payload.get("listing_url") else ""
                        prices = payload.get("prices", {})
                        if not record["original_price"] and prices.get("original") and prices.get("sale") == record["sale_price"]:
                            record["original_price"] = prices["original"]
                            record["original_price_source_url"] = payload.get("listing_url", "")
                        elif record["original_price"]:
                            record["original_price_source_url"] = page.url
                        state.save_product(task, record)
                        consecutive_errors = 0
                    elif task["kind"] == "discovery":
                        discovery_source = dict(source)
                        discovery_source["listing_ready_selector"] = source.get(
                            "discovery_ready_selector", source.get("category_link_selector"))
                        discovery_source.pop("listing_response_path", None)
                        page = fetcher.get(task["url"], discovery_source, "listing")
                        state.snapshot(task, page)
                        found = category_links(page.html, page.url, source)
                        if not found:
                            raise ValueError("No valid categories discovered; configured listing seeds are still usable")
                        known_categories = {category_identity(url, source) for url in state.category_urls(sid)}
                        for url in found:
                            if state.category_count(sid) >= max_categories:
                                break
                            identity = category_identity(url, source)
                            if identity not in known_categories:
                                state.enqueue(sid, "listing", url)
                                known_categories.add(identity)
                        LOG.info("%s discovered %d category links; queue capped at %d", sid, len(found), max_categories)
                        state.finish(task["id"])
                        consecutive_errors = 0
                    else:
                        views = fetcher.listing_pages(task["url"], source, max_listing_pages)
                        product_count = 0
                        try:
                            for page in views:
                                state.snapshot(task, page)
                                links = listing_links_from_html(
                                    page.html, page.url, source.get("product_link_selector", ""), source
                                )
                                prices = card_prices(page.html, page.url, source)
                                added = 0
                                for rank, url in enumerate(links, 1):
                                    if not allowed_url(url, source):
                                        continue
                                    added += state.enqueue(sid, "product", url, {
                                        "listing_url": page.url, "rank": rank,
                                        "page": task["payload"].get("page_depth", page.page_number),
                                        "prices": prices.get(canonical_url(url), {}),
                                    })
                                product_count += len(links)
                                # Follow actual rel=next links for HTTP listings,
                                # never manufacture page URLs by guessing parameters.
                                next_selector = source.get("http_next_selector")
                                if source.get("engine") == "http" and next_selector:
                                    soup = BeautifulSoup(page.html, "html.parser")
                                    nxt = soup.select_one(next_selector)
                                    depth = task["payload"].get("page_depth", 1)
                                    if nxt and nxt.get("href") and depth < max_listing_pages:
                                        target = canonical_url(urljoin(page.url, nxt["href"]))
                                        if allowed_url(target, source):
                                            state.enqueue(sid, "http_next", target, {"page_depth": depth + 1})
                                LOG.info("%s snapshot %d: %d links (%d new)", sid, page.page_number, len(links), added)
                        finally:
                            close = getattr(views, "close", None)
                            if close:
                                close()
                        if not product_count:
                            raise ValueError("No product links; listing may be empty or selectors changed")
                        state.finish(task["id"])
                        consecutive_errors = 0
                except AccessBlocked as exc:
                    if getattr(fetcher, "last_failure_page", None):
                        state.snapshot(task, fetcher.last_failure_page)
                    state.finish(task["id"], "blocked", str(exc))
                    state.stop_source(sid, "blocked", str(exc))
                    LOG.error("Stopped %s without bypass/retry: %s", sid, exc)
                    break
                except Exception as exc:
                    if getattr(fetcher, "last_failure_page", None):
                        state.snapshot(task, fetcher.last_failure_page)
                    state.finish(task["id"], "error", str(exc))
                    LOG.error("%s failed: %s", task["url"], exc)
                    consecutive_errors += 1
                    if consecutive_errors >= 5:
                        state.stop_source(sid, "error", "Five consecutive task errors; stopped to avoid repeated failing requests.")
                        LOG.error("Stopping %s after five consecutive errors", sid)
                        break
                # Data is already durable in SQLite; the CSV is a view, refreshed every 20 tasks.
                done += 1
                if done % 20 == 0:
                    try:
                        state.export(output, FIELDS, source_ids, fetcher.requests_used)
                    except PermissionError:  # CSV open in Excel; retry at the next export
                        LOG.warning("Cannot write %s (open elsewhere?); will retry", output)
                if attempts >= max_per_source * 3:
                    LOG.warning("%s attempt budget reached; remaining tasks kept pending", sid)
                    break
    except KeyboardInterrupt:
        interrupted = True
        LOG.warning("Interrupted: checkpoint retained. Resume with the same --output and --resume.")
    finally:
        try:
            if fetcher is not None:
                manifest = state.export(output, FIELDS, source_ids, fetcher.requests_used)
                LOG.info("Saved %d rows: %s", manifest["rows"], output.resolve())
        finally:
            if fetcher is not None:
                fetcher.close()
            state.close()
    if interrupted:
        return 130
    return 0 if manifest["rows"] and all(item["status"] == "ok" for item in manifest["sources"]) else 1
