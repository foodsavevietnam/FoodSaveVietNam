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
  completeVolunteerStage,
  getStoredVolunteerSession,
  getVolunteerProfile,
  listVolunteerTasks,
  logoutVolunteer,
  refreshVolunteerSession,
  registerVolunteerPushDevice,
  requestVolunteerOtp,
  selectVolunteerCharity,
  setVolunteerActive,
  startVolunteerTask,
  updateVolunteerProfile,
  verifyPickupCodeOrQr,
  verifyVolunteerOtp,
  volunteerApiRequest
} = require("../dist/test-build/services/volunteerClient.js");

const {
  VOLUNTEER_BG_LOCATION_TASK,
  VOLUNTEER_GPS_HARD_FLOOR_MS,
  VOLUNTEER_GPS_MAX_ACCURACY_M,
  VOLUNTEER_GPS_MIN_DISTANCE_M,
  VOLUNTEER_GPS_MIN_INTERVAL_MS,
  VOLUNTEER_GPS_STATE_STORAGE_KEY,
  clearVolunteerLocation,
  createVolunteerGpsTracker,
  setVolunteerLocationConsent
} = require("../dist/test-build/services/volunteerBackgroundGps.js");

const {
  MAX_QUEUED_PROOF_PHOTOS,
  clearProofPhotoQueue,
  enqueueProofPhoto,
  flushProofPhotoQueue,
  listQueuedProofPhotos,
  removeQueuedProofPhoto
} = require("../dist/test-build/services/volunteerProofQueue.js");

function makeJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

const DONATION_ID = "11111111-1111-4111-8111-111111111111";
const VOLUNTEER_ID = "22222222-2222-4222-8222-222222222222";

describe("volunteerClient — OTP flow, multi-charity selection, 30d refresh rotation & token isolation", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.5.0",
      platform: "android",
      onUnauthorized: undefined
    });
  });

  it("handles OTP request -> direct single-charity login -> token persistence", async () => {
    const calls = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init.method, body: JSON.parse(init.body) });
        if (url.endsWith("/volunteer/otp/request")) {
          return makeJsonResponse({
            success: true,
            data: { message: "Nếu email đã được tổ chức đăng ký, mã sẽ được gửi." }
          });
        }
        if (url.endsWith("/volunteer/otp/verify")) {
          return makeJsonResponse({
            success: true,
            data: {
              token: "vol-access-1",
              refresh_token: "vol-refresh-token-initial-0000000001",
              expires_in: 3600,
              refresh_expires_in: 2592000,
              volunteer: {
                id: VOLUNTEER_ID,
                full_name: "Nguyễn Văn A",
                phone: "0901234567",
                charity_name: "Quỹ Cơm Có Thịt"
              }
            }
          });
        }
        throw new Error(`Unexpected request: ${url}`);
      }
    });

    const reqRes = await requestVolunteerOtp("  TNV@MIO.VN ");
    assert.match(reqRes.message, /email/i);
    assert.equal(calls[0].body.email, "tnv@mio.vn");

    await assert.rejects(
      () => verifyVolunteerOtp("tnv@mio.vn", "12345"),
      (err) => err instanceof MobileApiError && err.status === 400
    );

    const verifyRes = await verifyVolunteerOtp("TNV@MIO.VN", "654321");
    assert.equal(verifyRes.needs_selection, false);
    assert.equal(verifyRes.token, "vol-access-1");
    assert.equal(verifyRes.refresh_token, "vol-refresh-token-initial-0000000001");
    assert.equal(verifyRes.volunteer?.full_name, "Nguyễn Văn A");

    const stored = await getStoredVolunteerSession();
    assert.equal(stored.token, "vol-access-1");
    assert.equal(stored.refreshToken, "vol-refresh-token-initial-0000000001");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), null);
  });

  it("handles multi-charity selection_token (both backend options[] and volunteers[]) -> selectVolunteerCharity", async () => {
    const calls = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init.method, body: JSON.parse(init.body) });
        if (url.endsWith("/volunteer/otp/verify")) {
          return makeJsonResponse({
            success: true,
            data: {
              selection_token: "sel-token-abc1234567890",
              options: [
                { volunteer_id: VOLUNTEER_ID, charity_name: "Bếp Ăn 0 Đồng Q1" },
                { volunteer_id: "33333333-3333-4333-8333-333333333333", charity_name: "Mái Ấm Ánh Sáng" }
              ]
            }
          });
        }
        if (url.endsWith("/volunteer/otp/select")) {
          return makeJsonResponse({
            success: true,
            data: {
              token: "vol-selected-access",
              refresh_token: "vol-selected-refresh-token-0000000002",
              volunteer: {
                id: VOLUNTEER_ID,
                full_name: "Trần Thị B",
                phone: "0909999999",
                charity_name: "Bếp Ăn 0 Đồng Q1"
              }
            }
          });
        }
        throw new Error(`Unexpected request: ${url}`);
      }
    });

    const verifyRes = await verifyVolunteerOtp("multi@mio.vn", "112233");
    assert.equal(verifyRes.needs_selection, true);
    assert.equal(verifyRes.selection_token, "sel-token-abc1234567890");
    assert.equal(verifyRes.volunteers?.length, 2);
    assert.equal(verifyRes.volunteers?.[0]?.id, VOLUNTEER_ID);
    assert.equal(verifyRes.volunteers?.[0]?.charity_name, "Bếp Ăn 0 Đồng Q1");

    // Tokens must NOT be saved before charity selection
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN), null);

    const selected = await selectVolunteerCharity(verifyRes.selection_token, VOLUNTEER_ID);
    assert.equal(selected.token, "vol-selected-access");
    assert.equal(calls[1].body.selection_token, "sel-token-abc1234567890");
    assert.equal(calls[1].body.volunteer_id, VOLUNTEER_ID);
    assert.equal(
      await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN),
      "vol-selected-access"
    );
    assert.equal(
      await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN),
      "vol-selected-refresh-token-0000000002"
    );
  });

  it("auto-rotates 30-day refresh_token on 401 (deduplicated) and retries original request", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "buyer-jwt-untouched");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "buyer-refresh-untouched");
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "expired-vol-access");
    await secureStorage.setItem(
      STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN,
      "old-vol-refresh-token-0000000003"
    );

    let refreshCallCount = 0;
    configureApiClient({
      fetchImpl: async (url, init) => {
        if (url.endsWith("/volunteer/refresh")) {
          refreshCallCount += 1;
          const body = JSON.parse(init.body);
          assert.equal(body.refresh_token, "old-vol-refresh-token-0000000003");
          return makeJsonResponse({
            success: true,
            data: {
              token: "rotated-vol-access",
              refresh_token: "rotated-vol-refresh-token-0000000004",
              expires_in: 3600,
              refresh_expires_in: 2592000
            }
          });
        }
        if (init.headers.Authorization === "Bearer expired-vol-access") {
          return makeJsonResponse(
            { success: false, error: { code: "AUTH_INVALID_TOKEN", message: "Expired" } },
            401
          );
        }
        if (url.endsWith("/volunteer/me") && init.headers.Authorization === "Bearer rotated-vol-access") {
          return makeJsonResponse({
            success: true,
            data: {
              id: VOLUNTEER_ID,
              full_name: "TNV Test",
              email: "tnv@mio.vn",
              active_today: true,
              status: "active"
            }
          });
        }
        if (url.endsWith("/volunteer/tasks") && init.headers.Authorization === "Bearer rotated-vol-access") {
          return makeJsonResponse({
            success: true,
            data: {
              items: [
                {
                  id: DONATION_ID,
                  donation_code: "DN-2026-01",
                  status: "accepted",
                  does_pickup: true,
                  stores: { name: "Tiệm Bánh MIO", address: "12 Lê Lợi", public_hotline: "0281234567" }
                }
              ]
            }
          });
        }
        throw new Error(`Unexpected call: ${url} auth=${init.headers.Authorization}`);
      }
    });

    // Fire two concurrent volunteer requests with expired access token -> refresh must happen ONCE
    const [profile, tasks] = await Promise.all([getVolunteerProfile(), listVolunteerTasks()]);
    assert.equal(refreshCallCount, 1);
    assert.equal(profile.id, VOLUNTEER_ID);
    assert.equal(profile.active, true);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].donation_id, DONATION_ID);
    assert.equal(tasks[0].store?.name, "Tiệm Bánh MIO");
    assert.equal(tasks[0].store?.phone, "0281234567");
    assert.equal(tasks[0].stage, "pickup");

    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN), "rotated-vol-access");
    assert.equal(
      await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN),
      "rotated-vol-refresh-token-0000000004"
    );
    // Buyer tokens remain untouched
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "buyer-jwt-untouched");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), "buyer-refresh-untouched");
  });

  it("clears volunteer tokens on 401/403 refresh failure and on logoutVolunteer without touching buyer tokens", async () => {
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "buyer-access-safe");
    await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, "buyer-refresh-safe");
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-access-to-revoke");
    await secureStorage.setItem(
      STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN,
      "vol-refresh-to-revoke-0000000005"
    );

    const logoutPayloads = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        if (url.endsWith("/volunteer/refresh")) {
          return makeJsonResponse(
            { success: false, error: { code: "AUTH_INVALID_TOKEN", message: "Revoked" } },
            401
          );
        }
        if (url.endsWith("/volunteer/logout")) {
          logoutPayloads.push(JSON.parse(init.body));
          return makeJsonResponse({ success: true, data: { logged_out: true } });
        }
        throw new Error(`Unexpected call: ${url}`);
      }
    });

    const failedRefresh = await refreshVolunteerSession("iPhone 16");
    assert.equal(failedRefresh, null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "buyer-access-safe");

    // Re-seed and test logoutVolunteer
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-access-logout");
    await secureStorage.setItem(
      STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN,
      "vol-refresh-logout-000000000006"
    );
    const out = await logoutVolunteer();
    assert.equal(out.logged_out, true);
    assert.equal(logoutPayloads.length, 1);
    assert.equal(logoutPayloads[0].refresh_token, "vol-refresh-logout-000000000006");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN), null);
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN), "buyer-access-safe");
    assert.equal(await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN), "buyer-refresh-safe");
  });

  it("wires task/profile/push endpoints with volunteer bearer token", async () => {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-live-token");
    const calls = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        calls.push({
          url,
          method: init.method,
          auth: init.headers.Authorization,
          body: init.body ? JSON.parse(init.body) : undefined
        });
        if (url.endsWith("/volunteer/me") && init.method === "PATCH") {
          return makeJsonResponse({ success: true, data: { id: VOLUNTEER_ID, full_name: "Tên Mới", status: "active" } });
        }
        if (url.endsWith("/volunteer/me/active")) {
          return makeJsonResponse({ success: true, data: { id: VOLUNTEER_ID, active_today: true, status: "active" } });
        }
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/start`)) {
          return makeJsonResponse({ success: true, data: { id: DONATION_ID, status: "in_route" } });
        }
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/complete`)) {
          return makeJsonResponse({ success: true, data: { done: true, distribution_done: false } });
        }
        if (url.endsWith("/push/devices")) {
          return makeJsonResponse({ success: true, data: { registered: true } });
        }
        throw new Error(`Unexpected call: ${init.method} ${url}`);
      }
    });

    await updateVolunteerProfile({ full_name: "Tên Mới", vehicle: "Xe máy" });
    await setVolunteerActive(true);
    const started = await startVolunteerTask(DONATION_ID);
    const completed = await completeVolunteerStage(DONATION_ID, "pickup");
    const pushRes = await registerVolunteerPushDevice({
      token: "fcm_volunteer_token_1234567890abcdef",
      platform: "android",
      provider: "apns" // Android must force fcm
    });

    assert.equal(started.status, "in_route");
    assert.equal(completed.done, true);
    assert.equal(pushRes.registered, true);
    for (const c of calls) {
      assert.equal(c.auth, "Bearer vol-live-token");
    }
    assert.equal(calls[4].body.provider, "fcm");
  });
});

describe("verifyPickupCodeOrQr — direct 6-char code, JSON QR, URL query/hash, mismatch rejection", () => {
  it("matches valid 6-char codes, lowercase/whitespace, JSON payloads, and URL query/hash", () => {
    assert.equal(verifyPickupCodeOrQr("AB12CD", "AB12CD"), true);
    assert.equal(verifyPickupCodeOrQr("  ab12cd \n", "AB12CD"), true);
    assert.equal(verifyPickupCodeOrQr('{"pickup_code":"ab12cd"}', "AB12CD"), true);
    assert.equal(verifyPickupCodeOrQr("https://mio.vn/pickup?code=ab12cd", "AB12CD"), true);
    assert.equal(
      verifyPickupCodeOrQr("https://makeitorganized.netlify.app/FOODSAVE_VOLUNTEER.html#task=1&code=AB12CD", "AB12CD"),
      true
    );
    assert.equal(verifyPickupCodeOrQr("#code=ab12cd", "AB12CD"), true);
  });

  it("rejects mismatched, malformed, substring, or empty values", () => {
    assert.equal(verifyPickupCodeOrQr("ZZ99YY", "AB12CD"), false);
    assert.equal(verifyPickupCodeOrQr("XXAB12CDYY", "AB12CD"), false);
    assert.equal(verifyPickupCodeOrQr('{"pickup_code":"WRONG1"}', "AB12CD"), false);
    assert.equal(verifyPickupCodeOrQr("{bad json", "AB12CD"), false);
    assert.equal(verifyPickupCodeOrQr("", "AB12CD"), false);
    assert.equal(verifyPickupCodeOrQr("AB12CD", ""), false);
  });
});

describe("volunteerBackgroundGps — cadence 60s/300m, 55s hard floor, validation & auto-stop", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.5.0",
      platform: "ios"
    });
  });

  it("exports required constants and calls consent / clear endpoints", async () => {
    assert.equal(VOLUNTEER_BG_LOCATION_TASK, "MIO_VOLUNTEER_BACKGROUND_GPS");
    assert.equal(VOLUNTEER_GPS_MIN_INTERVAL_MS, 60_000);
    assert.equal(VOLUNTEER_GPS_MIN_DISTANCE_M, 300);
    assert.equal(VOLUNTEER_GPS_HARD_FLOOR_MS, 55_000);
    assert.equal(VOLUNTEER_GPS_MAX_ACCURACY_M, 2000);

    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-gps-token");
    const calls = [];
    configureApiClient({
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
        if (url.endsWith("/location/consent")) {
          return makeJsonResponse({ success: true, data: { granted: true } });
        }
        if (url.endsWith("/location") && init.method === "DELETE") {
          return makeJsonResponse({ success: true, data: { cleared: true } });
        }
        throw new Error(`Unexpected call: ${url}`);
      }
    });

    const consent = await setVolunteerLocationConsent(true);
    assert.equal(consent.granted, true);
    assert.deepEqual(calls[0].body, { granted: true, policy_version: "2026-11" });

    const cleared = await clearVolunteerLocation();
    assert.equal(cleared.cleared, true);
  });

  it("refuses when idle, rejects bad coords/accuracy, enforces 55s/60s/300m cadence, and auto-stops on 409/stopAndClear", async () => {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-gps-token");
    let nowMs = Date.parse("2026-11-27T10:00:00.000Z");
    let mode = "ok";
    const postBodies = [];
    let deleteCount = 0;
    let nativeStopCount = 0;
    const autoStopReasons = [];

    configureApiClient({
      fetchImpl: async (url, init) => {
        if (url.endsWith("/location") && init.method === "POST") {
          postBodies.push(JSON.parse(init.body));
          if (mode === "409") {
            return makeJsonResponse(
              { success: false, error: { code: "NO_ACTIVE_TASK", message: "No active task" } },
              409
            );
          }
          if (mode === "403") {
            return makeJsonResponse(
              {
                success: false,
                error: { code: "LOCATION_CONSENT_REVOKED", message: "Consent revoked" }
              },
              403
            );
          }
          return makeJsonResponse({ success: true, data: { stored: true, throttled: false } });
        }
        if (url.endsWith("/location") && init.method === "DELETE") {
          deleteCount += 1;
          return makeJsonResponse({ success: true, data: { cleared: true } });
        }
        throw new Error(`Unexpected call: ${init.method} ${url}`);
      }
    });

    const tracker = createVolunteerGpsTracker({
      now: () => nowMs,
      onAutoStop: (reason) => autoStopReasons.push(reason),
      stopNativeBackground: async () => {
        nativeStopCount += 1;
        return true;
      }
    });

    // 1. Refuses when idle (no active donation)
    const idleRes = await tracker.handleLocationSample({ lat: 10.7769, lng: 106.7009, accuracy_m: 15 });
    assert.equal(idleRes.sent, false);
    assert.equal(idleRes.reason, "no_active_task");
    assert.equal(postBodies.length, 0);

    // Start tracking for active donation
    await tracker.startForDonation(DONATION_ID);
    assert.ok(await secureStorage.getItem(VOLUNTEER_GPS_STATE_STORAGE_KEY));

    // 2. Rejects (0, 0), out-of-range, and accuracy > 2000m
    const zeroRes = await tracker.handleLocationSample({ lat: 0, lng: 0, accuracy_m: 10 });
    assert.equal(zeroRes.sent, false);
    assert.equal(zeroRes.reason, "invalid_coordinates");

    const rangeRes = await tracker.handleLocationSample({ lat: 95, lng: 106.7, accuracy_m: 10 });
    assert.equal(rangeRes.sent, false);
    assert.equal(rangeRes.reason, "invalid_coordinates");

    const accRes = await tracker.handleLocationSample({ lat: 10.7769, lng: 106.7009, accuracy_m: 2500 });
    assert.equal(accRes.sent, false);
    assert.equal(accRes.reason, "low_accuracy");
    assert.equal(postBodies.length, 0);

    // 3. First valid sample sends immediately
    const firstRes = await tracker.handleLocationSample({ lat: 10.7769, lng: 106.7009, accuracy_m: 12 });
    assert.equal(firstRes.sent, true);
    assert.equal(postBodies.length, 1);
    assert.deepEqual(postBodies[0].context, { kind: "donation", id: DONATION_ID });

    // 4. Throttles < 55s even if moved > 500m
    nowMs += 40_000;
    const tooSoonRes = await tracker.handleLocationSample({ lat: 10.783, lng: 106.7009, accuracy_m: 12 });
    assert.equal(tooSoonRes.sent, false);
    assert.equal(tooSoonRes.reason, "throttled_interval");

    // 5. Throttles at 57s (< 60s) when moved < 300m (~55m)
    nowMs += 17_000; // total 57s since firstRes
    const smallMoveRes = await tracker.handleLocationSample({ lat: 10.7774, lng: 106.7009, accuracy_m: 12 });
    assert.equal(smallMoveRes.sent, false);
    assert.equal(smallMoveRes.reason, "throttled_distance");

    // 6. Sends at >= 55s (57s) when moved >= 300m (~445m north)
    const bigMoveRes = await tracker.handleLocationSample({ lat: 10.7809, lng: 106.7009, accuracy_m: 14 });
    assert.equal(bigMoveRes.sent, true);
    assert.equal(postBodies.length, 2);

    // 7. Sends after >= 60s even if stationary
    nowMs += 60_000;
    const heartbeatRes = await tracker.handleLocationSample({ lat: 10.7809, lng: 106.7009, accuracy_m: 10 });
    assert.equal(heartbeatRes.sent, true);
    assert.equal(postBodies.length, 3);

    // 8. Auto-stops + clears on 409 NO_ACTIVE_TASK
    nowMs += 65_000;
    mode = "409";
    const conflictRes = await tracker.handleLocationSample({ lat: 10.781, lng: 106.701, accuracy_m: 10 });
    assert.equal(conflictRes.sent, false);
    assert.equal(conflictRes.reason, "auto_stopped");
    assert.equal(conflictRes.autoStopped, true);
    assert.equal(conflictRes.errorCode, "NO_ACTIVE_TASK");
    assert.deepEqual(autoStopReasons, ["NO_ACTIVE_TASK"]);
    assert.equal(deleteCount, 1);
    assert.equal(nativeStopCount, 1);
    assert.equal(await secureStorage.getItem(VOLUNTEER_GPS_STATE_STORAGE_KEY), null);

    // Subsequent sample after auto-stop must refuse immediately without calling backend
    nowMs += 70_000;
    const afterAutoStop = await tracker.handleLocationSample({ lat: 10.782, lng: 106.702, accuracy_m: 10 });
    assert.equal(afterAutoStop.sent, false);
    assert.equal(afterAutoStop.reason, "no_active_task");
    assert.equal(postBodies.length, 4);

    // 9. Auto-stops + clears on 403 LOCATION_CONSENT_REVOKED
    await tracker.startForDonation(DONATION_ID);
    mode = "403";
    const revokedRes = await tracker.handleLocationSample({ lat: 10.783, lng: 106.703, accuracy_m: 10 });
    assert.equal(revokedRes.sent, false);
    assert.equal(revokedRes.reason, "auto_stopped");
    assert.equal(revokedRes.autoStopped, true);
    assert.equal(revokedRes.errorCode, "LOCATION_CONSENT_REVOKED");
    assert.deepEqual(autoStopReasons, ["NO_ACTIVE_TASK", "LOCATION_CONSENT_REVOKED"]);
    assert.equal(deleteCount, 2);
    assert.equal(nativeStopCount, 2);
    assert.equal(await secureStorage.getItem(VOLUNTEER_GPS_STATE_STORAGE_KEY), null);

    // 10. Explicit stopAndClear clears state & calls DELETE /location
    mode = "ok";
    await tracker.startForDonation(DONATION_ID);
    const stopRes = await tracker.stopAndClear();
    assert.equal(stopRes.stopped, true);
    assert.equal(stopRes.serverCleared, true);
    assert.equal(deleteCount, 3);
    assert.equal(nativeStopCount, 3);
    assert.equal((await tracker.getState()).activeDonationId, null);
  });
});

describe("volunteerProofQueue — offline queue, transient failure retry & clean flush", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.5.0",
      platform: "android"
    });
  });

  it("enqueues proof photo with timestamp + GPS, survives transient upload failure, and succeeds on retry", async () => {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-queue-token");

    const queued = await enqueueProofPhoto({
      taskId: DONATION_ID,
      stage: "pickup",
      localUri: "file:///cache/proof-pickup-1.jpg",
      contentType: "image/jpeg",
      lat: 10.7769,
      lng: 106.7009,
      blurScore: 182.5,
      brightness: 145
    });

    assert.ok(queued.id);
    assert.equal(queued.taskId, DONATION_ID);
    assert.equal(queued.stage, "pickup");
    assert.equal(queued.lat, 10.7769);
    assert.equal(queued.lng, 106.7009);
    assert.equal(queued.retries, 0);
    assert.ok(Date.parse(queued.takenAt) > 0);

    const listed = await listQueuedProofPhotos(DONATION_ID);
    assert.equal(listed.length, 1);

    const submittedPayloads = [];
    const uploadedTargets = [];
    let shouldFailBinaryUpload = true;

    configureApiClient({
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/photos/upload-url`)) {
          assert.equal(body.stage, "pickup");
          assert.equal(body.content_type, "image/jpeg");
          return makeJsonResponse({
            success: true,
            data: {
              path: `photos/${DONATION_ID}/${VOLUNTEER_ID}/proof1.jpg`,
              token: "signed-token",
              signed_url: "https://storage.mio.test/upload/proof1.jpg?token=abc",
              public_url: `https://storage.mio.test/public/donation-proofs/photos/${DONATION_ID}/${VOLUNTEER_ID}/proof1.jpg`
            }
          });
        }
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/photos`)) {
          submittedPayloads.push(body);
          return makeJsonResponse({
            success: true,
            data: {
              id: "photo-row-1",
              stage: body.stage,
              photo_url: body.photo_url,
              status: "pending",
              taken_at: body.taken_at
            }
          });
        }
        throw new Error(`Unexpected call: ${url}`);
      }
    });

    // First flush: binary upload fails transiently -> item retained with retries = 1
    const firstFlush = await flushProofPhotoQueue(async (signedUrl, localUri, contentType) => {
      uploadedTargets.push({ signedUrl, localUri, contentType });
      if (shouldFailBinaryUpload) {
        throw new Error("503 Storage unavailable");
      }
    });

    assert.deepEqual(firstFlush, { uploaded: 0, failed: 1, remaining: 1 });
    assert.equal(submittedPayloads.length, 0);
    const afterFailure = await listQueuedProofPhotos(DONATION_ID);
    assert.equal(afterFailure.length, 1);
    assert.equal(afterFailure[0].retries, 1);
    assert.match(afterFailure[0].lastError ?? "", /503 Storage unavailable/);

    // Second flush: succeeds and removes item from queue
    shouldFailBinaryUpload = false;
    const secondFlush = await flushProofPhotoQueue(async (signedUrl, localUri, contentType) => {
      uploadedTargets.push({ signedUrl, localUri, contentType });
    });

    assert.deepEqual(secondFlush, { uploaded: 1, failed: 0, remaining: 0 });
    assert.equal((await listQueuedProofPhotos()).length, 0);
    assert.equal(submittedPayloads.length, 1);
    assert.equal(submittedPayloads[0].stage, "pickup");
    assert.equal(submittedPayloads[0].taken_at, queued.takenAt);
    assert.equal(submittedPayloads[0].lat, 10.7769);
    assert.equal(submittedPayloads[0].lng, 106.7009);
    assert.equal(submittedPayloads[0].blur_score, 182.5);
    assert.equal(submittedPayloads[0].brightness, 145);
  });

  it("caps queue at 20 items and supports removeQueuedProofPhoto & clearProofPhotoQueue", async () => {
    for (let i = 0; i < MAX_QUEUED_PROOF_PHOTOS + 5; i += 1) {
      await enqueueProofPhoto({
        taskId: DONATION_ID,
        stage: "distribute",
        localUri: `file:///cache/photo-${i}.jpg`,
        contentType: "image/jpeg"
      });
    }
    const all = await listQueuedProofPhotos();
    assert.equal(all.length, MAX_QUEUED_PROOF_PHOTOS);
    assert.equal(all[0].localUri, "file:///cache/photo-5.jpg");

    const removed = await removeQueuedProofPhoto(all[0].id);
    assert.equal(removed, true);
    assert.equal((await listQueuedProofPhotos()).length, MAX_QUEUED_PROOF_PHOTOS - 1);

    await clearProofPhotoQueue();
    assert.equal((await listQueuedProofPhotos()).length, 0);
  });

  it("serializes concurrent flushProofPhotoQueue calls via in-flight lock (zero duplicate POSTs)", async () => {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "vol-lock-token");
    await enqueueProofPhoto({
      taskId: DONATION_ID,
      stage: "pickup",
      localUri: "file:///cache/lock-test.jpg",
      contentType: "image/jpeg"
    });

    let submitCount = 0;
    configureApiClient({
      fetchImpl: async (url) => {
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/photos/upload-url`)) {
          return makeJsonResponse({
            success: true,
            data: {
              signed_url: "https://storage.example/upload-lock",
              public_url: "https://storage.example/lock-test.jpg",
              path: "lock-test.jpg",
              token: "tok"
            }
          });
        }
        if (url.endsWith(`/volunteer/tasks/${DONATION_ID}/photos`)) {
          submitCount += 1;
          return makeJsonResponse({ success: true, data: { id: "photo-lock-1", stage: "pickup" } });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    });

    const slowUpload = async () => {
      await new Promise((r) => setTimeout(r, 25));
    };

    const [r1, r2] = await Promise.all([
      flushProofPhotoQueue(slowUpload),
      flushProofPhotoQueue(slowUpload)
    ]);

    assert.equal(submitCount, 1, "Concurrent flushProofPhotoQueue must submit each photo exactly once");
    assert.equal(r1.uploaded, 1);
    assert.equal(r2.uploaded, 1);
    assert.equal((await listQueuedProofPhotos()).length, 0);
  });
});

describe("volunteerBackgroundGps — terminal 401 auto-stop", () => {
  beforeEach(() => {
    setSecureStoreOverride(null);
    resetMemorySecureStore();
    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.5.0",
      platform: "android"
    });
  });

  it("auto-stops background GPS on terminal 401 after failed refresh (no infinite battery drain)", async () => {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, "expired-vol-tok");
    let nativeStopped = false;
    let autoStopReason = null;

    configureApiClient({
      fetchImpl: async () =>
        makeJsonResponse(
          { success: false, error: { code: "AUTH_INVALID_TOKEN", message: "Token expired" } },
          401
        )
    });

    const tracker = createVolunteerGpsTracker({
      stopNativeBackground: async () => {
        nativeStopped = true;
        return true;
      },
      onAutoStop: (code) => {
        autoStopReason = code;
      }
    });

    await tracker.startForDonation(DONATION_ID);
    const res = await tracker.handleLocationSample({
      lat: 10.7769,
      lng: 106.7009,
      accuracy_m: 12
    });

    assert.equal(res.sent, false);
    assert.equal(res.reason, "auto_stopped");
    assert.equal(res.autoStopped, true);
    assert.equal(nativeStopped, true, "Native foreground/background GPS must stop on 401");
    assert.equal(autoStopReason, "AUTH_INVALID_TOKEN");
    assert.equal((await tracker.getState()).activeDonationId, null);
  });
});
