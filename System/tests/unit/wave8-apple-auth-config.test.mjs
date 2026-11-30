import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

function runIsolated(code, extraEnv = {}) {
  const result = spawnSync(process.execPath, ["--input-type=commonjs", "-e", code], {
    cwd: repoRoot,
    env: { ...process.env, ...extraEnv },
    encoding: "utf8",
    timeout: 15000,
    windowsHide: true
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || "Isolated Wave 8A test failed.");
  return result.stdout;
}

const baseMockHelper = `
  const assert = require('node:assert/strict');
  function mockModule(rel, exports) {
    const resolved = require.resolve(rel);
    require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  }
  const fakeEnv = {
    NODE_ENV: 'production',
    PORT: 8080,
    API_BASE_PATH: '/api/v1',
    PASSWORD_RESET_REDIRECT_URL: 'https://makeitorganized.netlify.app/reset-password',
    GOOGLE_OAUTH_REDIRECT_URL: 'https://makeitorganized.netlify.app/FOODSAVE_USER.html',
    FACEBOOK_OAUTH_REDIRECT_URL: 'https://makeitorganized.netlify.app/FOODSAVE_USER.html',
    GOOGLE_OTP_EXPIRES_SECONDS: 600,
    PHONE_OTP_EXPIRES_SECONDS: 600,
    SUPABASE_URL: 'https://demo.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key-test',
    SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role-key-0123456789abcdef',
    CORS_ORIGINS: ['https://makeitorganized.netlify.app', 'https://app.mio.vn'],
    SOCKET_CORS_ORIGINS: ['https://makeitorganized.netlify.app'],
    PUBLIC_SITE_URL: 'https://makeitorganized.netlify.app/FOODSAVE_USER.html',
    RATE_LIMIT_WINDOW_MS: 60000,
    RATE_LIMIT_MAX_REQUESTS: 120,
    NEON_ACTIVITY_ENABLED: true,
    DEMO_MODE: false,
    ORDER_POLICY_TIME_SCALE: 1,
    PHOTO_REVIEW_MINUTES: 360,
    PHOTO_GPS_MAX_METERS: 500,
    PAYMENT_PROVIDER: 'simulated',
    PAYOUT_PROVIDER: 'manual',
    MOMO_API_BASE_URL: 'https://test-payment.momo.vn/v2/gateway/api',
    MOMO_PARTNER_CODE: 'MOMO',
    MOMO_REDIRECT_URL: 'https://makeitorganized.netlify.app/api/v1/orders/payments/momo/return',
    MOMO_IPN_URL: 'https://makeitorganized.netlify.app/api/v1/orders/payments/momo/webhook/mock',
    LOG_LEVEL: 'error',
    APP_MIN_VERSION_IOS: '1.0.0',
    APP_MIN_VERSION_ANDROID: '1.0.0',
    APP_LATEST_VERSION: '1.2.0',
    APP_MAINTENANCE_MODE: false,
    APPLE_SIGN_IN_ENABLED: false,
    FCM_PROJECT_ID: undefined,
    FCM_CLIENT_EMAIL: undefined,
    FCM_PRIVATE_KEY: undefined,
    APPLE_TEAM_ID: undefined,
    ANDROID_SHA256_CERT_FINGERPRINTS: undefined,
    VAPID_PUBLIC_KEY: undefined,
    VAPID_PRIVATE_KEY: undefined,
  };
  mockModule('./dist/config/env.js', { env: fakeEnv });
`;

test("Wave 8A.1: appleOAuthStartBodySchema and appleVerifyBodySchema enforce strict validation and bounds", () => {
  const { appleOAuthStartBodySchema, appleVerifyBodySchema } = require("../../../dist/schemas/authSchemas.js");

  // appleOAuthStartBodySchema: optional URL, rejects unknown fields (.strict()) and invalid URLs
  assert.deepEqual(appleOAuthStartBodySchema.parse({}), {});
  assert.deepEqual(
    appleOAuthStartBodySchema.parse({ redirect_to: "  mio://auth/callback  " }),
    { redirect_to: "mio://auth/callback" }
  );
  assert.equal(appleOAuthStartBodySchema.safeParse({ extra_field: true }).success, false);
  assert.equal(appleOAuthStartBodySchema.safeParse({ redirect_to: "not-a-url" }).success, false);
  assert.equal(
    appleOAuthStartBodySchema.safeParse({ redirect_to: "https://app.mio.vn/" + "a".repeat(505) }).success,
    false
  );

  // appleVerifyBodySchema: min(20), max(8000), optional nonce/full_name, rejects unknown fields (.strict())
  const validToken = "eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1NiJ9.payload";
  assert.deepEqual(
    appleVerifyBodySchema.parse({
      identity_token: `  ${validToken}  `,
      nonce: "  nonce-1234  ",
      full_name: "  Tran Thi B  "
    }),
    {
      identity_token: validToken,
      nonce: "nonce-1234",
      full_name: "Tran Thi B"
    }
  );
  assert.equal(appleVerifyBodySchema.safeParse({ identity_token: "short-token" }).success, false);
  assert.equal(appleVerifyBodySchema.safeParse({ identity_token: validToken, nonce: "abc" }).success, false);
  assert.equal(appleVerifyBodySchema.safeParse({ identity_token: validToken, full_name: "   " }).success, false);
  assert.equal(appleVerifyBodySchema.safeParse({ identity_token: validToken, hacked: 1 }).success, false);
});

test("Wave 8A.2: startAppleOAuth blocks untrusted redirect_to origins and allows mio://auth/callback", () => {
  runIsolated(`
    ${baseMockHelper}
    const oauthCalls = [];
    mockModule('./dist/config/supabase.js', {
      supabaseAuth: {
        auth: {
          async signInWithOAuth(args) {
            oauthCalls.push(args);
            return {
              data: { url: 'https://appleid.apple.com/auth/authorize?redirect_uri=' + encodeURIComponent(args.options.redirectTo) },
              error: null,
            };
          },
        },
      },
      supabaseAdmin: {
        from() { return { insert: async () => ({ error: null }) }; },
      },
    });

    const { authService } = require('./dist/services/authService.js');
    (async () => {
      // Rejects untrusted domain and http in production
      for (const bad of ['https://evil.example/steal', 'http://app.mio.vn/cb', 'javascript:alert(1)']) {
        await assert.rejects(
          authService.startAppleOAuth({ redirect_to: bad }),
          (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR'
        );
      }
      assert.equal(oauthCalls.length, 0);

      // Allows mio://auth/callback deep link
      const mobileRes = await authService.startAppleOAuth({ redirect_to: 'mio://auth/callback' });
      assert.equal(mobileRes.provider, 'apple');
      assert.ok(mobileRes.url.includes(encodeURIComponent('mio://auth/callback')));
      assert.equal(oauthCalls[0].provider, 'apple');
      assert.equal(oauthCalls[0].options.redirectTo, 'mio://auth/callback');
      assert.equal(oauthCalls[0].options.skipBrowserRedirect, true);

      // Allows allowlisted HTTPS web origin
      const webRes = await authService.startAppleOAuth({ redirect_to: 'https://app.mio.vn/apple/callback' });
      assert.equal(webRes.provider, 'apple');
      assert.ok(webRes.url.includes(encodeURIComponent('https://app.mio.vn/apple/callback')));
    })().catch((err) => { console.error(err); process.exitCode = 1; });
  `);
});

test("Wave 8A.3: verifyAppleIdentityToken accepts Private Relay email, captures first-login full_name, blocks suspended/deleted with 403, and rejects invalid token with 401", () => {
  runIsolated(`
    ${baseMockHelper}
    const idTokenCalls = [];
    const profileStore = new Map();
    let mockAuthResponse = null;

    mockModule('./dist/config/supabase.js', {
      supabaseAuth: {
        auth: {
          async signInWithIdToken(args) {
            idTokenCalls.push(args);
            return mockAuthResponse;
          },
        },
      },
      supabaseAdmin: {
        auth: {
          admin: {
            async signOut() { return { error: null }; },
          },
        },
        from(table) {
          if (table === 'profiles') {
            let eqCol = null;
            let eqVal = null;
            let neqId = null;
            let pendingInsert = null;
            let pendingUpdate = null;
            const builder = {
              select() { return builder; },
              eq(col, val) { eqCol = col; eqVal = val; return builder; },
              neq(_col, val) { neqId = val; return builder; },
              insert(payload) { pendingInsert = payload; return builder; },
              update(payload) { pendingUpdate = payload; return builder; },
              async maybeSingle() {
                if (eqCol === 'id') {
                  return { data: profileStore.get(eqVal) ?? null, error: null };
                }
                if (eqCol === 'email') {
                  for (const row of profileStore.values()) {
                    if (row.email === eqVal && (!neqId || row.id !== neqId)) {
                      return { data: { id: row.id }, error: null };
                    }
                  }
                  return { data: null, error: null };
                }
                return { data: null, error: null };
              },
              async single() {
                if (pendingInsert) {
                  const created = {
                    points: 0,
                    rank: 'seed',
                    phone: null,
                    avatar_url: null,
                    terms_accepted_at: null,
                    marketing_opt_in: false,
                    created_at: '2026-01-01T00:00:00Z',
                    updated_at: '2026-01-01T00:00:00Z',
                    ...pendingInsert,
                  };
                  profileStore.set(created.id, created);
                  return { data: created, error: null };
                }
                if (pendingUpdate && eqCol === 'id') {
                  const cur = profileStore.get(eqVal);
                  const next = { ...cur, ...pendingUpdate };
                  profileStore.set(eqVal, next);
                  return { data: next, error: null };
                }
                return { data: profileStore.get(eqVal) ?? null, error: null };
              },
            };
            return builder;
          }
          if (table === 'customer_profiles') {
            return {
              select() { return this; },
              update() { return this; },
              eq() { return this; },
              async maybeSingle() { return { data: null, error: null }; },
              then(resolve) { resolve({ error: null }); },
            };
          }
          if (table === 'auth_audit_logs') {
            return { insert: async () => ({ error: null }) };
          }
          throw new Error('Unexpected table: ' + table);
        },
      },
    });

    const { authService } = require('./dist/services/authService.js');
    (async () => {
      // 1. Invalid Apple token -> 401 AUTH_INVALID_TOKEN
      mockAuthResponse = { data: { user: null, session: null }, error: { message: 'bad apple jwt' } };
      await assert.rejects(
        authService.verifyAppleIdentityToken({ identity_token: 'invalid-apple-identity-token-12345' }),
        (err) => err.statusCode === 401 && err.code === 'AUTH_INVALID_TOKEN'
      );

      // 2. First sign-in with Apple Private Relay email + full_name (trigger already created placeholder row with null full_name)
      profileStore.set('apple-u1', {
        id: 'apple-u1',
        role: 'customer',
        email: 'abcxyz@privaterelay.appleid.com',
        full_name: null,
        phone: null,
        avatar_url: null,
        points: 0,
        rank: 'seed',
        status: 'active',
        auth_provider: 'apple',
        metadata: {},
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      });
      mockAuthResponse = {
        data: {
          user: {
            id: 'apple-u1',
            email: 'abcxyz@privaterelay.appleid.com',
            phone: '',
            created_at: '2026-01-01T00:00:00Z',
            user_metadata: {},
          },
          session: {
            access_token: 'apple-access-1',
            refresh_token: 'apple-refresh-1',
            expires_at: 9999999999,
            token_type: 'bearer',
          },
        },
        error: null,
      };

      const firstLogin = await authService.verifyAppleIdentityToken({
        identity_token: 'valid-apple-identity-token-first-login',
        nonce: 'raw-nonce-1234',
        full_name: 'Nguyen Minh Anh',
      });
      assert.equal(firstLogin.is_private_relay, true);
      assert.equal(firstLogin.profile.full_name, 'Nguyen Minh Anh');
      assert.equal(firstLogin.user.id, 'apple-u1');
      assert.equal(firstLogin.session.access_token, 'apple-access-1');
      assert.equal(idTokenCalls.at(-1).nonce, 'raw-nonce-1234');

      // Subsequent sign-in does NOT overwrite an already-populated real full_name
      const secondLogin = await authService.verifyAppleIdentityToken({
        identity_token: 'valid-apple-identity-token-second-login',
        full_name: 'Should Not Overwrite',
      });
      assert.equal(secondLogin.profile.full_name, 'Nguyen Minh Anh');

      // 3. Suspended profile -> 403 AUTH_FORBIDDEN
      profileStore.set('apple-suspended', {
        ...profileStore.get('apple-u1'),
        id: 'apple-suspended',
        email: 'suspended@privaterelay.appleid.com',
        status: 'suspended',
      });
      mockAuthResponse = {
        data: {
          user: { id: 'apple-suspended', email: 'suspended@privaterelay.appleid.com', created_at: '2026-01-01T00:00:00Z', user_metadata: {} },
          session: { access_token: 'tok-sus', refresh_token: 'ref-sus', expires_at: 9999999999, token_type: 'bearer' },
        },
        error: null,
      };
      await assert.rejects(
        authService.verifyAppleIdentityToken({ identity_token: 'valid-apple-identity-token-suspended' }),
        (err) => err.statusCode === 403 && err.code === 'AUTH_FORBIDDEN'
      );

      // 4. Soft-deleted profile (deleted_at != null) -> 403 AUTH_FORBIDDEN
      profileStore.set('apple-deleted', {
        ...profileStore.get('apple-u1'),
        id: 'apple-deleted',
        email: 'deleted@privaterelay.appleid.com',
        status: 'active',
        deleted_at: '2026-06-01T00:00:00Z',
      });
      mockAuthResponse = {
        data: {
          user: { id: 'apple-deleted', email: 'deleted@privaterelay.appleid.com', created_at: '2026-01-01T00:00:00Z', user_metadata: {} },
          session: { access_token: 'tok-del', refresh_token: 'ref-del', expires_at: 9999999999, token_type: 'bearer' },
        },
        error: null,
      };
      await assert.rejects(
        authService.verifyAppleIdentityToken({ identity_token: 'valid-apple-identity-token-deleted' }),
        (err) => err.statusCode === 403 && err.code === 'AUTH_FORBIDDEN'
      );
    })().catch((err) => { console.error(err); process.exitCode = 1; });
  `);
});

test("Wave 8A.4: appConfigService.getConfig exposes accurate enabled_payment_methods and Wave 8 feature flags", () => {
  runIsolated(`
    ${baseMockHelper}
    const { appConfigService } = require('./dist/services/appConfigService.js');

    // Default simulated payment provider, Apple Sign-In disabled, FCM unconfigured
    let cfg = appConfigService.getConfig('1.2.0', 'ios');
    assert.deepEqual(cfg.enabled_payment_methods, ['simulated']);
    for (const unimplemented of ['vnpay', 'zalopay', 'vietqr']) {
      assert.equal(cfg.enabled_payment_methods.includes(unimplemented), false);
    }
    assert.equal(cfg.feature_flags.apple_sign_in_enabled, false);
    assert.equal(cfg.feature_flags.fcm_push_enabled, false);
    assert.equal(cfg.feature_flags.account_deletion_enabled, true);
    assert.equal(cfg.feature_flags.momo_payment_enabled, false);

    // Switch to momo + enable Apple Sign-In + configure all 3 FCM credentials
    fakeEnv.PAYMENT_PROVIDER = 'momo';
    fakeEnv.APPLE_SIGN_IN_ENABLED = true;
    fakeEnv.FCM_PROJECT_ID = 'mio-mobile-prod';
    fakeEnv.FCM_CLIENT_EMAIL = 'firebase-adminsdk@mio-mobile-prod.iam.gserviceaccount.com';
    fakeEnv.FCM_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----';

    cfg = appConfigService.getConfig('1.2.0', 'android');
    assert.deepEqual(cfg.enabled_payment_methods, ['momo']);
    for (const unimplemented of ['vnpay', 'zalopay', 'vietqr']) {
      assert.equal(cfg.enabled_payment_methods.includes(unimplemented), false);
    }
    assert.equal(cfg.feature_flags.momo_payment_enabled, true);
    assert.equal(cfg.feature_flags.apple_sign_in_enabled, true);
    assert.equal(cfg.feature_flags.fcm_push_enabled, true);
    assert.equal(cfg.feature_flags.account_deletion_enabled, true);
  `);
});
