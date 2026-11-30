import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import vm from "node:vm";

// Đặt biến môi trường giả TRƯỚC khi nạp bất kỳ module dist/ nào
Object.assign(process.env, {
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  CORS_ORIGINS: "http://localhost,https://makeitorganized.netlify.app",
  DATABASE_URL: "postgres://x:x@127.0.0.1:9/x",
  DEMO_MODE: "false",
  ORDER_POLICY_TIME_SCALE: "1",
  LOG_LEVEL: "error",
  PAYMENT_PROVIDER: "simulated",
  PAYOUT_PROVIDER: "manual",
  PAYOUT_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  AUTOMATION_ENABLED: "false"
});

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const { FakeDb } = require("../../scripts/fake-supabase");

let db = new FakeDb();
const sb = require("../../../dist/config/supabase");
sb.supabaseAdmin = {
  from: (name) => db.from(name),
  rpc: (name, args) => db.rpc(name, args)
};
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;

const { app } = require("../../../dist/app");
const { env } = require("../../../dist/config/env");
const { labelAutomationService } = require("../../../dist/services/labelAutomationService");
const { orderAutomationService } = require("../../../dist/services/orderAutomationService");

/** Biên dịch trực tiếp file Netlify Function (.ts) trong bộ nhớ để chạy đúng handler thật */
function loadNetlifyFunction(relPath) {
  const source = readFileSync(new URL(`../../../${relPath}`, import.meta.url), "utf8");
  const { code } = esbuild.transformSync(source, { loader: "ts", format: "cjs", target: "node20" });
  const mod = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier.startsWith("../src/")) {
      return require("../../../dist/" + specifier.slice("../src/".length));
    }
    return require(specifier);
  };
  const fn = new vm.Script(`(function(exports, require, module) {\n${code}\n})`).runInThisContext();
  fn(mod.exports, customRequire, mod);
  return mod.exports;
}

let server;
let baseUrl;

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === "object", "server must bind to an ephemeral TCP port");
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(() => resolve()));
});

test("HTTP 1: GET /api/v1/health trả 200, success: true, X-Request-Id, Cache-Control và X-Content-Type-Options", async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);

  const reqId = res.headers.get("x-request-id");
  assert.ok(reqId && reqId.length > 0, "phải trả header X-Request-Id");
  assert.equal(res.headers.get("cache-control"), "no-store, private");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");

  const body = await res.json();
  assert.equal(body.success, true);
});

test("HTTP 2: OPTIONS /api/v1/health cho phép origin production và các mobile headers", async () => {
  const mobileHeaders = "X-App-Version, X-Platform, X-Store-Id, Idempotency-Key";
  const res = await fetch(`${baseUrl}/api/v1/health`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://makeitorganized.netlify.app",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": mobileHeaders
    }
  });

  assert.ok(res.status === 204 || res.status === 200, `mong đợi 204 hoặc 200, nhận ${res.status}`);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://makeitorganized.netlify.app");

  const allowedHeaders = (res.headers.get("access-control-allow-headers") || "").toLowerCase();
  for (const h of ["x-app-version", "x-platform", "x-store-id", "idempotency-key"]) {
    assert.ok(allowedHeaders.includes(h), `Access-Control-Allow-Headers phải chứa ${h}, nhận: ${allowedHeaders}`);
  }
});

test("HTTP 3: GET /api/v1/admin/dashboard/work không có Authorization trả 401 AUTH_MISSING_TOKEN không kèm stack", async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/dashboard/work`);
  assert.equal(res.status, 401);

  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.error?.code, "AUTH_MISSING_TOKEN");
  assert.equal("stack" in body, false);
  assert.equal("stack" in (body.error || {}), false);
});

test("HTTP 4: POST /api/v1/auth/login với body sai định dạng trả VALIDATION_ERROR không kèm stack", async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "not-an-email" })
  });

  assert.ok(res.status === 400 || res.status === 422, `mong đợi 400 hoặc 422, nhận ${res.status}`);
  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.error?.code, "VALIDATION_ERROR");
  assert.equal("stack" in body, false);
  assert.equal("stack" in (body.error || {}), false);

  // Kiểm tra thêm trường hợp JSON vỡ -> 400 VALIDATION_ERROR không kèm stack
  const badJsonRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid-json"
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.equal(badJsonBody.success, false);
  assert.equal(badJsonBody.error?.code, "VALIDATION_ERROR");
  assert.equal("stack" in (badJsonBody.error || {}), false);
});

test("HTTP 5: GET /api/v1/does-not-exist trả 404 RESOURCE_NOT_FOUND", async () => {
  const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
  assert.equal(res.status, 404);

  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.error?.code, "RESOURCE_NOT_FOUND");
});

test("Cron 6: netlify/functions/automation-cron.ts bỏ qua khi tắt, chạy cả hai tác vụ khi bật và cô lập lỗi khi label thất bại", async () => {
  db = new FakeDb();
  db.seedSystemWallets();
  const cronFn = loadNetlifyFunction("Web/BE/functions/automation-cron.ts");

  const prevEnabled = env.AUTOMATION_ENABLED;
  const origLabelRun = labelAutomationService.run;
  const origOrderRun = orderAutomationService.run;

  try {
    // 6a. Khi AUTOMATION_ENABLED=false -> bỏ qua hoàn toàn
    env.AUTOMATION_ENABLED = false;
    let labelCalls = 0;
    let orderCalls = 0;
    labelAutomationService.run = async () => { labelCalls += 1; return { checked: 1 }; };
    orderAutomationService.run = async () => { orderCalls += 1; return { payment_timeouts: 0 }; };

    const skippedRes = await cronFn.handler();
    assert.equal(skippedRes.statusCode, 200);
    const skippedBody = JSON.parse(skippedRes.body);
    assert.equal(skippedBody.skipped, true);
    assert.equal(labelCalls, 0);
    assert.equal(orderCalls, 0);

    // 6b. Khi AUTOMATION_ENABLED=true -> chạy cả hai tác vụ và trả 200 ok: true
    env.AUTOMATION_ENABLED = true;
    const okRes = await cronFn.handler();
    assert.equal(okRes.statusCode, 200);
    const okBody = JSON.parse(okRes.body);
    assert.equal(okBody.ok, true);
    assert.deepEqual(okBody.label, { checked: 1 });
    assert.deepEqual(okBody.order, { payment_timeouts: 0 });
    assert.deepEqual(okBody.errors, {});
    assert.equal(labelCalls, 1);
    assert.equal(orderCalls, 1);

    // 6c. Cô lập lỗi: labelAutomationService.run() ném lỗi nhưng orderAutomationService.run() VẪN chạy
    labelAutomationService.run = async () => { throw new Error("Simulated label boom"); };
    orderAutomationService.run = async () => { orderCalls += 1; return { payment_timeouts: 2 }; };

    const failRes = await cronFn.handler();
    assert.equal(failRes.statusCode, 500);
    const failBody = JSON.parse(failRes.body);
    assert.equal(failBody.ok, false);
    assert.equal(failBody.label, null);
    assert.deepEqual(failBody.order, { payment_timeouts: 2 });
    assert.ok(failBody.errors.label.includes("Simulated label boom"));
    assert.equal(failBody.errors.order, undefined);
    assert.equal(orderCalls, 2, "lỗi ở labelAutomationService không được chặn orderAutomationService");
  } finally {
    env.AUTOMATION_ENABLED = prevEnabled;
    labelAutomationService.run = origLabelRun;
    orderAutomationService.run = origOrderRun;
  }
});

test("Cron 7: netlify.toml cấu hình duy nhất [functions.\"automation-cron\"] với lịch */15 và bỏ hai cron */5 cũ", () => {
  const toml = readFileSync(new URL("../../../netlify.toml", import.meta.url), "utf8");

  assert.match(
    toml,
    /\[functions\."automation-cron"\][\r\n]+\s*schedule\s*=\s*"\*\/15 \* \* \* \*"/,
    'netlify.toml phải khai báo [functions."automation-cron"] với schedule = "*/15 * * * *"'
  );
  assert.doesNotMatch(
    toml,
    /\[functions\."label-automation"\]/,
    'netlify.toml không được còn lịch [functions."label-automation"]'
  );
  assert.doesNotMatch(
    toml,
    /\[functions\."order-automation"\]/,
    'netlify.toml không được còn lịch [functions."order-automation"]'
  );
  assert.doesNotMatch(
    toml,
    /schedule\s*=\s*"\*\/5 \* \* \* \*"/,
    "netlify.toml không được còn lịch */5 * * * *"
  );
});
