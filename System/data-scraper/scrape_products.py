#!/usr/bin/env python3
"""Polite starter scraper for public supermarket product pages.

Configure public listing/product URLs and CSS selectors in sources.json.
This script does not log in, solve CAPTCHAs, or work around access controls.
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urljoin, urlparse, urldefrag

from bs4 import BeautifulSoup


FIELDS = [
    "source_id", "chain", "branch", "product_code", "product_name", "brand",
    "barcode", "category", "subcategory", "package_size", "original_price",
    "sale_price", "promotion_text", "availability", "shelf_life_description",
    "full_description", "promotion_start_date", "promotion_end_date",
    "stock_quantity", "max_quantity_per_order", "labels", "category_rank",
    "storage_conditions", "product_url", "source_listing_url", "scraped_at",
    "store_code", "observed_store", "collection_method", "currency",
    "price_valid_until", "barcode_raw", "variant_name", "original_price_source_url",
    "quantity_limit_text",
    "listing_page", "rank_scope", "evidence_file",
]

LOG = logging.getLogger("foodsaver.scraper")


def text_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, list):
        return ", ".join(filter(None, (text_value(item) for item in value)))
    if isinstance(value, dict):
        if "value" in value and value.get("unitText"):
            return f"{text_value(value['value'])} {text_value(value['unitText'])}"
        return text_value(value.get("name") or value.get("@id") or value.get("value"))
    return " ".join(str(value).split())


def iter_jsonld_nodes(value: Any):
    if isinstance(value, list):
        for item in value:
            yield from iter_jsonld_nodes(item)
    elif isinstance(value, dict):
        yield value
        for key in ("@graph", "itemListElement", "mainEntity", "item"):
            if key in value:
                yield from iter_jsonld_nodes(value[key])


def product_nodes(soup: BeautifulSoup) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    for script in soup.select('script[type="application/ld+json"]'):
        raw = script.string or script.get_text()
        if not raw.strip():
            continue
        try:
            data = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
        for node in iter_jsonld_nodes(data):
            kind = node.get("@type") or []
            kinds = [kind] if isinstance(kind, str) else kind
            if any(str(item).lower().rsplit("/", 1)[-1].rsplit("#", 1)[-1] in {"product", "productgroup"} for item in kinds):
                found.append(node)
    return found


def first_nonempty(*values: Any) -> str:
    for value in values:
        result = text_value(value)
        if result:
            return result
    return ""


def brand_name(product: dict[str, Any]) -> str:
    brand = product.get("brand")
    if isinstance(brand, list):
        return first_nonempty(*(brand_item.get("name") if isinstance(brand_item, dict) else brand_item for brand_item in brand))
    return text_value(brand)


def offer_data(product: dict[str, Any]) -> dict[str, str]:
    offers = product.get("offers") or {}
    if isinstance(offers, list):
        offers = next((item for item in offers if isinstance(item, dict)), {})
    if not isinstance(offers, dict):
        return {"sale_price": "", "availability": ""}
    availability = text_value(offers.get("availability")).rsplit("/", 1)[-1]
    if availability.lower() == "instock":
        availability = "Còn hàng"
    elif availability.lower() == "outofstock":
        availability = "Hết hàng"
    elif availability.lower() in {"preorder", "presale"}:
        availability = "Đặt trước"
    return {
        "sale_price": text_value(offers.get("price")) if "AggregateOffer" not in text_value(offers.get("@type")) else "",
        "availability": availability,
        "currency": text_value(offers.get("priceCurrency")),
        "price_valid_until": text_value(offers.get("priceValidUntil")),
    }


def jsonld_record(product: dict[str, Any], url: str) -> dict[str, str]:
    offers = offer_data(product)
    category = product.get("category")
    additional = product.get("additionalProperty") or []
    properties: dict[str, str] = {}
    if isinstance(additional, dict):
        additional = [additional]
    if isinstance(additional, list):
        for item in additional:
            if isinstance(item, dict):
                name = text_value(item.get("name")).lower()
                value = text_value(item.get("value"))
                if name and value:
                    properties[name] = value

    return {
        "product_code": first_nonempty(product.get("sku"), product.get("mpn"), product.get("productID")),
        "product_name": text_value(product.get("name")),
        "brand": brand_name(product),
        "barcode_raw": first_nonempty(product.get("gtin13"), product.get("gtin14"), product.get("gtin12"), product.get("gtin8")),
        "category": text_value(category),
        "package_size": first_nonempty(product.get("size"), product.get("weight"), properties.get("size"), properties.get("quy cách"), properties.get("trọng lượng"), properties.get("trọng lượng/khối lượng"), properties.get("trọng lượng/dung tích")),
        "sale_price": offers["sale_price"],
        "availability": offers["availability"],
        "currency": offers.get("currency", ""),
        "price_valid_until": offers.get("price_valid_until", ""),
        "full_description": text_value(product.get("description")),
        "shelf_life_description": first_nonempty(properties.get("hạn sử dụng"), properties.get("shelf life")),
        "storage_conditions": first_nonempty(properties.get("storage"), properties.get("điều kiện bảo quản"), properties.get("bảo quản")),
        "product_url": first_nonempty(product.get("url"), url),
    }


def jsonld_product_links(soup: BeautifulSoup, base_url: str) -> list[str]:
    """Extract product URLs from ItemList/Product JSON-LD on category pages."""
    links: list[str] = []
    for script in soup.select('script[type="application/ld+json"]'):
        raw = script.string or script.get_text()
        if not raw.strip():
            continue
        try:
            data = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
        for node in iter_jsonld_nodes(data):
            if not isinstance(node, dict):
                continue
            kind = node.get("@type") or []
            kinds = [kind] if isinstance(kind, str) else kind
            is_product = any(
                str(item).lower().rsplit("/", 1)[-1].rsplit("#", 1)[-1] == "product"
                for item in kinds
            )
            # Co.op also publishes ListItem.item containing only name + URL,
            # without @type=Product.
            item = node.get("item") if "ListItem" in kinds else None
            if is_product:
                href = first_nonempty(node.get("url"), node.get("@id"))
            elif isinstance(item, dict):
                href = text_value(item.get("url"))
            else:
                continue
            if href:
                absolute = urldefrag(urljoin(base_url, href))[0]
                if absolute not in links:
                    links.append(absolute)
    return links


def selector_value(soup: BeautifulSoup, spec: Any) -> str:
    if not spec:
        return ""
    if isinstance(spec, str):
        spec = {"selector": spec}
    if isinstance(spec, dict):
        selector, attribute = spec.get("selector", ""), spec.get("attribute")
    else:
        return ""
    if not selector:
        return ""
    elements = soup.select(selector)
    if not elements:
        return ""
    try:
        element = elements[int(spec.get("index", 0))]
    except IndexError:
        return ""
    if "label" in spec:
        target = spec["label"].strip().rstrip(":").casefold()
        label = next((node for node in element.find_all(True)
                      if node.get_text(" ", strip=True).rstrip(":").casefold() == target), None)
        if label is None:
            return ""
        element = label.find_next_sibling()
        if element is None:
            return ""
    if attribute:
        value = text_value(element.get(attribute))
    elif spec.get("all"):
        value = "\n".join(node.get_text(" ", strip=True) for node in soup.select(selector))
    elif spec.get("text_mode") == "verbatim":
        # Do not insert spaces between inline numeric/text fragments. Keep
        # block breaks, without rewriting the wording of the promotion.
        fragment = BeautifulSoup(str(element), "html.parser")
        for node in fragment.select("br"):
            node.replace_with("\n")
        for node in fragment.find_all(["div", "p", "li"]):
            node.append("\n")
        value = "\n".join(
            re.sub(r"[ \t\r\f\v]+", " ", line).strip()
            for line in fragment.get_text().splitlines() if line.strip()
        )
    else:
        value = element.get_text(" ", strip=True)
    if spec.get("regex"):
        match = re.search(spec["regex"], value)
        return match.group(1) if match else ""
    return value


def labelled_value(page_text: str, label: str) -> str:
    """Read a simple value appearing after a visible label."""
    escaped = re.escape(label)
    # Require a standalone label, not "... không dùng chất bảo quản; ...".
    match = re.search(
        rf"(?:^|\n)[ \t]*{escaped}(?:[ \t]*:[ \t\n]*|[ \t]*\n[ \t]*)([^\n]+)",
        page_text, flags=re.IGNORECASE,
    )
    return text_value(match.group(1)) if match else ""


def valid_barcode(value: str) -> str:
    """GTIN lengths and check digit; retain invalid publisher values separately."""
    if not re.fullmatch(r"\d{8}|\d{12,14}", value):
        return ""
    checksum = sum(int(n) * (3 if i % 2 == 0 else 1)
                   for i, n in enumerate(reversed(value[:-1])))
    return value if (10 - checksum % 10) % 10 == int(value[-1]) else ""


def normalize_price(value: str) -> str:
    match = re.search(r"\d+(?:[.,]\d+)*", value)
    if not match:
        return ""
    token = match.group(0)
    if re.fullmatch(r"\d+[.,]\d{1,2}", token):
        return token.replace(",", ".").rstrip("0").rstrip(".")
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+|\d+", token):
        return re.sub(r"[.,]", "", token)
    return ""  # ambiguous separators: leave blank rather than guess


def enrich_from_detail(result: dict[str, str], soup: BeautifulSoup, source: dict[str, Any]) -> None:
    detail = soup.select_one(source.get("description_selector", ".product-description, article"))
    if detail:
        result["full_description"] = detail.get_text("\n", strip=True)
        details = detail.get_text("\n", strip=True)
        for field, labels in {
            "shelf_life_description": ["Hạn sử dụng"],
            "storage_conditions": ["Điều kiện bảo quản", "Bảo quản"],
            "package_size": ["Quy cách", "Khối lượng tịnh", "Trọng lượng/khối lượng", "Trọng lượng/Dung tích", "Trọng lượng"],
        }.items():
            if not result.get(field):
                result[field] = first_nonempty(*(labelled_value(details, label) for label in labels))
    # Breadcrumbs are category evidence, not inferred categories from the name.
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or script.get_text())
        except (ValueError, TypeError):
            continue
        for node in iter_jsonld_nodes(data):
            if node.get("@type") == "Store":
                result["observed_store"] = result.get("observed_store") or text_value(node.get("name"))
            if node.get("@type") != "BreadcrumbList":
                continue
            categories = []
            for crumb in node.get("itemListElement") or []:
                if not isinstance(crumb, dict):
                    continue
                item = crumb.get("item", {})
                href = text_value(item.get("@id") or item.get("url")) if isinstance(item, dict) else text_value(item)
                name = text_value(item.get("name")) if isinstance(item, dict) else ""
                name = name or text_value(crumb.get("name"))
                if any(fragment in href for fragment in ("/c/", "/categories/", "/category/")):
                    if name and name != "Danh mục sản phẩm":
                        categories.append(name)
            if categories:
                result["category"] = result.get("category") or categories[0]
                if len(categories) > 1:
                    result["subcategory"] = categories[-1]


def parse_product_html(
    html: str,
    url: str,
    source: dict[str, Any],
    listing_url: str = "",
    rank: int = 0,
) -> dict[str, str]:
    soup = BeautifulSoup(html, "html.parser")
    products = product_nodes(soup)
    expected_path = urlparse(url).path.rstrip("/")
    matching = [product for product in products if urlparse(
        urljoin(url, first_nonempty(product.get("url"), product.get("@id")))).path.rstrip("/") == expected_path]
    if matching:
        products = matching
    elif len(products) > 1:
        # Several products and none is this page's: likely related items; do not guess.
        products = []
    record = jsonld_record(products[0], url) if products else {}

    # Common metadata fallbacks; site-specific selectors should be configured
    # when these generic signals do not accurately describe a field.
    meta = soup.find("meta", attrs={"property": "og:title"}) or soup.find("meta", attrs={"name": "title"})
    if not record.get("product_name"):
        record["product_name"] = text_value(meta.get("content")) if meta else ""
    if not record.get("product_name"):
        heading = soup.select_one("h1")
        record["product_name"] = text_value(heading.get_text(" ", strip=True)) if heading else ""

    result = {field: "" for field in FIELDS}
    result.update(record)
    result.update({
        "source_id": source.get("source_id", ""),
        "chain": source.get("chain", ""),
        "branch": source.get("branch", ""),
        "product_url": url,
        "source_listing_url": listing_url,
        "scraped_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "store_code": str(source.get("store_code", "")),
    })
    selectors = source.get("selectors", {})
    for field, spec in selectors.items():
        if field in result and field not in {"source_id", "chain", "branch", "product_url", "scraped_at", "store_code", "category_rank"}:
            value = selector_value(soup, spec)
            if value:
                result[field] = value
    enrich_from_detail(result, soup, source)
    if not result["product_code"]:
        code = re.search(source.get("product_code_pattern", r"(?:--s)(\d+)"), url)
        if code:
            result["product_code"] = code.group(1)
    result["barcode_raw"] = result["barcode_raw"] or result["barcode"]
    result["barcode"] = valid_barcode(result["barcode_raw"])
    for field in ("original_price", "sale_price"):
        result[field] = normalize_price(result[field])
    if result["sale_price"] and not result["currency"]:
        # These configured sites display VND; this is an explicit source default.
        result["currency"] = source.get("currency", "")
    if rank:
        result["category_rank"] = str(rank)
    return result


def record_from_page(page, source: dict[str, Any], listing_url: str = "", rank: int = 0) -> dict[str, str]:
    if source.get("store_code") and parse_qs(urlparse(page.url).query).get("storeCode") != [str(source["store_code"])]:
        raise ValueError(f"Store context was lost at {page.url}; refusing to label this row as branch data")
    record = parse_product_html(page.html, page.url, source, listing_url, rank)
    record["collection_method"] = page.method
    # A list price below the sale price means a mis-parsed number; blank it, do not guess.
    if record["original_price"] and record["sale_price"] and float(record["original_price"]) < float(record["sale_price"]):
        record["original_price"] = ""
    # Do not write navigation shells, generic titles, or zero-content error pages as products.
    if not record["product_name"] or not (record["product_code"] or record["sale_price"]):
        raise ValueError(f"Missing product evidence at {page.url}; not exporting a shell page")
    if record["product_code"] == "0" or record["product_name"] == record["observed_store"] or record["product_name"].casefold() in {"sản phẩm", "product"}:
        raise ValueError(f"Placeholder/store page at {page.url}; not exporting as a product")
    return record


def listing_links_from_html(html: str, listing_url: str, selector: str, source: dict[str, Any]) -> list[str]:
    soup = BeautifulSoup(html, "html.parser")
    links: list[str] = []
    for element in soup.select(selector) if selector else []:
        href = element.get("href")
        if not href:
            continue
        absolute = urldefrag(urljoin(listing_url, href))[0]
        if (
            urlparse(absolute).scheme in {"http", "https"}
            and urlparse(absolute).netloc == urlparse(listing_url).netloc
            and absolute not in links
        ):
            links.append(absolute)
    for absolute in jsonld_product_links(soup, listing_url):
        if urlparse(absolute).scheme in {"http", "https"} and urlparse(absolute).netloc == urlparse(listing_url).netloc and absolute not in links:
            links.append(absolute)
    pattern = source.get("product_url_pattern")
    if pattern:
        links = [link for link in links if re.search(pattern, urlparse(link).path)]
    # Do not lose the store context present in the listing's product links.
    store = source.get("store_code")
    if store:
        links = [link for link in links if parse_qs(urlparse(link).query).get("storeCode") == [str(store)]]
    return links


def load_config(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8-sig") as file:
        config = json.load(file)
    if not isinstance(config.get("sources"), list):
        raise ValueError("Config must contain a 'sources' array")
    ids = [source.get("source_id") for source in config["sources"] if isinstance(source, dict)]
    if len(ids) != len(config["sources"]) or not all(ids) or len(set(ids)) != len(ids):
        raise ValueError("Each source must be an object with a unique, nonempty source_id")
    return config


def main() -> int:
    parser = argparse.ArgumentParser(description="Collect publicly accessible supermarket product data to CSV.")
    parser.add_argument("--config", type=Path, default=Path(__file__).parent / "sources.json", help="Path to source configuration JSON")
    parser.add_argument("--source", help="Run only the matching source_id")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "data" / f"products-{datetime.now():%Y%m%d-%H%M%S-%f}.csv", help="CSV output path (new timestamped file by default)")
    parser.add_argument("--max-products", type=int, default=100, help="Maximum products per run")
    parser.add_argument("--max-per-source", type=int, default=10, help="Maximum product rows per source")
    parser.add_argument("--list-sources", action="store_true", help="List configured sources and exit")
    parser.add_argument("--max-categories", type=int, default=3, help="Maximum categories per source, including configured seeds")
    parser.add_argument("--max-listing-pages", type=int, default=3, help="Maximum browser snapshots per category, including the first")
    parser.add_argument("--discover-categories", action="store_true", help="Discover bounded categories from configured public discovery pages")
    parser.add_argument("--resume", action="store_true", help="Continue the checkpoint belonging to --output; never bypass blocked sources")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        config = load_config(args.config)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        LOG.error("Cannot load config %s: %s", args.config, exc)
        return 2
    if args.list_sources:
        for source in config["sources"]:
            print(f"{source.get('source_id')} | enabled={source.get('enabled', False)} | {source.get('chain')} | {source.get('branch')}")
        return 0
    if min(args.max_products, args.max_per_source, args.max_categories, args.max_listing_pages) < 1:
        parser.error("Product/category/page limits must be at least 1")
    if not args.resume and (args.output.exists() or args.output.with_suffix(".run.json").exists()):
        parser.error("Output already exists; choose another --output to preserve previous runs")
    from expanded_crawl import run_expanded
    try:
        return run_expanded(
            config, args.source, args.output, args.max_products, args.max_per_source,
            args.max_categories, args.max_listing_pages, args.discover_categories, args.resume,
        )
    except (ValueError, OSError, sqlite3.Error) as exc:
        LOG.error("%s", exc)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
