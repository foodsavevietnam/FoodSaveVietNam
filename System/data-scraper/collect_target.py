"""Collect a bounded total across enabled sources, with one process per domain.

No CAPTCHA solving or identity rotation. Disabled/blocked sources are explicit
in the final manifest. Source CSVs/checkpoints are retained if the target cannot
be met. Run under __main__ for Windows process spawning.
"""

import argparse
import csv
import hashlib
import json
import logging
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from expanded_crawl import run_expanded
from scrape_products import FIELDS, load_config


def atomic_json(path: Path, value: dict) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(path)


def run_source_job(config, source_id, directory, quota, max_categories, max_pages, resume):
    directory = Path(directory)
    output = directory / f"{source_id}.csv"
    logger = logging.getLogger("foodsaver.scraper")
    handler = logging.FileHandler(directory / f"{source_id}.log", encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    try:
        code = run_expanded(config, source_id, output, quota, quota, max_categories,
                            max_pages, discover=True, resume=resume)
        report = json.loads(output.with_suffix(".run.json").read_text(encoding="utf-8"))
        return {"source_id": source_id, "exit_code": code, "report": report}
    finally:
        logger.removeHandler(handler)
        handler.close()


def merged_snapshot(directory: Path, config: dict, target: int, errors: dict,
                    status: str, ready_sources=None) -> dict:
    rows = []
    seen = set()
    reports = []
    for source in config["sources"]:
        sid = source["source_id"]
        if not source.get("enabled"):
            reports.append({
                "source_id": sid, "chain": source.get("chain", ""), "rows": 0,
                "status": source.get("status", "disabled"), "enabled": False,
                "error": source.get("notes", ""),
            })
            continue
        if ready_sources is not None and sid not in ready_sources:
            reports.append({"source_id": sid, "enabled": True, "rows": 0, "status": "running"})
            continue
        report_path = directory / f"{sid}.run.json"
        if report_path.is_file():
            report = json.loads(report_path.read_text(encoding="utf-8"))
            reports.extend({**item, "enabled": True} for item in report["sources"])
        else:
            reports.append({"source_id": sid, "enabled": True, "rows": 0,
                            "status": "error" if sid in errors else "pending",
                            "error": errors.get(sid, "")})
        output = directory / f"{sid}.csv"
        if not output.exists():
            continue
        with output.open(encoding="utf-8-sig", newline="") as file:
            for row in csv.DictReader(file):
                key = (sid, row.get("product_code") or row.get("product_url"),
                       row.get("variant_name"), row.get("store_code"), row.get("observed_store"))
                if key not in seen:
                    seen.add(key)
                    rows.append(row)
    rows = rows[:target]
    output = directory / "products.csv"
    temp = output.with_suffix(".csv.tmp")
    with temp.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    temp.replace(output)
    manifest = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "status": status, "target": target, "rows": len(rows),
        "target_reached": len(rows) == target, "shortfall": max(0, target - len(rows)),
        "sources": reports, "job_errors": errors,
        "field_nonempty_rows": {field: sum(bool(row.get(field)) for row in rows) for field in FIELDS},
        "definition": "Unique source/product/variant/store observations, not globally deduplicated barcodes.",
        "limitations": "Only published fields; missing data stays blank. Disabled sources were not bypassed.",
    }
    atomic_json(directory / "collection.run.json", manifest)
    return manifest


def collect_target(config: dict, directory: Path, target=1000, workers=4,
                   max_categories=25, max_pages=5, resume=False,
                   pool_factory=ProcessPoolExecutor) -> int:
    sources = [source for source in config["sources"] if source.get("enabled")]
    if not sources:
        raise ValueError("No enabled sources")
    # Do not run two independent contexts against the same domain concurrently.
    hosts = [host for source in sources for host in source.get("allowed_hosts", [])]
    if len(hosts) != len(set(hosts)):
        raise ValueError("Parallel collection requires distinct allowed_hosts per source")
    if any(not source.get("allowed_hosts") for source in sources):
        raise ValueError("All active sources must declare allowed_hosts")
    settings = {
        "target": target, "max_categories": max_categories, "max_pages": max_pages,
        "config_sha256": hashlib.sha256(json.dumps(config, sort_keys=True, ensure_ascii=False).encode()).hexdigest(),
    }
    if resume:
        saved = json.loads((directory / "settings.json").read_text(encoding="utf-8"))
        if saved != settings:
            raise ValueError("Target/config/category/page settings changed. Use a new collection directory.")
    else:
        if directory.exists():
            raise ValueError(f"Directory already exists: {directory}. Use a new directory or --resume.")
        directory.mkdir(parents=True)
        atomic_json(directory / "settings.json", settings)
    errors = {}
    report = merged_snapshot(directory, config, target, errors, "running")
    if report["target_reached"]:
        merged_snapshot(directory, config, target, errors, "completed")
        return 0

    quotas = {source["source_id"]: target // len(sources) + (i < target % len(sources))
              for i, source in enumerate(sources)}
    with pool_factory(max_workers=min(workers, len(sources))) as pool:
        futures = {}
        ready_sources = set()
        for source in sources:
            sid = source["source_id"]
            if not quotas[sid]:
                continue
            checkpoint = directory / f"{sid}.state" / "queue.sqlite"
            future = pool.submit(run_source_job, config, sid, str(directory), quotas[sid],
                                 max_categories, max_pages, checkpoint.is_file())
            futures[future] = sid
        for future in as_completed(futures):
            sid = futures[future]
            try:
                result = future.result()
                print(f"{sid}: {result['report']['rows']} rows (exit {result['exit_code']})", flush=True)
            except Exception as exc:
                errors[sid] = str(exc)
                print(f"{sid}: ERROR {exc}", flush=True)
            ready_sources.add(sid)
            report = merged_snapshot(directory, config, target, errors, "running", ready_sources)
            print(f"TOTAL {report['rows']}/{target}", flush=True)

        # If a source is unavailable/too small, use queued work from other healthy
        # sources. Prefer HTTP, to avoid unnecessary extra browser traffic.
        for source in sorted(sources, key=lambda item: item.get("engine") != "http"):
            if report["target_reached"]:
                break
            sid = source["source_id"]
            path = directory / f"{sid}.run.json"
            if sid in errors or not path.exists():
                continue
            previous = json.loads(path.read_text(encoding="utf-8"))
            source_report = previous["sources"][0]
            if source_report["status"] in {"blocked", "error"} or not source_report.get("pending"):
                continue
            new_quota = previous["rows"] + report["shortfall"]
            print(f"Filling shortfall from {sid}, new quota {new_quota}", flush=True)
            try:
                pool.submit(run_source_job, config, sid, str(directory), new_quota,
                            max_categories, max_pages, True).result()
            except Exception as exc:
                errors[sid] = str(exc)
            report = merged_snapshot(directory, config, target, errors, "running")
    report = merged_snapshot(directory, config, target, errors,
                             "completed" if report["target_reached"] else "partial")
    print(f"Saved {report['rows']}/{target}: {(directory / 'products.csv').resolve()}", flush=True)
    return 0 if report["target_reached"] else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=Path(__file__).parent / "sources.json")
    parser.add_argument("--target", type=int, default=1000)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--max-categories", type=int, default=25)
    parser.add_argument("--max-listing-pages", type=int, default=5)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if min(args.target, args.workers, args.max_categories, args.max_listing_pages) < 1 or args.workers > 4:
        parser.error("Positive limits required; workers must be 1–4")
    try:
        return collect_target(load_config(args.config), args.directory.resolve(), args.target,
                              args.workers, args.max_categories, args.max_listing_pages, args.resume)
    except (OSError, ValueError) as exc:
        print(f"ERROR: {exc}", flush=True)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
