import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

Object.assign(process.env, {
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-secret-key",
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(import.meta.url);
const { FakeDb } = require("../../scripts/fake-supabase");

let db = new FakeDb();
let fromHook = null;
const GOOD_CODE = "246810";

const sb = require("../../../dist/config/supabase");
sb.supabaseAdmin = {
  from: (name) => (fromHook ? fromHook(name, () => db.from(name)) : db.from(name)),
  rpc: (name, args) => db.rpc(name, args),
  auth: {
    admin: {
      signOut: async () => ({ error: null }),
      deleteUser: async () => ({ data: null, error: null })
    }
  }
};
sb.supabaseAuth = {
  auth: {
    signInWithOtp: async () => ({ data: {}, error: null }),
    verifyOtp: async ({ email, token, type }) => {
      if (type === "email" && token === GOOD_CODE) {
        return { data: { user: { id: `auth-${email}`, email }, session: { access_token: "sess-otp" } }, error: null };
      }
      return { data: { user: null, session: null }, error: { message: "Invalid OTP" } };
    },
    getUser: async () => ({ data: { user: null }, error: { message: "Invalid token" } })
  }
};
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;

const { app } = require("../../../dist/app");
const { env } = require("../../../dist/config/env");
const {
  REFRESH_TTL_SECONDS,
  TOKEN_TTL_SECONDS,
  createSelectionToken,
  createVolunteerRefreshToken,
  createVolunteerToken,
  hashVolunteerRefreshToken,
  verifySelectionToken,
  verifyVolunteerRefreshToken,
  verifyVolunteerToken
} = require("../../../dist/utils/volunteerToken");
const { volunteerService } = require("../../../dist/services/volunteerService");
const {
  volunteerRefreshBodySchema,
  volunteerLogoutBodySchema
} = require("../../../dist/routes/volunteerRoutes");

const VOL_1 = "11111111-1111-4111-8111-111111111111";
const VOL_2 = "22222222-2222-4222-8222-222222222222";
const CHARITY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHARITY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let server;
let baseUrl;

const postVolunteer = (subpath, body) =>
  fetch(`${baseUrl}/api/v1/volunteer${subpath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

const refreshRows = () => db.table("volunteer_refresh_sessions");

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
  db.unique.auth_otp_attempts = ["key"];
  db.unique.volunteer_refresh_sessions = ["id"];
  fromHook = null;
  db.seed("charity_profiles", [
    { id: CHARITY_A, owner_id: "owner-a", name: "Tổ chức A" },
    { id: CHARITY_B, owner_id: "owner-b", name: "Tổ chức B" }
  ]);
  db.seed("volunteers", [
    { id: VOL_1, charity_id: CHARITY_A, full_name: "TNV Một", phone: "0901234567", email: "tnv1@mio.vn", status: "active", charity_profiles: { name: "Tổ chức A" } },
    { id: VOL_2, charity_id: CHARITY_B, full_name: "TNV Hai", phone: "0909999999", email: "multi@mio.vn", status: "active", charity_profiles: { name: "Tổ chức B" } },
    { id: "33333333-3333-4333-8333-333333333333", charity_id: CHARITY_A, full_name: "TNV Đa Nơi", phone: "0909999999", email: "multi@mio.vn", status: "active", charity_profiles: { name: "Tổ chức A" } }
  ]);
});

test("volunteer refresh token: 30d TTL, SHA-256 hashing, fallback secret, and strict domain separation", () => {
  assert.equal(TOKEN_TTL_SECONDS, 12 * 60 * 60);
  assert.equal(REFRESH_TTL_SECONDS, 30 * 24 * 60 * 60);

  const nowSec = Math.floor(Date.now() / 1000);
  const refresh = createVolunteerRefreshToken(SESSION_1, VOL_1, CHARITY_A, "otp");
  const access = createVolunteerToken(VOL_1, CHARITY_A, "otp");
  const select = createSelectionToken("tnv1@mio.vn");

  const verified = verifyVolunteerRefreshToken(refresh);
  assert.ok(verified);
  assert.equal(verified.sid, SESSION_1);
  assert.equal(verified.vid, VOL_1);
  assert.equal(verified.cid, CHARITY_A);
  assert.equal(verified.amr, "otp");
  assert.ok(verified.exp >= nowSec + REFRESH_TTL_SECONDS - 5);
  assert.ok(verified.exp <= nowSec + REFRESH_TTL_SECONDS + 5);

  // Domain separation: access/selection tokens fail verifyVolunteerRefreshToken, refresh token fails verifyVolunteerToken/verifySelectionToken
  assert.equal(verifyVolunteerRefreshToken(access), null);
  assert.equal(verifyVolunteerRefreshToken(select), null);
  assert.equal(verifyVolunteerToken(refresh), null);
  assert.equal(verifySelectionToken(refresh), null);

  // Tampered signature fails verification
  assert.equal(verifyVolunteerRefreshToken(`${refresh}x`), null);

  // Legacy secret fallback when VOLUNTEER_TOKEN_SECRET is enabled later
  const prevSecret = env.VOLUNTEER_TOKEN_SECRET;
  try {
    env.VOLUNTEER_TOKEN_SECRET = undefined;
    const legacyRefresh = createVolunteerRefreshToken(SESSION_1, VOL_1, CHARITY_A, "otp");
    env.VOLUNTEER_TOKEN_SECRET = "dedicated-volunteer-secret-key-32chars!!";
    const newRefresh = createVolunteerRefreshToken(SESSION_1, VOL_1, CHARITY_A, "otp");

    assert.equal(verifyVolunteerRefreshToken(legacyRefresh)?.sid, SESSION_1);
    assert.equal(verifyVolunteerRefreshToken(newRefresh)?.sid, SESSION_1);
    assert.equal(verifyVolunteerToken(newRefresh), null);
  } finally {
    env.VOLUNTEER_TOKEN_SECRET = prevSecret;
  }

  // SHA-256 hex hash never stores raw token
  const expectedHash = crypto.createHash("sha256").update(refresh).digest("hex");
  const actualHash = hashVolunteerRefreshToken(refresh);
  assert.equal(actualHash, expectedHash);
  assert.match(actualHash, /^[0-9a-f]{64}$/);
  assert.notEqual(actualHash, refresh);
});

test("verifyOtp, selectVolunteer, and demo login return additive refresh_token and persist hashed session", async () => {
  // 1. Single-match verifyOtp
  const otpSession = await volunteerService.verifyOtp("tnv1@mio.vn", GOOD_CODE);
  assert.ok(otpSession.token);
  assert.ok(otpSession.refresh_token);
  assert.equal(otpSession.expires_in, 43200);
  assert.equal(otpSession.refresh_expires_in, 2592000);
  assert.deepEqual(otpSession.volunteer, {
    id: VOL_1,
    full_name: "TNV Một",
    phone: "0901234567",
    charity_name: "Tổ chức A"
  });

  assert.equal(refreshRows().length, 1);
  assert.equal(refreshRows()[0].volunteer_id, VOL_1);
  assert.equal(refreshRows()[0].charity_id, CHARITY_A);
  assert.equal(refreshRows()[0].amr, "otp");
  assert.equal(refreshRows()[0].token_hash, hashVolunteerRefreshToken(otpSession.refresh_token));
  assert.equal(JSON.stringify(refreshRows()[0]).includes(otpSession.refresh_token), false);

  // 2. Multi-charity verifyOtp -> selectVolunteer
  const multi = await volunteerService.verifyOtp("multi@mio.vn", GOOD_CODE);
  assert.ok(multi.selection_token);
  const selected = await volunteerService.selectVolunteer(multi.selection_token, VOL_2);
  assert.ok(selected.token);
  assert.ok(selected.refresh_token);
  assert.equal(selected.expires_in, 43200);
  assert.equal(selected.refresh_expires_in, 2592000);
  assert.equal(selected.volunteer.id, VOL_2);
  assert.equal(refreshRows().length, 2);

  // 3. Demo login (when DEMO_MODE = true)
  const prevDemo = env.DEMO_MODE;
  env.DEMO_MODE = true;
  try {
    const demoSession = await volunteerService.login("0901234567");
    assert.ok(demoSession.token);
    assert.ok(demoSession.refresh_token);
    assert.equal(demoSession.expires_in, 43200);
    assert.equal(demoSession.refresh_expires_in, 2592000);
    assert.equal(verifyVolunteerRefreshToken(demoSession.refresh_token)?.amr, "demo");
    assert.equal(refreshRows().length, 3);
  } finally {
    env.DEMO_MODE = prevDemo;
  }
});

test("POST /volunteer/refresh rotates session, revokes old token, rejects reuse (401) and deactivated volunteer (403)", async () => {
  const initial = await volunteerService.verifyOtp("tnv1@mio.vn", GOOD_CODE);
  const oldSessionId = verifyVolunteerRefreshToken(initial.refresh_token).sid;

  // Schema validation rejects short token or unknown fields
  const badShort = await postVolunteer("/refresh", { refresh_token: "short" });
  assert.equal(badShort.status, 422);
  const badExtra = await postVolunteer("/refresh", { refresh_token: initial.refresh_token, extra: true });
  assert.equal(badExtra.status, 422);

  // Access token passed to /refresh is rejected with 401 AUTH_INVALID_TOKEN
  const accessAttempt = await postVolunteer("/refresh", { refresh_token: initial.token });
  assert.equal(accessAttempt.status, 401);
  assert.equal((await accessAttempt.json()).error.code, "AUTH_INVALID_TOKEN");

  // Valid rotation via HTTP endpoint
  const res = await postVolunteer("/refresh", {
    refresh_token: initial.refresh_token,
    device_info: "iOS 18.1 / MIOVolunteer 1.0.0"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.expires_in, 43200);
  assert.equal(body.data.refresh_expires_in, 2592000);
  assert.ok(verifyVolunteerToken(body.data.token));
  const rotatedPayload = verifyVolunteerRefreshToken(body.data.refresh_token);
  assert.ok(rotatedPayload);
  assert.notEqual(rotatedPayload.sid, oldSessionId);

  // Old session row is marked revoked_at; new session row has device_info and null revoked_at
  const oldRow = refreshRows().find((r) => r.id === oldSessionId);
  const newRow = refreshRows().find((r) => r.id === rotatedPayload.sid);
  assert.ok(oldRow.revoked_at);
  assert.equal(newRow.revoked_at ?? null, null);
  assert.equal(newRow.device_info, "iOS 18.1 / MIOVolunteer 1.0.0");

  // Reusing old rotated refresh_token fails with 401 AUTH_INVALID_TOKEN
  const replay = await postVolunteer("/refresh", { refresh_token: initial.refresh_token });
  assert.equal(replay.status, 401);
  assert.equal((await replay.json()).error.code, "AUTH_INVALID_TOKEN");

  // Demo refresh token rejected with 403 AUTH_VERIFICATION_REQUIRED when DEMO_MODE = false
  let demoRefreshToken;
  env.DEMO_MODE = true;
  try {
    demoRefreshToken = (await volunteerService.login("0901234567")).refresh_token;
  } finally {
    env.DEMO_MODE = false;
  }
  const demoBlocked = await postVolunteer("/refresh", { refresh_token: demoRefreshToken });
  assert.equal(demoBlocked.status, 403);
  assert.equal((await demoBlocked.json()).error.code, "AUTH_VERIFICATION_REQUIRED");

  // Deactivated volunteer rejected with 403 AUTH_FORBIDDEN
  db.table("volunteers").find((v) => v.id === VOL_1).status = "inactive";
  const inactiveRes = await postVolunteer("/refresh", { refresh_token: body.data.refresh_token });
  assert.equal(inactiveRes.status, 403);
  assert.equal((await inactiveRes.json()).error.code, "AUTH_FORBIDDEN");
});

test("POST /volunteer/logout revokes session idempotently and blocks subsequent refresh", async () => {
  const initial = await volunteerService.verifyOtp("tnv1@mio.vn", GOOD_CODE);
  const sid = verifyVolunteerRefreshToken(initial.refresh_token).sid;

  const out1 = await postVolunteer("/logout", { refresh_token: initial.refresh_token });
  assert.equal(out1.status, 200);
  assert.deepEqual(await out1.json(), { success: true, data: { logged_out: true } });
  assert.ok(refreshRows().find((r) => r.id === sid).revoked_at);

  // Subsequent refresh fails with 401
  const afterLogout = await postVolunteer("/refresh", { refresh_token: initial.refresh_token });
  assert.equal(afterLogout.status, 401);
  assert.equal((await afterLogout.json()).error.code, "AUTH_INVALID_TOKEN");

  // Second logout or invalid token logout remains idempotent 200 { logged_out: true }
  const out2 = await postVolunteer("/logout", { refresh_token: initial.refresh_token });
  assert.equal(out2.status, 200);
  assert.deepEqual(await out2.json(), { success: true, data: { logged_out: true } });

  const outInvalid = await postVolunteer("/logout", { refresh_token: "invalid-token-value-at-least-20-chars" });
  assert.equal(outInvalid.status, 200);
  assert.deepEqual(await outInvalid.json(), { success: true, data: { logged_out: true } });
});

test("missing volunteer_refresh_sessions table (42P01 and PGRST205) degrades gracefully without 500", async () => {
  for (const code of ["42P01", "PGRST205"]) {
    fromHook = (name, real) => {
      if (name !== "volunteer_refresh_sessions") return real();
      const err = { code, message: "relation public.volunteer_refresh_sessions does not exist" };
      const q = {
        insert: () => q,
        select: () => q,
        update: () => q,
        eq: () => q,
        is: () => q,
        maybeSingle: () => q,
        then: (resolve) => resolve({ data: null, error: err })
      };
      return q;
    };

    const issued = await volunteerService.verifyOtp("tnv1@mio.vn", GOOD_CODE);
    assert.ok(issued.token, code);
    assert.ok(issued.refresh_token, code);
    assert.equal(issued.expires_in, 43200, code);
    assert.equal(issued.refresh_expires_in, 2592000, code);

    const rotated = await volunteerService.refreshSession(issued.refresh_token, "Android 15");
    assert.ok(rotated.token, code);
    assert.ok(rotated.refresh_token, code);
    assert.notEqual(rotated.refresh_token, issued.refresh_token, code);

    const loggedOut = await volunteerService.logoutSession(rotated.refresh_token);
    assert.deepEqual(loggedOut, { logged_out: true }, code);

    // Reset OTP send/verify state for next loop iteration
    db.table("auth_otp_attempts").length = 0;
  }
});

test("Universal Links, App Links, netlify.toml headers, and Wave 8 OpenAPI generator definitions are valid", () => {
  const aasaRaw = fs.readFileSync(path.join(ROOT, "Web", "FE", ".well-known", "apple-app-site-association"), "utf8");
  const aasa = JSON.parse(aasaRaw);
  assert.deepEqual(aasa.applinks.apps, []);
  assert.equal(aasa.applinks.details.length, 2);
  assert.deepEqual(aasa.applinks.details[0].appIDs, ["TEAMID_PLACEHOLDER.vn.mio.foodsave"]);
  assert.deepEqual(aasa.applinks.details[1].appIDs, ["TEAMID_PLACEHOLDER.vn.mio.partner"]);
  const buyerPaths = aasa.applinks.details[0].components.map((c) => c["/"]);
  assert.deepEqual(buyerPaths, [
    "/FOODSAVE_APP.html",
    "/FOODSAVE_USER.html",
    "/orders/*",
    "/deals/*",
    "/stores/*",
    "/auth/callback"
  ]);
  const partnerPaths = aasa.applinks.details[1].components.map((c) => c["/"]);
  assert.deepEqual(partnerPaths, [
    "/FOODSAVE_PARTNER.html",
    "/FOODSAVE_CHARITY.html",
    "/FOODSAVE_VOLUNTEER.html",
    "/partner/*",
    "/tinh-nguyen/*"
  ]);

  const assetLinksRaw = fs.readFileSync(path.join(ROOT, "Web", "FE", ".well-known", "assetlinks.json"), "utf8");
  const assetLinks = JSON.parse(assetLinksRaw);
  assert.equal(Array.isArray(assetLinks), true);
  assert.equal(assetLinks.length, 2);
  assert.deepEqual(assetLinks[0].relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(assetLinks[0].target.namespace, "android_app");
  assert.equal(assetLinks[0].target.package_name, "vn.mio.foodsave");
  assert.equal(assetLinks[0].target.sha256_cert_fingerprints.length, 1);
  assert.equal(assetLinks[1].target.package_name, "vn.mio.partner");

  const netlifyToml = fs.readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
  assert.match(
    netlifyToml,
    /\[\[headers\]\]\s+for\s*=\s*"\/\.well-known\/\*"\s+\[headers\.values\]\s+Content-Type\s*=\s*"application\/json"\s+Cache-Control\s*=\s*"public, max-age=3600"/
  );
  assert.match(netlifyToml, /\[context\.deploy-preview\.environment\]/);
  assert.match(netlifyToml, /\[functions\."automation-cron"\]/);

  // Schemas exported from volunteerRoutes and Wave 8 paths declared in scripts/gen-openapi.mjs
  assert.equal(volunteerRefreshBodySchema.safeParse({ refresh_token: "a".repeat(24), device_info: "iPhone" }).success, true);
  assert.equal(volunteerLogoutBodySchema.safeParse({ refresh_token: "a".repeat(24) }).success, true);

  const genOpenApiSource = fs.readFileSync(path.join(ROOT, "System", "scripts", "gen-openapi.mjs"), "utf8");
  for (const route of [
    "/auth/apple/start",
    "/auth/apple/verify",
    "/profile/me/delete-check",
    "/profile/me/delete",
    "/volunteer/refresh",
    "/volunteer/logout"
  ]) {
    assert.ok(genOpenApiSource.includes(`"${route}"`), `scripts/gen-openapi.mjs missing ${route}`);
  }
});
