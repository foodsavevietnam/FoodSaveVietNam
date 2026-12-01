import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { z } from "zod";

// Thiết lập biến môi trường giả TRƯỚC khi nạp bất kỳ module dist/ nào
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

const readRepoFile = (relativePath) =>
  readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8");

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[^\r\n]*/g, "");
}

const require = createRequire(import.meta.url);
const { FakeDb, installFakeAuthAdmin } = require("../../scripts/fake-supabase");

let db = new FakeDb();
let fromHook = null;
let authDeleteHook = null;
const fakeTokens = new Map();

const sb = require("../../../dist/config/supabase");
const baseAuthAdmin = installFakeAuthAdmin(() => db);
sb.supabaseAdmin = {
  from: (name) => (fromHook ? fromHook(name, () => db.from(name)) : db.from(name)),
  rpc: (name, args) => db.rpc(name, args),
  auth: {
    admin: {
      createUser: (attrs) => baseAuthAdmin.createUser(attrs),
      getUserById: (id) => baseAuthAdmin.getUserById(id),
      listUsers: () => baseAuthAdmin.listUsers(),
      deleteUser: (id) => (authDeleteHook ? authDeleteHook(id, () => baseAuthAdmin.deleteUser(id)) : baseAuthAdmin.deleteUser(id))
    }
  }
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
const { accountDeletionService, deleteAccountBodySchema } = require("../../../dist/services/accountDeletionService");

const CUST_ID = "11111111-1111-4111-8111-111111111111";
const CUST_2_ID = "22222222-2222-4222-8222-222222222222";
const PARTNER_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_1_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_2_ID = "55555555-5555-4555-8555-555555555555";
const STORE_ID = "66666666-6666-4666-8666-666666666666";
const ORDER_HIST_ID = "77777777-7777-4777-8777-777777777777";

let server;
let baseUrl;

const callProfile = (method, path, token, body) =>
  fetch(`${baseUrl}/api/v1/profile${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

const isValidationFailure = (status) => status === 400 || status === 422;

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
  authDeleteHook = null;
  fakeTokens.clear();

  db.seedSystemWallets();
  db.seed("profiles", [
    {
      id: CUST_ID,
      role: "customer",
      status: "active",
      full_name: "Nguyễn Văn A",
      email: "a@example.com",
      phone: "+84901234567",
      avatar_url: "https://example.com/a.jpg",
      metadata: { addresses: [{ id: "addr1", detail: "123 Lê Lợi" }] }
    },
    {
      id: CUST_2_ID,
      role: "customer",
      status: "active",
      full_name: "Trần Thị B",
      email: "b@example.com",
      phone: "+84909998887",
      avatar_url: null,
      metadata: {}
    },
    {
      id: PARTNER_ID,
      role: "partner",
      status: "active",
      full_name: "Chủ Tiệm Bánh",
      email: "partner@example.com",
      phone: "+84912345678",
      avatar_url: "https://example.com/p.jpg",
      metadata: { store_note: "vip" }
    },
    {
      id: ADMIN_1_ID,
      role: "admin",
      status: "active",
      full_name: "Quản Trị 1",
      email: "admin1@example.com",
      phone: null,
      avatar_url: null,
      metadata: {}
    }
  ]);

  db.seed("auth_users", [
    { id: CUST_ID, email: "a@example.com" },
    { id: CUST_2_ID, email: "b@example.com" },
    { id: PARTNER_ID, email: "partner@example.com" },
    { id: ADMIN_1_ID, email: "admin1@example.com" }
  ]);

  db.seed("stores", [
    {
      id: STORE_ID,
      owner_id: PARTNER_ID,
      name: "Tiệm Bánh Xanh",
      status: "active",
      is_open: true
    }
  ]);

  fakeTokens.set("tok-cust", { id: CUST_ID, email: "a@example.com" });
  fakeTokens.set("tok-partner", { id: PARTNER_ID, email: "partner@example.com" });
  fakeTokens.set("tok-admin1", { id: ADMIN_1_ID, email: "admin1@example.com" });
});

test("Wave 8B SQL 046: idempotent, bọc BEGIN/SET LOCAL lock_timeout/COMMIT, thêm cột xóa tài khoản, tạo bảng volunteer_refresh_sessions chuẩn RLS + REVOKE ALL và có chú thích hoàn tác", () => {
  const raw = readRepoFile("System/database/User/046_volunteer_sessions_and_account_deletion.sql");
  const code = stripSqlComments(raw);

  assert.match(code, /^\s*BEGIN\s*;/i, "046 phải bắt đầu bằng BEGIN;");
  assert.match(code, /SET\s+LOCAL\s+lock_timeout\s*=\s*'5s'\s*;/i, "046 phải đặt SET LOCAL lock_timeout = '5s';");
  assert.match(code, /COMMIT\s*;\s*$/i, "046 phải kết thúc bằng COMMIT;");

  assert.match(code, /ALTER\s+TABLE\s+public\.profiles[\s\S]*?ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+deleted_at\s+timestamptz/i);
  assert.match(code, /ALTER\s+TABLE\s+public\.profiles[\s\S]*?ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+deletion_reason\s+text/i);
  assert.match(code, /FROM\s+pg_constraint[\s\S]*?DROP\s+CONSTRAINT\s+IF\s+EXISTS/i, "046 phải tra cứu động pg_constraint để gỡ FK profiles -> auth.users");

  assert.match(code, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.volunteer_refresh_sessions\s*\(/i);
  assert.match(code, /volunteer_id\s+uuid\s+NOT\s+NULL\s+REFERENCES\s+public\.volunteers\(id\)\s+ON\s+DELETE\s+CASCADE/i);
  assert.match(code, /charity_id\s+uuid\s+NOT\s+NULL/i);
  assert.match(code, /token_hash\s+text\s+NOT\s+NULL\s+UNIQUE\s+CHECK\s*\(\s*char_length\(token_hash\)\s*=\s*64\s*\)/i);
  assert.match(code, /amr\s+text\s+NOT\s+NULL\s+DEFAULT\s+'otp'\s+CHECK\s*\(\s*amr\s+IN\s*\(\s*'otp'\s*,\s*'demo'\s*\)\s*\)/i);
  assert.match(code, /device_info\s+text\s+CHECK\s*\(\s*device_info\s+IS\s+NULL\s+OR\s+char_length\(device_info\)\s*<=\s*240\s*\)/i);
  assert.match(code, /expires_at\s+timestamptz\s+NOT\s+NULL/i);
  assert.match(code, /revoked_at\s+timestamptz/i);
  assert.match(code, /created_at\s+timestamptz\s+NOT\s+NULL\s+DEFAULT\s+now\(\)/i);
  assert.match(code, /last_used_at\s+timestamptz\s+NOT\s+NULL\s+DEFAULT\s+now\(\)/i);

  assert.match(code, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+volunteer_refresh_sessions_vid_idx\s+ON\s+public\.volunteer_refresh_sessions\s*\(\s*volunteer_id\s*\)/i);
  assert.match(code, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+volunteer_refresh_sessions_expires_idx\s+ON\s+public\.volunteer_refresh_sessions\s*\(\s*expires_at\s*\)/i);

  assert.match(code, /ALTER\s+TABLE\s+public\.volunteer_refresh_sessions\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\s*;/i);
  assert.match(code, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.volunteer_refresh_sessions\s+FROM\s+anon\s*,\s*authenticated\s*;/i);
  assert.doesNotMatch(code, /CREATE\s+POLICY[\s\S]*?ON\s+public\.volunteer_refresh_sessions\b/i);

  const commitMatch = raw.match(/^\s*COMMIT\s*;/im);
  assert.ok(commitMatch && commitMatch.index !== undefined, "Phải có dòng thực thi COMMIT;");
  const trailing = raw.slice(commitMatch.index + commitMatch[0].length);
  assert.match(trailing, /Rollback|Hoàn tác/i, "Cuối file 046 phải có chú thích Rollback / Hoàn tác");
  assert.match(trailing, /DROP\s+TABLE\s+IF\s+EXISTS\s+public\.volunteer_refresh_sessions/i);
});

test("deleteAccountBodySchema: kiểm tra strict Zod schema và tương thích z.toJSONSchema cho OpenAPI", () => {
  const ok1 = deleteAccountBodySchema.safeParse({ confirmation: "DELETE" });
  assert.equal(ok1.success, true);

  const ok2 = deleteAccountBodySchema.safeParse({ confirmation: "DELETE", reason: "  Chuyển sang tài khoản khác  " });
  assert.equal(ok2.success, true);
  assert.equal(ok2.data.reason, "Chuyển sang tài khoản khác");

  assert.equal(deleteAccountBodySchema.safeParse({ confirmation: "delete" }).success, false);
  assert.equal(deleteAccountBodySchema.safeParse({ confirmation: "DELETE", extra: 1 }).success, false);
  assert.equal(deleteAccountBodySchema.safeParse({ confirmation: "DELETE", reason: "x".repeat(501) }).success, false);

  const jsonSchema = z.toJSONSchema(deleteAccountBodySchema, { target: "draft-2020-12", io: "input" });
  assert.equal(jsonSchema.type, "object");
  assert.equal(jsonSchema.additionalProperties, false);
  assert.deepEqual(jsonSchema.required, ["confirmation"]);
});

test("yêu cầu chưa xác thực hoặc sai body bị từ chối đúng mã lỗi", async () => {
  assert.equal((await callProfile("GET", "/me/delete-check", null)).status, 401);
  assert.equal((await callProfile("POST", "/me/delete", null, { confirmation: "DELETE" })).status, 401);

  const badConfirm = await callProfile("POST", "/me/delete", "tok-cust", { confirmation: "NOPE" });
  assert.ok(isValidationFailure(badConfirm.status));
  assert.equal((await badConfirm.json()).error.code, "VALIDATION_ERROR");

  const extraField = await callProfile("POST", "/me/delete", "tok-cust", { confirmation: "DELETE", foo: "bar" });
  assert.ok(isValidationFailure(extraField.status));
});

test("chặn xóa khi khách hàng còn đơn mở (kể cả awaiting_payment) hoặc khiếu nại đang xử lý", async () => {
  db.seed("orders", [
    { id: "ord-open-0", customer_id: CUST_ID, store_id: STORE_ID, status: "awaiting_payment", total_cents: 20000 },
    { id: "ord-open-1", customer_id: CUST_ID, store_id: STORE_ID, status: "pending", total_cents: 25000 },
    { id: "ord-open-2", customer_id: CUST_ID, store_id: STORE_ID, status: "ready", total_cents: 30000 },
    { id: "ord-done-1", customer_id: CUST_ID, store_id: STORE_ID, status: "completed", total_cents: 40000 }
  ]);
  db.seed("complaints", [
    { id: "cmp-open-1", order_id: "ord-done-1", customer_id: CUST_ID, store_id: STORE_ID, status: "in_review" },
    { id: "cmp-done-1", order_id: "ord-done-1", customer_id: CUST_ID, store_id: STORE_ID, status: "resolved" }
  ]);

  const checkRes = await callProfile("GET", "/me/delete-check", "tok-cust");
  assert.equal(checkRes.status, 200);
  const checkBody = await checkRes.json();
  assert.equal(checkBody.data.eligible, false);
  const byCode = Object.fromEntries(checkBody.data.blockers.map((b) => [b.code, b]));
  assert.equal(byCode.OPEN_CUSTOMER_ORDERS.count, 3);
  assert.equal(byCode.OPEN_COMPLAINTS.count, 1);

  const delRes = await callProfile("POST", "/me/delete", "tok-cust", { confirmation: "DELETE" });
  assert.equal(delRes.status, 409);
  const delBody = await delRes.json();
  assert.equal(delBody.success, false);
  assert.equal(delBody.error.details.blockers.length, 2);

  // Hồ sơ và auth user vẫn còn nguyên
  assert.equal(db.table("profiles").find((p) => p.id === CUST_ID).status, "active");
  assert.equal(db.table("auth_users").some((u) => u.id === CUST_ID), true);
});

test("chặn xóa đối tác khi cửa hàng còn đơn mở, ví != 0 (dương hoặc âm), lệnh rút hoặc khiếu nại cửa hàng đang mở", async () => {
  const storeWalletId = db.storeWalletId(STORE_ID);
  db.wallet(storeWalletId).balance_cents = -75000;
  db.seed("orders", [
    { id: "ord-store-1", customer_id: CUST_ID, store_id: STORE_ID, status: "awaiting_payment", total_cents: 50000 }
  ]);
  db.seed("withdrawals", [
    { id: "wd-1", store_id: STORE_ID, amount_cents: 50000, status: "requested" },
    { id: "wd-2", store_id: STORE_ID, amount_cents: 50000, status: "processing" },
    { id: "wd-paid", store_id: STORE_ID, amount_cents: 50000, status: "paid" }
  ]);
  db.seed("complaints", [
    { id: "cmp-store-1", order_id: "ord-store-1", customer_id: CUST_ID, store_id: STORE_ID, status: "open" }
  ]);

  const eligibility = await accountDeletionService.getDeletionEligibility(PARTNER_ID, "partner");
  assert.equal(eligibility.eligible, false);
  const byCode = Object.fromEntries(eligibility.blockers.map((b) => [b.code, b]));
  assert.equal(byCode.OPEN_STORE_ORDERS.count, 1);
  assert.equal(byCode.STORE_WALLET_NON_ZERO.balance_cents, -75000);
  assert.equal(byCode.OPEN_WITHDRAWALS.count, 2);
  assert.equal(byCode.OPEN_STORE_COMPLAINTS.count, 1);

  await assert.rejects(
    () => accountDeletionService.deleteMyAccount(PARTNER_ID, "partner", { confirmation: "DELETE" }),
    (err) => err.statusCode === 409 && Array.isArray(err.details?.blockers) && err.details.blockers.length === 4
  );
});

test("tuyệt đối chặn quản trị viên tự xóa tài khoản (kể cả khi có nhiều admin active)", async () => {
  db.seed("profiles", [{ id: ADMIN_2_ID, role: "admin", status: "active", email: "admin2@example.com" }]);

  const adminCheck = await callProfile("GET", "/me/delete-check", "tok-admin1");
  assert.equal(adminCheck.status, 200);
  const adminBody = await adminCheck.json();
  assert.equal(adminBody.data.eligible, false);
  assert.deepEqual(adminBody.data.blockers.map((b) => b.code), ["ADMIN_SELF_DELETE_FORBIDDEN"]);

  const adminDel = await callProfile("POST", "/me/delete", "tok-admin1", { confirmation: "DELETE" });
  assert.equal(adminDel.status, 403);
  assert.equal((await adminDel.json()).error.code, "AUTH_FORBIDDEN");
  assert.equal(db.table("profiles").find((p) => p.id === ADMIN_1_ID).status, "active");
  assert.equal(db.table("auth_users").some((u) => u.id === ADMIN_1_ID), true);
});

test("xóa tài khoản thành công: ẩn danh hóa PII, dọn push/location/cart/favorites, giữ nguyên orders + ledger cân bằng 100%, gọi auth.admin.deleteUser", async () => {
  // Tạo bút toán sổ cái thật qua fs_post_ledger để kiểm chứng fs_ledger_check() sau khi xóa tài khoản
  const storeWalletId = db.storeWalletId(STORE_ID);
  await db.rpc("fs_post_ledger", {
    p_key: "order:hist:charge",
    p_order: ORDER_HIST_ID,
    p_type: "charge",
    p_from: "w-external",
    p_to: "w-escrow",
    p_amount: 60000,
    p_meta: {}
  });
  await db.rpc("fs_post_ledger", {
    p_key: "order:hist:release",
    p_order: ORDER_HIST_ID,
    p_type: "release",
    p_from: "w-escrow",
    p_to: storeWalletId,
    p_amount: 60000,
    p_meta: {}
  });

  db.seed("orders", [
    { id: ORDER_HIST_ID, customer_id: CUST_ID, store_id: STORE_ID, status: "completed", total_cents: 60000 }
  ]);
  db.seed("order_items", [
    { id: "oi-1", order_id: ORDER_HIST_ID, product_id: "prod-1", product_name: "Cơm hộp", unit_price_cents: 60000, original_unit_price_cents: 90000, quantity: 1 }
  ]);
  db.seed("push_subscriptions", [
    { id: "ps-1", user_id: CUST_ID, endpoint: "https://push.example/1" },
    { id: "ps-2", user_id: CUST_2_ID, endpoint: "https://push.example/2" }
  ]);
  db.seed("mobile_push_tokens", [
    { id: "mp-1", user_id: CUST_ID, token: "fcm-token-cust-111111111111", platform: "ios", provider: "apns" },
    { id: "mp-2", user_id: CUST_2_ID, token: "fcm-token-cust-222222222222", platform: "android", provider: "fcm" }
  ]);
  db.seed("live_locations", [
    { actor_kind: "customer", actor_id: CUST_ID, context_kind: "order", context_id: ORDER_HIST_ID, lat: 10.77, lng: 106.69 },
    { actor_kind: "volunteer", actor_id: CUST_ID, context_kind: "donation", context_id: "don-1", lat: 10.78, lng: 106.7 }
  ]);
  db.seed("location_consents", [
    { actor_kind: "customer", actor_id: CUST_ID, granted: true, policy_version: "1.0" },
    { actor_kind: "customer", actor_id: CUST_2_ID, granted: true, policy_version: "1.0" }
  ]);
  db.seed("cart_items", [
    { id: "c-1", customer_id: CUST_ID, product_id: "prod-1", quantity: 2 },
    { id: "c-2", user_id: CUST_ID, product_id: "prod-2", quantity: 1 },
    { id: "c-3", user_id: CUST_2_ID, product_id: "prod-1", quantity: 1 }
  ]);
  db.seed("customer_favorites", [
    { customer_id: CUST_ID, product_id: "prod-1" },
    { customer_id: CUST_2_ID, product_id: "prod-1" }
  ]);
  db.seed("customer_recent_views", [
    { customer_id: CUST_ID, product_id: "prod-1" },
    { customer_id: CUST_2_ID, product_id: "prod-2" }
  ]);

  const res = await callProfile("POST", "/me/delete", "tok-cust", {
    confirmation: "DELETE",
    reason: "Không còn nhu cầu sử dụng"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.deleted, true);
  assert.equal(body.data.retained_accounting_records, true);
  assert.ok(body.data.deleted_at);

  const profile = db.table("profiles").find((p) => p.id === CUST_ID);
  assert.equal(profile.full_name, "Người dùng đã xóa");
  assert.equal(profile.email, `deleted-${CUST_ID.slice(0, 8)}@deleted.mio.local`);
  assert.equal(profile.phone, null);
  assert.equal(profile.avatar_url, null);
  assert.equal(profile.status, "suspended");
  assert.deepEqual(profile.metadata, { deleted: true });
  assert.equal(profile.deleted_at, body.data.deleted_at);
  assert.equal(profile.deletion_reason, "Không còn nhu cầu sử dụng");

  // Đã xóa dữ liệu cá nhân/thiết bị của CUST_ID nhưng giữ nguyên của CUST_2_ID / actor_kind khác
  assert.deepEqual(db.table("push_subscriptions").map((r) => r.id), ["ps-2"]);
  assert.deepEqual(db.table("mobile_push_tokens").map((r) => r.id), ["mp-2"]);
  assert.deepEqual(db.table("live_locations").map((r) => r.actor_kind), ["volunteer"]);
  assert.deepEqual(db.table("location_consents").map((r) => r.actor_id), [CUST_2_ID]);
  assert.deepEqual(db.table("cart_items").map((r) => r.id), ["c-3"]);
  assert.deepEqual(db.table("customer_favorites").map((r) => r.customer_id), [CUST_2_ID]);
  assert.deepEqual(db.table("customer_recent_views").map((r) => r.customer_id), [CUST_2_ID]);

  // Đơn hàng, chi tiết đơn và sổ cái kế toán KHÔNG bị xóa và vẫn cân bằng 100%
  assert.equal(db.table("orders").length, 1);
  assert.equal(db.table("order_items").length, 1);
  assert.equal(db.table("ledger_entries").length, 2);
  const { data: ledgerCheck } = await db.rpc("fs_ledger_check", {});
  assert.equal(ledgerCheck[0].total_balance, 0);
  assert.equal(ledgerCheck[0].mismatched_wallets, 0);

  // Danh tính auth.users đã bị xóa
  assert.equal(db.table("auth_users").some((u) => u.id === CUST_ID), false);
});

test("đối tác ví = 0 xóa tài khoản: tạm ngưng & xóa PII cửa hàng/partner_profiles/charity_profiles, giữ nguyên withdrawals đã tất toán", async () => {
  const storeWalletId = db.storeWalletId(STORE_ID);
  assert.equal(db.wallet(storeWalletId).balance_cents, 0);
  db.seed("withdrawals", [{ id: "wd-settled", store_id: STORE_ID, amount_cents: 100000, status: "paid" }]);
  db.seed("partner_profiles", [{ profile_id: PARTNER_ID, email: "partner@example.com", cccd_number: "012345678901", bank_account_number: "999999" }]);
  db.seed("charity_profiles", [{ id: "ch-1", owner_id: PARTNER_ID, name: "Quỹ A", phone: "+84901112222", email: "charity@example.com", address: "123 ABC", status: "active", is_open: true }]);
  db.table("stores")[0].public_hotline = "+84912345678";
  db.table("stores")[0].legal_name = "Công ty Bánh Xanh";

  // Xóa trước auth user để kiểm tra nhánh cảnh báo không gây lỗi
  await baseAuthAdmin.deleteUser(PARTNER_ID);

  const result = await accountDeletionService.deleteMyAccount(PARTNER_ID, "partner", { confirmation: "DELETE" });
  assert.equal(result.deleted, true);

  const store = db.table("stores").find((s) => s.id === STORE_ID);
  assert.equal(store.status, "suspended");
  assert.equal(store.is_open, false);
  assert.equal(store.public_hotline, null);
  assert.equal(store.legal_name, null);
  assert.equal(db.table("partner_profiles").length, 0);
  const charity = db.table("charity_profiles").find((c) => c.owner_id === PARTNER_ID);
  assert.equal(charity.status, "suspended");
  assert.equal(charity.is_open, false);
  assert.equal(charity.phone, "deleted");
  assert.equal(charity.email, `deleted-charity-${PARTNER_ID.slice(0, 8)}@deleted.mio.local`);
  assert.equal(db.table("withdrawals").length, 1);
});

test("fail-closed 503 khi chưa chạy SQL 046 (42703 trên profiles): KHÔNG gọi auth.admin.deleteUser() để tránh ON DELETE CASCADE", async () => {
  let deleteUserCalled = false;
  authDeleteHook = () => {
    deleteUserCalled = true;
    return Promise.resolve({ data: {}, error: null });
  };
  fromHook = (name, real) => {
    if (name === "profiles") {
      const realQuery = real();
      const origUpdate = realQuery.update.bind(realQuery);
      realQuery.update = (patch) => {
        if ("deleted_at" in patch || "deletion_reason" in patch) {
          const failQuery = {
            eq: () => failQuery,
            then: (resolve) => resolve({ data: null, error: { code: "42703", message: "column deleted_at does not exist" } })
          };
          return failQuery;
        }
        return origUpdate(patch);
      };
      return realQuery;
    }
    return real();
  };

  await assert.rejects(
    () => accountDeletionService.deleteMyAccount(CUST_ID, "customer", { confirmation: "DELETE", reason: "Test 42703" }),
    (err) => err.statusCode === 503 && err.code === "SUPABASE_ERROR"
  );
  assert.equal(deleteUserCalled, false, "TUYỆT ĐỐI không được gọi auth.admin.deleteUser() khi SQL 046 chưa áp dụng");
  assert.equal(db.table("profiles").find((p) => p.id === CUST_ID).status, "active");
});

test("FOODSAVE_USER.html gắn sự kiện nút #btn-delete-account tới /profile/me/delete-check và /profile/me/delete", () => {
  const html = readRepoFile("Web/FE/FOODSAVE_USER.html");
  assert.match(html, /id="btn-delete-account"[^>]*>Xóa tài khoản vĩnh viễn<\/button>/);
  assert.match(html, /\/profile\/me\/delete-check/);
  assert.match(html, /\/profile\/me\/delete/);
  assert.match(html, /confirmation:\s*['"]DELETE['"]/);
});
