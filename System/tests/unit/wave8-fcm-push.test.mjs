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
delete process.env.FCM_PROJECT_ID;
delete process.env.FCM_CLIENT_EMAIL;
delete process.env.FCM_PRIVATE_KEY;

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
const fcmAdapter = require("../../../dist/services/fcmAdapter");
const { mobilePushTokenService } = require("../../../dist/services/mobilePushTokenService");
const pushModule = require("../../../dist/services/pushService");
const { pushService, setPushTransport } = pushModule;
const { createNotification } = require("../../../dist/services/notificationService");

const { publicKey: TEST_PUB_KEY, privateKey: TEST_PRIV_KEY } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});

const CUST_ID = "11111111-1111-4111-8111-111111111111";
const PARTNER_ID = "22222222-2222-4222-8222-222222222222";
const CHARITY_USER_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const VOL_ID = "55555555-5555-4555-8555-555555555555";
const CHARITY_ORG_ID = "66666666-6666-4666-8666-666666666666";

const TOK_ANDROID_ALIVE = "fcm-android-alive-token-0001-abcdef";
const TOK_IOS_GONE = "apns-ios-unregistered-token-0002-abcdef";
const TOK_ANDROID_FLAKY = "fcm-android-flaky-token-0003-abcdef";
const TOK_PARTNER_IOS = "fcm-partner-ios-token-0004-abcdefgh";
const TOK_PARTNER_GONE = "fcm-partner-gone-token-0005-abcdefgh";

let server;
let baseUrl;
const realFetch = globalThis.fetch;

const callPush = (method, path, token, body) => realFetch(`${baseUrl}/api/v1/push${path}`, {
  method,
  headers: {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  },
  body: body === undefined ? undefined : JSON.stringify(body)
});

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  setPushTransport(null);
  fcmAdapter.setFcmTransport(null);
  fcmAdapter.resetFcmTokenCache();
  globalThis.fetch = realFetch;
  if (server) await new Promise((resolve) => server.close(() => resolve()));
});

test.beforeEach(() => {
  db = new FakeDb();
  fromHook = null;
  fakeTokens.clear();
  setPushTransport(null);
  fcmAdapter.setFcmTransport(null);
  fcmAdapter.resetFcmTokenCache();
  globalThis.fetch = realFetch;
  delete process.env.FCM_PROJECT_ID;
  delete process.env.FCM_CLIENT_EMAIL;
  delete process.env.FCM_PRIVATE_KEY;

  db.seed("profiles", [
    { id: CUST_ID, role: "customer", status: "active", email: "cust@example.com" },
    { id: PARTNER_ID, role: "partner", status: "active", email: "partner@example.com" },
    { id: CHARITY_USER_ID, role: "charity", status: "active", email: "charity@example.com" },
    { id: ADMIN_ID, role: "admin", status: "active", email: "admin@example.com" }
  ]);
  db.seed("volunteers", [{ id: VOL_ID, charity_id: CHARITY_ORG_ID, status: "active" }]);

  fakeTokens.set("tok-cust", { id: CUST_ID, email: "cust@example.com" });
  fakeTokens.set("tok-partner", { id: PARTNER_ID, email: "partner@example.com" });
  fakeTokens.set("tok-charity", { id: CHARITY_USER_ID, email: "charity@example.com" });
  fakeTokens.set("tok-admin", { id: ADMIN_ID, email: "admin@example.com" });
});

test("createServiceAccountJwt: tạo JWT RS256 hợp lệ, xác thực được chữ ký RSA và xử lý \\n", () => {
  const escapedKey = TEST_PRIV_KEY.replace(/\n/g, "\\n");
  const email = "firebase-adminsdk-test@mio-test.iam.gserviceaccount.com";
  const nowSec = 1760000000;

  const jwt = fcmAdapter.createServiceAccountJwt(email, escapedKey, nowSec);
  const parts = jwt.split(".");
  assert.equal(parts.length, 3);

  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));

  assert.deepEqual(header, { alg: "RS256", typ: "JWT" });
  assert.equal(claims.iss, email);
  assert.equal(claims.sub, email);
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
  assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(claims.iat, nowSec);
  assert.equal(claims.exp, nowSec + 3600);

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signatureOk = verifier.verify(TEST_PUB_KEY, Buffer.from(parts[2], "base64url"));
  assert.equal(signatureOk, true, "chữ ký RS256 phải khớp khóa công khai RSA");
});

test("fcmAdapter.sendFcmMessage: fail-silent khi chưa cấu hình, gửi đúng chuẩn FCM v1 qua mock transport & HTTP v1", async () => {
  assert.equal(fcmAdapter.isFcmConfigured(), false);
  const unconf = await fcmAdapter.sendFcmMessage(
    { token: TOK_ANDROID_ALIVE, platform: "android", provider: "fcm" },
    { title: "Đơn mới", body: "Khách vừa thanh toán", url: "/FOODSAVE_PARTNER.html#orders" }
  );
  assert.equal(unconf.ok, false);
  assert.equal(unconf.unregistered, false);

  // Kiểm thử qua setFcmTransport (deterministic offline)
  const captured = [];
  fcmAdapter.setFcmTransport(async (target, requestBody) => {
    captured.push({ target, requestBody });
    if (target.token === TOK_IOS_GONE) {
      return { ok: false, unregistered: true, error: "UNREGISTERED" };
    }
    return { ok: true, unregistered: false };
  });

  const okRes = await fcmAdapter.sendFcmMessage(
    { token: TOK_ANDROID_ALIVE, platform: "android", provider: "fcm" },
    { title: "Đơn #FS-101", body: "Đã thanh toán", url: "/FOODSAVE_APP.html#order=101", tag: "order-101", type: "order-paid" }
  );
  assert.deepEqual(okRes, { ok: true, unregistered: false });
  assert.equal(captured.length, 1);

  const msg = captured[0].requestBody.message;
  assert.equal(msg.token, TOK_ANDROID_ALIVE);
  assert.deepEqual(msg.notification, { title: "Đơn #FS-101", body: "Đã thanh toán" });
  assert.equal(msg.android.priority, "HIGH");
  assert.equal(msg.apns.payload.aps.sound, "default");
  for (const [k, v] of Object.entries(msg.data)) {
    assert.equal(typeof v, "string", `data.${k} phải là string`);
  }
  assert.equal(msg.data.url, "/FOODSAVE_APP.html#order=101");
  assert.equal(msg.data.tag, "order-101");
  assert.equal(msg.data.type, "order-paid");

  const goneRes = await fcmAdapter.sendFcmMessage(
    { token: TOK_IOS_GONE, platform: "ios", provider: "apns" },
    { title: "Đơn #FS-101", body: "Đã thanh toán", url: "/FOODSAVE_APP.html#order=101" }
  );
  assert.equal(goneRes.ok, false);
  assert.equal(goneRes.unregistered, true);

  // Kiểm thử đường HTTP v1 đầy đủ (OAuth2 token cache + parse UNREGISTERED / INVALID_ARGUMENT / 500)
  fcmAdapter.setFcmTransport(null);
  process.env.FCM_PROJECT_ID = "mio-prod-test";
  process.env.FCM_CLIENT_EMAIL = "fcm-sa@mio-prod-test.iam.gserviceaccount.com";
  process.env.FCM_PRIVATE_KEY = TEST_PRIV_KEY.replace(/\n/g, "\\n");
  assert.equal(fcmAdapter.isFcmConfigured(), true);

  let oauthCalls = 0;
  const fcmPosts = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://oauth2.googleapis.com/token") {
      oauthCalls += 1;
      return new Response(JSON.stringify({ access_token: "ya29.mock-bearer-token", expires_in: 3600 }), { status: 200 });
    }
    const parsedBody = JSON.parse(init.body);
    fcmPosts.push({ url: String(url), auth: init.headers.Authorization, body: parsedBody });
    const tok = parsedBody.message.token;
    if (tok === TOK_IOS_GONE) {
      return new Response(JSON.stringify({
        error: {
          code: 404,
          status: "NOT_FOUND",
          message: "Requested entity was not found.",
          details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" }]
        }
      }), { status: 404 });
    }
    if (tok === "bad-token-argument-000000") {
      return new Response(JSON.stringify({
        error: {
          code: 400,
          status: "INVALID_ARGUMENT",
          message: "The registration token is not a valid FCM registration token"
        }
      }), { status: 400 });
    }
    if (tok === TOK_ANDROID_FLAKY) {
      return new Response(JSON.stringify({ error: { code: 503, status: "UNAVAILABLE", message: "Backend unavailable" } }), { status: 503 });
    }
    return new Response(JSON.stringify({ name: "projects/mio-prod-test/messages/msg-1" }), { status: 200 });
  };

  const httpOk = await fcmAdapter.sendFcmMessage(
    { token: TOK_ANDROID_ALIVE, platform: "android", provider: "fcm" },
    { title: "Xin chào", body: "Nội dung", url: "/orders/1" }
  );
  assert.deepEqual(httpOk, { ok: true, unregistered: false });

  const httpUnreg = await fcmAdapter.sendFcmMessage(
    { token: TOK_IOS_GONE, platform: "ios", provider: "fcm" },
    { title: "Xin chào", body: "Nội dung", url: "/orders/1" }
  );
  assert.equal(httpUnreg.ok, false);
  assert.equal(httpUnreg.unregistered, true);

  const httpInvalidArg = await fcmAdapter.sendFcmMessage(
    { token: "bad-token-argument-000000", platform: "android", provider: "fcm" },
    { title: "Xin chào", body: "Nội dung", url: "/orders/1" }
  );
  assert.equal(httpInvalidArg.ok, false);
  assert.equal(httpInvalidArg.unregistered, true);

  const http503 = await fcmAdapter.sendFcmMessage(
    { token: TOK_ANDROID_FLAKY, platform: "android", provider: "fcm" },
    { title: "Xin chào", body: "Nội dung", url: "/orders/1" }
  );
  assert.equal(http503.ok, false);
  assert.equal(http503.unregistered, false);
  assert.match(http503.error, /UNAVAILABLE/);

  assert.equal(oauthCalls, 1, "OAuth2 Bearer token phải được cache cho các lần gửi kế tiếp");
  assert.equal(fcmPosts.length, 4);
  assert.equal(fcmPosts[0].url, "https://fcm.googleapis.com/v1/projects/mio-prod-test/messages:send");
  assert.equal(fcmPosts[0].auth, "Bearer ya29.mock-bearer-token");
});

test("pushService.sendToUser & sendToPartner: gửi song song Web Push + FCM, bỏ qua an toàn token apns thuần, dọn UNREGISTERED và nối createNotification partner", async () => {
  const TOK_IOS_RAW_APNS = "raw-apns-hex-device-token-0006-abcdef";
  const webEndpoint = "https://push.example.com/cust-web-1";
  await pushService.subscribe(
    { kind: "user", id: CUST_ID },
    { endpoint: webEndpoint, keys: { p256dh: "p".repeat(24), auth: "a".repeat(24) }, client: "web" }
  );
  await mobilePushTokenService.register(
    { kind: "user", id: CUST_ID, role: "customer" },
    { token: TOK_ANDROID_ALIVE, platform: "android", provider: "fcm" }
  );
  await mobilePushTokenService.register(
    { kind: "user", id: CUST_ID, role: "customer" },
    { token: TOK_IOS_GONE, platform: "ios", provider: "fcm" }
  );
  await mobilePushTokenService.register(
    { kind: "user", id: CUST_ID, role: "customer" },
    { token: TOK_IOS_RAW_APNS, platform: "ios", provider: "apns" }
  );
  await mobilePushTokenService.register(
    { kind: "user", id: CUST_ID, role: "customer" },
    { token: TOK_ANDROID_FLAKY, platform: "android", provider: "fcm" }
  );

  // Đặt last_seen_at cũ để kiểm chứng touchByIds
  for (const r of db.table("mobile_push_tokens")) {
    r.last_seen_at = "2020-01-01T00:00:00.000Z";
  }

  const webCalls = [];
  const fcmCalls = [];
  setPushTransport(async (sub, payload) => {
    webCalls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
  fcmAdapter.setFcmTransport(async (target, reqBody) => {
    fcmCalls.push({ token: target.token, message: reqBody.message });
    if (target.token === TOK_IOS_GONE || target.token === TOK_PARTNER_GONE) {
      return { ok: false, unregistered: true, error: "UNREGISTERED" };
    }
    if (target.token === TOK_ANDROID_FLAKY) {
      return { ok: false, unregistered: false, error: "UNAVAILABLE" };
    }
    return { ok: true, unregistered: false };
  });

  const userRes = await pushService.sendToUser(CUST_ID, {
    title: "Đơn đã sẵn sàng",
    body: "Mời bạn ghé lấy hàng",
    url: "/FOODSAVE_USER.html#order=ord-9",
    appUrl: "/FOODSAVE_APP.html#order=ord-9",
    tag: "order-ready-ord-9",
    type: "order-ready"
  });

  // 1 web ok + 1 mobile ok = 2 sent; 1 mobile fcm UNREGISTERED = 1 removed; token raw apns bị bỏ qua và KHÔNG bị xóa
  assert.deepEqual(userRes, { sent: 2, removed: 1 });
  assert.equal(webCalls.length, 1);
  assert.equal(webCalls[0].payload.url, "/FOODSAVE_USER.html#order=ord-9");
  assert.equal(fcmCalls.length, 3, "chỉ gửi 3 token provider=fcm, KHÔNG gửi token provider=apns vào FCM");
  assert.ok(fcmCalls.every((c) => c.token !== TOK_IOS_RAW_APNS));
  assert.ok(fcmCalls.every((c) => c.message.data.url === "/FOODSAVE_APP.html#order=ord-9"));

  const remainingCustTokens = db.table("mobile_push_tokens").map((r) => r.token).sort();
  assert.deepEqual(remainingCustTokens, [TOK_ANDROID_ALIVE, TOK_ANDROID_FLAKY, TOK_IOS_RAW_APNS].sort(), "chỉ xóa token fcm UNREGISTERED, giữ nguyên raw apns");
  const aliveRow = db.table("mobile_push_tokens").find((r) => r.token === TOK_ANDROID_ALIVE);
  assert.notEqual(aliveRow.last_seen_at, "2020-01-01T00:00:00.000Z", "token gửi thành công được cập nhật last_seen_at");

  // sendToPartner + createNotification(roleTarget: 'partner') gửi push tức thì tới MIO Partner mobile
  setPushTransport(null);
  await mobilePushTokenService.register(
    { kind: "user", id: PARTNER_ID, role: "partner" },
    { token: TOK_PARTNER_IOS, platform: "ios", provider: "fcm" }
  );
  await mobilePushTokenService.register(
    { kind: "user", id: PARTNER_ID, role: "partner" },
    { token: TOK_PARTNER_GONE, platform: "android", provider: "fcm" }
  );

  fcmCalls.length = 0;
  await createNotification({
    recipientId: PARTNER_ID,
    roleTarget: "partner",
    type: "order-paid",
    title: "Đơn hàng mới #FS-888",
    body: "Khách đã thanh toán, vui lòng chuẩn bị món",
    relatedType: "order",
    relatedId: "ord-888"
  });
  assert.equal(fcmCalls.length, 2, "createNotification partner phải tự động gọi pushService.sendToPartner");
  assert.ok(fcmCalls.every((c) => c.message.data.url === "/FOODSAVE_PARTNER.html#order=ord-888"));
  const partnerLeft = db.table("mobile_push_tokens").filter((r) => r.user_id === PARTNER_ID).map((r) => r.token);
  assert.deepEqual(partnerLeft, [TOK_PARTNER_IOS]);

  // Chịu lỗi thiếu bảng 42P01 êm ái mà không làm hỏng Web Push hay ném ngoại lệ
  setPushTransport(async (sub, payload) => {
    webCalls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
  fromHook = (name, real) => {
    if (name !== "mobile_push_tokens") return real();
    const fail = { code: "42P01", message: "relation \"public.mobile_push_tokens\" does not exist" };
    const q = {
      select: () => q,
      eq: () => q,
      limit: () => q,
      delete: () => q,
      update: () => q,
      in: () => q,
      then: (resolve) => resolve({ data: null, error: fail })
    };
    return q;
  };

  const survive42P01 = await pushService.sendToUser(CUST_ID, {
    title: " Vẫn gửi được Web Push",
    body: "Bảng mobile chưa chạy migration",
    url: "/FOODSAVE_USER.html"
  });
  assert.deepEqual(survive42P01, { sent: 1, removed: 0 });
  const partnerSurvive = await pushService.sendToPartner(PARTNER_ID, {
    title: "Đơn mới",
    body: "Kiểm tra 42P01",
    url: "/FOODSAVE_PARTNER.html"
  });
  assert.deepEqual(partnerSurvive, { sent: 0, removed: 0 });
});

test("mobileDeviceActor trên /push/devices: cho phép customer, partner, charity, volunteer (OTP); chặn admin & volunteer demo", async () => {
  // 1. Customer -> 200, role = "customer"
  const custRes = await callPush("POST", "/devices", "tok-cust", {
    token: TOK_ANDROID_ALIVE,
    platform: "android",
    provider: "fcm"
  });
  assert.equal(custRes.status, 200);
  assert.equal(db.table("mobile_push_tokens").find((r) => r.token === TOK_ANDROID_ALIVE).role, "customer");

  // 2. Partner -> 200, role = "partner"
  const partnerRes = await callPush("POST", "/devices", "tok-partner", {
    token: TOK_PARTNER_IOS,
    platform: "ios",
    provider: "apns",
    app_version: "2.0.0"
  });
  assert.equal(partnerRes.status, 200);
  const partnerRow = db.table("mobile_push_tokens").find((r) => r.token === TOK_PARTNER_IOS);
  assert.equal(partnerRow.user_id, PARTNER_ID);
  assert.equal(partnerRow.volunteer_id, null);
  assert.equal(partnerRow.role, "partner");

  // 3. Volunteer OTP -> 200, role = "volunteer"
  const otpVolTok = createVolunteerToken(VOL_ID, CHARITY_ORG_ID, "otp");
  const volRes = await callPush("POST", "/devices", otpVolTok, {
    token: "fcm-volunteer-otp-token-0009-abcdef",
    platform: "android",
    provider: "fcm"
  });
  assert.equal(volRes.status, 200);
  const volRow = db.table("mobile_push_tokens").find((r) => r.volunteer_id === VOL_ID);
  assert.equal(volRow.role, "volunteer");
  assert.equal(volRow.user_id, null);

  // 4. Charity -> 200, role = "charity" (MIO Partner); Admin bị từ chối 403 trên /push/devices
  const charityRes = await callPush("POST", "/devices", "tok-charity", {
    token: "fcm-charity-allowed-token-0010-abcd",
    platform: "android",
    provider: "fcm"
  });
  assert.equal(charityRes.status, 200);
  assert.equal(db.table("mobile_push_tokens").find((r) => r.token === "fcm-charity-allowed-token-0010-abcd").role, "charity");

  const adminRes = await callPush("POST", "/devices", "tok-admin", {
    token: "fcm-admin-blocked-token-0011-abcdef",
    platform: "ios",
    provider: "fcm"
  });
  assert.equal(adminRes.status, 403);
  assert.equal((await adminRes.json()).error.code, "AUTH_FORBIDDEN");

  // 5. Volunteer demo token (chưa xác minh OTP, DEMO_MODE=false) -> 403 AUTH_VERIFICATION_REQUIRED
  const demoVolTok = createVolunteerToken(VOL_ID, CHARITY_ORG_ID);
  const demoRes = await callPush("POST", "/devices", demoVolTok, {
    token: "fcm-volunteer-demo-blocked-0012-abc",
    platform: "android",
    provider: "fcm"
  });
  assert.equal(demoRes.status, 403);
  assert.equal((await demoRes.json()).error.code, "AUTH_VERIFICATION_REQUIRED");

  // 6. Partner xóa được token của mình, không xóa được token của customer; Web Push /subscribe vẫn chặn partner
  const wrongDel = await callPush("DELETE", "/devices", "tok-partner", { token: TOK_ANDROID_ALIVE });
  assert.equal(wrongDel.status, 200);
  assert.ok(db.table("mobile_push_tokens").some((r) => r.token === TOK_ANDROID_ALIVE), "partner không xóa được token của customer");

  const ownDel = await callPush("DELETE", "/devices", "tok-partner", { token: TOK_PARTNER_IOS });
  assert.equal(ownDel.status, 200);
  assert.equal(db.table("mobile_push_tokens").some((r) => r.token === TOK_PARTNER_IOS), false);

  const webSubPartner = await callPush("POST", "/subscribe", "tok-partner", {
    endpoint: "https://push.example.com/partner-web",
    keys: { p256dh: "p".repeat(24), auth: "a".repeat(24) }
  });
  assert.equal(webSubPartner.status, 403, "Web Push /subscribe giữ nguyên chỉ cho customer + volunteer");
});
