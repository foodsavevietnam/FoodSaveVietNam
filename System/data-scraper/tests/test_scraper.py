import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fetching import AccessBlocked, Page, PublicFetcher, check_access
from scrape_products import (
    listing_links_from_html, load_config, normalize_price,
    parse_product_html, selector_value, valid_barcode,
    labelled_value, record_from_page,
)
from bs4 import BeautifulSoup


class ParserTests(unittest.TestCase):
    def test_label_does_not_match_prose(self):
        self.assertEqual(labelled_value("KHÔNG dùng chất bảo quản; giữ nguyên hương vị", "Bảo quản"), "")

    def test_null_breadcrumb_list(self):
        html = '<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":null}</script>'
        self.assertEqual(parse_product_html(html, "https://example.org/p", {})["category"], "")

    def test_placeholder_is_not_exported(self):
        page = Page(
            '<h1>GO! AN LAC</h1><script type="application/ld+json">{"@type":"Product","sku":"0","name":"Product","offers":{"price":0}}</script>',
            "https://example.org/p", "http")
        with self.assertRaises(ValueError):
            record_from_page(page, {})

    def test_jsonld_unicode_missing_fields_and_dates(self):
        product = {"@type": "Product", "name": "Sữa hộp", "sku": "000123",
                   "gtin13": "4006381333931", "brand": {"name": "ABC"},
                   "offers": {"@type": "Offer", "price": "12500.00", "priceCurrency": "VND",
                              "availability": "https://schema.org/InStock",
                              "priceValidUntil": "2027-01-01"},
                   "additionalProperty": [{"name": "Hạn sử dụng", "value": "12 tháng"},
                                          {"name": "Bảo quản", "value": "Nơi khô mát"},
                                          {"name": "Trọng lượng/khối lượng", "value": "300g"}]}
        html = '<script type="application/ld+json">' + json.dumps({"@graph": [product]}) + '</script>'
        row = parse_product_html(html, "https://example.org/p/1", {"source_id": "test"}, "listing", 2)
        self.assertEqual(row["sale_price"], "12500")
        self.assertEqual(row["product_code"], "000123")
        self.assertEqual(row["barcode"], "4006381333931")
        self.assertEqual(row["shelf_life_description"], "12 tháng")
        self.assertEqual(row["package_size"], "300g")
        self.assertEqual(row["category_rank"], "2")
        self.assertEqual(row["promotion_end_date"], "")
        self.assertEqual(row["price_valid_until"], "2027-01-01")

    def test_invalid_gtin_preserved_only_as_raw(self):
        html = '<script type="application/ld+json">{"@type":"Product","name":"Meat","gtin13":"2611914"}</script>'
        row = parse_product_html(html, "https://example.org/p/1", {})
        self.assertEqual(row["barcode"], "")
        self.assertEqual(row["barcode_raw"], "2611914")

    def test_aggregate_offer_does_not_invent_one_variant_price(self):
        html = '<script type="application/ld+json">{"@type":"Product","name":"A","offers":{"@type":"AggregateOffer","lowPrice":100,"highPrice":200}}</script>'
        self.assertEqual(parse_product_html(html, "https://example.org/p/1", {})["sale_price"], "")

    def test_winmart_scoped_label_not_nav(self):
        html = """<nav>Khuyến mại tốt nhất</nav><div class="product-info">
        <h1>Mì gói 65g</h1><div><span>Khuyến mại</span><div>Mua 1 tặng 1</div></div>
        </div><div class="product-description"><p>Bảo quản:Nơi khô thoáng</p>
        <p>Hạn sử dụng: 8 tháng kể từ ngày sản xuất</p></div>"""
        source = {"selectors": {"promotion_text": {"selector": ".product-info", "label": "Khuyến mại"}}}
        row = parse_product_html(html, "https://winmart.vn/products/mi--s123?storeCode=1535", source)
        self.assertEqual(row["promotion_text"], "Mua 1 tặng 1")
        self.assertEqual(row["product_code"], "123")
        self.assertEqual(row["shelf_life_description"], "8 tháng kể từ ngày sản xuất")
        self.assertEqual(row["storage_conditions"], "Nơi khô thoáng")

    def test_links_dedup_and_ignore_foreign_and_categories(self):
        html = """<a href="/products/a?storeCode=1535">One</a>
        <a href="/products/a?storeCode=1535">Duplicate</a>
        <a href="https://other.org/products/x?storeCode=1535">Other host</a>
        <a href="/products/b?storeCode=2000">Wrong store</a>
        <a href="/products/c">No store context</a>"""
        source = {"store_code": "1535", "product_url_pattern": "^/products/"}
        links = listing_links_from_html(html, "https://winmart.vn/c", "a", source)
        self.assertEqual(links, ["https://winmart.vn/products/a?storeCode=1535"])

    def test_listitem_without_product_type_and_no_css(self):
        html = '<script type="application/ld+json">' + json.dumps({
            "@type": "ItemList", "itemListElement": [
                {"@type": "ListItem", "item": {"name": "A", "url": "https://cooponline.vn/a--s123"}},
                {"@type": "ListItem", "item": {"name": "Category", "url": "https://cooponline.vn/c/a"}},
            ]}) + '</script>'
        result = listing_links_from_html(html, "https://cooponline.vn/c/rau", "", {"product_url_pattern": "--s\\d+$"})
        self.assertEqual(result, ["https://cooponline.vn/a--s123"])

    def test_sale_selector_excludes_related_products(self):
        soup = BeautifulSoup('<div class="price">9,900 ₫</div><div class="product-card"><div class="price">20,000 ₫</div></div>', "html.parser")
        self.assertEqual(selector_value(soup, ".price:not(.product-card *)"), "9,900 ₫")

    def test_promotion_inline_digits_are_not_rewritten(self):
        soup = BeautifulSoup('<div id="p">Mua <span>3</span> sản phẩm <b>164<span>,</span>384</b> ₫</div>', "html.parser")
        self.assertEqual(selector_value(soup, {"selector": "#p", "text_mode": "verbatim"}), "Mua 3 sản phẩm 164,384 ₫")

    def test_selector_last_index(self):
        soup = BeautifulSoup('<nav><a>A</a><a>B</a></nav>', "html.parser")
        self.assertEqual(selector_value(soup, {"selector": "nav a", "index": -1}), "B")

    def test_price_parsing(self):
        for value, expected in [("112.800 ₫", "112800"), ("9,900 ₫", "9900"), ("12500.00", "12500"), ("0", "0"), ("", ""), ("12,5", "12.5"), ("1.2.3", "")]:
            with self.subTest(value=value):
                self.assertEqual(normalize_price(value), expected)

    def test_split_span_price_keeps_thousands(self):
        soup = BeautifulSoup('<div class="o"><span>230</span><span>,</span><span>000</span> ₫</div>', "html.parser")
        value = selector_value(soup, {"selector": ".o", "text_mode": "verbatim"})
        self.assertEqual(normalize_price(value), "230000")

    def test_unmatched_jsonld_among_several_products_is_ignored(self):
        html = ('<h1>Đúng</h1>' + ''.join(
            f'<script type="application/ld+json">{{"@type":"Product","name":"Khác{i}","sku":"{i}","url":"/p/{i}","offers":{{"price":1}}}}</script>'
            for i in (1, 2)))
        row = parse_product_html(html, "https://example.org/p/9", {})
        self.assertEqual((row["product_name"], row["sale_price"]), ("Đúng", ""))

    def test_gtin_check_digit(self):
        self.assertEqual(valid_barcode("4006381333931"), "4006381333931")
        self.assertEqual(valid_barcode("4006381333932"), "")

    def test_no_meta_description_masquerading_as_full_description(self):
        row = parse_product_html('<meta name="description" content="Generic store SEO"><h1>A</h1>', "https://example.org/p", {})
        self.assertEqual(row["full_description"], "")


class FetchTests(unittest.TestCase):
    def test_library_reference_not_a_captcha(self):
        check_access('<script src="recaptcha/api.js"></script><h1>Public product</h1>', 200, "https://example.org/p")

    def test_challenges_stop(self):
        for html, status in [
            ('<iframe title="DataDome CAPTCHA"></iframe>', 200),
            ("Kết nối tới BachhoaXanh bị gián đoạn", 200),
            ("Denied", 403), ("Slow down", 429),
        ]:
            with self.subTest(status=status, html=html):
                with self.assertRaises(AccessBlocked):
                    check_access(html, status, "https://example.org/p")

    def test_robots_delay_and_disallow(self):
        fetcher = PublicFetcher({})
        response = MagicMock(status_code=200, text="User-agent: *\nDisallow: /private\nCrawl-delay: 10", url="https://example.org/robots.txt")
        with patch.object(fetcher, "pace"), patch.object(fetcher.session, "get", return_value=response):
            self.assertEqual(fetcher.permitted("https://example.org/p", {}), 10)
            with self.assertRaises(AccessBlocked):
                fetcher.permitted("https://example.org/private", {})
        fetcher.close()

    def test_robots_failure_is_not_permission(self):
        fetcher = PublicFetcher({})
        with patch.object(fetcher, "pace"), patch.object(fetcher.session, "get", return_value=MagicMock(status_code=503)):
            with self.assertRaises(AccessBlocked):
                fetcher.permitted("https://example.org/p", {})
        fetcher.close()

    def test_disallowed_host(self):
        fetcher = PublicFetcher({})
        with self.assertRaises(AccessBlocked):
            fetcher.permitted("https://other.org/p", {"allowed_hosts": ["example.org"]})
        fetcher.close()

if __name__ == "__main__":
    unittest.main()
