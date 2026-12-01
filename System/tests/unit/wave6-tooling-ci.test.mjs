import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../..");

const readRepoFile = (relativePath) =>
  readFileSync(path.join(ROOT_DIR, relativePath), "utf8");

test("Wave 6D: .nvmrc tồn tại và khớp Node.js 22", () => {
  const nvmrcPath = path.join(ROOT_DIR, ".nvmrc");
  assert.equal(existsSync(nvmrcPath), true, ".nvmrc phải tồn tại ở gốc repo");
  assert.equal(readRepoFile(".nvmrc").trim(), "22", ".nvmrc phải có giá trị là 22");
});

test("Wave 6D: scripts/lint-codebase.mjs hợp lệ cú pháp và chạy thành công (exit 0)", () => {
  const lintScript = path.join(ROOT_DIR, "System", "scripts", "lint-codebase.mjs");
  assert.equal(existsSync(lintScript), true, "scripts/lint-codebase.mjs phải tồn tại");

  execFileSync(process.execPath, ["--check", lintScript], { cwd: ROOT_DIR, stdio: "pipe" });
  const output = execFileSync(process.execPath, [lintScript], {
    cwd: ROOT_DIR,
    encoding: "utf8"
  });
  assert.match(output, /lint-codebase: OK \(0 errors/i);
});

test("Wave 6D: INSPECT_live_security_G1.sql lọc bỏ comment '--' trước khi kiểm tra md5(random() và không dùng ::regclass / ::regprocedure", () => {
  const inspectSql = readRepoFile("System/database/Admin/INSPECT_live_security_G1.sql");

  assert.doesNotMatch(
    inspectSql,
    /::\s*regclass\b/i,
    "INSPECT_live_security_G1.sql không được dùng cast ::regclass (phải dùng to_regclass)"
  );
  assert.doesNotMatch(
    inspectSql,
    /::\s*regprocedure\b/i,
    "INSPECT_live_security_G1.sql không được dùng cast ::regprocedure (phải dùng to_regprocedure)"
  );

  const md5CommentStrippedMatches = inspectSql.match(
    /regexp_replace\s*\(\s*pg_get_functiondef\([^\r\n]+\)\s*,\s*'--\[\^\\n\]\*'\s*,\s*''\s*,\s*'g'\s*\)\s+ILIKE\s+'%md5\(random\(\)%'/gi
  ) ?? [];

  assert.equal(
    md5CommentStrippedMatches.length,
    2,
    "Cả mục (b) lẫn dòng tổng hợp 2 trong INSPECT_live_security_G1.sql phải lọc bỏ comment '--' trước khi kiểm tra md5(random()"
  );
});

test("Wave 6D: database/CI/ci-postgres-bootstrap.sql, scripts/ci-verify-sql.mjs và .github/workflows/ci.yml đầy đủ cho Postgres 16 CI", () => {
  const bootstrapPath = path.join(ROOT_DIR, "System", "database", "CI", "ci-postgres-bootstrap.sql");
  const verifyScriptPath = path.join(ROOT_DIR, "System", "scripts", "ci-verify-sql.mjs");

  assert.equal(existsSync(bootstrapPath), true, "database/CI/ci-postgres-bootstrap.sql phải tồn tại");
  assert.equal(existsSync(verifyScriptPath), true, "scripts/ci-verify-sql.mjs phải tồn tại");

  execFileSync(process.execPath, ["--check", verifyScriptPath], { cwd: ROOT_DIR, stdio: "pipe" });

  const bootstrapSql = readRepoFile("System/database/CI/ci-postgres-bootstrap.sql");
  assert.match(bootstrapSql, /CREATE ROLE anon\b/i);
  assert.match(bootstrapSql, /CREATE ROLE authenticated\b/i);
  assert.match(bootstrapSql, /CREATE ROLE service_role\b/i);
  assert.match(bootstrapSql, /CREATE TABLE IF NOT EXISTS auth\.users\b/i);
  assert.match(bootstrapSql, /CREATE OR REPLACE FUNCTION auth\.uid\(\)/i);
  assert.match(bootstrapSql, /CREATE TABLE IF NOT EXISTS storage\.buckets\b/i);
  assert.match(bootstrapSql, /CREATE TABLE IF NOT EXISTS storage\.objects\b/i);
  assert.match(bootstrapSql, /CREATE PUBLICATION supabase_realtime\b/i);

  const ciYml = readRepoFile(".github/workflows/ci.yml");
  assert.match(ciYml, /image:\s*postgres:16\b/, ".github/workflows/ci.yml phải chạy service postgres:16");
  assert.match(ciYml, /node System\/scripts\/lint-codebase\.mjs\b/, ".github/workflows/ci.yml phải chạy scripts/lint-codebase.mjs");
  assert.match(ciYml, /node System\/scripts\/ci-verify-sql\.mjs\b/, ".github/workflows/ci.yml phải chạy scripts/ci-verify-sql.mjs");
});
