import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const {
  MobileApiError,
  apiRequest,
  configureApiClient,
  generateIdempotencyKey
} = require("../dist/test-build/services/apiClient.js");

const {
  STORAGE_KEYS,
  resetMemorySecureStore,
  secureStorage,
  setSecureStoreOverride
} = require("../dist/test-build/services/secureStorage.js");

const {
  DEFAULT_OFFLINE_APP_CONFIG,
  fetchAppConfig,
  getAvailablePaymentMethods
} = require("../dist/test-build/services/appConfigClient.js");

const {
  checkAccountDeletion,
  deleteMyAccount,
  fetchMyProfile,
  getStoredSession,
  loginWithEmail,
  logout,
  parseOAuthCallbackUrl,
  registerCustomer,
  requestPhoneOtp,
  signInWithAppleNative,
  startGoogleOAuth,
  verifyPhoneOtp
} = require("../dist/test-build/services/authClient.js");

function makeJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

describe("apiClient — headers, 401 refresh/retry, Idempotency-Key", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.2.3",
      platform: "ios",
      onUnauthorized: undefined
    });
  });

  it("attaches X-App-Version, X-Platform, and Idempotency-Key headers", async () => {
    const captured = [];
    configureApiClient({
      appVersion: "1.4.0",
      platform: "android",
      fetchImpl: async (url, init) => {
        captured.push({ url, init });
        return makeJsonResponse({ success: true, data: { ok: true } });
      }
    });

    const idemKey = generateIdempotencyKey("checkout");
    const data = await apiRequest("/orders", {
      method: "POST",
      body: { store_id: "store-1" },
      idempotencyKey: idemKey
    });

    assert.deepEqual(data, { ok: true });
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, "https://api.mio.test/api/v1/orders");
    assert.equal(captured[0].init.headers["X-App-Version"], "1.4.0");
    assert.equal(captured[0].init.headers["X-Platform"], "android");
    assert.equal(captured[0].init.headers["Idempotency-Key"], idemKey);
    assert.equal(captured[0].init.headers["Content-Type"], "application/json");
  });

  it("automatically refreshes JWT on 401 and retries original request with new token", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "expired-access-token");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "valid-refresh-token-1234567890");

    const calls = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init.method, headers: init.headers, body: init.body });

        if (url.endsWith("/profile/me") && init.headers.Authorization === "Bearer expired-access-token") {
          return makeJsonResponse(
            { success: false, error: { code: "AUTH_EXPIRED", message: "Token expired" } },
            401
          );
        }

        if (url.endsWith("/auth/refresh")) {
          const parsedBody = JSON.parse(init.body);
          assert.equal(parsedBody.refresh_token, "valid-refresh-token-1234567890");
          return makeJsonResponse({
            success: true,
            data: {
              session: {
                access_token: "fresh-access-token",
                refresh_token: "rotated-refresh-token-9876543210"
              }
            }
          });
        }

        if (url.endsWith("/profile/me") && init.headers.Authorization === "Bearer fresh-access-token") {
          return makeJsonResponse({
            success: true,
            data: { id: "u-1", email: "buyer@mio.vn", role: "customer", status: "active" }
          });
        }

        throw new Error(`Unexpected request: ${url}`);
      }
    });

    const profile = await apiRequest("/profile/me", { auth: true });
    assert.equal(profile.id, "u-1");
    assert.equal(calls.length, 3);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "fresh-access-token");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), "rotated-refresh-token-9876543210");
  });

  it("triggers onUnauthorized and wipes tokens when refresh fails after 401", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "expired-token");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "revoked-refresh-token-000000");

    let unauthorizedCalled = 0;
    configureApiClient({
      onUnauthorized: () => {
        unauthorizedCalled += 1;
      },
      fetchImpl: async (url) => {
        if (url.endsWith("/auth/refresh")) {
          return makeJsonResponse(
            { success: false, error: { code: "AUTH_INVALID_TOKEN", message: "Invalid refresh" } },
            401
          );
        }
        return makeJsonResponse(
          { success: false, error: { code: "AUTH_EXPIRED", message: "Unauthorized" } },
          401
        );
      }
    });

    await assert.rejects(
      () => apiRequest("/profile/me", { auth: true }),
      (err) => err instanceof MobileApiError && err.status === 401
    );
    assert.equal(unauthorizedCalled, 1);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), null);
  });

  it("generates Idempotency-Key values matching backend regex ^[A-Za-z0-9_\\-:.]{8,255}$", () => {
    const backendRegex = /^[A-Za-z0-9_\-:.]{8,255}$/;
    const keys = [
      generateIdempotencyKey(),
      generateIdempotencyKey("order-checkout"),
      generateIdempotencyKey("invalid spaces/!@#chars"),
      generateIdempotencyKey("a".repeat(60))
    ];

    for (const key of keys) {
      assert.match(key, backendRegex, `Key failed regex: ${key}`);
    }
    assert.notEqual(generateIdempotencyKey("dup"), generateIdempotencyKey("dup"));
  });
});

describe("appConfigClient — force-update, maintenance & payment method compliance", () => {
  beforeEach(() => {
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.0.0",
      platform: "ios"
    });
  });

  it("parses force-update and maintenance_mode and filters unimplemented payment methods", async () => {
    let seenHeaders = null;
    configureApiClient({
      fetchImpl: async (url, init) => {
        assert.equal(url, "https://api.mio.test/api/v1/app/config");
        seenHeaders = init.headers;
        return makeJsonResponse({
          success: true,
          data: {
            min_version_ios: "1.2.0",
            min_version_android: "1.1.0",
            latest_version: "1.3.0",
            maintenance_mode: true,
            feature_flags: { apple_sign_in_enabled: true },
            enabled_payment_methods: ["vnpay", "momo", "zalopay", "vietqr", "card", "simulated", "momo"],
            update: { required: true, recommended: true }
          }
        });
      }
    });

    const config = await fetchAppConfig();
    assert.equal(seenHeaders["X-App-Version"], "1.0.0");
    assert.equal(seenHeaders["X-Platform"], "ios");
    assert.equal(seenHeaders.Authorization, undefined);

    assert.equal(config.maintenance_mode, true);
    assert.equal(config.update.required, true);
    assert.equal(config.update.recommended, true);
    assert.deepEqual(config.enabled_payment_methods, ["momo", "simulated"]);
  });

  it("getAvailablePaymentMethods NEVER returns vnpay, zalopay, vietqr, or card", () => {
    const filtered = getAvailablePaymentMethods({
      enabled_payment_methods: ["vnpay", "zalopay", "vietqr", "card", "MOMO", "  simulated  ", "apple_pay"]
    });
    assert.deepEqual(filtered, ["momo", "simulated"]);
    assert.ok(!filtered.includes("vnpay"));
    assert.ok(!filtered.includes("zalopay"));
    assert.ok(!filtered.includes("vietqr"));
    assert.ok(!filtered.includes("card"));

    assert.deepEqual(
      getAvailablePaymentMethods({ enabled_payment_methods: ["vnpay", "zalopay", "vietqr", "card"] }),
      []
    );
    assert.deepEqual(getAvailablePaymentMethods(null), []);
  });

  it("returns safe offline fallback when network fails", async () => {
    configureApiClient({
      fetchImpl: async () => {
        throw new Error("Network offline");
      }
    });

    const config = await fetchAppConfig();
    assert.equal(config.maintenance_mode, false);
    assert.deepEqual(config.update, { required: false, recommended: false });
    assert.deepEqual(config.enabled_payment_methods, ["momo"]);
    assert.notEqual(config, DEFAULT_OFFLINE_APP_CONFIG);
  });
});

describe("authClient — email, phone, Google, Apple Private Relay, logout & account deletion", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.0.0",
      platform: "ios",
      onUnauthorized: undefined
    });
  });

  it("logs in with email and persists tokens + profile only in secureStorage", async () => {
    configureApiClient({
      fetchImpl: async (url, init) => {
        assert.equal(url, "https://api.mio.test/api/v1/auth/login");
        assert.equal(init.method, "POST");
        assert.deepEqual(JSON.parse(init.body), {
          identifier: "buyer@mio.vn",
          password: "Password123"
        });
        return makeJsonResponse({
          success: true,
          data: {
            user: { id: "user-1", email: "buyer@mio.vn", phone: "0901234567" },
            profile: {
              id: "user-1",
              email: "buyer@mio.vn",
              full_name: "Nguyễn Văn A",
              phone: "0901234567",
              avatar_url: null,
              role: "customer",
              status: "active"
            },
            session: {
              access_token: "jwt-access-1",
              refresh_token: "jwt-refresh-1-1234567890",
              expires_at: 1999999999,
              token_type: "bearer"
            }
          }
        });
      }
    });

    const session = await loginWithEmail("  buyer@mio.vn ", "Password123");
    assert.equal(session.access_token, "jwt-access-1");
    assert.equal(session.user.full_name, "Nguyễn Văn A");

    const stored = await getStoredSession();
    assert.equal(stored.accessToken, "jwt-access-1");
    assert.equal(stored.refreshToken, "jwt-refresh-1-1234567890");
    assert.equal(stored.user.email, "buyer@mio.vn");
  });

  it("registers customer, handles phone OTP, and starts Google OAuth with mio:// callback", async () => {
    configureApiClient({
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        if (url.endsWith("/auth/register/customer")) {
          assert.equal(body.terms_accepted, true);
          assert.equal(body.email, "new@mio.vn");
          return makeJsonResponse({
            success: true,
            data: {
              access_token: "reg-access",
              refresh_token: "reg-refresh-1234567890",
              user: { id: "u-reg", email: "new@mio.vn", full_name: "Lê B", phone: "0909000111", avatar_url: null, role: "customer", status: "active" }
            }
          }, 201);
        }
        if (url.endsWith("/auth/phone/otp")) {
          assert.equal(body.phone, "0909000111");
          return makeJsonResponse({
            success: true,
            data: { phone: "+84909000111", channel: "sms", expires_in_seconds: 300, otp_sent: true }
          });
        }
        if (url.endsWith("/auth/phone/verify")) {
          assert.deepEqual(body, { phone: "0909000111", otp: "123456" });
          return makeJsonResponse({
            success: true,
            data: {
              session: { access_token: "otp-access", refresh_token: "otp-refresh-1234567890" },
              profile: { id: "u-otp", email: null, full_name: "Khách OTP", phone: "0909000111", avatar_url: null, role: "customer", status: "active" }
            }
          });
        }
        if (url.endsWith("/auth/google/start")) {
          assert.deepEqual(body, { redirect_to: "mio://auth/callback" });
          return makeJsonResponse({
            success: true,
            data: { provider: "google", auth_url: "https://accounts.google.com/o/oauth2/auth", redirect_to: "mio://auth/callback" }
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    });

    const reg = await registerCustomer({
      full_name: "Lê B",
      email: "NEW@mio.vn",
      phone: "0909000111",
      password: "Password123",
      terms_accepted: true
    });
    assert.equal(reg.access_token, "reg-access");

    const otpSent = await requestPhoneOtp("0909000111");
    assert.equal(otpSent.otp_sent, true);

    const otpSession = await verifyPhoneOtp("0909000111", "123456");
    assert.equal(otpSession.access_token, "otp-access");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "otp-access");

    const google = await startGoogleOAuth();
    assert.equal(google.redirect_to, "mio://auth/callback");
    assert.deepEqual(
      parseOAuthCallbackUrl("mio://auth/callback#access_token=tok_a&refresh_token=tok_r&expires_at=12345"),
      { access_token: "tok_a", refresh_token: "tok_r", expires_at: 12345 }
    );
  });

  it("verifies Apple Sign-In with SHA-256 nonce and Private Relay email", async () => {
    const relayEmail = "d9x7k2m4@privaterelay.appleid.com";
    configureApiClient({
      fetchImpl: async (url, init) => {
        assert.equal(url, "https://api.mio.test/api/v1/auth/apple/verify");
        assert.deepEqual(JSON.parse(init.body), {
          identity_token: "apple.identity.jwt.token.payload.signature",
          nonce: "raw-nonce-uuid-1234",
          full_name: "Trần Minh Anh"
        });
        return makeJsonResponse({
          success: true,
          data: {
            user: { id: "apple-user-1", email: relayEmail, phone: "" },
            profile: {
              id: "apple-user-1",
              email: relayEmail,
              full_name: "Trần Minh Anh",
              phone: null,
              avatar_url: null,
              role: "customer",
              status: "active"
            },
            session: {
              access_token: "apple-jwt-access",
              refresh_token: "apple-jwt-refresh-1234567890",
              expires_at: 2000000000,
              token_type: "bearer"
            },
            is_private_relay: true
          }
        });
      }
    });

    const result = await signInWithAppleNative({
      identity_token: "apple.identity.jwt.token.payload.signature",
      nonce: "raw-nonce-uuid-1234",
      full_name: "Trần Minh Anh"
    });

    assert.equal(result.is_private_relay, true);
    assert.equal(result.user.email, relayEmail);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "apple-jwt-access");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), "apple-jwt-refresh-1234567890");
  });

  it("fetches /profile/me and wipes secureStorage on logout even when server fails", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "active-jwt");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "active-refresh-1234567890");

    let logoutHit = false;
    configureApiClient({
      fetchImpl: async (url, init) => {
        if (url.endsWith("/profile/me")) {
          assert.equal(init.headers.Authorization, "Bearer active-jwt");
          return makeJsonResponse({
            success: true,
            data: { id: "u-me", email: "me@mio.vn", full_name: "Me", phone: null, avatar_url: null, role: "customer", status: "active" }
          });
        }
        if (url.endsWith("/auth/logout")) {
          logoutHit = true;
          return makeJsonResponse(
            { success: false, error: { code: "SERVER_ERROR", message: "Offline" } },
            500
          );
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    });

    const me = await fetchMyProfile();
    assert.equal(me.id, "u-me");
    assert.ok(await secureStorage.getItem(STORAGE_KEYS.USER_PROFILE));

    await logout();
    assert.equal(logoutHit, true);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.USER_PROFILE), null);
  });

  it("returns deletion blockers from checkAccountDeletion and wipes tokens after deleteMyAccount", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "del-jwt");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "del-refresh-1234567890");
    await secureStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify({ id: "u-del" }));

    configureApiClient({
      fetchImpl: async (url, init) => {
        assert.equal(init.headers.Authorization, "Bearer del-jwt");
        if (url.endsWith("/profile/me/delete-check")) {
          return makeJsonResponse({
            success: true,
            data: {
              eligible: false,
              blockers: [
                { code: "OPEN_CUSTOMER_ORDERS", message: "Bạn còn 2 đơn mua hàng đang mở.", count: 2 },
                { code: "STORE_WALLET_NON_ZERO", message: "Ví cửa hàng còn số dư 150.000đ.", balance_cents: 150000 },
                { code: "OPEN_COMPLAINTS", message: "Bạn còn 1 khiếu nại đang chờ giải quyết.", count: 1 },
                { code: "ADMIN_SELF_DELETE_FORBIDDEN", message: "Tài khoản quản trị viên không được tự xóa." }
              ]
            }
          });
        }
        if (url.endsWith("/profile/me/delete")) {
          assert.equal(init.method, "POST");
          assert.deepEqual(JSON.parse(init.body), {
            confirmation: "DELETE",
            reason: "Không còn nhu cầu sử dụng"
          });
          return makeJsonResponse({
            success: true,
            data: {
              deleted: true,
              deleted_at: "2026-11-27T12:00:00.000Z",
              retained_accounting_records: true
            }
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    });

    const check = await checkAccountDeletion();
    assert.equal(check.eligible, false);
    assert.equal(check.blockers.length, 4);
    assert.equal(check.blockers[0].code, "OPEN_CUSTOMER_ORDERS");
    assert.equal(check.blockers[1].balance_cents, 150000);

    const deleted = await deleteMyAccount("  Không còn nhu cầu sử dụng  ");
    assert.equal(deleted.deleted, true);
    assert.equal(deleted.retained_accounting_records, true);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.USER_PROFILE), null);
  });
});
