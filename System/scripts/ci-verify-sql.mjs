#!/usr/bin/env node
/**
 * Real Postgres 16 SQL Verification Runner for CI (M-3).
 *
 * Connects to process.env.CI_DATABASE_URL using `pg`, bootstraps minimal
 * Supabase stubs, applies ordered migrations 001 -> 044 (handling
 * 042b_scale_indexes_concurrent.sql statement-by-statement outside a
 * transaction), asserts ALL 8 rows of INSPECT_live_security_G1.sql start with
 * "ĐẠT", and runs basic RPC / privilege smoke tests.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");

const SKIP_DIRS = new Set(["Neon", "Seed", "CI"]);
const SKIP_FILES = new Set([
  // Manual operator script that promotes an existing auth.users email to admin.
  "015_create_admin_account.sql"
]);

function collectMigrations(dir, relPrefix = "") {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      files.push(...collectMigrations(absPath, relPath));
    } else if (entry.isFile() && entry.name.endsWith(".sql")) {
      if (entry.name.startsWith("INSPECT_")) continue;
      if (SKIP_FILES.has(entry.name)) continue;
      const match = entry.name.match(/^(\d{3})([a-z]?)_/i);
      if (!match) continue;
      files.push({
        num: Number.parseInt(match[1], 10),
        suffix: (match[2] || "").toLowerCase(),
        name: entry.name,
        relPath: `database/${relPath}`,
        absPath
      });
    }
  }

  return files.sort((a, b) => {
    if (a.num !== b.num) return a.num - b.num;
    if (a.suffix !== b.suffix) return a.suffix.localeCompare(b.suffix);
    return a.name.localeCompare(b.name);
  });
}

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[^\r\n]*/g, "");
}

function splitStatements(sql) {
  return stripSqlComments(sql)
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

function extractG1SummaryQuery(inspectSql) {
  const marker = "WITH checks AS (";
  const idx = inspectSql.indexOf(marker);
  if (idx === -1) {
    throw new Error("Could not locate 'WITH checks AS (' summary query in INSPECT_live_security_G1.sql");
  }
  return inspectSql.slice(idx).trim();
}

async function main() {
  const connectionString = process.env.CI_DATABASE_URL;
  if (!connectionString) {
    console.error("ERROR: CI_DATABASE_URL environment variable is required.");
    process.exit(1);
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // 1. Bootstrap minimal Supabase stubs
    const bootstrapPath = path.join(ROOT_DIR, "System", "database", "CI", "ci-postgres-bootstrap.sql");
    console.log("Applying database/CI/ci-postgres-bootstrap.sql...");
    await client.query(readFileSync(bootstrapPath, "utf8"));

    // 2. Apply ordered migrations 001 -> 044
    const migrations = collectMigrations(path.join(ROOT_DIR, "System", "database"));
    console.log(`Found ${migrations.length} migrations to apply.`);

    for (const migration of migrations) {
      const sql = readFileSync(migration.absPath, "utf8");
      if (migration.name === "042b_scale_indexes_concurrent.sql") {
        // PostgreSQL forbids CREATE/DROP INDEX CONCURRENTLY inside a transaction block.
        const stmts = splitStatements(sql);
        console.log(`Applying ${migration.relPath} (${stmts.length} concurrent statements)...`);
        for (const stmt of stmts) {
          await client.query(stmt);
        }
      } else {
        console.log(`Applying ${migration.relPath}...`);
        await client.query(sql);
      }
    }

    // 3. Run INSPECT_live_security_G1.sql summary query & assert ALL 8 rows start with ĐẠT
    const inspectPath = path.join(ROOT_DIR, "System", "database", "Admin", "INSPECT_live_security_G1.sql");
    const inspectSql = readFileSync(inspectPath, "utf8");
    const summaryQuery = extractG1SummaryQuery(inspectSql);
    const g1Result = await client.query(summaryQuery);

    console.log("\n=== INSPECT_live_security_G1 Summary ===");
    for (const row of g1Result.rows) {
      console.log(`  [${row.seq}] ${row.check_item}: ${row.status_summary}`);
    }

    if (g1Result.rows.length !== 8) {
      throw new Error(`Expected 8 G-1 summary rows, got ${g1Result.rows.length}`);
    }
    const failingG1 = g1Result.rows.filter((r) => !String(r.status_summary || "").startsWith("ĐẠT"));
    if (failingG1.length > 0) {
      throw new Error(
        `INSPECT_live_security_G1 failed on ${failingG1.length} check(s): ` +
          failingG1.map((r) => `[${r.seq}] ${r.status_summary}`).join(" | ")
      );
    }

    // 4. Smoke test fs_admin_overview(7)
    const overviewRes = await client.query("SELECT public.fs_admin_overview(7) AS overview");
    const overview = overviewRes.rows[0]?.overview;
    if (!overview || !overview.totals || !Array.isArray(overview.series) || overview.series.length !== 7) {
      throw new Error(`Unexpected fs_admin_overview(7) payload: ${JSON.stringify(overview)}`);
    }
    console.log("Smoke test OK: fs_admin_overview(7) returned 7-day series.");

    // 5. Smoke test fs_ledger_check()
    const ledgerRes = await client.query("SELECT * FROM public.fs_ledger_check()");
    console.log(`Smoke test OK: fs_ledger_check() returned ${ledgerRes.rows.length} row(s).`);

    // 6. Verify anon cannot SELECT from public.charity_profiles
    const privRes = await client.query(
      "SELECT has_table_privilege('anon', 'public.charity_profiles', 'SELECT') AS can_select"
    );
    const canSelect = privRes.rows[0]?.can_select;
    if (canSelect !== false) {
      throw new Error(`Expected anon SELECT on public.charity_profiles to be false, got ${canSelect}`);
    }
    console.log("Privilege check OK: anon cannot SELECT from public.charity_profiles.");

    console.log("\nci-verify-sql: ALL CHECKS PASSED.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ci-verify-sql FAILED:", err);
  process.exit(1);
});
