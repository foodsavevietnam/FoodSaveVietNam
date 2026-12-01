import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const { configureApiClient, MobileApiError } = require("../dist/test-build/services/apiClient.js");
const { resetMemorySecureStore, secureStorage, STORAGE_KEYS } = require("../dist/test-build/services/secureStorage.js");
const {
  checkoutWithMomo,
  createOrder,
  pollMomoPaymentStatus,
  refreshMomoPayment,
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
  listOrders,
  getOrder,
  previewCancelOrder,
  cancelOrder,
  submitOrderReview,
  parseMomoReturnUrl,
  clearPendingCheckoutIdempotencyKey
} = require("../dist/test-build/services/cartOrderClient.js");
const {
  saveOrderQrOffline,
  getOfflineOrderQr,
  listOfflineOrderQrs,
  pruneExpiredOfflineQrs,
  createBrightnessBooster,
  resetOfflineQrCacheMemory,
  OFFLINE_QR_MAX_AGE_MS
} = require("../dist/test-build/services/offlineQrCache.js");

function makeJsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function createMockKVStore() {
  const map = new Map();
  return {
    map,
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    }
  };
}

test("checkoutWithMomo attaches Idempotency-Key, reuses exact same key on retry after 4G timeout, and rotates after success or cart change", async () => {
  resetMemorySecureStore();
  await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "jwt-buyer-token");

  const capturedCalls = [];
  let attempt = 0;

  configureApiClient({
    baseUrl: "https://makeitorganized.netlify.app/api/v1",
    appVersion: "1.0.0",
    platform: "ios",
    fetchImpl: async (url, init) => {
      attempt += 1;
      const headers = init?.headers ?? {};
      const parsedBody = init?.body ? JSON.parse(init.body) : null;
      capturedCalls.push({
        url: String(url),
        method: init?.method,
        idempotencyKey: headers["Idempotency-Key"],
        body: parsedBody
      });

      // Attempt 1: simulate 4G AbortError timeout
      if (attempt === 1) {
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      // Attempt 2 & 3 & 4: succeed
      return makeJsonResponse(201, {
        success: true,
        data: {
          order: {
            id: `order-${attempt}`,
            order_number: `FS000${attempt}`,
            customer_id: "cust-1",
            store_id: "store-1",
            status: "awaiting_payment",
            payment_method: "momo",
            total_cents: 42000,
            created_at: "2026-11-27T10:00:00.000Z"
          },
          payment: {
            payUrl: "https://test-payment.momo.vn/pay/abc",
            deeplink: "momo://app?action=payWithApp&orderId=FS0002"
          }
        }
      });
    }
  });

  const cartPayload = {
    items: [
      { product_id: "11111111-1111-4111-8111-111111111111", quantity: 2 }
    ],
    voucher_code: "SAVE10"
  };

  // Attempt 1 fails with TIMEOUT (408) -> pending key MUST be preserved
  await assert.rejects(
    () => checkoutWithMomo(cartPayload),
    (err) => err instanceof MobileApiError && err.status === 408 && err.code === "TIMEOUT"
  );

  // Attempt 2 retries identical cart -> MUST reuse exact same Idempotency-Key
  const res2 = await checkoutWithMomo(cartPayload);
  assert.equal(res2.order.id, "order-2");
  assert.equal(res2.payment.pay_url, "https://test-payment.momo.vn/pay/abc");
  assert.equal(res2.payment.deeplink, "momo://app?action=payWithApp&orderId=FS0002");

  assert.equal(capturedCalls[0].method, "POST");
  assert.ok(capturedCalls[0].url.endsWith("/orders/payments/momo"));
  assert.equal(capturedCalls[0].body.payment_method, "momo");
  assert.ok(typeof capturedCalls[0].idempotencyKey === "string" && capturedCalls[0].idempotencyKey.length >= 8);
  assert.equal(
    capturedCalls[1].idempotencyKey,
    capturedCalls[0].idempotencyKey,
    "Retry after timeout for identical cart must reuse the EXACT same Idempotency-Key"
  );

  // Attempt 3: previous checkout succeeded -> key MUST be cleared and a NEW key generated
  await checkoutWithMomo(cartPayload);
  assert.notEqual(
    capturedCalls[2].idempotencyKey,
    capturedCalls[1].idempotencyKey,
    "After checkout succeeds, next checkout must generate a fresh Idempotency-Key"
  );

  // Simulate another timeout, then cart changes -> MUST generate a new key
  let failOnce = true;
  configureApiClient({
    fetchImpl: async (url, init) => {
      const headers = init?.headers ?? {};
      capturedCalls.push({
        url: String(url),
        method: init?.method,
        idempotencyKey: headers["Idempotency-Key"],
        body: init?.body ? JSON.parse(init.body) : null
      });
      if (failOnce) {
        failOnce = false;
        throw new Error("ECONNRESET");
      }
      return makeJsonResponse(201, {
        success: true,
        data: {
          order: {
            id: "order-cart-changed",
            order_number: "FS9999",
            customer_id: "cust-1",
            store_id: "store-1",
            status: "awaiting_payment",
            payment_method: "momo",
            total_cents: 60000,
            created_at: "2026-11-27T10:05:00.000Z"
          },
          payment: { pay_url: "https://momo.vn/pay/new" }
        }
      });
    }
  });

  await assert.rejects(() => checkoutWithMomo(cartPayload));
  await checkoutWithMomo({
    items: [{ product_id: "11111111-1111-4111-8111-111111111111", quantity: 3 }],
    voucher_code: "SAVE10"
  });

  assert.notEqual(
    capturedCalls[4].idempotencyKey,
    capturedCalls[3].idempotencyKey,
    "Changing cart quantity must generate a fresh Idempotency-Key"
  );
});

test("checkoutWithMomo clears pending key on terminal 4xx validation error and supports explicit key", async () => {
  resetMemorySecureStore();
  await clearPendingCheckoutIdempotencyKey();

  const keys = [];
  const capturedBodies = [];
  let callIndex = 0;

  configureApiClient({
    baseUrl: "https://makeitorganized.netlify.app/api/v1",
    fetchImpl: async (_url, init) => {
      callIndex += 1;
      keys.push(init?.headers?.["Idempotency-Key"]);
      if (init?.body) capturedBodies.push(JSON.parse(String(init.body)));
      if (callIndex === 1) {
        return makeJsonResponse(409, {
          success: false,
          error: { code: "RESOURCE_CONFLICT", message: "Voucher expired" }
        });
      }
      return makeJsonResponse(201, {
        success: true,
        data: {
          order: {
            id: "order-after-4xx",
            order_number: "FS8888",
            customer_id: "cust-1",
            store_id: "store-1",
            status: "awaiting_payment",
            payment_method: "momo",
            total_cents: 30000,
            created_at: "2026-11-27T10:10:00.000Z"
          },
          payment: { pay_url: "https://momo.vn/pay/ok" }
        }
      });
    }
  });

  const payload = { items: [{ product_id: "22222222-2222-4222-8222-222222222222", quantity: 1 }] };
  await assert.rejects(
    () => checkoutWithMomo(payload),
    (err) => err instanceof MobileApiError && err.status === 409
  );
  await checkoutWithMomo(payload);
  assert.notEqual(keys[0], keys[1], "Terminal 4xx error must clear pending Idempotency-Key");

  await createOrder({ ...payload, payment_method: "simulated" }, "manual-key:12345678");
  assert.equal(keys[2], "manual-key:12345678");
  assert.equal(
    capturedBodies[capturedBodies.length - 1].payment_method,
    "momo",
    "createOrder phải map 'simulated' -> 'momo' để khớp orderSchemas backend"
  );
});

test("parseMomoReturnUrl handles mio:// custom scheme, Universal Links, and MoMo extraData UUID fallback", () => {
  const custom = parseMomoReturnUrl("mio://payment/return?orderId=ord-123&resultCode=0");
  assert.deepEqual(custom, { orderId: "ord-123", resultCode: 0 });

  const universal = parseMomoReturnUrl(
    "https://makeitorganized.netlify.app/payment/return?orderId=ord-456&resultCode=1006&message=Cancelled"
  );
  assert.deepEqual(universal, { orderId: "ord-456", resultCode: 1006 });

  const snakeCase = parseMomoReturnUrl(
    "https://makeitorganized.netlify.app/payment/return?order_id=ord-789&result_code=0"
  );
  assert.deepEqual(snakeCase, { orderId: "ord-789", resultCode: 0 });

  const realUuid = "11111111-2222-4333-8444-555555555555";
  const extraData = Buffer.from(JSON.stringify({ order_id: realUuid, order_number: "FS-2026-001" })).toString("base64");
  const fromRealMomo = parseMomoReturnUrl(
    `https://makeitorganized.netlify.app/payment/return?orderId=FS-2026-001&extraData=${encodeURIComponent(extraData)}&resultCode=0`
  );
  assert.deepEqual(fromRealMomo, { orderId: realUuid, resultCode: 0 });

  const fromExtraOnly = parseMomoReturnUrl(
    `mio://payment/return?extraData=${encodeURIComponent(extraData)}&resultCode=0`
  );
  assert.deepEqual(fromExtraOnly, { orderId: realUuid, resultCode: 0 });

  assert.equal(parseMomoReturnUrl("https://evil.example.com/payment/return?orderId=ord-1&resultCode=0"), null);
  assert.equal(parseMomoReturnUrl("mio://orders/123"), null);
  assert.equal(parseMomoReturnUrl("not-a-valid-url"), null);
});

test("previewCancelOrder and cancelOrder send expected requests and normalize cancel preview payload", async () => {
  const requests = [];

  configureApiClient({
    baseUrl: "https://makeitorganized.netlify.app/api/v1",
    fetchImpl: async (url, init) => {
      const reqUrl = String(url);
      const body = init?.body ? JSON.parse(init.body) : undefined;
      requests.push({ url: reqUrl, method: init?.method, body });

      if (reqUrl.endsWith("/orders/ord-free/cancel-preview")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            can_cancel: true,
            paid: true,
            free: true,
            refund_cents: 45000,
            penalty_points: 0,
            cancel_free_until: "2026-11-27T11:30:00.000Z",
            message: "Còn trong thời gian hủy miễn phí: hoàn 100% tiền đơn."
          }
        });
      }

      if (reqUrl.endsWith("/orders/ord-late/cancel-preview")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            can_cancel: true,
            refund_percent: 0,
            refund_cents: 0,
            penalty_cents: 45000,
            penalty_points: 5,
            reason: "Quá hạn hủy miễn phí"
          }
        });
      }

      if (reqUrl.endsWith("/orders/ord-free/cancel")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            order: {
              id: "ord-free",
              order_number: "FS0100",
              customer_id: "cust-1",
              store_id: "store-1",
              status: "cancelled",
              payment_method: "momo",
              payment_status: "refunded",
              total_cents: 45000,
              created_at: "2026-11-27T10:00:00.000Z"
            },
            refunded: true,
            refund_cents: 45000
          }
        });
      }

      return makeJsonResponse(404, { success: false, error: { code: "NOT_FOUND", message: "Not found" } });
    }
  });

  const freePreview = await previewCancelOrder("ord-free");
  assert.equal(freePreview.can_cancel, true);
  assert.equal(freePreview.refund_percent, 100);
  assert.equal(freePreview.refund_cents, 45000);
  assert.equal(freePreview.penalty_cents, 0);
  assert.equal(freePreview.reason, "Còn trong thời gian hủy miễn phí: hoàn 100% tiền đơn.");

  const latePreview = await previewCancelOrder("ord-late");
  assert.equal(latePreview.can_cancel, true);
  assert.equal(latePreview.refund_percent, 0);
  assert.equal(latePreview.penalty_cents, 45000);
  assert.equal(latePreview.penalty_points, 5);

  const cancelled = await cancelOrder("ord-free", "Bận đột xuất");
  assert.equal(cancelled.order.status, "cancelled");
  assert.equal(cancelled.refunded, true);
  assert.equal(cancelled.refund_cents, 45000);

  assert.equal(requests[2].method, "POST");
  assert.deepEqual(requests[2].body, { reason: "Bận đột xuất" });
});

test("cart, MoMo polling/refresh, orders list/get, and review client endpoints work end-to-end", async () => {
  const calls = [];
  configureApiClient({
    baseUrl: "https://makeitorganized.netlify.app/api/v1",
    fetchImpl: async (url, init) => {
      const reqUrl = String(url);
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(init.body) : undefined;
      calls.push({ url: reqUrl, method, body });

      if (method === "GET" && reqUrl.endsWith("/cart")) {
        return makeJsonResponse(200, {
          success: true,
          data: [
            {
              id: "row-1",
              product_id: "prod-1",
              quantity: 2,
              products: {
                id: "prod-1",
                store_id: "store-1",
                name: "Bánh mì bơ tỏi",
                price_cents: 15000,
                original_price_cents: 30000,
                stock_quantity: 5,
                label: "yellow"
              }
            }
          ]
        });
      }
      if (method === "POST" && reqUrl.endsWith("/cart/items")) {
        return makeJsonResponse(201, { success: true, data: { id: "row-1", product_id: "prod-1", quantity: 2 } });
      }
      if (method === "PATCH" && reqUrl.endsWith("/cart/items/prod-1")) {
        return makeJsonResponse(200, { success: true, data: { id: "row-1", product_id: "prod-1", quantity: 3 } });
      }
      if (method === "DELETE" && reqUrl.endsWith("/cart/items/prod-1")) {
        return makeJsonResponse(200, { success: true, data: { deleted: true } });
      }
      if (method === "DELETE" && reqUrl.endsWith("/cart")) {
        return makeJsonResponse(200, { success: true, data: { deleted: true } });
      }
      if (method === "GET" && reqUrl.includes("/orders/ord-1/payments/momo/status")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            order: {
              id: "ord-1",
              order_number: "FS001",
              customer_id: "c1",
              store_id: "s1",
              status: "pending",
              payment_method: "momo",
              payment_status: "paid",
              total_cents: 32000,
              created_at: "2026-11-27T10:00:00.000Z"
            },
            payment: { resultCode: 0 }
          }
        });
      }
      if (method === "POST" && reqUrl.includes("/orders/ord-1/payments/momo/refresh")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            order: {
              id: "ord-1",
              order_number: "FS001",
              customer_id: "c1",
              store_id: "s1",
              status: "awaiting_payment",
              payment_method: "momo",
              total_cents: 32000,
              created_at: "2026-11-27T10:00:00.000Z"
            },
            payment: { payUrl: "https://momo.vn/pay/refreshed" }
          }
        });
      }
      if (method === "GET" && reqUrl.includes("/orders?page=1&limit=10&status=ready")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            items: [
              {
                id: "ord-1",
                order_number: "FS001",
                customer_id: "c1",
                store_id: "s1",
                status: "ready",
                payment_method: "momo",
                total_cents: 32000,
                created_at: "2026-11-27T10:00:00.000Z",
                stores: { id: "s1", name: "Tiệm Bánh Xanh", address: "123 Lê Lợi" }
              }
            ],
            pagination: { page: 1, limit: 10, total: 1, total_pages: 1 }
          }
        });
      }
      if (method === "GET" && reqUrl.endsWith("/orders/ord-1")) {
        return makeJsonResponse(200, {
          success: true,
          data: {
            id: "ord-1",
            order_number: "FS001",
            customer_id: "c1",
            store_id: "s1",
            status: "ready",
            payment_method: "momo",
            total_cents: 32000,
            qr_code: "QR-ABCDEF123456",
            created_at: "2026-11-27T10:00:00.000Z"
          }
        });
      }
      if (method === "POST" && reqUrl.endsWith("/orders/reviews")) {
        return makeJsonResponse(201, { success: true, data: { id: "rev-1", rating: 5 } });
      }
      return makeJsonResponse(404, { success: false, error: { code: "NOT_FOUND", message: "Unknown" } });
    }
  });

  const cart = await getCart();
  assert.equal(cart.items.length, 1);
  assert.equal(cart.subtotal_cents, 30000);
  assert.equal(cart.store_id, "store-1");

  await addCartItem("prod-1", 2);
  await updateCartItem("prod-1", 3);
  await removeCartItem("prod-1");
  await clearCart();

  const polled = await pollMomoPaymentStatus("ord-1");
  assert.equal(polled.order.payment_status, "paid");

  const refreshed = await refreshMomoPayment("ord-1");
  assert.equal(refreshed.payment.pay_url, "https://momo.vn/pay/refreshed");

  const listed = await listOrders({ page: 1, limit: 10, status: "ready" });
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].store.name, "Tiệm Bánh Xanh");

  const fetched = await getOrder("ord-1");
  assert.equal(fetched.qr_code, "QR-ABCDEF123456");

  const review = await submitOrderReview({ order_id: "ord-1", rating: 5, comment: "Rất ngon!" });
  assert.equal(review.rating, 5);
  assert.equal(calls.length, 10);
});

test("offlineQrCache saves, retrieves offline fallback, and prunes completed/cancelled or >48h entries", async () => {
  resetOfflineQrCacheMemory();
  const kv = createMockKVStore();
  const baseTime = Date.UTC(2026, 10, 27, 10, 0, 0);

  // Active order saved while online
  const savedActive = await saveOrderQrOffline(
    {
      id: "ord-active",
      order_number: "FS901234",
      customer_id: "cust-1",
      store_id: "store-1",
      status: "ready",
      payment_method: "momo",
      total_cents: 35000,
      pickup_code: "MIO901",
      qr_code: "QR-READY-901234",
      pickup_deadline: "2026-11-27T12:00:00.000Z",
      created_at: "2026-11-27T10:00:00.000Z",
      store: { id: "store-1", name: "Tiệm Bánh MIO", address: "45 Nguyễn Huệ, Q1" }
    },
    { nowMs: baseTime, store: kv }
  );

  assert.equal(savedActive.orderId, "ord-active");
  assert.equal(savedActive.pickup_code, "MIO901");
  assert.equal(savedActive.qr_code, "QR-READY-901234");
  assert.equal(savedActive.store_name, "Tiệm Bánh MIO");

  // Save an older active order (cached 50h ago)
  await saveOrderQrOffline(
    {
      id: "ord-stale",
      order_number: "FS111222",
      customer_id: "cust-1",
      store_id: "store-1",
      status: "confirmed",
      payment_method: "momo",
      total_cents: 25000,
      qr_code: "QR-STALE-111222",
      created_at: "2026-11-25T08:00:00.000Z",
      store: { id: "store-1", name: "Quán Cũ", address: "12 Hai Bà Trưng" }
    },
    { nowMs: baseTime - OFFLINE_QR_MAX_AGE_MS - 2 * 60 * 60 * 1000, store: kv }
  );

  // Inject a completed entry directly in storage to verify pruneExpiredOfflineQrs cleans terminal statuses
  const rawMap = JSON.parse(await kv.getItem(STORAGE_KEYS.OFFLINE_QR_CACHE));
  rawMap["ord-done"] = {
    orderId: "ord-done",
    order_number: "FS777888",
    status: "completed",
    pickup_code: "777888",
    qr_code: "QR-DONE",
    store_name: "Tiệm Đã Xong",
    store_address: "99 Lê Lai",
    pickup_deadline: null,
    cached_at: baseTime
  };
  await kv.setItem(STORAGE_KEYS.OFFLINE_QR_CACHE, JSON.stringify(rawMap));

  // Offline lookup works without any network
  const offlineRead = await getOfflineOrderQr("ord-active", kv);
  assert.equal(offlineRead?.qr_code, "QR-READY-901234");
  assert.equal(offlineRead?.store_address, "45 Nguyễn Huệ, Q1");

  const beforePrune = await listOfflineOrderQrs(kv);
  assert.equal(beforePrune.length, 3);

  // Prune removes stale (>48h) and completed entries, keeping only fresh active entry
  const pruned = await pruneExpiredOfflineQrs(baseTime + 1000, kv);
  assert.equal(pruned.removedCount, 2);
  assert.equal(pruned.remaining.length, 1);
  assert.equal(pruned.remaining[0].orderId, "ord-active");

  // Updating an order to cancelled via saveOrderQrOffline removes it immediately
  const afterCancel = await saveOrderQrOffline(
    {
      id: "ord-active",
      order_number: "FS901234",
      customer_id: "cust-1",
      store_id: "store-1",
      status: "cancelled",
      payment_method: "momo",
      total_cents: 35000,
      created_at: "2026-11-27T10:00:00.000Z"
    },
    { nowMs: baseTime + 2000, store: kv }
  );
  assert.equal(afterCancel, null);
  assert.equal(await getOfflineOrderQr("ord-active", kv), null);
});

test("createBrightnessBooster boosts screen brightness to 1.0 and guarantees restoring original brightness", async () => {
  let currentBrightness = 0.42;
  const setCalls = [];
  let getCalls = 0;

  const mockDriver = {
    async getBrightnessAsync() {
      getCalls += 1;
      return currentBrightness;
    },
    async setBrightnessAsync(value) {
      setCalls.push(value);
      currentBrightness = value;
    }
  };

  const booster = createBrightnessBooster(mockDriver);
  assert.equal(booster.isBoosted(), false);

  // First boost: reads 0.42 and sets 1.0
  const first = await booster.boost();
  assert.equal(first.boosted, true);
  assert.equal(first.originalBrightness, 0.42);
  assert.equal(currentBrightness, 1.0);
  assert.equal(booster.isBoosted(), true);

  // Duplicate boost while already active: must NOT overwrite original brightness with 1.0
  const second = await booster.boost();
  assert.equal(second.boosted, true);
  assert.equal(second.originalBrightness, 0.42);
  assert.equal(getCalls, 1);
  assert.deepEqual(setCalls, [1.0]);

  // Restore on unmount: guarantees returning brightness to 0.42
  const restored = await booster.restore();
  assert.equal(restored, true);
  assert.equal(currentBrightness, 0.42);
  assert.equal(booster.isBoosted(), false);
  assert.equal(booster.getOriginalBrightness(), null);

  // Repeated restore is a safe no-op
  const restoredAgain = await booster.restore();
  assert.equal(restoredAgain, false);
  assert.deepEqual(setCalls, [1.0, 0.42]);
});
