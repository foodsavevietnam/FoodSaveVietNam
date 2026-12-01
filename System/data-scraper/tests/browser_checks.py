"""Optional real-Playwright tests against a local fixture, never retail websites."""

import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fetching import PublicFetcher


HTML = b"""<!doctype html><meta charset="utf-8"><h1>Local catalog fixture</h1>
<a class="product" href="/p/1">Product 1</a>
<button id="next" onclick="
 const a=document.querySelector('.product');
 a.href=a.href.endsWith('/1')?'/p/2':'/p/3';
 a.textContent=a.href; if(a.href.endsWith('/3'))this.disabled=true;">Next</button>
<button id="same">No change</button>
"""

PENDING_PRODUCT = b"""<!doctype html><h1>Product</h1>
<script type="application/ld+json" id="schema">
{"@type":"Product","sku":"0","name":"Product","offers":{"price":0}}
</script><script>
setTimeout(() => {
 document.getElementById('schema').textContent = JSON.stringify({
   '@type':'Product',sku:'42',name:'Actual product',url:location.href,offers:{price:1000}
 });
}, 150);
</script>"""

OVERLAY = b"""<div id="overlay" style="position:fixed;inset:0;z-index:999;background:white">
<button id="fixture-close" onclick="document.getElementById('overlay').remove()">Close welcome panel</button>
</div>"""


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/plain" if self.path == "/robots.txt" else "text/html")
        self.end_headers()
        body = b"User-agent: *\nAllow: /\n" if self.path == "/robots.txt" else PENDING_PRODUCT if self.path == "/pending-product" else HTML + OVERLAY if self.path == "/overlay" else HTML
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class BrowserChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            import playwright.sync_api
        except ImportError:
            raise unittest.SkipTest("Install requirements-browser.txt to run browser checks")
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def source(self, button="#next"):
        return {
            "source_id": "fixture", "engine": "browser",
            "allowed_hosts": [self.origin.split("//")[1]],
            "product_link_selector": "a.product", "listing_ready_selector": "a.product",
            "pagination": {"mode": "next", "next_selector": button, "change_timeout_seconds": 0.3},
        }

    def test_constant_card_count_still_collects_all_pages(self):
        f = PublicFetcher({"browser_channel": "msedge"})
        try:
            with patch.object(f, "pace"):
                pages = list(f.listing_pages(self.origin + "/listing", self.source(), 5))
            self.assertEqual([p.page_number for p in pages], [1, 2, 3])
            self.assertIn('href="/p/2"', pages[1].html)
            self.assertEqual(pages[-1].stop_reason, "no_next_control")
        finally:
            f.close()

    def test_no_new_products_terminates(self):
        f = PublicFetcher({"browser_channel": "msedge"})
        try:
            with patch.object(f, "pace"):
                pages = list(f.listing_pages(self.origin + "/listing", self.source("#same"), 5))
            self.assertEqual(len(pages), 1)
            self.assertEqual(pages[0].stop_reason, "no_new_products")
        finally:
            f.close()

    def test_page_budget_enforced(self):
        f = PublicFetcher({"browser_channel": "msedge"})
        try:
            with patch.object(f, "pace"):
                pages = list(f.listing_pages(self.origin + "/listing", self.source(), 2))
            self.assertEqual(len(pages), 2)
            self.assertEqual(pages[-1].stop_reason, "page_limit")
        finally:
            f.close()

    def test_waits_for_main_product_schema_not_placeholder(self):
        f = PublicFetcher({"browser_channel": "msedge"})
        source = self.source()
        source["require_product_schema"] = True
        try:
            with patch.object(f, "pace"):
                page = f.get(self.origin + "/pending-product", source, "product")
            from scrape_products import record_from_page
            self.assertEqual(record_from_page(page, source)["product_code"], "42")
        finally:
            f.close()

    def test_configured_normal_close_control_unblocks_pagination(self):
        f = PublicFetcher({"browser_channel": "msedge"})
        source = self.source()
        source["dismiss_selectors"] = ["#fixture-close"]
        try:
            with patch.object(f, "pace"):
                pages = list(f.listing_pages(self.origin + "/overlay", source, 2))
            self.assertEqual(len(pages), 2)
            self.assertNotIn('id="overlay"', pages[1].html)
        finally:
            f.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
