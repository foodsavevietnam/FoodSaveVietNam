import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import test, { after, before } from "node:test";
import vm from "node:vm";

Object.assign(process.env, {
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
  AUTOMATION_ENABLED: "false"
});

const require = createRequire(import.meta.url);
const { FakeDb, installFakeAuthAdmin } = require("../../scripts/fake-supabase");

let db = new FakeDb();
let fakeTokens = new Map();
let fromHook = null;

const sb = require("../../../dist/config/supabase");
sb.supabaseAdmin = {
  from: (name) => (fromHook ? fromHook(name, () => db.from(name)) : db.from(name)),
  rpc: (name, args) => db.rpc(name, args),
  auth: { admin: installFakeAuthAdmin(() => db) }
};
sb.supabaseAuth = {
  auth: {
    getUser: async (token) => {
      const user = fakeTokens.get(token);
      if (!user) return { data: { user: null }, error: { message: "Invalid token" } };
      return { data: { user }, error: null };
    }
  }
};
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;

const { app } = require("../../../dist/app");
const {
  partnerOnboardingBodySchema,
  charityOnboardingBodySchema
} = require("../../../dist/schemas/onboardingSchemas");
const { onboardingService } = require("../../../dist/services/onboardingService");

const ADMIN_ID = "11111111-1111-4111-8111-111111111101";
const SUSPENDED_ID = "11111111-1111-4111-8111-111111111102";
const PARTNER_ID = "22222222-2222-4222-8222-222222222201";
const CHARITY_ID = "33333333-3333-4333-8333-333333333301";
const STORE_ID = "44444444-4444-4444-8444-444444444401";
const CHARITY_ROW_ID = "55555555-5555-4555-8555-555555555501";

let server;
let baseUrl = "";

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

const resetDb = () => {
  db = new FakeDb();
  fakeTokens = new Map();
  fromHook = null;
};

const reqJson = async (method, path, { token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
};

// 1. Zod schema privilege protection tests
test("partnerOnboardingBodySchema rejects privileged fields", () => {
  const valid = partnerOnboardingBodySchema.safeParse({
    full_name: "Nguyen Van A",
    email: "partner@example.com",
    phone: "0901234567",
    store_name: "Tiem Banh Xanh",
    address: "123 Le Loi, Q1",
    city: "TP.HCM",
    latitude: 10.77,
    longitude: 106.7
  });
  assert.equal(valid.success, true);

  for (const [key, value] of [
    ["role", "admin"],
    ["is_verified", true],
    ["commission_rate", 0],
    ["status", "active"],
    ["onboarding_status", "active"],
    ["points", 9999],
    ["rank", "Kim cuong"],
    ["red_ban_until", null]
  ]) {
    const res = partnerOnboardingBodySchema.safeParse({
      store_name: "Tiem Banh Xanh",
      [key]: value
    });
    assert.equal(res.success, false, `Expected partner schema to reject privileged field: ${key}`);
  }
});

test("charityOnboardingBodySchema rejects privileged fields", () => {
  const valid = charityOnboardingBodySchema.safeParse({
    name: "Mai Am Hoa Duong",
    email: "charity@example.com",
    phone: "0909876543",
    address: "45 Nguyen Trai",
    city: "TP.HCM",
    latitude: 10.76,
    longitude: 106.68,
    beneficiaries_count: 120
  });
  assert.equal(valid.success, true);

  for (const [key, value] of [
    ["role", "admin"],
    ["status", "active"],
    ["approved_by", "admin-id"],
    ["reviewed_at", new Date().toISOString()]
  ]) {
    const res = charityOnboardingBodySchema.safeParse({
      name: "Mai Am Hoa Duong",
      [key]: value
    });
    assert.equal(res.success, false, `Expected charity schema to reject privileged field: ${key}`);
  }
});

// 2. Onboarding service behavior tests
test("onboardingService blocks admin and suspended actors with 403", async () => {
  resetDb();
  await assert.rejects(
    () => onboardingService.submitPartnerOnboarding(
      { id: ADMIN_ID, email: "admin@mio.vn", role: "admin", status: "active" },
      { store_name: "Admin Store" }
    ),
    (err) => err?.statusCode === 403
  );
  await assert.rejects(
    () => onboardingService.submitPartnerOnboarding(
      { id: SUSPENDED_ID, email: "susp@mio.vn", role: "customer", status: "suspended" },
      { store_name: "Suspended Store" }
    ),
    (err) => err?.statusCode === 403
  );
  await assert.rejects(
    () => onboardingService.submitCharityOnboarding(
      { id: ADMIN_ID, email: "admin@mio.vn", role: "admin", status: "active" },
      { name: "Admin Charity" }
    ),
    (err) => err?.statusCode === 403
  );
  await assert.rejects(
    () => onboardingService.submitCharityOnboarding(
      { id: SUSPENDED_ID, email: "susp@mio.vn", role: "customer", status: "suspended" },
      { name: "Suspended Charity" }
    ),
    (err) => err?.statusCode === 403
  );
});

test("submitPartnerOnboarding creates pending records, preserves active approval, and resets rejected to pending", async () => {
  resetDb();
  db.seed("profiles", [{ id: PARTNER_ID, role: "customer", status: "pending", email: "p@mio.vn", points: 150, rank: "Tin cay" }]);

  // Initial submission
  const first = await onboardingService.submitPartnerOnboarding(
    { id: PARTNER_ID, email: "p@mio.vn", role: "customer", status: "pending" },
    {
      store_name: "Tiem Banh MIO",
      address: "123 Le Loi",
      district: "Quan 1",
      city: "TP.HCM",
      tax_code: "0312345678",
      representative_name: "Tran A"
    }
  );
  assert.equal(first.profile.role, "partner");
  assert.equal(first.profile.status, "pending");
  assert.equal(first.store.is_verified, false);
  assert.equal(first.store.status, "pending");
  assert.equal(first.partner_profile.onboarding_status, "pending");
  assert.equal(first.partner_profile.store_id, first.store.id);

  // Approved partner resubmits -> must preserve active status, is_verified, commission_rate
  resetDb();
  db.seed("profiles", [{ id: PARTNER_ID, role: "partner", status: "active", email: "p@mio.vn" }]);
  db.seed("stores", [{
    id: STORE_ID,
    owner_id: PARTNER_ID,
    name: "Old Name",
    slug: "old-slug",
    address: "Old Addr",
    city: "TP.HCM",
    is_verified: true,
    commission_rate: 12,
    rating: 4.9,
    status: "active"
  }]);
  db.seed("partner_profiles", [{ profile_id: PARTNER_ID, store_id: STORE_ID, onboarding_status: "active" }]);

  const approvedResubmit = await onboardingService.submitPartnerOnboarding(
    { id: PARTNER_ID, email: "p@mio.vn", role: "partner", status: "active" },
    { store_name: "New Name", address: "New Addr" }
  );
  assert.equal(approvedResubmit.profile.status, "active");
  assert.equal(approvedResubmit.store.name, "New Name");
  assert.equal(approvedResubmit.store.is_verified, true);
  assert.equal(approvedResubmit.store.commission_rate, 12);
  assert.equal(approvedResubmit.store.status, "active");
  assert.equal(approvedResubmit.partner_profile.onboarding_status, "active");

  // Rejected partner resubmits -> status resets from rejected to pending
  resetDb();
  db.seed("profiles", [{ id: PARTNER_ID, role: "partner", status: "rejected", email: "p@mio.vn" }]);
  db.seed("stores", [{
    id: STORE_ID,
    owner_id: PARTNER_ID,
    name: "Rejected Store",
    slug: "rejected-slug",
    address: "Old Addr",
    city: "TP.HCM",
    is_verified: false,
    status: "rejected"
  }]);

  const rejectedResubmit = await onboardingService.submitPartnerOnboarding(
    { id: PARTNER_ID, email: "p@mio.vn", role: "partner", status: "rejected" },
    { store_name: "Fixed Store", address: "Fixed Addr" }
  );
  assert.equal(rejectedResubmit.profile.status, "pending");
  assert.equal(rejectedResubmit.store.status, "pending");
  assert.equal(rejectedResubmit.partner_profile.onboarding_status, "pending");
});

test("active customer submitting partner or charity onboarding is set to pending (no auto-elevation)", async () => {
  // 1. Active customer -> partner onboarding must become pending
  resetDb();
  db.seed("profiles", [{ id: PARTNER_ID, role: "customer", status: "active", email: "cust-p@mio.vn" }]);

  const partnerResult = await onboardingService.submitPartnerOnboarding(
    { id: PARTNER_ID, email: "cust-p@mio.vn", role: "customer", status: "active" },
    { store_name: "New Partner Store", address: "10 Le Loi", city: "TP.HCM" }
  );
  assert.equal(partnerResult.profile.role, "partner");
  assert.equal(partnerResult.profile.status, "pending");
  assert.equal(partnerResult.partner_profile.onboarding_status, "pending");
  assert.equal(partnerResult.store.status, "pending");
  assert.equal(partnerResult.store.is_verified, false);

  // 2. Active customer -> charity onboarding must become pending
  resetDb();
  db.seed("profiles", [{ id: CHARITY_ID, role: "customer", status: "active", email: "cust-c@mio.vn" }]);

  const charityResult = await onboardingService.submitCharityOnboarding(
    { id: CHARITY_ID, email: "cust-c@mio.vn", role: "customer", status: "active" },
    { name: "New Charity Org", address: "20 Le Loi", city: "TP.HCM" }
  );
  assert.equal(charityResult.profile.role, "charity");
  assert.equal(charityResult.profile.status, "pending");
  assert.equal(charityResult.charity_profile.status, "pending");
});

test("submitCharityOnboarding creates deterministic slug, preserves active status, resets rejected, and handles missing geo columns", async () => {
  resetDb();
  db.seed("profiles", [{ id: CHARITY_ID, role: "customer", status: "pending", email: "c@mio.vn" }]);

  const expectedSlug = `charity-${CHARITY_ID.replace(/-/g, "")}`;
  const created = await onboardingService.submitCharityOnboarding(
    { id: CHARITY_ID, email: "c@mio.vn", role: "customer", status: "pending" },
    { name: "Mai Am A", address: "10 Nguyen Hue", latitude: 10.77, longitude: 106.7, beneficiaries_count: 80 }
  );
  assert.equal(created.profile.role, "charity");
  assert.equal(created.profile.status, "pending");
  assert.equal(created.charity_profile.slug, expectedSlug);
  assert.equal(created.charity_profile.status, "pending");

  // Active charity resubmission preserves status and existing slug
  resetDb();
  db.seed("profiles", [{ id: CHARITY_ID, role: "charity", status: "active", email: "c@mio.vn" }]);
  db.seed("charity_profiles", [{
    id: CHARITY_ROW_ID,
    owner_id: CHARITY_ID,
    name: "Mai Am A",
    slug: "custom-existing-slug",
    status: "active"
  }]);

  const activeResubmit = await onboardingService.submitCharityOnboarding(
    { id: CHARITY_ID, email: "c@mio.vn", role: "charity", status: "active" },
    { name: "Mai Am A Updated", slug: "ignored-new-slug", address: "20 Nguyen Hue" }
  );
  assert.equal(activeResubmit.profile.status, "active");
  assert.equal(activeResubmit.charity_profile.status, "active");
  assert.equal(activeResubmit.charity_profile.slug, "custom-existing-slug");

  // Rejected charity resubmission resets status to pending
  resetDb();
  db.seed("profiles", [{ id: CHARITY_ID, role: "charity", status: "rejected", email: "c@mio.vn" }]);
  db.seed("charity_profiles", [{
    id: CHARITY_ROW_ID,
    owner_id: CHARITY_ID,
    name: "Mai Am Rejected",
    slug: "rejected-charity-slug",
    status: "rejected"
  }]);

  const rejectedResubmit = await onboardingService.submitCharityOnboarding(
    { id: CHARITY_ID, email: "c@mio.vn", role: "charity", status: "rejected" },
    { name: "Mai Am Fixed" }
  );
  assert.equal(rejectedResubmit.charity_profile.status, "pending");
  assert.equal(rejectedResubmit.charity_profile.slug, "rejected-charity-slug");

  // Missing geo column (42703) fallback moves geo into metadata.location
  resetDb();
  db.seed("profiles", [{ id: CHARITY_ID, role: "customer", status: "pending", email: "c@mio.vn" }]);
  let insertAttempts = 0;
  fromHook = (table, fallback) => {
    const query = fallback();
    if (table !== "charity_profiles") return query;
    const origInsert = query.insert.bind(query);
    query.insert = (payload) => {
      insertAttempts += 1;
      if (insertAttempts === 1 && Object.prototype.hasOwnProperty.call(payload, "latitude")) {
        return {
          select() { return this; },
          async single() {
            return { data: null, error: { code: "42703", message: 'column "latitude" of relation "charity_profiles" does not exist' } };
          }
        };
      }
      return origInsert(payload);
    };
    return query;
  };

  const geoFallback = await onboardingService.submitCharityOnboarding(
    { id: CHARITY_ID, email: "c@mio.vn", role: "customer", status: "pending" },
    { name: "Mai Am Geo Fallback", latitude: 10.77, longitude: 106.7, service_radius_km: 8 }
  );
  assert.equal(insertAttempts, 2);
  assert.equal(geoFallback.charity_profile.metadata.location.latitude, 10.77);
  assert.equal(geoFallback.charity_profile.metadata.location.longitude, 106.7);
  assert.equal(geoFallback.charity_profile.metadata.location.service_radius_km, 8);
});

// 3. Express routes integration test
test("POST /api/v1/profile/onboarding/partner and /charity work end-to-end and reject privileged fields", async () => {
  resetDb();
  fakeTokens.set("tok-partner", { id: PARTNER_ID, email: "partner@mio.vn" });
  db.seed("profiles", [{ id: PARTNER_ID, role: "customer", status: "pending", email: "partner@mio.vn" }]);
  fakeTokens.set("tok-charity", { id: CHARITY_ID, email: "charity@mio.vn" });
  db.seed("profiles", [{ id: CHARITY_ID, role: "customer", status: "pending", email: "charity@mio.vn" }]);

  const blocked = await reqJson("POST", "/profile/onboarding/partner", {
    token: "tok-partner",
    body: { store_name: "Hack Store", role: "admin", is_verified: true }
  });
  assert.equal(blocked.status, 422);

  const okPartner = await reqJson("POST", "/profile/onboarding/partner", {
    token: "tok-partner",
    body: { store_name: "Cua Hang Xanh", address: "1 Le Duan", city: "TP.HCM" }
  });
  assert.equal(okPartner.status, 200);
  assert.equal(okPartner.body.success, true);
  assert.equal(okPartner.body.data.store.name, "Cua Hang Xanh");
  assert.equal(okPartner.body.data.store.status, "pending");

  const okCharity = await reqJson("POST", "/profile/onboarding/charity", {
    token: "tok-charity",
    body: { name: "Quy Chia Se", address: "2 Le Duan", city: "TP.HCM" }
  });
  assert.equal(okCharity.status, 200);
  assert.equal(okCharity.body.success, true);
  assert.equal(okCharity.body.data.charity_profile.name, "Quy Chia Se");
  assert.equal(okCharity.body.data.charity_profile.slug, `charity-${CHARITY_ID.replace(/-/g, "")}`);
});

// 4. Static check on public/frontend/foodsave-auth-client.js
test("foodsave-auth-client.js has zero .from('partners') calls and routes onboarding through API endpoints", () => {
  const source = readFileSync(new URL("../../../Web/FE/frontend/foodsave-auth-client.js", import.meta.url), "utf8");
  assert.equal(/\.from\(\s*["']partners["']\s*\)/.test(source), false, "Phantom .from('partners') must be removed");
  assert.equal(source.includes("function insertPartnerRow("), false, "insertPartnerRow must be removed");
  assert.equal(source.includes("function savePartnerOwnerProfile("), false, "savePartnerOwnerProfile must be removed");
  assert.equal(source.includes("function savePartnerStore("), false, "savePartnerStore must be removed");
  assert.equal(source.includes("function savePartnerProfileDetails("), false, "savePartnerProfileDetails must be removed");
  assert.equal(source.includes("function saveCharityOwnerProfile("), false, "saveCharityOwnerProfile must be removed");
  assert.equal(source.includes('"/profile/onboarding/partner"'), true, "Must call /profile/onboarding/partner");
  assert.equal(source.includes('"/profile/onboarding/charity"'), true, "Must call /profile/onboarding/charity");
});

// 5. Client-side image compression tests
test("foodsave-image-compress.js returns non-images and small files unchanged, compresses oversized images, and handles errors", async () => {
  const compressSource = readFileSync(new URL("../../../Web/FE/frontend/foodsave-image-compress.js", import.meta.url), "utf8");

  class MockFile {
    constructor(parts, name, opts = {}) {
      this.parts = parts;
      this.name = name;
      this.type = opts.type || "";
      this.size = parts.reduce((sum, p) => sum + (p.size || p.length || 0), 0);
    }
  }

  let canvasCalls = 0;
  let lastCanvasSize = null;
  let forceCanvasError = false;

  class MockOffscreenCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      canvasCalls += 1;
      lastCanvasSize = { width, height };
    }
    getContext() {
      if (forceCanvasError) throw new Error("Canvas unavailable");
      return { drawImage() {} };
    }
    async convertToBlob({ type, quality }) {
      const size = Math.round(350 * 1024 * quality);
      return { type, size };
    }
  }

  const sandbox = {
    window: {},
    File: MockFile,
    OffscreenCanvas: MockOffscreenCanvas,
    createImageBitmap: async () => ({ width: 2400, height: 1800, close() {} })
  };
  sandbox.window = sandbox;
  vm.runInNewContext(compressSource, sandbox);

  const api = sandbox.FoodSaveImageCompress;
  assert.ok(api && typeof api.compressImage === "function");
  assert.equal(api.DEFAULT_MAX_DIM, 1200);
  assert.equal(api.DEFAULT_MAX_BYTES, 204800);

  // PDF returned unchanged
  const pdf = new MockFile([{ size: 500 * 1024 }], "license.pdf", { type: "application/pdf" });
  assert.equal(await api.compressImage(pdf), pdf);
  assert.equal(canvasCalls, 0);

  // Small image returned unchanged
  const smallImg = new MockFile([{ size: 120 * 1024 }], "small.jpg", { type: "image/jpeg" });
  assert.equal(await api.compressImage(smallImg), smallImg);
  assert.equal(canvasCalls, 0);

  // Oversized image compressed & scaled proportionally (2400x1800 -> 1200x900)
  const bigImg = new MockFile([{ size: 900 * 1024 }], "photo.png", { type: "image/png" });
  const compressed = await api.compressImage(bigImg);
  assert.equal(canvasCalls, 1);
  assert.deepEqual(lastCanvasSize, { width: 1200, height: 900 });
  assert.ok(compressed.size <= api.DEFAULT_MAX_BYTES, `Expected compressed size <= 200KB, got ${compressed.size}`);
  assert.equal(compressed.type, "image/webp");
  assert.equal(compressed.name, "photo.webp");

  // Canvas error gracefully returns original file
  forceCanvasError = true;
  const fallback = await api.compressImage(bigImg);
  assert.equal(fallback, bigImg);
});
