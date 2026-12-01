"""Local durable crawl queue. No AI, no network, no external database needed."""

import csv
import gzip
import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urldefrag, urlsplit, urlunsplit


def canonical_url(url: str) -> str:
    parts = urlsplit(urldefrag(url)[0])
    query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True)
             if not key.lower().startswith("utm_") and key.lower() not in {"gclid", "fbclid"}]
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path or "/",
                       urlencode(sorted(query)), ""))


class CrawlState:
    def __init__(self, path: Path, config: dict, sources: list, resume: bool = False):
        self.directory = path
        self.excluded_sources = [
            {"source_id": source["source_id"], "chain": source.get("chain", ""),
             "status": source.get("status", "disabled"), "notes": source.get("notes", "")}
            for source in config.get("sources", []) if not source.get("enabled")
        ]
        self.db_path = path / "queue.sqlite"
        signature = hashlib.sha256(json.dumps(
            {"config": config, "sources": sources}, sort_keys=True, ensure_ascii=False
        ).encode()).hexdigest()
        if resume:
            if not self.db_path.is_file():
                raise ValueError(f"No checkpoint at {path}; start without --resume first")
        elif path.exists():
            raise ValueError(f"Checkpoint directory already exists: {path}; choose new output or --resume")
        path.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.db_path, timeout=3)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            PRAGMA locking_mode=EXCLUSIVE;
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY, source TEXT, kind TEXT, url TEXT,
                payload TEXT, status TEXT DEFAULT 'pending', error TEXT DEFAULT '',
                UNIQUE(source, kind, url));
            CREATE TABLE IF NOT EXISTS products (
                identity TEXT PRIMARY KEY, source TEXT, task_id INTEGER, record TEXT);
            CREATE TABLE IF NOT EXISTS snapshots (
                task_id INTEGER, number INTEGER, url TEXT, path TEXT, method TEXT,
                PRIMARY KEY(task_id, number));
            CREATE TABLE IF NOT EXISTS stopped (
                source TEXT PRIMARY KEY, status TEXT, error TEXT);
        """)
        if resume:
            saved = self.db.execute("SELECT value FROM metadata WHERE key='signature'").fetchone()
            if not saved or saved["value"] != signature:
                self.db.close()
                raise ValueError("Config/source selection changed since checkpoint. Use a new output instead.")
            # In-flight work is safe to replay; tasks/rows deduplicate on commit.
            self.db.execute("UPDATE tasks SET status='pending' WHERE status='running'")
        else:
            self.db.execute("INSERT INTO metadata VALUES ('signature', ?)", (signature,))
        self.db.commit()

    def enqueue(self, source: str, kind: str, url: str, payload=None) -> bool:
        with self.db:
            cur = self.db.execute(
                "INSERT OR IGNORE INTO tasks(source,kind,url,payload) VALUES(?,?,?,?)",
                (source, kind, canonical_url(url), json.dumps(payload or {}, ensure_ascii=False)),
            )
        return cur.rowcount == 1

    def count(self, source=None) -> int:
        sql, args = ("SELECT COUNT(*) FROM products", ())
        if source:
            sql, args = sql + " WHERE source=?", (source,)
        return self.db.execute(sql, args).fetchone()[0]

    def category_count(self, source: str) -> int:
        return self.db.execute("SELECT COUNT(*) FROM tasks WHERE source=? AND kind='listing'", (source,)).fetchone()[0]

    def category_urls(self, source: str) -> list[str]:
        return [row[0] for row in self.db.execute(
            "SELECT url FROM tasks WHERE source=? AND kind='listing'", (source,))]

    def claim(self, source: str):
        # Drain product tasks before more discovery to keep memory/disk bounded.
        with self.db:
            task = self.db.execute(
                """SELECT * FROM tasks WHERE source=? AND status='pending'
                   ORDER BY CASE kind WHEN 'product' THEN 0 WHEN 'discovery' THEN 1 ELSE 2 END, id LIMIT 1""",
                (source,),
            ).fetchone()
            if task:
                self.db.execute("UPDATE tasks SET status='running' WHERE id=?", (task["id"],))
        if task is None:
            return None
        result = dict(task)
        result["payload"] = json.loads(result["payload"])
        return result

    def finish(self, task_id: int, status="done", error=""):
        with self.db:
            self.db.execute("UPDATE tasks SET status=?,error=? WHERE id=?", (status, error, task_id))

    def save_product(self, task: dict, record: dict) -> bool:
        code = record.get("product_code")
        identity = json.dumps([task["source"], code or canonical_url(record["product_url"]),
                               record.get("variant_name", ""), record.get("store_code", ""),
                               record.get("observed_store", "")], ensure_ascii=False)
        with self.db:
            cur = self.db.execute("INSERT OR IGNORE INTO products VALUES (?,?,?,?)",
                                  (identity, task["source"], task["id"], json.dumps(record, ensure_ascii=False)))
            self.db.execute("UPDATE tasks SET status='done',error='' WHERE id=?", (task["id"],))
        return cur.rowcount == 1

    def snapshot(self, task: dict, page) -> str:
        digest = hashlib.sha256(page.html.encode()).hexdigest()
        relative = Path("html") / f"{digest}.html.gz"
        path = self.directory / relative
        path.parent.mkdir(exist_ok=True)
        if not path.exists():
            with gzip.open(path, "wt", encoding="utf-8") as file:
                file.write(page.html)
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?)",
                            (task["id"], page.page_number, page.url, relative.as_posix(), page.method))
        return relative.as_posix()

    def stop_source(self, source: str, status: str, error: str):
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO stopped VALUES(?,?,?)", (source, status, error))

    def is_stopped(self, source: str) -> bool:
        return self.db.execute("SELECT 1 FROM stopped WHERE source=?", (source,)).fetchone() is not None

    def export(self, output: Path, fields: list[str], source_ids: list[str], requests_used: int):
        rows = [json.loads(row["record"]) for row in self.db.execute("SELECT record FROM products ORDER BY rowid")]
        # Atomically replace only this run's output. DB is the source of truth on resume.
        temporary = output.with_suffix(output.suffix + ".tmp")
        with temporary.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=fields, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)
        temporary.replace(output)
        sources = []
        for source in source_ids:
            statuses = {row["status"]: row["n"] for row in self.db.execute(
                "SELECT status,COUNT(*) n FROM tasks WHERE source=? GROUP BY status", (source,))}
            stopped = self.db.execute("SELECT * FROM stopped WHERE source=?", (source,)).fetchone()
            status = stopped["status"] if stopped else "partial" if statuses.get("error") else "ok" if self.count(source) else "empty"
            sources.append({"source_id": source, "status": status, "rows": self.count(source),
                            "tasks": statuses, "pending": statuses.get("pending", 0),
                            "error": stopped["error"] if stopped else "",
                            "errors": [dict(row) for row in self.db.execute(
                                "SELECT kind,url,error FROM tasks WHERE source=? AND error<>''", (source,))]})
        coverage = {field: sum(bool(row.get(field)) for row in rows) for field in fields}
        manifest = {
            "scraped_at": datetime.now(timezone.utc).isoformat(),
            "rows": len(rows), "sources": sources, "field_nonempty_rows": coverage,
            "document_requests_this_invocation": requests_used,
            "checkpoint": str(self.db_path.resolve()),
            "scope": "bounded_sample_not_full_catalog",
            "excluded_sources": self.excluded_sources,
        }
        target = output.with_suffix(".run.json")
        temp_report = target.with_suffix(".json.tmp")
        temp_report.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        temp_report.replace(target)
        return manifest

    def close(self):
        self.db.close()
