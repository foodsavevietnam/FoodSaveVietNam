import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";

// Kiểm thử Idempotency-Key (APP-1) qua app Express thật trong tiến trình, database giả trong bộ nhớ (không mạng).
// Đặt biến môi trường giả TRƯỚC khi nạp bất kỳ module dist/ nào
Object.assign(process.env, {
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  CORS_ORIGINS: "http://localhost",
  DATABASE_URL: "postgres://x:x@127.0.0.1:9/x",
  DEMO_MODE: "false",
  ORDER_POLICY_TIME_SCALE: "1",
  LOG_LEVEL: "error",
  PAYMENT_PROVIDER: "simulated",
  PAYOUT_PROVIDER: "manual",
  PAYOUT_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  AUTOMATION_ENABLED: "false",
  AUTH_LOCAL_JWT_VERIFY: "false"
});

const require = createRequire(import.meta.url);
const { FakeDb } = require("../../scripts/fake-supabase");

const CUST_A = "00000000-0000-4000-8000-0000000000a1";
const CUST_B = "00000000-0000-4000-8000-0000000000b2";
const PARTNER = "00000000-0000-4000-8000-0000000000c3";
const TOKENS = { "tok-a": CUST_A, "tok-b": CUST_B, "tok-p": PARTNER };

let db = new FakeDb();
const sb = require("../../../dist/config/supabase");
sb.supabaseAdmin = {
  from: (name) => db.from(name),
  rpc: (name, args) => db.rpc(name, args)
};
// Token giả -> người dùng; hồ sơ đọc từ bảng profiles của FakeDb
sb.supabaseAuth = {
  auth: {
    getUser: async (token) => (TOKENS[token]
      ? { data: { user: { id: TOKENS[token] } }, error: null }
      : { data: { user: null }, error: { message: "invalid" } })
  }
};
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;

const { app } = require("../../../dist/app");
const { orderService } = require("../../../dist/services/orderService");
const { complaintService } = require("../../../dist/services/complaintService");
const { ledgerService } = require("../../../dist/services/ledgerService");
const { canonicalJson, hashRequestBody } = require("../../../dist/services/idempotencyService");

const calls = { order: 0, complaint: 0, withdrawal: 0 };
let orderImpl;

orderService.createOrder = async (userId, body) => orderImpl(userId, body);
complaintService.create = async (userId, body) => {
  calls.complaint += 1;
  return { id: crypto.randomUUID(), customer_id: userId, order_id: body.order_id, status: "open" };
};
ledgerService.requestWithdrawal = async (storeId, amount) => {
  calls.withdrawal += 1;
  return { id: crypto.randomUUID(), store_id: storeId, amount_cents: amount, status: "requested" };
};

const defaultOrderImpl = async (userId) => {
  calls.order += 1;
  return { order: { id: crypto.randomUUID(), customer_id: userId, n: calls.order } };
};

let server;
let baseUrl;

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  db = new FakeDb();
  db.seed("profiles", [
    { id: CUST_A, role: "customer", full_name: "Khách A", status: "active" },
    { id: CUST_B, role: "customer", full_name: "Khách B", status: "active" },
    { id: PARTNER, role: "partner", full_name: "Chủ tiệm", status: "active" }
  ]);
  db.seed("stores", [{ id: "s-1", owner_id: PARTNER, name: "Tiệm Thử", created_at: new Date().toISOString() }]);
  calls.order = 0;
  calls.complaint = 0;
  calls.withdrawal = 0;
  orderImpl = defaultOrderImpl;
});

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const orderBody = (qty = 2) => ({ items: [{ product_id: PRODUCT, quantity: qty }], payment_method: "momo" });

const post = (path, body, { token = "tok-a", key } = {}) => fetch(`${baseUrl}/api/v1${path}`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    ...(key !== undefined ? { "Idempotency-Key": key } : {})
  },
  body: JSON.stringify(body)
});

const keyRows = () => db.table("idempotency_keys");

test("a) POST /orders 2 lần cùng key: tạo đúng 1 đơn, lần 2 phát lại cùng status + body kèm Idempotent-Replayed", async () => {
  const key = "order-key-0001";
  const first = await post("/orders", orderBody(), { key });
  assert.equal(first.status, 201);
  assert.equal(first.headers.get("idempotent-replayed"), null);
  const firstBody = await first.json();

  const second = await post("/orders", orderBody(), { key });
  assert.equal(second.status, 201);
  assert.equal(second.headers.get("idempotent-replayed"), "true");
  assert.deepEqual(await second.json(), firstBody);

  assert.equal(calls.order, 1, "service tạo đơn chỉ được chạy đúng 1 lần");
  assert.equal(keyRows().length, 1);
  assert.equal(keyRows()[0].status, "completed");
  assert.equal(keyRows()[0].response_status, 201);
  assert.equal(keyRows()[0].request_hash.length, 64);
});

test("b) cùng key nhưng body khác -> 422 IDEMPOTENCY_KEY_REUSED, không gọi controller", async () => {
  const key = "order-key-0002";
  assert.equal((await post("/orders", orderBody(2), { key })).status, 201);
  const res = await post("/orders", orderBody(3), { key });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.error.code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(calls.order, 1);
});

test("c) key đang processing -> 409 IDEMPOTENCY_IN_PROGRESS", async () => {
  const key = "order-key-0003";
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  orderImpl = async (userId) => {
    await gate;
    return defaultOrderImpl(userId);
  };

  const firstPromise = post("/orders", orderBody(), { key });
  // Chờ dòng processing xuất hiện rồi mới gửi lần 2
  for (let i = 0; i < 100 && keyRows().length === 0; i += 1) await new Promise((r) => setTimeout(r, 5));
  assert.equal(keyRows()[0]?.status, "processing");

  const second = await post("/orders", orderBody(), { key });
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error.code, "IDEMPOTENCY_IN_PROGRESS");

  release();
  const first = await firstPromise;
  assert.equal(first.status, 201);
  assert.equal(calls.order, 1);
  assert.equal(keyRows()[0].status, "completed");
});

test("d) không có header -> mỗi lần đều tạo đơn, không ghi bảng idempotency_keys", async () => {
  assert.equal((await post("/orders", orderBody())).status, 201);
  assert.equal((await post("/orders", orderBody())).status, 201);
  assert.equal(calls.order, 2);
  assert.equal(keyRows().length, 0);
});

test("e) key sai định dạng -> 400 IDEMPOTENCY_KEY_INVALID theo định dạng lỗi chuẩn", async () => {
  for (const key of ["short", "x".repeat(256), "has space key", "bad/slash/key", "bad?key!12345"]) {
    const res = await post("/orders", orderBody(), { key });
    assert.equal(res.status, 400, `key ${JSON.stringify(key)} phải bị từ chối`);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, "IDEMPOTENCY_KEY_INVALID");
  }
  // Đủ các ký tự cho phép, độ dài biên 8 và 255
  assert.equal((await post("/orders", orderBody(), { key: "aZ09_-:." })).status, 201);
  assert.equal((await post("/orders", orderBody(), { key: "k".repeat(255) })).status, 201);
  assert.equal(calls.order, 2);
});

test("f) response lỗi -> dòng key bị xóa, gửi lại cùng key chạy được", async () => {
  const key = "order-key-0006";
  let fail = true;
  orderImpl = async (userId) => {
    if (fail) {
      calls.order += 1;
      const { AppError } = require("../../../dist/utils/appError");
      throw new AppError("Hết hàng", 409, "RESOURCE_CONFLICT");
    }
    return defaultOrderImpl(userId);
  };

  const first = await post("/orders", orderBody(), { key });
  assert.equal(first.status, 409);
  assert.equal((await first.json()).error.code, "RESOURCE_CONFLICT");
  assert.equal(keyRows().length, 0, "không được để dòng processing treo khi lỗi");

  // Lỗi không phải AppError (500) cũng phải xóa dòng
  orderImpl = async () => { calls.order += 1; throw new Error("boom"); };
  assert.equal((await post("/orders", orderBody(), { key })).status, 500);
  assert.equal(keyRows().length, 0);

  fail = false;
  orderImpl = async (userId) => defaultOrderImpl(userId);
  const retry = await post("/orders", orderBody(), { key });
  assert.equal(retry.status, 201);
  assert.equal(retry.headers.get("idempotent-replayed"), null);
  assert.equal(calls.order, 3);
  assert.equal(keyRows()[0].status, "completed");
});

test("g) bảng idempotency_keys chưa tồn tại hoặc lỗi DB khi insert -> fail-open, controller vẫn chạy", async () => {
  db.missingTables.idempotency_keys = true;
  const key = "order-key-0007";
  assert.equal((await post("/orders", orderBody(), { key })).status, 201);
  assert.equal((await post("/orders", orderBody(), { key })).status, 201);
  assert.equal(calls.order, 2, "thiếu bảng thì chạy như không có key");

  db.missingTables.idempotency_keys = false;
  db.failInsert.idempotency_keys = true;
  assert.equal((await post("/orders", orderBody(), { key })).status, 201);
  assert.equal(calls.order, 3);
});

test("h) key hết hạn -> xóa dòng cũ và chạy lại controller", async () => {
  const key = "order-key-0008";
  assert.equal((await post("/orders", orderBody(), { key })).status, 201);
  keyRows()[0].expires_at = new Date(Date.now() - 1000).toISOString();

  const again = await post("/orders", orderBody(5), { key });
  assert.equal(again.status, 201);
  assert.equal(again.headers.get("idempotent-replayed"), null);
  assert.equal(calls.order, 2);
  assert.equal(keyRows().length, 1);
  assert.ok(Date.parse(keyRows()[0].expires_at) > Date.now() + 23 * 3600 * 1000, "dòng mới có TTL ~24h");
});

test("i) 2 owner khác nhau dùng cùng key không đụng nhau", async () => {
  const key = "shared-key-0009";
  const a = await post("/orders", orderBody(), { key, token: "tok-a" });
  const b = await post("/orders", orderBody(), { key, token: "tok-b" });
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.equal(b.headers.get("idempotent-replayed"), null);
  assert.notDeepEqual((await a.json()).data.order.id, (await b.json()).data.order.id);
  assert.equal(calls.order, 2);
  assert.deepEqual(keyRows().map((r) => r.owner_id).sort(), [CUST_A, CUST_B].sort());
});

test("j) áp dụng cho POST /orders/complaints và POST /partner/withdrawals (scope riêng theo route)", async () => {
  const key = "multi-route-key-01";
  const complaint = {
    order_id: "22222222-2222-4222-8222-222222222222",
    reason_code: "spoiled_expired",
    issue: "Bánh bị hỏng khi nhận hàng",
    image_urls: ["https://example.com/a.jpg"]
  };
  const c1 = await post("/orders/complaints", complaint, { key });
  const c2 = await post("/orders/complaints", complaint, { key });
  assert.equal(c1.status, 201);
  assert.equal(c2.status, 201);
  assert.equal(c2.headers.get("idempotent-replayed"), "true");
  assert.deepEqual(await c2.json(), await c1.json());
  assert.equal(calls.complaint, 1);

  const w1 = await post("/partner/withdrawals", { amount_cents: 60000 }, { key, token: "tok-p" });
  const w2 = await post("/partner/withdrawals", { amount_cents: 60000 }, { key, token: "tok-p" });
  assert.equal(w1.status, 201);
  assert.equal(w2.status, 201);
  assert.equal(w2.headers.get("idempotent-replayed"), "true");
  assert.deepEqual(await w2.json(), await w1.json());
  assert.equal(calls.withdrawal, 1);
  assert.equal((await post("/partner/withdrawals", { amount_cents: 70000 }, { key, token: "tok-p" })).status, 422);

  // Cùng owner + cùng key nhưng khác route (scope) thì không đụng nhau
  assert.equal((await post("/orders", orderBody(), { key })).status, 201);
  assert.equal(calls.order, 1);
  assert.deepEqual(keyRows().map((r) => r.scope).sort(), ["POST /orders", "POST /orders/complaints", "POST /partner/withdrawals"]);
});

test("k) CORS cho phép client đọc header Idempotent-Replayed; hash dùng JSON chuẩn hóa (khóa sắp xếp)", async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`, { headers: { Origin: "http://localhost" } });
  assert.match(res.headers.get("access-control-expose-headers") || "", /Idempotent-Replayed/i);
  assert.equal(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } }), '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}');
  assert.equal(hashRequestBody({ a: 1, b: 2 }), hashRequestBody({ b: 2, a: 1 }));
  assert.match(hashRequestBody({ a: 1 }), /^[0-9a-f]{64}$/);
});

test("R1) key đã completed + insert lỗi DB tạm thời -> vẫn phát lại, không tạo đơn lần 2", async () => {
  const key = "order-key-r1-0001";
  const first = await post("/orders", orderBody(), { key });
  assert.equal(first.status, 201);
  const firstBody = await first.json();

  db.failInsert.idempotency_keys = true;
  const second = await post("/orders", orderBody(), { key });
  assert.equal(second.status, 201);
  assert.equal(second.headers.get("idempotent-replayed"), "true");
  assert.deepEqual(await second.json(), firstBody);
  assert.equal(calls.order, 1);

  // Insert lỗi tạm + body khác -> vẫn 422 (đọc dòng cũ trước khi fail-open)
  assert.equal((await post("/orders", orderBody(7), { key })).status, 422);
  assert.equal(calls.order, 1);
});

test("R2) update completed thất bại -> giữ dòng processing, gửi lại nhận 409, không tạo đơn lần 2", async () => {
  const key = "order-key-r2-0001";
  const origFrom = db.from.bind(db);
  let failUpdate = true;
  let updateAttempts = 0;
  db.from = (name) => {
    const q = origFrom(name);
    if (name === "idempotency_keys" && failUpdate) {
      const origUpdate = q.update.bind(q);
      q.update = (...args) => {
        updateAttempts += 1;
        const qq = origUpdate(...args);
        qq.then = (resolve, reject) => Promise.resolve({ data: null, error: { code: "57014", message: "timeout" } }).then(resolve, reject);
        return qq;
      };
    }
    return q;
  };

  const first = await post("/orders", orderBody(), { key });
  assert.equal(first.status, 201, "client vẫn nhận kết quả 2xx thật");
  assert.ok(updateAttempts >= 2, "phải thử update lại trước khi bỏ cuộc");
  failUpdate = false;

  assert.equal(keyRows().length, 1, "response 2xx không bao giờ xóa dòng");
  assert.equal(keyRows()[0].status, "processing");

  const second = await post("/orders", orderBody(), { key });
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error.code, "IDEMPOTENCY_IN_PROGRESS");
  assert.equal(calls.order, 1);
});

test("stale) dòng processing cũ hơn 5 phút -> 409 IDEMPOTENCY_STALE, controller không chạy", async () => {
  const key = "order-key-stale-01";
  const { createOrderBodySchema } = require("../../../dist/schemas/orderSchemas");
  db.seed("idempotency_keys", [{
    id: crypto.randomUUID(),
    owner_id: CUST_A,
    scope: "POST /orders",
    idem_key: key,
    request_hash: hashRequestBody(createOrderBodySchema.parse(orderBody())),
    status: "processing",
    response_status: null,
    response_body: null,
    created_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    expires_at: new Date(Date.now() + 18 * 3600 * 1000).toISOString()
  }]);

  const res = await post("/orders", orderBody(), { key });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error.code, "IDEMPOTENCY_STALE");
  assert.match(body.error.message, /kiểm tra danh sách/);
  assert.equal(calls.order, 0);
  assert.equal(keyRows().length, 1);
});
