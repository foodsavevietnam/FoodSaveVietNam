#!/usr/bin/env node
/**
 * Zero-dependency codebase linter for FoodSaveVietNam / MIO (M-5).
 *
 * Scans:
 *   - src/**\/*.ts
 *   - netlify/functions/**\/*.ts
 *   - public/admin/**\/*.js
 *   - database/**\/*.sql
 *
 * Exits 0 when 0 errors are found (informational warnings do not fail), 1 otherwise.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");

const errors = [];
const warnings = [];

/** Recursively collect files matching predicate, returning paths relative to ROOT_DIR (POSIX slashes). */
function walkFiles(relDir, predicate) {
  const absDir = path.join(ROOT_DIR, relDir);
  let entries;
  try {
    entries = readdirSync(absDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results = [];
  for (const entry of entries) {
    const relPath = `${relDir}/${entry.name}`;
    const absPath = path.join(absDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(relPath, predicate));
    } else if (entry.isFile() && predicate(relPath, absPath)) {
      results.push(relPath);
    }
  }
  return results.sort();
}

function readText(relPath) {
  return readFileSync(path.join(ROOT_DIR, relPath), "utf8");
}

/** Strip JS/TS block and single-line comments while preserving line count. */
function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (match, prefix) => `${prefix}${" ".repeat(match.length - prefix.length)}`);
}

/** Strip SQL block and single-line comments while preserving line count. */
function stripSqlComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(/--[^\n]*/g, (match) => " ".repeat(match.length));
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function addError(rule, file, line, message) {
  errors.push({ rule, file, line, message });
}

function addWarning(rule, file, line, message) {
  warnings.push({ rule, file, line, message });
}

// ---------------------------------------------------------------------------
// Rule 1: No console.log( in src/ production code (services/controllers/middlewares)
//         or netlify/functions/
// ---------------------------------------------------------------------------
function checkNoConsoleLog() {
  const tsFiles = [
    ...walkFiles("Web/BE/src", (rel) => rel.endsWith(".ts")),
    ...walkFiles("Web/BE/functions", (rel) => rel.endsWith(".ts"))
  ];

  const regex = /\bconsole\.log\s*\(/g;
  for (const relPath of tsFiles) {
    const stripped = stripJsComments(readText(relPath));
    for (const match of stripped.matchAll(regex)) {
      const line = lineNumberAt(stripped, match.index);
      addError(
        "no-console-log",
        relPath,
        line,
        "Avoid console.log() in production TypeScript; use src/utils/logger.ts instead."
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 2: No route file in src/routes/*.ts importing another sibling route file
//         (except src/routes/index.ts aggregator and adminRoutes.ts -> ./admin)
// ---------------------------------------------------------------------------
function checkRouteSiblingImports() {
  const routeFiles = walkFiles("Web/BE/src/routes", (rel) => {
    const parts = rel.split("/");
    return parts.length === 5 && rel.endsWith(".ts") && parts[4] !== "index.ts";
  });

  const importRegex = /import\s+([\s\S]*?)\s+from\s+["'](\.[^"']+)["']/g;

  for (const relPath of routeFiles) {
    const fileName = path.basename(relPath);
    const stripped = stripJsComments(readText(relPath));

    for (const match of stripped.matchAll(importRegex)) {
      const importedClause = match[1].trim();
      const target = match[2];
      const line = lineNumberAt(stripped, match.index);

      // Explicitly allowed: adminRoutes.ts -> ./admin
      if (fileName === "adminRoutes.ts" && target === "./admin") {
        continue;
      }

      if (target.startsWith("./")) {
        addError(
          "no-sibling-route-import",
          relPath,
          line,
          `Route file must not import sibling route "${target}" (except adminRoutes.ts -> ./admin).`
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 3: public/admin/**/*.js security & hygiene rules
//         - No supabase / createClient( outside public/admin/core/auth.js
//         - No inline onclick=
//         - No setInterval( outside public/admin/core/poll.js
// ---------------------------------------------------------------------------
function checkAdminFrontend() {
  const jsFiles = walkFiles("Web/FE/admin", (rel) => rel.endsWith(".js"));

  for (const relPath of jsFiles) {
    const stripped = stripJsComments(readText(relPath));

    if (relPath !== "Web/FE/admin/core/auth.js") {
      for (const match of stripped.matchAll(/\b(supabase|createClient\s*\()/gi)) {
        const line = lineNumberAt(stripped, match.index);
        addError(
          "admin-no-direct-supabase",
          relPath,
          line,
          `Found "${match[1].trim()}" outside public/admin/core/auth.js.`
        );
      }
    }

    for (const match of stripped.matchAll(/\bonclick\s*=/gi)) {
      const line = lineNumberAt(stripped, match.index);
      addError(
        "admin-no-inline-onclick",
        relPath,
        line,
        "Inline onclick= handler is forbidden in public/admin/**; use addEventListener / event delegation."
      );
    }

    if (relPath !== "Web/FE/admin/core/poll.js") {
      for (const match of stripped.matchAll(/\bsetInterval\s*\(/g)) {
        const line = lineNumberAt(stripped, match.index);
        addError(
          "admin-no-raw-setinterval",
          relPath,
          line,
          "setInterval() is forbidden outside public/admin/core/poll.js."
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 4: database/**/*.sql migration safety rules
//         - Migrations after 040 (041+) must set SET LOCAL lock_timeout
//           (excluding 042b_scale_indexes_concurrent.sql and INSPECT_*.sql)
//         - No unsafe literal 'public.withdrawals_backup_035'::regclass
// ---------------------------------------------------------------------------
function checkDatabaseSql() {
  const sqlFiles = walkFiles("System/database", (rel) => rel.endsWith(".sql"));

  for (const relPath of sqlFiles) {
    const fileName = path.basename(relPath);
    const raw = readText(relPath);
    const stripped = stripSqlComments(raw);

    // Check unsafe regclass cast on optional backup table
    const unsafeBackupRegex = /'public\.withdrawals_backup_035'\s*::\s*regclass/gi;
    for (const match of stripped.matchAll(unsafeBackupRegex)) {
      const line = lineNumberAt(stripped, match.index);
      addError(
        "sql-no-unsafe-backup-regclass",
        relPath,
        line,
        "Use to_regclass('public.withdrawals_backup_035') instead of 'public.withdrawals_backup_035'::regclass."
      );
    }

    // Check SET LOCAL lock_timeout on numbered migrations > 040
    if (fileName.startsWith("INSPECT_") || fileName === "042b_scale_indexes_concurrent.sql") {
      continue;
    }
    const numMatch = fileName.match(/^(\d{3})[a-z]?_/i);
    if (!numMatch) continue;

    const migrationNum = Number.parseInt(numMatch[1], 10);
    if (migrationNum > 40) {
      if (!/\bSET\s+LOCAL\s+lock_timeout\b/i.test(stripped)) {
        addError(
          "sql-require-lock-timeout",
          relPath,
          1,
          `Migration ${fileName} (> 040) must include SET LOCAL lock_timeout.`
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rule 5: Informational warning for service files > 1000 lines
// ---------------------------------------------------------------------------
function checkLargeServices() {
  const serviceFiles = walkFiles("Web/BE/src/services", (rel) => rel.endsWith(".ts"));
  for (const relPath of serviceFiles) {
    const absPath = path.join(ROOT_DIR, relPath);
    if (!statSync(absPath).isFile()) continue;
    const lineCount = readText(relPath).split(/\r?\n/).length;
    if (lineCount > 1000) {
      addWarning(
        "service-size-info",
        relPath,
        1,
        `Service file has ${lineCount} lines (> 1000 lines) — consider decomposing when next touched.`
      );
    }
  }
}

checkNoConsoleLog();
checkRouteSiblingImports();
checkAdminFrontend();
checkDatabaseSql();
checkLargeServices();

if (warnings.length > 0) {
  console.log(`Warnings (${warnings.length}):`);
  for (const w of warnings) {
    console.log(`  [WARN] [${w.rule}] ${w.file}:${w.line} — ${w.message}`);
  }
}

if (errors.length > 0) {
  console.error(`Errors (${errors.length}):`);
  for (const e of errors) {
    console.error(`  [ERROR] [${e.rule}] ${e.file}:${e.line} — ${e.message}`);
  }
  process.exit(1);
}

console.log(`lint-codebase: OK (0 errors, ${warnings.length} warnings)`);
process.exit(0);
