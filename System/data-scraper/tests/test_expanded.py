import json
import tempfile
import unittest
from pathlib import Path

from crawl_state import CrawlState, canonical_url
from expanded_crawl import category_links, run_expanded
from fetching import AccessBlocked, Page


class QueueTests(unittest.TestCase):
    def test_canonical_url_keeps_store_and_variant_context(self):
        self.assertEqual(
            canonical_url("https://winmart.vn/p?storeGroupCode=2&utm_source=a&storeCode=1535#tab"),
            "https://winmart.vn/p?storeCode=1535&storeGroupCode=2",
        )

    def test_recovery_and_product_deduplication(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state"
            s = CrawlState(path, {}, ["a"])
            self.assertTrue(s.enqueue("a", "product", "https://example.org/p?b=2&a=1"))
            self.assertFalse(s.enqueue("a", "product", "https://example.org/p?a=1&b=2"))
            self.assertTrue(s.enqueue("b", "product", "https://example.org/p?a=1&b=2"))
            task = s.claim("a")
            s.close()  # simulate process stopped while task was running
            s = CrawlState(path, {}, ["a"], resume=True)
            recovered = s.claim("a")
            self.assertEqual(task["id"], recovered["id"])
            self.assertTrue(s.save_product(recovered, {"product_code": "123", "product_url": recovered["url"]}))
            self.assertFalse(s.save_product(recovered, {"product_code": "123", "product_url": recovered["url"]}))
            self.assertEqual(s.count("a"), 1)
            self.assertIsNone(s.claim("a"))
            s.close()

    def test_config_mismatch_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state"
            CrawlState(path, {"store": "1"}, ["a"]).close()
            with self.assertRaises(ValueError):
                CrawlState(path, {"store": "2"}, ["a"], resume=True)

    def test_block_persists_on_resume(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state"
            s = CrawlState(path, {}, ["a"])
            s.stop_source("a", "blocked", "CAPTCHA")
            s.close()
            s = CrawlState(path, {}, ["a"], resume=True)
            self.assertTrue(s.is_stopped("a"))
            s.close()


class DiscoveryTests(unittest.TestCase):
    def test_category_restrictions(self):
        source = {"allowed_hosts": ["winmart.vn"], "store_code": "1535",
                  "category_link_selector": "a", "category_url_pattern": "^/[^/]+--c\\d+$"}
        html = """<a href="/milk--c1?storeCode=1535">Milk</a>
        <a href="/milk--c1?storeCode=1535">Same</a>
        <a href="/meat--c2?storeCode=1536">Wrong store</a>
        <a href="/account?storeCode=1535">Private</a>
        <a href="https://other.org/x--c3?storeCode=1535">Outside</a>"""
        self.assertEqual(category_links(html, "https://winmart.vn/", source),
                         ["https://winmart.vn/milk--c1?storeCode=1535"])

    def test_go_schema_categories_ignore_inconsistent_ids(self):
        source = {"allowed_hosts": ["sieuthi-go.vn"], "category_link_selector": "a",
                  "category_url_pattern": "^/categories/[a-z0-9-]+-i\\.(\\d+)(?:-i\\.\\1)?$"}
        html = '<script type="application/ld+json">' + json.dumps({
            "@type": "ItemList", "itemListElement": [{"@type": "ListItem", "item": {
                "@type": "Thing", "url": "https://sieuthi-go.vn/categories/meat-i.87"}}]}) + '</script>'
        html += '<a href="/categories/meat-i.87-i.88">Inconsistent IDs</a>'
        self.assertEqual(category_links(html, "https://sieuthi-go.vn", source),
                         ["https://sieuthi-go.vn/categories/meat-i.87"])

    def test_go_same_category_id_counts_once_without_rewriting_links(self):
        source = {"allowed_hosts": ["sieuthi-go.vn"], "category_link_selector": "a",
                  "category_url_pattern": "^/categories/[a-z0-9-]+-i\\.(\\d+)(?:-i\\.\\1)?$",
                  "category_identity_pattern": "-i\\.(\\d+)"}
        html = '<a href="/categories/meat-i.87-i.87">First observed</a><a href="/categories/meat-i.87">Same category</a>'
        self.assertEqual(category_links(html, "https://sieuthi-go.vn", source),
                         ["https://sieuthi-go.vn/categories/meat-i.87-i.87"])


class FakeFetcher:
    requests_used = 0
    calls = []

    def __init__(self, config):
        self.calls = type(self).calls

    def get(self, url, source, kind):
        self.calls.append(url)
        self.requests_used += 1
        if url.endswith("/blocked"):
            raise AccessBlocked("403")
        code = url.rsplit("/", 1)[-1]
        return Page('<script type="application/ld+json">' + json.dumps({
            "@type": "Product", "sku": code, "name": "Sữa " + code,
            "offers": {"price": 1000}}) + '</script>', url, "http")

    def listing_pages(self, url, source, max_pages):
        self.calls.append(url)
        self.requests_used += 1
        yield Page('<a href="/p/1">One</a>', url, "browser", 1)
        if max_pages > 1:
            yield Page('<a href="/p/2">Two</a>', url, "browser", 2)

    def close(self):
        pass


class RunnerTests(unittest.TestCase):
    def setUp(self):
        FakeFetcher.calls = []

    def test_resume_does_not_refetch_completed_products(self):
        config = {"sources": [{"source_id": "a", "enabled": True, "engine": "browser",
                              "allowed_hosts": ["example.org"], "listing_urls": ["https://example.org/c/1"],
                              "product_link_selector": "a", "product_url_pattern": "^/p/"}]}
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            self.assertEqual(run_expanded(config, None, output, 1, 1, max_listing_pages=2,
                                          fetcher_factory=FakeFetcher), 0)
            manifest = json.loads(output.with_suffix(".run.json").read_text())
            self.assertEqual(manifest["rows"], 1)
            self.assertEqual(manifest["sources"][0]["pending"], 1)
            self.assertEqual(run_expanded(config, None, output, 2, 2, max_listing_pages=2,
                                          resume=True, fetcher_factory=FakeFetcher), 0)
            manifest = json.loads(output.with_suffix(".run.json").read_text())
            self.assertEqual(manifest["rows"], 2)
            self.assertEqual(FakeFetcher.calls.count("https://example.org/p/1"), 1)
            self.assertEqual(FakeFetcher.calls.count("https://example.org/c/1"), 1)

    def test_blocked_source_is_not_retried_by_resume(self):
        config = {"sources": [{"source_id": "a", "enabled": True,
                              "allowed_hosts": ["example.org"], "product_urls": ["https://example.org/blocked"]}]}
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            self.assertEqual(run_expanded(config, None, output, fetcher_factory=FakeFetcher), 1)
            self.assertEqual(run_expanded(config, None, output, resume=True, fetcher_factory=FakeFetcher), 1)
            self.assertEqual(FakeFetcher.calls.count("https://example.org/blocked"), 1)

    def test_export_evidence_and_page_number(self):
        config = {"sources": [{"source_id": "a", "enabled": True, "engine": "browser",
                              "allowed_hosts": ["example.org"], "listing_urls": ["https://example.org/c/1"],
                              "product_link_selector": "a", "product_url_pattern": "^/p/"}]}
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            run_expanded(config, None, output, 2, 2, fetcher_factory=FakeFetcher)
            import csv
            with output.open(encoding="utf-8-sig") as f:
                records = list(csv.DictReader(f))
            self.assertEqual(records[1]["listing_page"], "2")
            self.assertTrue(Path(records[1]["evidence_file"]).is_file())
            self.assertEqual(records[1]["rank_scope"], "loaded_snapshot_deduplicated_links")

    def test_interrupt_leaves_recoverable_inflight_task(self):
        config = {"sources": [{"source_id": "a", "enabled": True,
                              "allowed_hosts": ["example.org"],
                              "product_urls": ["https://example.org/p/1"]}]}
        class InterruptFetcher(FakeFetcher):
            def get(self, *args):
                raise KeyboardInterrupt()
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            self.assertEqual(run_expanded(config, None, output, fetcher_factory=InterruptFetcher), 130)
            self.assertTrue(output.is_file())
            self.assertEqual(run_expanded(config, None, output, resume=True, fetcher_factory=FakeFetcher), 0)
            manifest = json.loads(output.with_suffix(".run.json").read_text())
            self.assertEqual(manifest["rows"], 1)

    def test_http_next_follows_real_link_with_depth_limit(self):
        config = {"sources": [{"source_id": "a", "enabled": True, "engine": "http",
                              "allowed_hosts": ["example.org"], "listing_urls": ["https://example.org/c/1"],
                              "product_link_selector": "a.product", "product_url_pattern": "^/p/",
                              "http_next_selector": "a[rel='next']"}]}
        class HttpFetcher(FakeFetcher):
            def listing_pages(self, url, source, max_pages):
                self.calls.append(url)
                number = 2 if "page=2" in url else 1
                yield Page(f'<a class="product" href="/p/{number}">Product</a>'
                           f'<a rel="next" href="/c/1?page={number+1}">Next</a>', url, "http")
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            self.assertEqual(run_expanded(config, None, output, 10, 10, max_listing_pages=2,
                                          fetcher_factory=HttpFetcher), 0)
            manifest = json.loads(output.with_suffix(".run.json").read_text())
            self.assertEqual(manifest["rows"], 2)
            self.assertIn("https://example.org/c/1?page=2", FakeFetcher.calls)
            self.assertNotIn("https://example.org/c/1?page=3", FakeFetcher.calls)

    def test_five_consecutive_errors_stop_source(self):
        config = {"sources": [{"source_id": "a", "enabled": True, "allowed_hosts": ["example.org"],
                              "product_urls": [f"https://example.org/p/{i}" for i in range(10)]}]}
        class BrokenFetcher(FakeFetcher):
            def get(self, url, *args):
                self.calls.append(url)
                raise ValueError("Product markup not ready")
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "out.csv"
            self.assertEqual(run_expanded(config, None, output, fetcher_factory=BrokenFetcher), 1)
            self.assertEqual(len(FakeFetcher.calls), 5)
            manifest = json.loads(output.with_suffix(".run.json").read_text())
            self.assertEqual(manifest["sources"][0]["status"], "error")
            self.assertEqual(manifest["sources"][0]["pending"], 5)
