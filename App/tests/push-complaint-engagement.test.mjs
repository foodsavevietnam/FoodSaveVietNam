import test from "node:test";
import assert from "node:assert/strict";

import { configureApiClient } from "../dist/test-build/services/apiClient.js";
import {
  resetMemorySecureStore,
  secureStorage,
  STORAGE_KEYS
} from "../dist/test-build/services/secureStorage.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  registerPushDevice,
  resolveDeepLinkRoute,
  unregisterPushDevice
} from "../dist/test-build/services/pushClient.js";
import {
  compressImageToBudget,
  createComplaint,
  listComplaints,
  MAX_COMPLAINT_IMAGE_BYTES,
  requestComplaintUploadUrl
} from "../dist/test-build/services/complaintClient.js";
import {
  clearCustomerLocation,
  MIN_REPORT_INTERVAL_MS,
  reportCustomerEtaLocation,
  resetCustomerLocationThrottle,
  setLocationConsent
} from "../dist/test-build/services/customerLocationClient.js";
import {
  addFavoriteProduct,
  addFavoriteStore,
  getMyEcoImpact,
  getMyTrust,
  getUnreadChatCount,
  listFavorites,
  listOrderMessages,
  markOrderMessagesRead,
  removeFavoriteProduct,
  removeFavoriteStore,
  sendOrderMessage
} from "../dist/test-build/services/buyerEngagementClient.js";

const SAMPLE_UUID = "11111111-2222-3333-4444-555555555555";
const SAMPLE_UUID_2 = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function createMockFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const parsedBody =
      typeof init.body === "string" ? JSON.parse(init.body) : init.body ?? undefined;
    const call = {
      url: String(url),
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: parsedBody
    };
    calls.push(call);
    const result = await responder(call);
    const status = result.status ?? 200;
    const envelope =
      result.envelope ?? {
        success: true,
        data: result.data ?? {}
      };
    return new Response(JSON.stringify(envelope), {
      status,
      headers: { "Content-Type": "application/json" }
    });
  };
  return { fetchImpl, calls };
}

async function setupAuthClient(responder) {
  resetMemorySecureStore();
  resetCustomerLocationThrottle();
  await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "jwt-buyer-test-token");
  const mock = createMockFetch(responder);
  configureApiClient({
    baseUrl: "https://makeitorganized.netlify.app/api/v1",
    appVersion: "1.0.0",
    platform: "android",
    fetchImpl: mock.fetchImpl
  });
  return mock;
}

// ───── 1. Deep-Link Router tests

test("resolveDeepLinkRoute maps all 6 backend push & universal link patterns accurately", () => {
  // 1. Order detail (web push hash, custom scheme, Universal Link)
  assert.equal(
    resolveDeepLinkRoute(`/FOODSAVE_APP.html#order=${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`mio://orders/${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`https://makeitorganized.netlify.app/orders/${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`https://makeitorganized.netlify.app/FOODSAVE_APP.html#order=${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}`
  );

  // 2. Order chat
  assert.equal(
    resolveDeepLinkRoute(`/FOODSAVE_APP.html#chat=${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}/chat`
  );

  // 3. Order complaint
  assert.equal(
    resolveDeepLinkRoute(`/FOODSAVE_APP.html#complaint=${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}/complaint`
  );

  // 4. Vouchers tab
  assert.equal(
    resolveDeepLinkRoute("/FOODSAVE_APP.html#voucher"),
    "/(buyer)/profile?tab=vouchers"
  );

  // 4b. Volunteer task push, Charity donation push, Store deep-link & miopartner:// scheme
  assert.equal(
    resolveDeepLinkRoute(`/FOODSAVE_VOLUNTEER.html#task=${SAMPLE_UUID}`),
    `/(volunteer)/task/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`miopartner://tinh-nguyen/task/${SAMPLE_UUID}`),
    `/(volunteer)/task/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`miopartner://partner/orders/${SAMPLE_UUID}`),
    `/(partner)?orderId=${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`/FOODSAVE_CHARITY.html#donation=${SAMPLE_UUID}`),
    `/(partner)?donationId=${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`mio://stores/${SAMPLE_UUID}`),
    `/store/${SAMPLE_UUID}`
  );

  // 5. Deals -> product detail (custom scheme & Universal Link)
  assert.equal(
    resolveDeepLinkRoute(`mio://deals/${SAMPLE_UUID}`),
    `/product/${SAMPLE_UUID}`
  );
  assert.equal(
    resolveDeepLinkRoute(`https://makeitorganized.netlify.app/deals/${SAMPLE_UUID}`),
    `/product/${SAMPLE_UUID}`
  );

  // 6. Payment return
  assert.equal(
    resolveDeepLinkRoute(`mio://payment/return?orderId=${SAMPLE_UUID}`),
    `/order/${SAMPLE_UUID}?paymentReturn=1`
  );
  // MoMo thực tế gửi order_number trong orderId và UUID trong extraData base64
  const momoExtra = Buffer.from(JSON.stringify({ order_id: SAMPLE_UUID, order_number: "FS-2026-888" })).toString("base64");
  assert.equal(
    resolveDeepLinkRoute(
      `https://makeitorganized.netlify.app/payment/return?orderId=FS-2026-888&extraData=${encodeURIComponent(momoExtra)}&resultCode=0`
    ),
    `/order/${SAMPLE_UUID}?paymentReturn=1`
  );
});

test("resolveDeepLinkRoute rejects untrusted, malicious, or malformed URLs (no open-redirect)", () => {
  const unsafeUrls = [
    "",
    "   ",
    null,
    undefined,
    `https://evil.example.com/orders/${SAMPLE_UUID}`,
    `http://makeitorganized.netlify.app/orders/${SAMPLE_UUID}`,
    `//evil.example.com/orders/${SAMPLE_UUID}`,
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "mio://orders/not-a-uuid",
    "mio://orders/../../etc/passwd",
    `mio://evil-host/${SAMPLE_UUID}`,
    "/FOODSAVE_APP.html#order=invalid-id",
    "/FOODSAVE_APP.html#unknown=123",
    "mio://payment/return?orderId=bad"
  ];

  for (const url of unsafeUrls) {
    assert.equal(resolveDeepLinkRoute(url), null, `Expected null for unsafe URL: ${String(url)}`);
  }
});

// ───── 2. Push device registration & notifications tests

test("registerPushDevice enforces provider='fcm' on Android, defaults to 'fcm' on iOS, and unregisters cleanly", async () => {
  const mock = await setupAuthClient((call) => {
    if (call.method === "POST" && call.url.endsWith("/push/devices")) {
      return { data: { registered: true } };
    }
    if (call.method === "DELETE" && call.url.endsWith("/push/devices")) {
      return { data: { unregistered: true } };
    }
    return { data: {} };
  });

  const androidRes = await registerPushDevice({
    token: "fcm_android_token_1234567890abcdef",
    platform: "android",
    provider: "apns", // phải bị ép về "fcm" trên Android
    device_id: "pixel-8",
    app_version: "1.0.0",
    locale: "vi-VN"
  });
  assert.deepEqual(androidRes, { registered: true });
  assert.equal(mock.calls[0].method, "POST");
  assert.equal(mock.calls[0].headers.Authorization, "Bearer jwt-buyer-test-token");
  assert.deepEqual(mock.calls[0].body, {
    token: "fcm_android_token_1234567890abcdef",
    platform: "android",
    provider: "fcm",
    device_id: "pixel-8",
    app_version: "1.0.0",
    locale: "vi-VN"
  });

  const iosRes = await registerPushDevice({
    token: "fcm_ios_token_1234567890abcdef",
    platform: "ios"
  });
  assert.deepEqual(iosRes, { registered: true });
  assert.deepEqual(mock.calls[1].body, {
    token: "fcm_ios_token_1234567890abcdef",
    platform: "ios",
    provider: "fcm"
  });

  const unreg = await unregisterPushDevice("fcm_android_token_1234567890abcdef");
  assert.deepEqual(unreg, { unregistered: true });
  assert.equal(mock.calls[2].method, "DELETE");
  assert.deepEqual(mock.calls[2].body, { token: "fcm_android_token_1234567890abcdef" });
});

test("notifications endpoints list, mark one read, and mark all read", async () => {
  const mock = await setupAuthClient((call) => {
    if (call.method === "GET" && call.url.includes("/notifications")) {
      return {
        data: {
          items: [{ id: SAMPLE_UUID, type: "order-ready", title: "Đơn sẵn sàng", body: "Mời bạn đến nhận", created_at: "2026-11-27T10:00:00Z" }],
          pagination: { page: 2, limit: 20, total: 1, total_pages: 1 }
        }
      };
    }
    if (call.method === "PATCH" && call.url.endsWith(`/notifications/${SAMPLE_UUID}/read`)) {
      return { data: { id: SAMPLE_UUID, read_at: "2026-11-27T10:05:00Z" } };
    }
    if (call.method === "PATCH" && call.url.endsWith("/notifications/read-all")) {
      return { data: { updated: true } };
    }
    return { data: {} };
  });

  const list = await listNotifications(2, true);
  assert.equal(list.items.length, 1);
  assert.match(mock.calls[0].url, /page=2/);
  assert.match(mock.calls[0].url, /unread_only=true/);

  const readOne = await markNotificationRead(SAMPLE_UUID);
  assert.equal(readOne.id, SAMPLE_UUID);

  const readAll = await markAllNotificationsRead();
  assert.deepEqual(readAll, { updated: true });
});

// ───── 3. Complaint image compression (<200KB) & API tests

test("compressImageToBudget iteratively steps down quality and width until <= 200KB", async () => {
  const seenSteps = [];
  const result = await compressImageToBudget(
    {
      uri: "file:///photo-large.jpg",
      width: 2400,
      height: 1800,
      sizeBytes: 1_500_000
    },
    async ({ maxWidth, quality }) => {
      seenSteps.push({ maxWidth, quality });
      // Mô phỏng dung lượng giảm theo diện tích & chất lượng; đạt <= 200KB ở bước 960px quality 0.48
      const simulatedBytes = Math.round(maxWidth * maxWidth * quality * 0.45);
      return {
        uri: `file:///compressed-${maxWidth}-${quality}.jpg`,
        width: maxWidth,
        sizeBytes: simulatedBytes,
        contentType: "image/jpeg"
      };
    }
  );

  assert.ok(result.sizeBytes <= MAX_COMPLAINT_IMAGE_BYTES, "Output must be <= 200KB");
  assert.ok(result.attempts >= 5, "Should iterate through 1200px qualities then downscale width");
  assert.equal(seenSteps[0].maxWidth, 1200);
  assert.equal(seenSteps[0].quality, 0.78);
  assert.equal(seenSteps[3].maxWidth, 1200);
  assert.equal(seenSteps[3].quality, 0.35);
  assert.equal(seenSteps[4].maxWidth, 960);
});

test("compressImageToBudget rejects non-compressible oversized image with clear Vietnamese error", async () => {
  await assert.rejects(
    () =>
      compressImageToBudget(
        {
          uri: "file:///uncompressible.jpg",
          width: 3000,
          sizeBytes: 900_000
        },
        async ({ maxWidth }) => ({
          uri: `file:///still-big-${maxWidth}.jpg`,
          width: maxWidth,
          sizeBytes: 350 * 1024,
          contentType: "image/jpeg"
        })
      ),
    (err) => {
      assert.equal(err.code, "IMAGE_TOO_LARGE");
      assert.match(err.message, /200 KB/);
      return true;
    }
  );
});

test("createComplaint attaches Idempotency-Key, validates min 1 image, and supports upload-url & list", async () => {
  const mock = await setupAuthClient((call) => {
    if (call.url.endsWith("/orders/complaints/upload-url")) {
      return {
        data: {
          path: `complaints/${SAMPLE_UUID}/user/img.jpg`,
          token: "tok",
          signed_url: "https://storage.example/upload",
          public_url: `https://storage.example/complaints/${SAMPLE_UUID}/user/img.jpg`
        }
      };
    }
    if (call.method === "POST" && call.url.endsWith("/orders/complaints")) {
      return {
        status: 201,
        data: {
          id: SAMPLE_UUID_2,
          order_id: SAMPLE_UUID,
          reason_code: "spoiled_expired",
          issue: call.body.issue,
          status: "open",
          image_urls: call.body.image_urls,
          created_at: "2026-11-27T11:00:00Z"
        }
      };
    }
    if (call.method === "GET" && call.url.includes("/orders/complaints/list")) {
      return { data: [{ id: SAMPLE_UUID_2, status: "open" }] };
    }
    return { data: {} };
  });

  // Phải chặn nếu không có ảnh minh chứng
  await assert.rejects(
    () =>
      createComplaint({
        order_id: SAMPLE_UUID,
        reason_code: "spoiled_expired",
        issue: "Bánh có mùi chua và mốc xanh",
        image_urls: []
      }),
    (err) => err.code === "IMAGE_REQUIRED"
  );

  // Phải chặn nếu mô tả < 10 ký tự
  await assert.rejects(
    () =>
      createComplaint({
        order_id: SAMPLE_UUID,
        reason_code: "wrong_item",
        issue: "Sai món",
        image_urls: ["https://storage.example/img.jpg"]
      }),
    (err) => err.code === "ISSUE_TOO_SHORT"
  );

  const upload = await requestComplaintUploadUrl(SAMPLE_UUID, "image/jpeg");
  assert.equal(upload.signed_url, "https://storage.example/upload");
  assert.deepEqual(mock.calls[0].body, { order_id: SAMPLE_UUID, content_type: "image/jpeg" });

  const created = await createComplaint(
    {
      order_id: SAMPLE_UUID,
      reason_code: "spoiled_expired",
      issue: "Hộp cơm có mùi chua và đã quá hạn sử dụng.",
      image_urls: [upload.public_url],
      product_names: ["Cơm gà xối mỡ"]
    },
    "complaint:idem-key-123456"
  );
  assert.equal(created.id, SAMPLE_UUID_2);
  assert.equal(mock.calls[1].headers["Idempotency-Key"], "complaint:idem-key-123456");

  // Tự sinh Idempotency-Key nếu không truyền vào
  await createComplaint({
    order_id: SAMPLE_UUID,
    reason_code: "missing_items",
    issue: "Thiếu 1 phần bánh mì trong túi đơn hàng.",
    image_urls: [upload.public_url]
  });
  assert.match(mock.calls[2].headers["Idempotency-Key"], /^complaint:[A-Za-z0-9_\-:.]{8,}$/);

  const items = await listComplaints("open");
  assert.equal(items.length, 1);
  assert.match(mock.calls[3].url, /\/orders\/complaints\/list\?status=open$/);
});

// ───── 4. Customer ETA Location tests

test("customerLocationClient validates coordinates/accuracy, enforces 55s throttle, and sends order context", async () => {
  const mock = await setupAuthClient((call) => {
    if (call.url.endsWith("/location/consent")) return { data: { granted: call.body.granted } };
    if (call.method === "POST" && call.url.endsWith("/location")) {
      return { data: { stored: true, throttled: false } };
    }
    if (call.method === "DELETE" && call.url.endsWith("/location")) {
      return { data: { cleared: true } };
    }
    return { data: {} };
  });

  const consent = await setLocationConsent(true);
  assert.deepEqual(consent, { granted: true });
  assert.deepEqual(mock.calls[0].body, { granted: true, policy_version: "2026-11" });

  // Chặn tọa độ (0,0)
  await assert.rejects(
    () => reportCustomerEtaLocation({ orderId: SAMPLE_UUID, lat: 0, lng: 0, accuracy_m: 15 }),
    (err) => err.code === "INVALID_COORDINATES"
  );

  // Chặn tọa độ ngoài phạm vi
  await assert.rejects(
    () => reportCustomerEtaLocation({ orderId: SAMPLE_UUID, lat: 95, lng: 106.7, accuracy_m: 15 }),
    (err) => err.code === "INVALID_COORDINATES"
  );

  // Chặn accuracy_m > 2000m
  await assert.rejects(
    () =>
      reportCustomerEtaLocation({
        orderId: SAMPLE_UUID,
        lat: 10.7769,
        lng: 106.7009,
        accuracy_m: 2500
      }),
    (err) => err.code === "ACCURACY_TOO_LOW"
  );

  // Gửi hợp lệ lần 1
  const t0 = 1_700_000_000_000;
  const first = await reportCustomerEtaLocation({
    orderId: SAMPLE_UUID,
    lat: 10.7769,
    lng: 106.7009,
    accuracy_m: 18,
    nowMs: t0
  });
  assert.deepEqual(first, { stored: true, throttled: false });
  assert.equal(mock.calls.length, 2);
  assert.deepEqual(mock.calls[1].body, {
    lat: 10.7769,
    lng: 106.7009,
    accuracy_m: 18,
    context: { kind: "order", id: SAMPLE_UUID }
  });

  // Trong vòng 55 giây -> tự throttle ở client, không gọi mạng
  const throttled = await reportCustomerEtaLocation({
    orderId: SAMPLE_UUID,
    lat: 10.7772,
    lng: 106.7011,
    accuracy_m: 12,
    nowMs: t0 + MIN_REPORT_INTERVAL_MS - 1_000
  });
  assert.deepEqual(throttled, { stored: false, throttled: true });
  assert.equal(mock.calls.length, 2);

  // Sau 55 giây -> gửi lại bình thường
  const second = await reportCustomerEtaLocation({
    orderId: SAMPLE_UUID,
    lat: 10.778,
    lng: 106.702,
    accuracy_m: 10,
    nowMs: t0 + MIN_REPORT_INTERVAL_MS
  });
  assert.deepEqual(second, { stored: true, throttled: false });
  assert.equal(mock.calls.length, 3);

  // Xóa vị trí
  const cleared = await clearCustomerLocation();
  assert.deepEqual(cleared, { cleared: true });
  assert.equal(mock.calls[3].method, "DELETE");
  assert.ok(mock.calls[3].url.endsWith("/location"));
});

// ───── 5. Buyer engagement (favorites, trust, eco-impact, order chat) tests

test("buyerEngagementClient covers favorites, trust, eco-impact, and order chat endpoints", async () => {
  const mock = await setupAuthClient((call) => {
    if (call.method === "GET" && call.url.endsWith("/customers/favorites")) {
      return {
        data: {
          products: [{ product_id: SAMPLE_UUID }],
          stores: [{ store_id: SAMPLE_UUID_2 }]
        }
      };
    }
    if (call.method === "POST" && call.url.endsWith("/customers/favorites/products")) {
      return { status: 201, data: { product_id: call.body.product_id } };
    }
    if (call.method === "DELETE" && call.url.endsWith(`/customers/favorites/products/${SAMPLE_UUID}`)) {
      return { data: { deleted: true } };
    }
    if (call.method === "POST" && call.url.endsWith("/customers/favorites/stores")) {
      return { status: 201, data: { store_id: call.body.store_id } };
    }
    if (call.method === "DELETE" && call.url.endsWith(`/customers/favorites/stores/${SAMPLE_UUID_2}`)) {
      return { data: { deleted: true } };
    }
    if (call.method === "GET" && call.url.endsWith("/customers/me/trust")) {
      return {
        data: {
          points: 85,
          rank: "Tin cậy",
          red_ban_until: null,
          red_banned: false,
          blocked: false,
          no_show_count: 1,
          no_show_limit: 3,
          window_days: 60,
          wallet_balance_cents: 45000
        }
      };
    }
    if (call.method === "GET" && call.url.endsWith("/eco-impact/me")) {
      return {
        data: {
          scope: "me",
          period: "all",
          totals: {
            meals_equivalent: 12,
            food_saved_kg: 4.2,
            co2_avoided_kg: 10.5,
            water_saved_liters: 3738,
            money_saved_cents: 240000,
            completed_orders: 6
          }
        }
      };
    }
    if (call.method === "GET" && call.url.endsWith(`/orders/${SAMPLE_UUID}/messages`)) {
      return {
        data: {
          can_send: true,
          messages: [
            {
              id: "msg-1",
              order_id: SAMPLE_UUID,
              sender_id: "partner-1",
              sender_role: "partner",
              body: "Đơn của bạn đã sẵn sàng!",
              created_at: "2026-11-27T10:00:00Z",
              read_at: null
            }
          ]
        }
      };
    }
    if (call.method === "POST" && call.url.endsWith(`/orders/${SAMPLE_UUID}/messages`)) {
      return {
        status: 201,
        data: {
          id: "msg-2",
          order_id: SAMPLE_UUID,
          sender_id: "buyer-1",
          sender_role: "customer",
          body: call.body.body,
          created_at: "2026-11-27T10:01:00Z",
          read_at: null
        }
      };
    }
    if (call.method === "POST" && call.url.endsWith(`/orders/${SAMPLE_UUID}/messages/read`)) {
      return { data: { updated: 1 } };
    }
    if (call.method === "GET" && call.url.endsWith("/orders/chat/unread")) {
      return { data: { [SAMPLE_UUID]: 2, [SAMPLE_UUID_2]: 1 } };
    }
    return { data: {} };
  });

  // Favorites
  const favs = await listFavorites();
  assert.equal(favs.products.length, 1);
  assert.equal(favs.stores.length, 1);
  await addFavoriteProduct(SAMPLE_UUID);
  await removeFavoriteProduct(SAMPLE_UUID);
  await addFavoriteStore(SAMPLE_UUID_2);
  await removeFavoriteStore(SAMPLE_UUID_2);

  // Trust
  const trust = await getMyTrust();
  assert.equal(trust.points, 85);
  assert.equal(trust.trust_score, 85);
  assert.equal(trust.no_show_count, 1);
  assert.equal(trust.wallet_balance_cents, 45000);

  // Eco-Impact
  const eco = await getMyEcoImpact();
  assert.equal(eco.meals_saved, 12);
  assert.equal(eco.food_kg_saved, 4.2);
  assert.equal(eco.co2_kg_saved, 10.5);
  assert.equal(eco.money_saved_cents, 240000);

  // Order chat
  const thread = await listOrderMessages(SAMPLE_UUID);
  assert.equal(thread.can_send, true);
  assert.equal(thread.messages.length, 1);

  const sent = await sendOrderMessage(SAMPLE_UUID, "Mình đang tới trong 10 phút nữa nhé!");
  assert.equal(sent.id, "msg-2");

  // Chặn tin nhắn > 500 ký tự
  await assert.rejects(
    () => sendOrderMessage(SAMPLE_UUID, "a".repeat(501)),
    (err) => err.code === "MESSAGE_TOO_LONG"
  );

  const marked = await markOrderMessagesRead(SAMPLE_UUID);
  assert.deepEqual(marked, { updated: 1 });

  const unread = await getUnreadChatCount();
  assert.equal(unread.total, 3);
  assert.equal(unread.by_order[SAMPLE_UUID], 2);

  // Kiểm tra đủ các endpoint đã được gọi
  assert.equal(mock.calls.length, 11);
});
