import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const { configureApiClient, MobileApiError } = require("../dist/test-build/services/apiClient.js");
const {
  STORAGE_KEYS,
  resetMemorySecureStore,
  secureStorage,
  setSecureStoreOverride
} = require("../dist/test-build/services/secureStorage.js");
const {
  MIN_WITHDRAWAL_CENTS,
  MAX_WITHDRAWAL_CENTS,
  PARTNER_WITHDRAW_IDEM_STORAGE_KEY,
  clearPendingPartnerWithdrawalIdempotencyKey,
  confirmDonationHandover,
  createPartnerProduct,
  createPartnerWithdrawal,
  deletePartnerProduct,
  getPartnerDashboard,
  getPartnerOrderCustomerEta,
  getPartnerWallet,
  listPartnerComplaints,
  listPartnerOrders,
  listPartnerProducts,
  listPartnerWithdrawals,
  parsePartnerHandoffQr,
  requestProductImageUploadUrl,
  respondToComplaint,
  updatePartnerOrderStatus,
  updatePartnerProduct
} = require("../dist/test-build/services/partnerClient.js");
const {
  requireBiometricAuth,
  setBiometricDriverOverride
} = require("../dist/test-build/services/biometricGate.js");
const { resolveDeepLinkRoute } = require("../dist/test-build/services/pushClient.js");

const SAMPLE_ORDER_ID = "11111111-2222-4333-8444-555555555555";
const SAMPLE_DONATION_ID = "22222222-3333-4444-8555-666666666666";
const SAMPLE_PRODUCT_ID = "33333333-4444-4555-8666-777777777777";
const SAMPLE_COMPLAINT_ID = "44444444-5555-4666-8777-888888888888";
const SAMPLE_STORE_ID = "55555555-6666-4777-8888-999999999999";

function makeJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function createMockFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const parsedBody =
      typeof init.body === "string" ? JSON.parse(init.body) : (init.body ?? undefined);
    const call = {
      url: String(url),
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: parsedBody
    };
    calls.push(call);
    const res = await responder(call);
    const status = res.status ?? 200;
    const envelope = res.envelope ?? { success: true, data: res.data ?? {} };
    return makeJsonResponse(envelope, status);
  };
  return { fetchImpl, calls };
}

describe("partnerClient — dashboard, counter orders, status transitions, customer ETA & donation handover", () => {
  beforeEach(async () => {
    setSecureStoreOverride(null);
    setBiometricDriverOverride(undefined);
    resetMemorySecureStore();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
  });

  it("loads dashboard, lists orders, transitions confirmed -> ready -> completed, reads customer ETA & confirms donation handover", async () => {
    const mock = createMockFetch((call) => {
      if (call.method === "GET" && call.url.endsWith("/partner/dashboard")) {
        return {
          data: {
            stores: [{ id: SAMPLE_STORE_ID, name: "Tiệm Bánh MIO Quận 1", is_open: true, status: "active" }],
            metrics: {
              store_count: 1,
              active_order_count: 3,
              completed_order_count: 14,
              total_revenue_cents: 680000,
              active_product_count: 8,
              open_complaint_count: 2
            }
          }
        };
      }
      if (
        call.method === "GET" &&
        call.url.endsWith(`/partner/orders/${SAMPLE_ORDER_ID}/customer-eta`)
      ) {
        return {
          data: {
            distance_km: 1.35,
            eta_minutes: 6,
            updated_at: "2026-11-27T11:05:00.000Z"
          }
        };
      }
      if (call.method === "GET" && /\/api\/v1\/orders(\?|$)/.test(call.url)) {
        return {
          data: {
            items: [
              {
                id: SAMPLE_ORDER_ID,
                order_number: "FS-2026-101",
                customer_id: "cust-1",
                store_id: SAMPLE_STORE_ID,
                status: "pending",
                payment_method: "momo",
                payment_status: "paid",
                total_cents: 45000,
                pickup_code: "AB12CD",
                created_at: "2026-11-27T11:00:00.000Z",
                stores: { id: SAMPLE_STORE_ID, name: "Tiệm Bánh MIO Quận 1", address: "12 Lê Lợi" },
                order_items: [
                  {
                    id: "oi-1",
                    product_id: SAMPLE_PRODUCT_ID,
                    product_name: "Combo Bánh Mì Bơ Tỏi",
                    unit_price_cents: 22500,
                    quantity: 2
                  }
                ]
              }
            ],
            pagination: { page: 1, limit: 20, total: 1, total_pages: 1 }
          }
        };
      }
      if (call.method === "PATCH" && call.url.endsWith(`/orders/${SAMPLE_ORDER_ID}/status`)) {
        return {
          data: {
            id: SAMPLE_ORDER_ID,
            order_number: "FS-2026-101",
            customer_id: "cust-1",
            store_id: SAMPLE_STORE_ID,
            status: call.body.status,
            payment_method: "momo",
            payment_status: "paid",
            total_cents: 45000,
            created_at: "2026-11-27T11:00:00.000Z"
          }
        };
      }
      if (
        call.method === "PATCH" &&
        call.url.endsWith(`/donations/${SAMPLE_DONATION_ID}/handover`)
      ) {
        return {
          data: {
            id: SAMPLE_DONATION_ID,
            donation_code: "D-2026-09",
            status: "completed"
          }
        };
      }
      throw new Error(`Unexpected call: ${call.method} ${call.url}`);
    });

    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.0.0",
      platform: "android",
      fetchImpl: mock.fetchImpl
    });

    const dash = await getPartnerDashboard();
    assert.equal(dash.store?.id, SAMPLE_STORE_ID);
    assert.equal(dash.store?.name, "Tiệm Bánh MIO Quận 1");
    assert.equal(dash.orders_pending, 3);
    assert.equal(dash.orders_completed_today, 14);
    assert.equal(dash.revenue_today_cents, 680000);
    assert.equal(dash.open_complaints, 2);
    assert.equal(dash.active_products, 8);

    const orders = await listPartnerOrders("pending");
    assert.equal(orders.length, 1);
    assert.match(mock.calls[1].url, /\/orders\?status=pending$/);
    assert.equal(orders[0].store?.name, "Tiệm Bánh MIO Quận 1");
    assert.equal(orders[0].items?.[0]?.product_name, "Combo Bánh Mì Bơ Tỏi");

    const confirmed = await updatePartnerOrderStatus(SAMPLE_ORDER_ID, "confirmed");
    assert.equal(confirmed.status, "confirmed");
    assert.deepEqual(mock.calls[2].body, { status: "confirmed" });

    const ready = await updatePartnerOrderStatus(SAMPLE_ORDER_ID, "ready");
    assert.equal(ready.status, "ready");
    assert.deepEqual(mock.calls[3].body, { status: "ready" });

    const completed = await updatePartnerOrderStatus(SAMPLE_ORDER_ID, "completed");
    assert.equal(completed.status, "completed");
    assert.deepEqual(mock.calls[4].body, { status: "completed" });

    // Rejects non-partner transition status (e.g. "pending")
    await assert.rejects(
      () => updatePartnerOrderStatus(SAMPLE_ORDER_ID, "pending"),
      (err) => err instanceof MobileApiError && err.code === "INVALID_ORDER_STATUS"
    );

    const eta = await getPartnerOrderCustomerEta(SAMPLE_ORDER_ID);
    assert.deepEqual(eta, {
      available: true,
      distance_km: 1.35,
      eta_minutes: 6,
      updated_at: "2026-11-27T11:05:00.000Z"
    });

    const handover = await confirmDonationHandover(SAMPLE_DONATION_ID, "  mk89pq ");
    assert.equal(handover.status, "completed");
    const handoverCall = mock.calls[6];
    assert.equal(handoverCall.method, "PATCH");
    assert.ok(handoverCall.url.endsWith(`/donations/${SAMPLE_DONATION_ID}/handover`));
    assert.equal(handoverCall.body.code, "MK89PQ");
    assert.deepEqual(handoverCall.body, { code: "MK89PQ" });
  });
});

describe("parsePartnerHandoffQr — volunteer donation QR, buyer order QR/URL, raw 6-char code & invalid inputs", () => {
  it("parses volunteer donation handover JSON QR cleanly", () => {
    const full = parsePartnerHandoffQr(
      JSON.stringify({
        donation_id: SAMPLE_DONATION_ID,
        donation_code: "D-2026-77",
        pickup_code: "  tnv98k "
      })
    );
    assert.deepEqual(full, {
      kind: "donation",
      donationId: SAMPLE_DONATION_ID,
      donationCode: "D-2026-77",
      pickupCode: "TNV98K"
    });

    const withoutCodeLabel = parsePartnerHandoffQr(
      JSON.stringify({
        donation_id: SAMPLE_DONATION_ID,
        pickup_code: "XY45ZT"
      })
    );
    assert.deepEqual(withoutCodeLabel, {
      kind: "donation",
      donationId: SAMPLE_DONATION_ID,
      pickupCode: "XY45ZT"
    });
  });

  it("parses buyer order JSON QR, MIO order URLs, and raw 6-char pickup codes", () => {
    const orderJson = parsePartnerHandoffQr(
      JSON.stringify({
        order_id: SAMPLE_ORDER_ID,
        order_number: "FS-2026-500",
        pickup_code: "ab12cd"
      })
    );
    assert.deepEqual(orderJson, {
      kind: "order",
      orderId: SAMPLE_ORDER_ID,
      orderNumber: "FS-2026-500",
      pickupCode: "AB12CD"
    });

    assert.deepEqual(parsePartnerHandoffQr(`/orders/${SAMPLE_ORDER_ID}`), {
      kind: "order",
      orderId: SAMPLE_ORDER_ID
    });

    assert.deepEqual(
      parsePartnerHandoffQr(`https://makeitorganized.netlify.app/orders/${SAMPLE_ORDER_ID}`),
      {
        kind: "order",
        orderId: SAMPLE_ORDER_ID
      }
    );

    assert.deepEqual(parsePartnerHandoffQr(`mio://orders/${SAMPLE_ORDER_ID}`), {
      kind: "order",
      orderId: SAMPLE_ORDER_ID
    });

    assert.deepEqual(parsePartnerHandoffQr("  ab12cd \n"), {
      kind: "order",
      pickupCode: "AB12CD"
    });
  });

  it("rejects empty, malformed, untrusted, or garbage QR strings with null", () => {
    const invalidInputs = [
      "",
      "   ",
      null,
      undefined,
      "{not-json",
      "{}",
      "[]",
      JSON.stringify({ foo: "bar" }),
      JSON.stringify({ donation_id: SAMPLE_DONATION_ID }), // missing required pickup_code
      `https://evil.example.com/orders/${SAMPLE_ORDER_ID}`,
      `http://makeitorganized.netlify.app/orders/${SAMPLE_ORDER_ID}`,
      "/orders/not-a-uuid",
      "12345",
      "1234567",
      "AB12!@",
      "random garbage text with spaces"
    ];

    for (const bad of invalidInputs) {
      assert.equal(parsePartnerHandoffQr(bad), null, `Expected null for input: ${String(bad)}`);
    }
  });
});

describe("partnerClient — counter product ops (list normalization, upload-url, strict create/update/delete)", () => {
  beforeEach(async () => {
    resetMemorySecureStore();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
  });

  it("normalizes /partner/products, requests upload-url, validates expires_at & strict schema on create/update, and deletes", async () => {
    const mock = createMockFetch((call) => {
      if (call.method === "GET" && call.url.endsWith("/partner/products")) {
        return {
          data: {
            store: { id: SAMPLE_STORE_ID, name: "Bếp Xanh Q3", address: "88 Võ Văn Tần" },
            products: [
              {
                id: SAMPLE_PRODUCT_ID,
                store_id: SAMPLE_STORE_ID,
                name: "Cơm Gà Nướng Mật Ong",
                category: "Cơm hộp",
                original_price_cents: 60000,
                price_cents: 30000,
                stock_quantity: 9,
                label: "yellow",
                expires_at: "2027-01-01T12:00:00.000Z"
              }
            ]
          }
        };
      }
      if (call.method === "POST" && call.url.endsWith("/partner/product-images/upload-url")) {
        return {
          data: {
            path: `products/${SAMPLE_STORE_ID}/meal.webp`,
            token: "up-tok",
            signed_url: "https://storage.mio.test/signed/meal.webp",
            public_url: `https://storage.mio.test/public/products/${SAMPLE_STORE_ID}/meal.webp`
          }
        };
      }
      if (call.method === "POST" && call.url.endsWith("/catalog/products")) {
        return {
          status: 201,
          data: {
            id: SAMPLE_PRODUCT_ID,
            store_id: SAMPLE_STORE_ID,
            name: call.body.name,
            category: call.body.category,
            original_price_cents: call.body.original_price_cents,
            price_cents: Math.round(call.body.original_price_cents * 0.5),
            stock_quantity: call.body.stock_quantity,
            label: "green",
            expires_at: call.body.expires_at
          }
        };
      }
      if (call.method === "PATCH" && call.url.endsWith(`/catalog/products/${SAMPLE_PRODUCT_ID}`)) {
        return {
          data: {
            id: SAMPLE_PRODUCT_ID,
            store_id: SAMPLE_STORE_ID,
            name: "Cơm Gà Nướng Mật Ong",
            category: "Cơm hộp",
            original_price_cents: 60000,
            price_cents: 30000,
            stock_quantity: call.body.stock_quantity ?? 4,
            label: "yellow"
          }
        };
      }
      if (call.method === "DELETE" && call.url.endsWith(`/catalog/products/${SAMPLE_PRODUCT_ID}`)) {
        return { data: { deleted: true } };
      }
      throw new Error(`Unexpected call: ${call.method} ${call.url}`);
    });

    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      fetchImpl: mock.fetchImpl
    });

    const products = await listPartnerProducts();
    assert.equal(products.length, 1);
    assert.equal(products[0].sale_price_cents, 30000);
    assert.equal(products[0].original_price_cents, 60000);
    assert.equal(products[0].quantity_available, 9);
    assert.equal(products[0].discount_percent, 50);
    assert.equal(products[0].store?.name, "Bếp Xanh Q3");

    const upload = await requestProductImageUploadUrl("image/webp");
    assert.equal(upload.token, "up-tok");
    assert.deepEqual(mock.calls[1].body, { content_type: "image/webp" });

    // Rejects past expires_at before network call
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await assert.rejects(
      () =>
        createPartnerProduct({
          name: "Bánh Mì Quá Hạn",
          category: "Bánh",
          original_price_cents: 25000,
          expires_at: pastIso,
          stock_quantity: 3
        }),
      (err) => err instanceof MobileApiError && err.code === "INVALID_EXPIRES_AT"
    );

    // Rejects original_price_cents < 1
    const futureIso = new Date(Date.now() + 4 * 3600_000).toISOString();
    await assert.rejects(
      () =>
        createPartnerProduct({
          name: "Bánh Mì 0đ",
          category: "Bánh",
          original_price_cents: 0,
          expires_at: futureIso,
          stock_quantity: 3
        }),
      (err) => err instanceof MobileApiError && err.code === "INVALID_ORIGINAL_PRICE"
    );

    // Strips any accidental extra runtime field so backend .strict() never fails
    const created = await createPartnerProduct({
      name: "  Salad Cá Ngừ Tươi  ",
      category: "Salad",
      food_group: "fresh",
      original_price_cents: 50000,
      expires_at: futureIso,
      stock_quantity: 6,
      image_url: upload.public_url,
      unknown_extra_field: "must-not-be-sent"
    });
    assert.equal(created.sale_price_cents, 25000);
    assert.equal(created.quantity_available, 6);
    assert.equal("unknown_extra_field" in mock.calls[2].body, false);
    assert.equal(mock.calls[2].body.name, "Salad Cá Ngừ Tươi");
    assert.equal(mock.calls[2].body.food_group, "fresh");

    const updated = await updatePartnerProduct(SAMPLE_PRODUCT_ID, {
      stock_quantity: 2,
      is_active: true,
      extra_bad: 123
    });
    assert.equal(updated.quantity_available, 2);
    assert.deepEqual(mock.calls[3].body, { stock_quantity: 2, is_active: true });

    const deleted = await deletePartnerProduct(SAMPLE_PRODUCT_ID);
    assert.deepEqual(deleted, { deleted: true });
  });
});

describe("partnerClient — complaint list & respondToComplaint (accept / dispute)", () => {
  beforeEach(async () => {
    resetMemorySecureStore();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
  });

  it("lists complaints by status and posts accept / dispute responses cleanly", async () => {
    const mock = createMockFetch((call) => {
      if (call.method === "GET" && call.url.includes("/orders/complaints/list")) {
        return {
          data: [
            {
              id: SAMPLE_COMPLAINT_ID,
              order_id: SAMPLE_ORDER_ID,
              reason_code: "missing_items",
              issue: "Thiếu 1 hộp sữa chua trong túi nhận hàng",
              status: "open",
              image_urls: ["https://storage.mio.test/complaints/img1.jpg"],
              created_at: "2026-11-27T11:30:00.000Z"
            }
          ]
        };
      }
      if (
        call.method === "POST" &&
        call.url.endsWith(`/orders/complaints/${SAMPLE_COMPLAINT_ID}/respond`)
      ) {
        return {
          data: {
            id: SAMPLE_COMPLAINT_ID,
            order_id: SAMPLE_ORDER_ID,
            reason_code: "missing_items",
            issue: "Thiếu 1 hộp sữa chua trong túi nhận hàng",
            status: call.body.action === "accept" ? "resolved" : "in_review",
            image_urls: ["https://storage.mio.test/complaints/img1.jpg"],
            resolution:
              call.body.action === "accept" ? "Cửa hàng đồng ý hoàn tiền 100%" : null,
            created_at: "2026-11-27T11:30:00.000Z"
          }
        };
      }
      throw new Error(`Unexpected call: ${call.method} ${call.url}`);
    });

    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      fetchImpl: mock.fetchImpl
    });

    const list = await listPartnerComplaints("open");
    assert.equal(list.length, 1);
    assert.match(mock.calls[0].url, /\/orders\/complaints\/list\?status=open$/);

    const accepted = await respondToComplaint(SAMPLE_COMPLAINT_ID, {
      action: "accept",
      note: "Cửa hàng xin lỗi và hoàn tiền ngay"
    });
    assert.equal(accepted.status, "resolved");
    assert.deepEqual(mock.calls[1].body, {
      action: "accept",
      note: "Cửa hàng xin lỗi và hoàn tiền ngay"
    });

    const disputed = await respondToComplaint(SAMPLE_COMPLAINT_ID, {
      action: "dispute",
      note: "Camera quầy ghi nhận đã giao đủ 2 hộp",
      image_urls: ["https://storage.mio.test/complaints/counter-cam.jpg"]
    });
    assert.equal(disputed.status, "in_review");
    assert.deepEqual(mock.calls[2].body, {
      action: "dispute",
      note: "Camera quầy ghi nhận đã giao đủ 2 hộp",
      image_urls: ["https://storage.mio.test/complaints/counter-cam.jpg"]
    });

    await assert.rejects(
      () => respondToComplaint(SAMPLE_COMPLAINT_ID, { action: "invalid" }),
      (err) => err instanceof MobileApiError && err.code === "INVALID_COMPLAINT_ACTION"
    );
  });
});

describe("partnerClient — wallet & idempotent withdrawal (50,000đ min, timeout retry reuse, rotation)", () => {
  beforeEach(async () => {
    resetMemorySecureStore();
    await clearPendingPartnerWithdrawalIdempotencyKey();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
  });

  it("normalizes wallet + withdrawals and enforces 50,000đ minimum + persistent Idempotency-Key lifecycle", async () => {
    assert.equal(MIN_WITHDRAWAL_CENTS, 50_000);
    assert.equal(MAX_WITHDRAWAL_CENTS, 1_000_000_000);

    // Rejects < 50,000đ, non-integer, and > 1,000,000,000đ before network call
    await assert.rejects(
      () => createPartnerWithdrawal(49_999),
      (err) => err instanceof MobileApiError && err.code === "WITHDRAWAL_BELOW_MINIMUM"
    );
    await assert.rejects(
      () => createPartnerWithdrawal(50_000.5),
      (err) => err instanceof MobileApiError && err.code === "INVALID_WITHDRAWAL_AMOUNT"
    );
    await assert.rejects(
      () => createPartnerWithdrawal(1_000_000_001),
      (err) => err instanceof MobileApiError && err.code === "WITHDRAWAL_ABOVE_MAXIMUM"
    );

    const withdrawCalls = [];
    let attempt = 0;

    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      fetchImpl: async (url, init = {}) => {
        const reqUrl = String(url);
        const method = init.method ?? "GET";

        if (method === "GET" && reqUrl.endsWith("/partner/wallet")) {
          return makeJsonResponse({
            success: true,
            data: {
              store_id: SAMPLE_STORE_ID,
              balance: 500_000,
              pending_withdrawals: 100_000,
              available: 400_000,
              entries: [
                {
                  id: "led-1",
                  type: "release",
                  amount: 120_000,
                  order_number: "FS-2026-101",
                  created_at: "2026-11-27T10:00:00.000Z"
                }
              ],
              withdrawals: [
                {
                  id: "wd-0",
                  store_id: SAMPLE_STORE_ID,
                  amount_cents: 100_000,
                  status: "requested",
                  requested_at: "2026-11-27T09:00:00.000Z"
                }
              ],
              payout_account: {
                id: "pa-1",
                bank_name: "Vietcombank",
                account_holder_name: "NGUYEN VAN A",
                account_last4: "6789",
                status: "verified"
              }
            }
          });
        }

        if (method === "GET" && reqUrl.endsWith("/partner/withdrawals")) {
          return makeJsonResponse({
            success: true,
            data: [
              {
                id: "wd-0",
                store_id: SAMPLE_STORE_ID,
                amount_cents: 100_000,
                status: "requested",
                requested_at: "2026-11-27T09:00:00.000Z"
              }
            ]
          });
        }

        if (method === "POST" && reqUrl.endsWith("/partner/withdrawals")) {
          attempt += 1;
          const headers = init.headers ?? {};
          const body = JSON.parse(String(init.body));
          withdrawCalls.push({
            attempt,
            idempotencyKey: headers["Idempotency-Key"],
            body
          });

          // Attempt 1: 4G timeout -> pending key MUST stay in secureStorage
          if (attempt === 1) {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            throw abortErr;
          }

          // Attempt 4: terminal 409 error -> pending key MUST be cleared
          if (attempt === 4) {
            return makeJsonResponse(
              {
                success: false,
                error: {
                  code: "INSUFFICIENT_BALANCE",
                  message: "Số tiền rút vượt quá số dư khả dụng"
                }
              },
              409
            );
          }

          return makeJsonResponse(
            {
              success: true,
              data: {
                id: `wd-${attempt}`,
                store_id: SAMPLE_STORE_ID,
                amount_cents: body.amount_cents,
                status: "requested",
                created_at: "2026-11-27T12:00:00.000Z"
              }
            },
            201
          );
        }

        throw new Error(`Unexpected request: ${method} ${reqUrl}`);
      }
    });

    const wallet = await getPartnerWallet();
    assert.equal(wallet.store_id, SAMPLE_STORE_ID);
    assert.equal(wallet.balance_cents, 400_000);
    assert.equal(wallet.pending_cents, 100_000);
    assert.equal(wallet.entries[0].entry_type, "release");
    assert.equal(wallet.entries[0].amount_cents, 120_000);
    assert.equal(wallet.payout_account?.masked_account_number, "••••6789");

    const history = await listPartnerWithdrawals();
    assert.equal(history.length, 1);
    assert.equal(history[0].amount_cents, 100_000);

    // Attempt 1: timeout on 150,000đ -> key persisted in secureStorage
    await assert.rejects(
      () => createPartnerWithdrawal(150_000),
      (err) => err instanceof MobileApiError && err.status === 408 && err.code === "TIMEOUT"
    );
    const persistedRaw = await secureStorage.getItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY);
    assert.ok(persistedRaw, "Pending withdrawal Idempotency-Key must be saved in secureStorage");

    // Attempt 2: retry same 150,000đ -> MUST reuse exact same Idempotency-Key and clear on 201
    const created = await createPartnerWithdrawal(150_000);
    assert.equal(created.id, "wd-2");
    assert.equal(created.amount_cents, 150_000);
    assert.equal(
      withdrawCalls[1].idempotencyKey,
      withdrawCalls[0].idempotencyKey,
      "Retrying identical withdrawal amount after timeout must reuse exact Idempotency-Key"
    );
    assert.equal(await secureStorage.getItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY), null);

    // Attempt 3: next 150,000đ after success -> MUST rotate to a fresh Idempotency-Key
    await createPartnerWithdrawal(150_000);
    assert.notEqual(
      withdrawCalls[2].idempotencyKey,
      withdrawCalls[1].idempotencyKey,
      "After successful withdrawal, next withdrawal must generate a new Idempotency-Key"
    );

    // Attempt 4 (409 terminal 4xx) -> Attempt 5 (same amount) MUST rotate key
    await assert.rejects(
      () => createPartnerWithdrawal(200_000),
      (err) => err instanceof MobileApiError && err.status === 409
    );
    assert.equal(await secureStorage.getItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY), null);

    await createPartnerWithdrawal(200_000);
    assert.notEqual(
      withdrawCalls[4].idempotencyKey,
      withdrawCalls[3].idempotencyKey,
      "Terminal 4xx error must clear pending key and rotate on next request"
    );
  });
});

describe("requireBiometricAuth — pass, cancel fail-closed, unavailable hardware/enrollment fail-closed", () => {
  it("returns { authenticated: true } only when biometric authentication succeeds", async () => {
    const authCalls = [];
    const driver = {
      hasHardwareAsync: async () => true,
      isEnrolledAsync: async () => true,
      authenticateAsync: async (opts) => {
        authCalls.push(opts);
        return { success: true };
      }
    };

    const res = await requireBiometricAuth({
      promptMessage: "Xác thực vân tay để rút 200.000đ",
      fallbackLabel: "Dùng mã PIN",
      driver
    });

    assert.deepEqual(res, { authenticated: true });
    assert.equal(authCalls.length, 1);
    assert.deepEqual(authCalls[0], {
      promptMessage: "Xác thực vân tay để rút 200.000đ",
      cancelLabel: "Hủy",
      disableDeviceFallback: false,
      fallbackLabel: "Dùng mã PIN"
    });
  });

  it("fails closed when user cancels or authentication returns success=false", async () => {
    const cancelledRes = await requireBiometricAuth({
      promptMessage: "Xác thực để rút tiền",
      driver: {
        hasHardwareAsync: async () => true,
        isEnrolledAsync: async () => true,
        authenticateAsync: async () => ({ success: false, error: "user_cancel" })
      }
    });
    assert.equal(cancelledRes.authenticated, false);
    assert.equal(cancelledRes.reason, "user_cancel");
    assert.ok(cancelledRes.message.length > 0);
  });

  it("fails closed when hardware or biometric enrollment is unavailable (or driver missing)", async () => {
    let authCalled = false;
    const noHardware = await requireBiometricAuth({
      promptMessage: "Xác thực để rút tiền",
      driver: {
        hasHardwareAsync: async () => false,
        isEnrolledAsync: async () => true,
        authenticateAsync: async () => {
          authCalled = true;
          return { success: true };
        }
      }
    });
    assert.equal(noHardware.authenticated, false);
    assert.equal(noHardware.reason, "unavailable");
    assert.equal(authCalled, false);

    const notEnrolled = await requireBiometricAuth({
      promptMessage: "Xác thực để rút tiền",
      driver: {
        hasHardwareAsync: async () => true,
        isEnrolledAsync: async () => false,
        authenticateAsync: async () => {
          authCalled = true;
          return { success: true };
        }
      }
    });
    assert.equal(notEnrolled.authenticated, false);
    assert.equal(notEnrolled.reason, "unavailable");
    assert.equal(authCalled, false);

    const missingDriver = await requireBiometricAuth({
      promptMessage: "Xác thực để rút tiền",
      driver: null
    });
    assert.equal(missingDriver.authenticated, false);
    assert.equal(missingDriver.reason, "unavailable");
  });
});

describe("resolveDeepLinkRoute — partner push deep links (/FOODSAVE_PARTNER.html) & buyer regression check", () => {
  it("maps /FOODSAVE_PARTNER.html#order, #chat, #complaint, and root cleanly without breaking buyer routes", () => {
    assert.equal(
      resolveDeepLinkRoute(`/FOODSAVE_PARTNER.html#order=${SAMPLE_ORDER_ID}`),
      `/(partner)?orderId=${SAMPLE_ORDER_ID}`
    );
    assert.equal(
      resolveDeepLinkRoute(
        `https://makeitorganized.netlify.app/FOODSAVE_PARTNER.html#order=${SAMPLE_ORDER_ID}`
      ),
      `/(partner)?orderId=${SAMPLE_ORDER_ID}`
    );
    assert.equal(
      resolveDeepLinkRoute(`/FOODSAVE_PARTNER.html#chat=${SAMPLE_ORDER_ID}`),
      `/order/${SAMPLE_ORDER_ID}/chat`
    );
    assert.equal(
      resolveDeepLinkRoute(`/FOODSAVE_PARTNER.html#complaint=${SAMPLE_COMPLAINT_ID}`),
      "/(partner)/complaints"
    );
    assert.equal(resolveDeepLinkRoute("/FOODSAVE_PARTNER.html"), "/(partner)");
    assert.equal(
      resolveDeepLinkRoute("https://makeitorganized.netlify.app/FOODSAVE_PARTNER.html"),
      "/(partner)"
    );

    // Rejects invalid partner fragments and untrusted hosts
    assert.equal(resolveDeepLinkRoute("/FOODSAVE_PARTNER.html#order=not-a-uuid"), null);
    assert.equal(resolveDeepLinkRoute("/FOODSAVE_PARTNER.html#complaint=bad"), null);
    assert.equal(resolveDeepLinkRoute("/FOODSAVE_PARTNER.html#unknown=123"), null);
    assert.equal(
      resolveDeepLinkRoute(`https://evil.example.com/FOODSAVE_PARTNER.html#order=${SAMPLE_ORDER_ID}`),
      null
    );

    // Existing buyer routes remain 100% intact
    assert.equal(
      resolveDeepLinkRoute(`/FOODSAVE_APP.html#order=${SAMPLE_ORDER_ID}`),
      `/order/${SAMPLE_ORDER_ID}`
    );
    assert.equal(
      resolveDeepLinkRoute(`/FOODSAVE_APP.html#complaint=${SAMPLE_COMPLAINT_ID}`),
      `/order/${SAMPLE_COMPLAINT_ID}/complaint`
    );
  });
});

describe("APP-6 cross-review regressions — QR-<32hex>, food_group/metadata preservation & logout cleanup", () => {
  it("parses real backend QR-<32 hex> order QRs and derives consistent 6-char pickup_code", async () => {
    const rawQr = "QR-0123456789abcdef0123456789abcdef";
    const parsed = parsePartnerHandoffQr(rawQr);
    assert.deepEqual(parsed, { kind: "order", qrCode: rawQr });

    resetMemorySecureStore();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
    const mock = createMockFetch((call) => {
      if (call.method === "GET" && call.url.includes("/orders")) {
        return {
          data: {
            items: [
              {
                id: SAMPLE_ORDER_ID,
                order_number: "FS-2026-999",
                customer_id: "cust-1",
                store_id: SAMPLE_STORE_ID,
                status: "ready",
                payment_method: "momo",
                total_cents: 45000,
                qr_code: rawQr,
                created_at: "2026-11-27T11:00:00.000Z"
              }
            ]
          }
        };
      }
      if (call.method === "GET" && call.url.endsWith("/partner/products")) {
        return {
          data: [
            {
              id: SAMPLE_PRODUCT_ID,
              store_id: SAMPLE_STORE_ID,
              name: "Sữa tươi ít đường",
              category: "Đồ uống",
              food_group: "packaged",
              price_cents: 18000,
              original_price_cents: 36000,
              stock_quantity: 10,
              label: "yellow",
              image_url: "https://storage.mio.test/milk.jpg",
              image_urls: ["https://storage.mio.test/milk.jpg"],
              metadata: { barcode: "8934673123456", origin: "VN" },
              is_active: false
            }
          ]
        };
      }
      throw new Error(`Unexpected call: ${call.method} ${call.url}`);
    });
    configureApiClient({ baseUrl: "https://api.mio.test/api/v1", fetchImpl: mock.fetchImpl });

    const orders = await listPartnerOrders("ready");
    assert.equal(orders[0].qr_code, rawQr);
    assert.equal(orders[0].pickup_code?.length, 6, "Must derive 6-char pickup_code when backend omits column");

    const products = await listPartnerProducts();
    assert.equal(products[0].food_group, "packaged");
    assert.deepEqual(products[0].metadata, { barcode: "8934673123456", origin: "VN" });
    assert.deepEqual(products[0].image_urls, ["https://storage.mio.test/milk.jpg"]);
    assert.equal(products[0].is_active, false);
  });

  it("unregisters partner push token and wipes shared counter keys on logout()", async () => {
    const { logout } = require("../dist/test-build/services/authClient.js");
    resetMemorySecureStore();
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "partner-jwt-token");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "partner-refresh-token");
    await secureStorage.setItem("mio_partner_push_device_token_v1", "fcm-partner-shared-tablet-token-9999");
    await secureStorage.setItem("mio_partner_withdraw_idem_v1", JSON.stringify({ amountCents: 100000, key: "wd:12345678" }));

    const mock = createMockFetch((call) => {
      if (call.method === "DELETE" && call.url.endsWith("/push/devices")) {
        return { data: { unregistered: true } };
      }
      if (call.method === "POST" && call.url.endsWith("/auth/logout")) {
        return { data: { revoked: true } };
      }
      throw new Error(`Unexpected call: ${call.method} ${call.url}`);
    });
    configureApiClient({ baseUrl: "https://api.mio.test/api/v1", fetchImpl: mock.fetchImpl });

    await logout();
    assert.equal(
      mock.calls.some(
        (c) => c.method === "DELETE" && c.url.endsWith("/push/devices") && c.body?.token === "fcm-partner-shared-tablet-token-9999"
      ),
      true,
      "logout() must unregister stored partner push token before revoking auth"
    );
    assert.equal(await secureStorage.getItem("mio_partner_push_device_token_v1"), null);
    assert.equal(await secureStorage.getItem("mio_partner_withdraw_idem_v1"), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), null);
  });
});
