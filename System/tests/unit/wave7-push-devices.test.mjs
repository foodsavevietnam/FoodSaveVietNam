import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";

// Đặt biến môi trường giả TRƯỚC khi nạp bất kỳ module dist/ nào
Object.assign(process.env, {
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  CORS_ORIGINS: "http://localhost",
  DATABASE_URL: "postgres://x:x@127.0.0.1:9/x",
  DEMO_MODE: "false",
  LOG_LEVEL: "error",
  PAYMENT_PROVIDER: "simulated",
  PAYOUT_PROVIDER: "manual",
  PAYOUT_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  AUTOMATION_ENABLED: "false",
  AUTH_LOCAL_JWT_VERIFY: "false"
});

const require = createRequire(import.meta.url);
const { FakeDb } = require("../../scripts/fake-supabase");

let db = new FakeDb();
let fromHook = null;
const fakeTokens = new Map();
const sb = require("../../../dist/config/supabase");
sb.supabaseAdmin = {
  from: (name) => (fromHook ? fromHook(name, () => db.from(name)) : db.from(name)),
  rpc: (name, args) => db.rpc(name, args)
};
sb.supabaseAuth = {
  auth: {
    getUser: async (token) => {
      const user = fakeTokens.get(token);
      return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "Invalid token" } };
    }
  }
};
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;

const { app } = require("../../../dist/app");
const { createVolunteerToken } = require("../../../dist/utils/volunteerToken");

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VOL_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TOKEN_1 = "fcm-token-device-0001-abcdefghij";
const TOKEN_2 = "apns-token-device-0002-abcdefghij";

let server;
let baseUrl;

const call = (method, path, token, body) => fetch(`${baseUrl}/api/v1/push${path}`, {
  method,
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body)
});

const rows = () => db.table("mobile_push_tokens");
const volToken = () => createVolunteerToken(VOL_ID, "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "otp");
// Validation của repo trả 422 (VALIDATION_ERROR); chấp nhận cả 400 như wave6
const isInvalid = (status) => status === 400 || status === 422;
const validBody = (extra = {}) => ({ token: TOKEN_1, platform: "android", provider: "fcm", ...extra });

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
});

test.beforeEach(() => {
  db = new FakeDb();
  fromHook = null;
  fakeTokens.clear();
  db.seed("profiles", [
    { id: USER_A, role: "customer", status: "active", email: "a@example.com" },
    { id: USER_B, role: "customer", status: "active", email: "b@example.com" }
  ]);
  db.seed("volunteers", [{ id: VOL_ID, status: "active" }]);
  fakeTokens.set("tok-a", { id: USER_A, email: "a@example.com" });
  fakeTokens.set("tok-b", { id: USER_B, email: "b@example.com" });
});

test("đăng ký người mua: lưu đúng owner, không trả lại token", async () => {
  const res = await call("POST", "/devices", "tok-a", validBody({ device_id: "dev-1", app_version: "1.2.3", locale: "vi-VN" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.registered, true);
  assert.equal(JSON.stringify(body).includes(TOKEN_1), false);
  assert.equal(rows().length, 1);
  const row = rows()[0];
  assert.equal(row.user_id, USER_A);
  assert.equal(row.volunteer_id, null);
  assert.equal(row.role, "customer");
  assert.equal(row.platform, "android");
  assert.equal(row.device_id, "dev-1");
  assert.ok(row.last_seen_at);
});

test("đăng ký tình nguyện viên (iOS + apns): volunteer_id đúng, user_id null", async () => {
  const res = await call("POST", "/devices", volToken(), { token: TOKEN_2, platform: "ios", provider: "apns" });
  assert.equal(res.status, 200);
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].volunteer_id, VOL_ID);
  assert.equal(rows()[0].user_id, null);
  assert.equal(rows()[0].role, "volunteer");
});

test("iOS cho phép cả fcm lẫn apns", async () => {
  assert.equal((await call("POST", "/devices", "tok-a", { token: TOKEN_1, platform: "ios", provider: "fcm" })).status, 200);
  assert.equal((await call("POST", "/devices", "tok-a", { token: TOKEN_1, platform: "ios", provider: "apns" })).status, 200);
  assert.equal(rows().length, 1);
});

test("token trùng: chuyển sang owner hiện tại, không nhân đôi dòng", async () => {
  await call("POST", "/devices", "tok-a", validBody());
  const res = await call("POST", "/devices", "tok-b", validBody());
  assert.equal(res.status, 200);
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].user_id, USER_B);
  // chuyển tiếp sang tình nguyện viên: user_id phải về null
  await call("POST", "/devices", volToken(), validBody());
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].volunteer_id, VOL_ID);
  assert.equal(rows()[0].user_id, null);
});

test("android + apns bị 400", async () => {
  const res = await call("POST", "/devices", "tok-a", { token: TOKEN_1, platform: "android", provider: "apns" });
  assert.ok(isInvalid(res.status), `nhận ${res.status}`);
  assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
  assert.equal(rows().length, 0);
});

test("field lạ, token quá ngắn bị 400", async () => {
  assert.ok(isInvalid((await call("POST", "/devices", "tok-a", validBody({ extra: "x" }))).status));
  assert.ok(isInvalid((await call("POST", "/devices", "tok-a", validBody({ token: "short" }))).status));
  assert.ok(isInvalid((await call("DELETE", "/devices", "tok-a", { token: TOKEN_1, extra: 1 })).status));
});

test("chưa đăng nhập bị 401", async () => {
  assert.equal((await call("POST", "/devices", null, validBody())).status, 401);
  assert.equal((await call("DELETE", "/devices", null, { token: TOKEN_1 })).status, 401);
  assert.equal(rows().length, 0);
});

test("DELETE chỉ xóa token của mình", async () => {
  await call("POST", "/devices", "tok-a", validBody());
  const other = await call("DELETE", "/devices", "tok-b", { token: TOKEN_1 });
  assert.equal(other.status, 200);
  assert.equal(rows().length, 1, "người khác không được xóa token của A");
  const own = await call("DELETE", "/devices", "tok-a", { token: TOKEN_1 });
  assert.equal(own.status, 200);
  assert.equal(rows().length, 0);
});

test("DELETE token không tồn tại vẫn 200 (idempotent)", async () => {
  const res = await call("DELETE", "/devices", "tok-a", { token: TOKEN_2 });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);
});

test("bảng chưa tồn tại (42P01 / PGRST205) trả 503 MOBILE_PUSH_UNAVAILABLE", async () => {
  for (const code of ["42P01", "PGRST205"]) {
    fromHook = (name, real) => {
      if (name !== "mobile_push_tokens") return real();
      const fail = { code, message: "relation does not exist" };
      const q = { upsert: () => q, delete: () => q, eq: () => q, then: (resolve) => resolve({ data: null, error: fail }) };
      return q;
    };
    const post = await call("POST", "/devices", "tok-a", validBody());
    assert.equal(post.status, 503, code);
    assert.equal((await post.json()).error.code, "MOBILE_PUSH_UNAVAILABLE");
    const del = await call("DELETE", "/devices", "tok-a", { token: TOKEN_1 });
    assert.equal(del.status, 503, code);
  }
});
