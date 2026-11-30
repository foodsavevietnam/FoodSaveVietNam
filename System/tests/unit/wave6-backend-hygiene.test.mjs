import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function runIsolated(code, extraEnv = {}) {
  const result = spawnSync(process.execPath, ['--input-type=commonjs', '-e', code], {
    cwd: repoRoot,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || 'Isolated Wave 6C test failed.');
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
    CORS_ORIGINS: ['https://makeitorganized.netlify.app'],
    SOCKET_CORS_ORIGINS: ['https://makeitorganized.netlify.app'],
    PUBLIC_SITE_URL: 'https://makeitorganized.netlify.app/FOODSAVE_USER.html',
    RATE_LIMIT_WINDOW_MS: 60000,
    RATE_LIMIT_MAX_REQUESTS: 120,
    VOLUNTEER_TOKEN_SECRET: 'wave6-test-volunteer-hmac-secret-32-chars',
    NEON_ACTIVITY_ENABLED: false,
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
  };
  mockModule('./dist/config/env.js', { env: fakeEnv });
`;

test('phone.ts normalizes VN and international numbers, SMS E.164, and lookup variants', () => {
  runIsolated(`
    const assert = require('node:assert/strict');
    const {
      normalizePhone,
      normalizePhoneForSms,
      vnPhoneLookupVariants,
    } = require('./dist/utils/phone.js');

    // normalizePhone: VN formats collapse to leading 0
    assert.equal(normalizePhone('0901234567'), '0901234567');
    assert.equal(normalizePhone('+84 901 234 567'), '0901234567');
    assert.equal(normalizePhone('84901234567'), '0901234567');
    assert.equal(normalizePhone(' 090-123.4567 '), '0901234567');
    assert.equal(normalizePhone('+1 555 123 4567'), '+15551234567');

    // normalizePhoneForSms: E.164 with +84 for VN numbers
    assert.equal(normalizePhoneForSms('0901234567'), '+84901234567');
    assert.equal(normalizePhoneForSms('+84 901 234 567'), '+84901234567');
    assert.equal(normalizePhoneForSms('84901234567'), '+84901234567');
    assert.equal(normalizePhoneForSms('901234567'), '+84901234567');
    assert.equal(normalizePhoneForSms('+1 555 123 4567'), '+15551234567');

    // vnPhoneLookupVariants: includes 0..., 84..., +84...
    for (const input of ['0901234567', '+84 901 234 567', '84901234567', '901234567']) {
      const variants = vnPhoneLookupVariants(input);
      assert.ok(variants.includes('0901234567'), 'missing 0-prefix for ' + input);
      assert.ok(variants.includes('84901234567'), 'missing 84-prefix for ' + input);
      assert.ok(variants.includes('+84901234567'), 'missing +84-prefix for ' + input);
    }
  `);
});

test('distanceKmBetween delegates to canonical haversineM / 1000 across HCMC/Hanoi coordinates', () => {
  runIsolated(`
    const assert = require('node:assert/strict');
    const { distanceKmBetween } = require('./dist/utils/geoDistance.js');
    const { haversineM } = require('./dist/core/geo/distance.js');

    const pairs = [
      // HCMC Ben Thanh -> Hanoi Hoan Kiem
      [
        { latitude: 10.7725, longitude: 106.6980 },
        { latitude: 21.0285, longitude: 105.8542 },
      ],
      // HCMC District 1 -> Thu Duc
      [
        { latitude: 10.7769, longitude: 106.7009 },
        { latitude: 10.8494, longitude: 106.7537 },
      ],
      // Identical coordinates
      [
        { latitude: 21.0285, longitude: 105.8542 },
        { latitude: 21.0285, longitude: 105.8542 },
      ],
    ];

    for (const [from, to] of pairs) {
      const actualKm = distanceKmBetween(from, to);
      const expectedKm = haversineM(
        { lat: from.latitude, lng: from.longitude },
        { lat: to.latitude, lng: to.longitude }
      ) / 1000;
      assert.equal(actualKm, expectedKm);
    }
  `);
});

test('createVolunteerOrCustomerAuth preserves locationActor and pushActor locals and rejections', () => {
  runIsolated(`
    ${baseMockHelper}
    const { AppError } = require('./dist/utils/appError.js');
    const { ERROR_CODES } = require('./dist/constants/errors.js');
    const { HTTP_STATUS } = require('./dist/constants/http.js');

    mockModule('./dist/middlewares/authMiddleware.js', {
      authMiddleware: (req, _res, next) => {
        if (!req.user) {
          next(new AppError('Unauthorized', HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.AUTH_INVALID_TOKEN));
          return;
        }
        next();
      },
      requireRoles: (...roles) => (req, _res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
          next(new AppError('Forbidden', HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN));
          return;
        }
        next();
      },
    });

    mockModule('./dist/middlewares/volunteerAuth.js', {
      assertVolunteerActive: async () => undefined,
    });

    const { createVolunteerToken } = require('./dist/utils/volunteerToken.js');
    const { locationActor } = require('./dist/middlewares/locationAuth.js');
    const { pushActor } = require('./dist/middlewares/pushAuth.js');

    const runMw = (mw, req) => new Promise((resolve) => {
      const res = { locals: {} };
      mw(req, res, (err) => resolve({ err, locals: res.locals }));
    });

    (async () => {
      // 1. Verified OTP volunteer token
      const otpToken = createVolunteerToken('vol-123', 'charity-1', 'otp');
      const locVol = await runMw(locationActor, { headers: { authorization: 'Bearer ' + otpToken } });
      assert.equal(locVol.err, undefined);
      assert.deepEqual(locVol.locals.locationActor, { kind: 'volunteer', id: 'vol-123' });

      const pushVol = await runMw(pushActor, { headers: { authorization: 'Bearer ' + otpToken } });
      assert.equal(pushVol.err, undefined);
      assert.deepEqual(pushVol.locals.pushOwner, { kind: 'volunteer', id: 'vol-123' });

      // 2. Unverified demo volunteer token rejected in production with exact messages
      const demoToken = createVolunteerToken('vol-demo', 'charity-1', 'demo');
      const locDemo = await runMw(locationActor, { headers: { authorization: 'Bearer ' + demoToken } });
      assert.equal(locDemo.err?.statusCode, 403);
      assert.equal(locDemo.err?.code, ERROR_CODES.AUTH_VERIFICATION_REQUIRED);
      assert.equal(locDemo.err?.message, 'Phiên tình nguyện viên cần xác minh OTP để chia sẻ vị trí.');

      const pushDemo = await runMw(pushActor, { headers: { authorization: 'Bearer ' + demoToken } });
      assert.equal(pushDemo.err?.statusCode, 403);
      assert.equal(pushDemo.err?.code, ERROR_CODES.AUTH_VERIFICATION_REQUIRED);
      assert.equal(pushDemo.err?.message, 'Phiên tình nguyện viên cần xác minh OTP để đăng ký thông báo.');

      // 3. Authenticated customer assigns exact locals keys
      const locCust = await runMw(locationActor, { headers: {}, user: { id: 'cust-9', role: 'customer' } });
      assert.equal(locCust.err, undefined);
      assert.deepEqual(locCust.locals.locationActor, { kind: 'customer', id: 'cust-9' });

      const pushCust = await runMw(pushActor, { headers: {}, user: { id: 'cust-9', role: 'customer' } });
      assert.equal(pushCust.err, undefined);
      assert.deepEqual(pushCust.locals.pushOwner, { kind: 'user', id: 'cust-9' });

      // 4. Non-customer role rejected with 403
      for (const role of ['partner', 'charity', 'admin']) {
        const locReject = await runMw(locationActor, { headers: {}, user: { id: 'u-' + role, role } });
        assert.equal(locReject.err?.statusCode, 403);
        assert.equal(locReject.err?.code, ERROR_CODES.AUTH_FORBIDDEN);

        const pushReject = await runMw(pushActor, { headers: {}, user: { id: 'u-' + role, role } });
        assert.equal(pushReject.err?.statusCode, 403);
        assert.equal(pushReject.err?.code, ERROR_CODES.AUTH_FORBIDDEN);
      }
    })().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  `);
});

test('partnerRoutes.ts has zero import from ./adminRoutes and shares voucherBodySchema from voucherSchemas.ts', () => {
  const partnerSource = readFileSync(path.join(repoRoot, 'Web', 'BE', 'src', 'routes', 'partnerRoutes.ts'), 'utf8');
  assert.doesNotMatch(partnerSource, /from\s+["']\.\/adminRoutes["']/);
  assert.match(partnerSource, /from\s+["']\.\.\/schemas\/voucherSchemas["']/);

  runIsolated(`
    const assert = require('node:assert/strict');
    const { voucherBodySchema } = require('./dist/schemas/voucherSchemas.js');
    const parsed = voucherBodySchema.safeParse({
      code: 'SAVE20',
      name: 'Giam 20%',
      percent_off: 20,
      starts_at: '2026-01-01T00:00:00+07:00',
      expires_at: '2026-12-31T23:59:59+07:00',
    });
    assert.equal(parsed.success, true);
  `);
});
