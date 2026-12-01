import { MobileApiError } from "./apiClient";
import { haversineDistanceKm } from "./mapProvider";
import { secureStorage } from "./secureStorage";
import { volunteerApiRequest } from "./volunteerClient";

export const VOLUNTEER_BG_LOCATION_TASK = "MIO_VOLUNTEER_BACKGROUND_GPS";
export const VOLUNTEER_GPS_MIN_INTERVAL_MS = 60_000;
export const VOLUNTEER_GPS_MIN_DISTANCE_M = 300;
export const VOLUNTEER_GPS_HARD_FLOOR_MS = 55_000;
export const VOLUNTEER_GPS_MAX_ACCURACY_M = 2000;
export const VOLUNTEER_GPS_STATE_STORAGE_KEY = "mio_vol_bg_gps_state_v1";

export interface VolunteerGpsPersistedState {
  activeDonationId: string | null;
  lastSentAtMs: number | null;
  lastLat: number | null;
  lastLng: number | null;
}

export interface VolunteerLocationSample {
  lat: number;
  lng: number;
  accuracy_m?: number | null;
  recorded_at?: string | number | Date;
}

export type VolunteerGpsSkipReason =
  | "no_active_task"
  | "invalid_coordinates"
  | "low_accuracy"
  | "throttled_interval"
  | "throttled_distance"
  | "auto_stopped"
  | "network_error";

export interface VolunteerGpsSampleResult {
  sent: boolean;
  reason?: VolunteerGpsSkipReason;
  stored?: boolean;
  throttled?: boolean;
  autoStopped?: boolean;
  errorCode?: string;
  status?: number;
  elapsedMs?: number;
  movedM?: number;
}

export interface VolunteerGpsTrackerOptions {
  now?: () => number;
  storageKey?: string;
  onAutoStop?: (reason: string) => void;
  stopNativeBackground?: () => Promise<boolean | void>;
}

export interface VolunteerGpsTracker {
  getState(): Promise<VolunteerGpsPersistedState>;
  startForDonation(donationId: string): Promise<VolunteerGpsPersistedState>;
  stopAndClear(): Promise<{ stopped: true; serverCleared: boolean }>;
  handleLocationSample(sample: VolunteerLocationSample): Promise<VolunteerGpsSampleResult>;
}

interface ExpoLocationModule {
  Accuracy?: { Balanced?: number };
  getForegroundPermissionsAsync?: () => Promise<{ status: string }>;
  requestForegroundPermissionsAsync?: () => Promise<{ status: string }>;
  getBackgroundPermissionsAsync?: () => Promise<{ status: string }>;
  requestBackgroundPermissionsAsync?: () => Promise<{ status: string }>;
  hasStartedLocationUpdatesAsync?: (taskName: string) => Promise<boolean>;
  startLocationUpdatesAsync?: (taskName: string, options: Record<string, unknown>) => Promise<void>;
  stopLocationUpdatesAsync?: (taskName: string) => Promise<void>;
}

interface ExpoTaskManagerModule {
  isTaskDefined?: (taskName: string) => boolean;
  defineTask?: (
    taskName: string,
    executor: (body: {
      data?: {
        locations?: Array<{
          coords?: { latitude?: number; longitude?: number; accuracy?: number | null };
          timestamp?: number;
        }>;
      };
      error?: unknown;
    }) => Promise<void> | void
  ) => void;
}

const EMPTY_GPS_STATE: VolunteerGpsPersistedState = {
  activeDonationId: null,
  lastSentAtMs: null,
  lastLat: null,
  lastLng: null
};

const AUTO_STOP_STATUSES = new Set([401, 403, 409]);
const AUTO_STOP_CODES = new Set([
  "NO_ACTIVE_TASK",
  "LOCATION_CONSENT_REVOKED",
  "LOCATION_CONSENT_REQUIRED",
  "AUTH_FORBIDDEN",
  "AUTH_VERIFICATION_REQUIRED",
  "AUTH_INVALID_TOKEN",
  "AUTH_MISSING_TOKEN"
]);

function loadExpoLocation(): ExpoLocationModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-location") as ExpoLocationModule;
    return mod && typeof mod === "object" ? mod : null;
  } catch {
    return null;
  }
}

function loadExpoTaskManager(): ExpoTaskManagerModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-task-manager") as ExpoTaskManagerModule;
    return mod && typeof mod === "object" ? mod : null;
  } catch {
    return null;
  }
}

function isValidCoordinates(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

function resolveSampleTimeMs(sample: VolunteerLocationSample, nowFn: () => number): number {
  if (sample.recorded_at !== undefined && sample.recorded_at !== null) {
    const parsed =
      typeof sample.recorded_at === "number"
        ? sample.recorded_at
        : sample.recorded_at instanceof Date
          ? sample.recorded_at.getTime()
          : Date.parse(sample.recorded_at);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return nowFn();
}

function shouldAutoStopOnError(err: MobileApiError): boolean {
  if (AUTO_STOP_CODES.has(err.code)) return true;
  return AUTO_STOP_STATUSES.has(err.status);
}

/**
 * Lưu lựa chọn đồng ý / rút đồng ý chia sẻ vị trí lên POST /location/consent.
 */
export async function setVolunteerLocationConsent(
  granted: boolean,
  policyVersion = "2026-11"
): Promise<{ granted: boolean }> {
  const version = (policyVersion || "2026-11").trim().slice(0, 40) || "2026-11";
  return volunteerApiRequest<{ granted: boolean }>("/location/consent", {
    method: "POST",
    body: {
      granted: Boolean(granted),
      policy_version: version
    }
  });
}

/**
 * Xóa ngay dòng live_locations của TNV trên backend qua DELETE /location.
 */
export async function clearVolunteerLocation(): Promise<{ cleared: boolean }> {
  return volunteerApiRequest<{ cleared: boolean }>("/location", {
    method: "DELETE"
  });
}

/**
 * Dừng Expo background location updates nếu đang chạy (an toàn trong môi trường Node test).
 */
export async function stopNativeBackgroundGps(): Promise<boolean> {
  const Location = loadExpoLocation();
  if (
    !Location ||
    typeof Location.hasStartedLocationUpdatesAsync !== "function" ||
    typeof Location.stopLocationUpdatesAsync !== "function"
  ) {
    return false;
  }
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(VOLUNTEER_BG_LOCATION_TASK);
    if (!started) return false;
    await Location.stopLocationUpdatesAsync(VOLUNTEER_BG_LOCATION_TASK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Bộ điều khiển chia sẻ vị trí TNV lưu trạng thái bền trong secureStorage (`mio_vol_bg_gps_state_v1`)
 * để khi OS đánh thức tác vụ nền luôn biết activeDonationId và tự dừng ngay khi 409/403 hoặc kết thúc nhiệm vụ.
 */
export function createVolunteerGpsTracker(
  opts: VolunteerGpsTrackerOptions = {}
): VolunteerGpsTracker {
  const nowFn = opts.now ?? (() => Date.now());
  const storageKey = opts.storageKey ?? VOLUNTEER_GPS_STATE_STORAGE_KEY;
  const stopNativeFn = opts.stopNativeBackground ?? stopNativeBackgroundGps;

  async function readState(): Promise<VolunteerGpsPersistedState> {
    const raw = await secureStorage.getItem(storageKey);
    if (!raw) return { ...EMPTY_GPS_STATE };
    try {
      const parsed = JSON.parse(raw) as Partial<VolunteerGpsPersistedState>;
      return {
        activeDonationId:
          typeof parsed.activeDonationId === "string" && parsed.activeDonationId.trim()
            ? parsed.activeDonationId.trim()
            : null,
        lastSentAtMs:
          typeof parsed.lastSentAtMs === "number" && Number.isFinite(parsed.lastSentAtMs)
            ? parsed.lastSentAtMs
            : null,
        lastLat:
          typeof parsed.lastLat === "number" && Number.isFinite(parsed.lastLat)
            ? parsed.lastLat
            : null,
        lastLng:
          typeof parsed.lastLng === "number" && Number.isFinite(parsed.lastLng)
            ? parsed.lastLng
            : null
      };
    } catch {
      return { ...EMPTY_GPS_STATE };
    }
  }

  async function writeState(state: VolunteerGpsPersistedState): Promise<void> {
    await secureStorage.setItem(storageKey, JSON.stringify(state));
  }

  async function startForDonation(donationId: string): Promise<VolunteerGpsPersistedState> {
    const cleanId = (donationId ?? "").trim();
    if (!cleanId) {
      throw new MobileApiError("Mã lô quyên góp không hợp lệ để bắt đầu GPS.", 400, "VALIDATION_ERROR");
    }
    const nextState: VolunteerGpsPersistedState = {
      activeDonationId: cleanId,
      lastSentAtMs: null,
      lastLat: null,
      lastLng: null
    };
    await writeState(nextState);
    return nextState;
  }

  async function stopAndClear(): Promise<{ stopped: true; serverCleared: boolean }> {
    await secureStorage.deleteItem(storageKey);

    try {
      await stopNativeFn();
    } catch {
      // Bỏ qua lỗi dừng native trên thiết bị không hỗ trợ hoặc đã dừng sẵn
    }

    let serverCleared = false;
    try {
      const res = await clearVolunteerLocation();
      serverCleared = Boolean(res?.cleared ?? true);
    } catch {
      serverCleared = false;
    }

    return { stopped: true, serverCleared };
  }

  async function handleLocationSample(
    sample: VolunteerLocationSample
  ): Promise<VolunteerGpsSampleResult> {
    const state = await readState();
    if (!state.activeDonationId) {
      return { sent: false, reason: "no_active_task" };
    }

    if (!isValidCoordinates(sample.lat, sample.lng)) {
      return { sent: false, reason: "invalid_coordinates" };
    }

    if (sample.accuracy_m !== undefined && sample.accuracy_m !== null) {
      if (
        typeof sample.accuracy_m !== "number" ||
        !Number.isFinite(sample.accuracy_m) ||
        sample.accuracy_m < 0 ||
        sample.accuracy_m > VOLUNTEER_GPS_MAX_ACCURACY_M
      ) {
        return { sent: false, reason: "low_accuracy" };
      }
    }

    const sampleMs = resolveSampleTimeMs(sample, nowFn);

    // Mẫu đầu tiên của nhiệm vụ luôn gửi ngay; các mẫu sau áp dụng ngưỡng 55s cứng + 60s/300m tiết kiệm pin
    if (state.lastSentAtMs !== null) {
      const elapsedMs = sampleMs - state.lastSentAtMs;
      if (elapsedMs < VOLUNTEER_GPS_HARD_FLOOR_MS) {
        return { sent: false, reason: "throttled_interval", elapsedMs };
      }

      const movedM =
        state.lastLat !== null && state.lastLng !== null
          ? haversineDistanceKm(
              { latitude: state.lastLat, longitude: state.lastLng },
              { latitude: sample.lat, longitude: sample.lng }
            ) * 1000
          : Number.POSITIVE_INFINITY;

      if (elapsedMs < VOLUNTEER_GPS_MIN_INTERVAL_MS && movedM < VOLUNTEER_GPS_MIN_DISTANCE_M) {
        return { sent: false, reason: "throttled_distance", elapsedMs, movedM };
      }
    }

    const body: {
      lat: number;
      lng: number;
      accuracy_m?: number;
      recorded_at: string;
      context: { kind: "donation"; id: string };
    } = {
      lat: sample.lat,
      lng: sample.lng,
      recorded_at: new Date(sampleMs).toISOString(),
      context: { kind: "donation", id: state.activeDonationId }
    };
    if (typeof sample.accuracy_m === "number" && Number.isFinite(sample.accuracy_m)) {
      body.accuracy_m = sample.accuracy_m;
    }

    try {
      const result = await volunteerApiRequest<{ stored: boolean; throttled: boolean }>("/location", {
        method: "POST",
        body
      });
      await writeState({
        activeDonationId: state.activeDonationId,
        lastSentAtMs: sampleMs,
        lastLat: sample.lat,
        lastLng: sample.lng
      });
      return {
        sent: true,
        stored: Boolean(result?.stored ?? true),
        throttled: Boolean(result?.throttled ?? false)
      };
    } catch (err) {
      if (err instanceof MobileApiError && shouldAutoStopOnError(err)) {
        await stopAndClear();
        opts.onAutoStop?.(err.code);
        return {
          sent: false,
          reason: "auto_stopped",
          autoStopped: true,
          errorCode: err.code,
          status: err.status
        };
      }
      return {
        sent: false,
        reason: "network_error",
        errorCode: err instanceof MobileApiError ? err.code : "NETWORK_ERROR",
        status: err instanceof MobileApiError ? err.status : 0
      };
    }
  }

  return {
    getState: readState,
    startForDonation,
    stopAndClear,
    handleLocationSample
  };
}

export const defaultVolunteerGpsTracker = createVolunteerGpsTracker();

/**
 * Đăng ký tác vụ nền OS qua expo-task-manager (lazy-require để Node test không bị lỗi).
 */
export function registerVolunteerBackgroundLocationTask(
  tracker: VolunteerGpsTracker = defaultVolunteerGpsTracker
): boolean {
  const TaskManager = loadExpoTaskManager();
  if (!TaskManager || typeof TaskManager.defineTask !== "function") {
    return false;
  }
  if (typeof TaskManager.isTaskDefined === "function" && TaskManager.isTaskDefined(VOLUNTEER_BG_LOCATION_TASK)) {
    return true;
  }

  TaskManager.defineTask(VOLUNTEER_BG_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations || data.locations.length === 0) {
      return;
    }
    const latest = data.locations[data.locations.length - 1];
    const lat = latest?.coords?.latitude;
    const lng = latest?.coords?.longitude;
    if (typeof lat !== "number" || typeof lng !== "number") {
      return;
    }
    await tracker.handleLocationSample({
      lat,
      lng,
      accuracy_m: latest?.coords?.accuracy ?? undefined,
      recorded_at:
        typeof latest?.timestamp === "number"
          ? new Date(latest.timestamp).toISOString()
          : undefined
    });
  });

  return true;
}

export interface StartNativeBackgroundGpsResult {
  started: boolean;
  nativeAvailable: boolean;
  permissionGranted?: boolean;
}

/**
 * Bắt đầu cập nhật vị trí nền Expo Location với thông báo dịch vụ chạy nền tiếng Việt (Android)
 * và thanh chỉ báo vị trí nền (iOS).
 */
export async function startNativeBackgroundGps(
  donationId: string,
  tracker: VolunteerGpsTracker = defaultVolunteerGpsTracker
): Promise<StartNativeBackgroundGpsResult> {
  const cleanId = (donationId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã lô quyên góp không hợp lệ để bắt đầu GPS.", 400, "VALIDATION_ERROR");
  }

  const Location = loadExpoLocation();
  if (!Location || typeof Location.startLocationUpdatesAsync !== "function") {
    return { started: false, nativeAvailable: false };
  }

  // Kiểm tra quyền OS TRƯỚC khi lưu activeDonationId để tránh UI hiển thị sai khi bị từ chối quyền Always
  if (typeof Location.getForegroundPermissionsAsync === "function") {
    let fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== "granted" && typeof Location.requestForegroundPermissionsAsync === "function") {
      fg = await Location.requestForegroundPermissionsAsync();
    }
    if (fg.status !== "granted") {
      return { started: false, nativeAvailable: true, permissionGranted: false };
    }
  }

  if (typeof Location.getBackgroundPermissionsAsync === "function") {
    let bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== "granted" && typeof Location.requestBackgroundPermissionsAsync === "function") {
      bg = await Location.requestBackgroundPermissionsAsync();
    }
    if (bg.status !== "granted") {
      return { started: false, nativeAvailable: true, permissionGranted: false };
    }
  }

  registerVolunteerBackgroundLocationTask(tracker);

  await Location.startLocationUpdatesAsync(VOLUNTEER_BG_LOCATION_TASK, {
    accuracy: Location.Accuracy?.Balanced ?? 3,
    timeInterval: VOLUNTEER_GPS_MIN_INTERVAL_MS,
    distanceInterval: VOLUNTEER_GPS_MIN_DISTANCE_M,
    deferredUpdatesInterval: VOLUNTEER_GPS_MIN_INTERVAL_MS,
    deferredUpdatesDistance: VOLUNTEER_GPS_MIN_DISTANCE_M,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: "MIO · Đang chia sẻ vị trí giao thực phẩm",
      notificationBody:
        "Vị trí chỉ chia sẻ khi bạn đang thực hiện nhiệm vụ và tự tắt ngay khi hoàn tất.",
      notificationColor: "#1B7F4B"
    }
  });

  await tracker.startForDonation(cleanId);
  return { started: true, nativeAvailable: true, permissionGranted: true };
}
