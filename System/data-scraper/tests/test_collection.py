import csv
import json
import tempfile
import unittest
from concurrent.futures import Future
from pathlib import Path
from unittest.mock import patch

from collect_target import collect_target, merged_snapshot
from scrape_products import FIELDS


class InlinePool:
    def __init__(self, **kwargs):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def submit(self, func, *args):
        future = Future()
        try:
            future.set_result(func(*args))
        except Exception as exc:
            future.set_exception(exc)
        return future


def fake_job(config, source_id, directory, quota, max_categories, max_pages, resume):
    directory = Path(directory)
    source = next(item for item in config["sources"] if item["source_id"] == source_id)
    count = min(quota, source.get("available", 9999))
    output = directory / f"{source_id}.csv"
    with output.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        writer.writeheader()
        for i in range(count):
            writer.writerow({"source_id": source_id, "product_code": str(i + 1),
                             "product_name": f"Product {i+1}", "sale_price": "100",
                             "product_url": f"https://{source_id}.org/p/{i+1}"})
    report = {"rows": count, "sources": [{"source_id": source_id, "rows": count,
              "status": "ok", "pending": max(0, source.get("available", 9999) - count)}]}
    output.with_suffix(".run.json").write_text(json.dumps(report), encoding="utf-8")
    return {"source_id": source_id, "exit_code": 0, "report": report}


class CollectionTests(unittest.TestCase):
    def config(self):
        return {"sources": [
            {"source_id": "a", "enabled": True, "allowed_hosts": ["a.org"], "available": 2},
            {"source_id": "b", "enabled": True, "engine": "http", "allowed_hosts": ["b.org"]},
            {"source_id": "c", "enabled": False, "status": "blocked_captcha"},
        ]}

    def test_fills_shortfall_and_reports_disabled_sources(self):
        with tempfile.TemporaryDirectory() as temp, patch("collect_target.run_source_job", side_effect=fake_job):
            directory = Path(temp) / "collection"
            self.assertEqual(collect_target(self.config(), directory, target=7, pool_factory=InlinePool), 0)
            report = json.loads((directory / "collection.run.json").read_text())
            self.assertEqual(report["rows"], 7)
            self.assertTrue(report["target_reached"])
            self.assertEqual(report["sources"][2]["status"], "blocked_captcha")
            with (directory / "products.csv").open(encoding="utf-8-sig") as f:
                self.assertEqual(len(list(csv.DictReader(f))), 7)

    def test_does_not_fabricate_rows_to_hit_target(self):
        config = self.config()
        config["sources"][1]["available"] = 1
        with tempfile.TemporaryDirectory() as temp, patch("collect_target.run_source_job", side_effect=fake_job):
            directory = Path(temp) / "collection"
            self.assertEqual(collect_target(config, directory, target=7, pool_factory=InlinePool), 1)
            report = json.loads((directory / "collection.run.json").read_text())
            self.assertEqual(report["rows"], 3)
            self.assertEqual(report["shortfall"], 4)
            self.assertEqual(report["status"], "partial")

    def test_resume_refuses_config_change(self):
        with tempfile.TemporaryDirectory() as temp, patch("collect_target.run_source_job", side_effect=fake_job):
            directory = Path(temp) / "collection"
            config = self.config()
            collect_target(config, directory, target=7, pool_factory=InlinePool)
            config["sources"][0]["allowed_hosts"] = ["different.org"]
            with self.assertRaises(ValueError):
                collect_target(config, directory, target=7, resume=True, pool_factory=InlinePool)

    def test_parallel_sources_cannot_share_domain(self):
        config = self.config()
        config["sources"][1]["allowed_hosts"] = ["a.org"]
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                collect_target(config, Path(temp) / "collection", pool_factory=InlinePool)
