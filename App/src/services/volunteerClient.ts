import type { MobilePlatform, PushProvider } from "../types/api";
import type {
  VolunteerChoice,
  VolunteerDutyRole,
  VolunteerOtpVerifyResult,
  VolunteerProfile,
  VolunteerProofPhotoPayload,
  VolunteerSessionResult,
  VolunteerStage,
  VolunteerTaskItem,
  VolunteerTaskStore
} from "../types/volunteer";
import { apiRequest, MobileApiError, type ApiRequestOptions } from "./apiClient";
import type {
  RegisterPushDeviceInput,
  RegisterPushDeviceResult,
  UnregisterPushDeviceResult
} from "./pushClient";
import { STORAGE_KEYS, secureStorage } from "./secureStorage";

export type VolunteerPhotoContentType = "image/jpeg" | "image/png" | "image/webp";

export interface VolunteerProfileUpdatePatch {
  full_name?: string;
  email?: string;
  vehicle?: string;
  zones?: string[];
  schedule?: string;
  duty_role?: VolunteerDutyRole;
  avatar_url?: string;
}

export interface TaskPhotoUploadUrlResult {
  path: string;
  token: string;
  signed_url: string;
  public_url: string;
}

export interface SubmittedTaskPhotoRecord {
  id: string;
  stage: VolunteerStage;
  photo_url: string;
  status: string;
  taken_at?: string;
  gps_flag?: boolean;
  is_demo?: boolean;
  review_note?: string | null;
}

export interface CompleteVolunteerStageResult {
  done: boolean;
  distribution_done?: boolean;
}

export interface StartVolunteerTaskResult {
  id: string;
  status: string;
}

export interface StoredVolunteerSession {
  token: string | null;
  refreshToken: string | null;
}

type RawVerifyResponse = VolunteerOtpVerifyResult & {
  options?: Array<{
    volunteer_id: string;
    charity_id?: string;
    charity_name?: string | null;
    full_name?: string;
    status?: string;
  }>;
};

type RawVolunteerProfile = VolunteerProfile & {
  active_today?: boolean;
};

type RawVolunteerTaskStore = VolunteerTaskStore & {
  public_hotline?: string | null;
};

type RawVolunteerTask = VolunteerTaskItem & {
  items?: string | null;
  stores?: RawVolunteerTaskStore | null;
  store?: RawVolunteerTaskStore | null;
  does_pickup?: boolean;
  does_distribute?: boolean;
  my_pickup?: { share?: number; done_at?: string | null } | null;
  my_distribute?: { share?: number; done_at?: string | null } | null;
  my_photos?: unknown[];
  pickup_photo_count?: number;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_CODE_REGEX = /^\d{6}$/;
const PICKUP_CODE_REGEX = /^[A-Z0-9]{6}$/;

let volunteerRefreshInFlight: Promise<VolunteerSessionResult | null> | null = null;
let onVolunteerUnauthorized: (() => void) | null = null;

export function setVolunteerUnauthorizedHandler(handler: (() => void) | null): void {
  onVolunteerUnauthorized = handler;
}

export async function getStoredVolunteerSession(): Promise<StoredVolunteerSession> {
  const [token, refreshToken] = await Promise.all([
    secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN),
    secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN)
  ]);
  return { token, refreshToken };
}

export async function clearVolunteerTokens(): Promise<void> {
  await Promise.all([
    secureStorage.deleteItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN),
    secureStorage.deleteItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN)
  ]);
}

async function persistVolunteerTokens(token?: string | null, refreshToken?: string | null): Promise<void> {
  if (token) {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN, token);
  }
  if (refreshToken) {
    await secureStorage.setItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN, refreshToken);
  }
}

function normalizeEmail(rawEmail: string): string {
  const normalized = (rawEmail ?? "").trim().toLowerCase();
  if (!normalized || normalized.length > 200 || !EMAIL_REGEX.test(normalized)) {
    throw new MobileApiError("Địa chỉ email tình nguyện viên không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  return normalized;
}

function normalizeVolunteerProfile(raw: RawVolunteerProfile): VolunteerProfile {
  const activeFlag = raw.active ?? raw.is_active ?? raw.active_today;
  return {
    ...raw,
    charity_id: raw.charity_id ?? "",
    ...(activeFlag !== undefined ? { active: Boolean(activeFlag), is_active: Boolean(activeFlag) } : {})
  };
}

function normalizeTaskStore(raw: RawVolunteerTaskStore | null | undefined): VolunteerTaskStore | null {
  if (!raw) return null;
  return {
    ...raw,
    phone: raw.phone ?? raw.public_hotline ?? null
  };
}

function normalizeVolunteerTask(raw: RawVolunteerTask): VolunteerTaskItem {
  const normalizedStore = normalizeTaskStore(raw.store ?? raw.stores ?? null);
  const resolvedId = raw.id || raw.donation_id || "";
  const resolvedDonationId = raw.donation_id ?? raw.id;
  const inferredStage: VolunteerStage | undefined =
    raw.stage ??
    (raw.does_pickup && !raw.my_pickup?.done_at
      ? "pickup"
      : raw.does_distribute
        ? "distribute"
        : raw.does_pickup
          ? "pickup"
          : undefined);
  const resolvedPhotosCount =
    typeof raw.photos_count === "number"
      ? raw.photos_count
      : Array.isArray(raw.my_photos)
        ? raw.my_photos.length
        : typeof raw.pickup_photo_count === "number"
          ? raw.pickup_photo_count
          : undefined;

  return {
    ...raw,
    id: resolvedId,
    donation_id: resolvedDonationId,
    title: raw.title ?? (typeof raw.items === "string" ? raw.items : null),
    stage: inferredStage,
    store: normalizedStore,
    stores: normalizedStore,
    ...(resolvedPhotosCount !== undefined ? { photos_count: resolvedPhotosCount } : {})
  };
}

function normalizeVerifyChoices(raw: RawVerifyResponse): VolunteerChoice[] {
  if (Array.isArray(raw.volunteers) && raw.volunteers.length > 0) {
    return raw.volunteers.map((item) => ({
      id: item.id,
      charity_id: item.charity_id ?? "",
      charity_name: item.charity_name ?? null,
      full_name: item.full_name ?? item.charity_name ?? "",
      status: item.status
    }));
  }
  if (Array.isArray(raw.options) && raw.options.length > 0) {
    return raw.options.map((item) => ({
      id: item.volunteer_id,
      charity_id: item.charity_id ?? "",
      charity_name: item.charity_name ?? null,
      full_name: item.full_name ?? item.charity_name ?? "",
      status: item.status
    }));
  }
  return [];
}

/**
 * Bước 1 đăng nhập TNV bằng OTP email.
 */
export async function requestVolunteerOtp(email: string): Promise<{ message: string }> {
  const normalizedEmail = normalizeEmail(email);
  return apiRequest<{ message: string }>("/volunteer/otp/request", {
    method: "POST",
    body: { email: normalizedEmail },
    skipAutoRefresh: true
  });
}

/**
 * Bước 2 xác minh OTP 6 chữ số.
 * - Nếu chỉ thuộc 1 tổ chức -> lưu token + refresh_token vào secureStorage.
 * - Nếu thuộc nhiều tổ chức -> trả về selection_token + volunteers để UI chọn tổ chức.
 */
export async function verifyVolunteerOtp(
  email: string,
  code: string
): Promise<VolunteerOtpVerifyResult> {
  const normalizedEmail = normalizeEmail(email);
  const trimmedCode = (code ?? "").trim();
  if (!OTP_CODE_REGEX.test(trimmedCode)) {
    throw new MobileApiError("Mã OTP phải gồm đúng 6 chữ số.", 400, "VALIDATION_ERROR");
  }

  const raw = await apiRequest<RawVerifyResponse>("/volunteer/otp/verify", {
    method: "POST",
    body: { email: normalizedEmail, code: trimmedCode },
    skipAutoRefresh: true
  });

  if (raw.token) {
    await persistVolunteerTokens(raw.token, raw.refresh_token ?? null);
    return {
      needs_selection: false,
      token: raw.token,
      refresh_token: raw.refresh_token,
      expires_in: raw.expires_in,
      refresh_expires_in: raw.refresh_expires_in,
      volunteer: raw.volunteer ? normalizeVolunteerProfile(raw.volunteer) : undefined
    };
  }

  const volunteers = normalizeVerifyChoices(raw);
  const needsSelection = Boolean(raw.needs_selection || raw.selection_token);
  return {
    needs_selection: needsSelection,
    selection_token: raw.selection_token,
    volunteers
  };
}

/**
 * Bước 3 (khi email thuộc nhiều tổ chức): chọn tổ chức từ selection_token và lưu cặp token mới.
 */
export async function selectVolunteerCharity(
  selectionToken: string,
  volunteerId: string
): Promise<VolunteerSessionResult> {
  const cleanSelection = (selectionToken ?? "").trim();
  const cleanVolunteerId = (volunteerId ?? "").trim();
  if (!cleanSelection || !cleanVolunteerId) {
    throw new MobileApiError("Thiếu thông tin chọn tổ chức tình nguyện viên.", 400, "VALIDATION_ERROR");
  }

  const data = await apiRequest<VolunteerSessionResult>("/volunteer/otp/select", {
    method: "POST",
    body: {
      selection_token: cleanSelection,
      volunteer_id: cleanVolunteerId
    },
    skipAutoRefresh: true
  });

  if (data.token) {
    await persistVolunteerTokens(data.token, data.refresh_token ?? null);
  }

  return {
    ...data,
    volunteer: data.volunteer ? normalizeVolunteerProfile(data.volunteer) : undefined
  };
}

/**
 * Xoay vòng phiên TNV 30 ngày bằng refresh_token (deduplicate đồng thời qua in-flight promise).
 * Nếu backend trả 401/403 -> xóa sạch token TNV trong secureStorage (không đụng token buyer) và trả null.
 */
export async function refreshVolunteerSession(
  deviceInfo?: string
): Promise<VolunteerSessionResult | null> {
  if (volunteerRefreshInFlight) {
    return volunteerRefreshInFlight;
  }

  volunteerRefreshInFlight = (async (): Promise<VolunteerSessionResult | null> => {
    const storedRefresh = await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN);
    const trimmedRefresh = storedRefresh?.trim();
    if (!trimmedRefresh) {
      return null;
    }

    const body: { refresh_token: string; device_info?: string } = {
      refresh_token: trimmedRefresh
    };
    const trimmedDevice = deviceInfo?.trim();
    if (trimmedDevice) {
      body.device_info = trimmedDevice.slice(0, 240);
    }

    try {
      const data = await apiRequest<VolunteerSessionResult>("/volunteer/refresh", {
        method: "POST",
        body,
        skipAutoRefresh: true
      });
      if (!data?.token) {
        await clearVolunteerTokens();
        return null;
      }
      await persistVolunteerTokens(data.token, data.refresh_token ?? null);
      return data;
    } catch (err) {
      if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
        await clearVolunteerTokens();
      }
      return null;
    } finally {
      volunteerRefreshInFlight = null;
    }
  })();

  return volunteerRefreshInFlight;
}

/**
 * Đăng xuất TNV: thu hồi refresh_token trên backend (best-effort) và LUÔN xóa sạch cặp token TNV cục bộ.
 * Tuyệt đối không đụng vào token phiên người mua (ACCESS_TOKEN / REFRESH_TOKEN).
 */
export async function logoutVolunteer(): Promise<{ logged_out: true }> {
  const refreshToken = await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_REFRESH_TOKEN);
  try {
    const trimmedRefresh = refreshToken?.trim();
    if (trimmedRefresh) {
      await apiRequest<{ logged_out: true }>("/volunteer/logout", {
        method: "POST",
        body: { refresh_token: trimmedRefresh },
        skipAutoRefresh: true
      });
    }
  } catch {
    // Best-effort: lỗi mạng hoặc token đã hết hạn vẫn phải xóa sạch phiên cục bộ
  } finally {
    await clearVolunteerTokens();
  }
  return { logged_out: true };
}

/**
 * Wrapper gọi API có xác thực riêng của TNV (tách biệt hoàn toàn với buyer JWT).
 * Tự động gọi refreshVolunteerSession() 1 lần (deduplicated) khi gặp 401 và thử lại request ban đầu.
 */
export async function volunteerApiRequest<T>(
  path: string,
  options: Omit<ApiRequestOptions, "auth"> = {}
): Promise<T> {
  const initialToken =
    options.bearerOverride !== undefined
      ? options.bearerOverride
      : await secureStorage.getItem(STORAGE_KEYS.VOLUNTEER_ACCESS_TOKEN);

  try {
    return await apiRequest<T>(path, {
      ...options,
      auth: false,
      bearerOverride: initialToken ?? undefined,
      skipAutoRefresh: true
    });
  } catch (err) {
    if (
      err instanceof MobileApiError &&
      err.status === 401 &&
      !options.skipAutoRefresh &&
      options.bearerOverride === undefined
    ) {
      const refreshed = await refreshVolunteerSession();
      if (refreshed?.token) {
        return apiRequest<T>(path, {
          ...options,
          auth: false,
          bearerOverride: refreshed.token,
          skipAutoRefresh: true
        });
      }
      onVolunteerUnauthorized?.();
    }
    throw err;
  }
}

export async function getVolunteerProfile(): Promise<VolunteerProfile> {
  const raw = await volunteerApiRequest<RawVolunteerProfile>("/volunteer/me", { method: "GET" });
  return normalizeVolunteerProfile(raw);
}

export async function updateVolunteerProfile(
  patch: VolunteerProfileUpdatePatch
): Promise<VolunteerProfile> {
  const body: Record<string, unknown> = {};
  if (patch.full_name !== undefined) body.full_name = patch.full_name;
  if (patch.email !== undefined) body.email = patch.email;
  if (patch.vehicle !== undefined) body.vehicle = patch.vehicle;
  if (patch.zones !== undefined) body.zones = patch.zones;
  if (patch.schedule !== undefined) body.schedule = patch.schedule;
  if (patch.duty_role !== undefined) body.duty_role = patch.duty_role;
  if (patch.avatar_url !== undefined) body.avatar_url = patch.avatar_url;

  const raw = await volunteerApiRequest<RawVolunteerProfile>("/volunteer/me", {
    method: "PATCH",
    body
  });
  return normalizeVolunteerProfile(raw);
}

export async function setVolunteerActive(active: boolean): Promise<VolunteerProfile> {
  const raw = await volunteerApiRequest<RawVolunteerProfile>("/volunteer/me/active", {
    method: "PATCH",
    body: { active: Boolean(active) }
  });
  return normalizeVolunteerProfile(raw);
}

export async function listVolunteerTasks(): Promise<VolunteerTaskItem[]> {
  const data = await volunteerApiRequest<{ items?: RawVolunteerTask[] } | RawVolunteerTask[]>(
    "/volunteer/tasks",
    { method: "GET" }
  );
  const rawItems = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
  return rawItems.map(normalizeVolunteerTask);
}

export async function startVolunteerTask(taskId: string): Promise<StartVolunteerTaskResult> {
  const cleanId = (taskId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã nhiệm vụ không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  return volunteerApiRequest<StartVolunteerTaskResult>(
    `/volunteer/tasks/${encodeURIComponent(cleanId)}/start`,
    { method: "PATCH" }
  );
}

export async function requestTaskPhotoUploadUrl(
  taskId: string,
  stage: VolunteerStage,
  contentType: VolunteerPhotoContentType
): Promise<TaskPhotoUploadUrlResult> {
  const cleanId = (taskId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã nhiệm vụ không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  return volunteerApiRequest<TaskPhotoUploadUrlResult>(
    `/volunteer/tasks/${encodeURIComponent(cleanId)}/photos/upload-url`,
    {
      method: "POST",
      body: {
        stage,
        content_type: contentType
      }
    }
  );
}

export async function submitTaskPhoto(
  taskId: string,
  payload: VolunteerProofPhotoPayload & { is_demo?: boolean }
): Promise<SubmittedTaskPhotoRecord> {
  const cleanId = (taskId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã nhiệm vụ không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  const body: Record<string, unknown> = {
    stage: payload.stage,
    photo_url: payload.photo_url
  };
  if (payload.taken_at !== undefined) body.taken_at = payload.taken_at;
  if (payload.lat !== undefined) body.lat = payload.lat;
  if (payload.lng !== undefined) body.lng = payload.lng;
  if (payload.is_demo !== undefined) body.is_demo = payload.is_demo;
  if (payload.blur_score !== undefined) body.blur_score = payload.blur_score;
  if (payload.brightness !== undefined) body.brightness = payload.brightness;

  return volunteerApiRequest<SubmittedTaskPhotoRecord>(
    `/volunteer/tasks/${encodeURIComponent(cleanId)}/photos`,
    {
      method: "POST",
      body
    }
  );
}

export async function completeVolunteerStage(
  taskId: string,
  stage: VolunteerStage
): Promise<CompleteVolunteerStageResult> {
  const cleanId = (taskId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã nhiệm vụ không hợp lệ.", 400, "VALIDATION_ERROR");
  }
  return volunteerApiRequest<CompleteVolunteerStageResult>(
    `/volunteer/tasks/${encodeURIComponent(cleanId)}/complete`,
    {
      method: "POST",
      body: { stage }
    }
  );
}

/**
 * Đăng ký push device cho tình nguyện viên qua volunteerApiRequest (bearerOverride token TNV).
 */
export async function registerVolunteerPushDevice(
  input: RegisterPushDeviceInput
): Promise<RegisterPushDeviceResult> {
  const token = (input.token ?? "").trim();
  if (token.length < 16 || token.length > 4096) {
    throw new MobileApiError(
      "Push token thiết bị không hợp lệ (cần từ 16 đến 4096 ký tự).",
      400,
      "INVALID_PUSH_TOKEN"
    );
  }
  const platform: MobilePlatform = input.platform;
  if (platform !== "ios" && platform !== "android") {
    throw new MobileApiError("Nền tảng thiết bị không hợp lệ.", 400, "INVALID_PLATFORM");
  }
  const provider: PushProvider = platform === "android" ? "fcm" : (input.provider ?? "fcm");

  const payload: {
    token: string;
    platform: MobilePlatform;
    provider: PushProvider;
    device_id?: string;
    app_version?: string;
    locale?: string;
  } = {
    token,
    platform,
    provider
  };

  const deviceId = input.device_id?.trim();
  if (deviceId) payload.device_id = deviceId.slice(0, 200);

  const appVersion = input.app_version?.trim();
  if (appVersion) payload.app_version = appVersion.slice(0, 40);

  const locale = input.locale?.trim();
  if (locale) payload.locale = locale.slice(0, 20);

  return volunteerApiRequest<RegisterPushDeviceResult>("/push/devices", {
    method: "POST",
    body: payload
  });
}

export async function unregisterVolunteerPushDevice(
  token: string
): Promise<UnregisterPushDeviceResult> {
  const trimmed = (token ?? "").trim();
  if (trimmed.length < 16 || trimmed.length > 4096) {
    throw new MobileApiError("Push token không hợp lệ.", 400, "INVALID_PUSH_TOKEN");
  }
  return volunteerApiRequest<UnregisterPushDeviceResult>("/push/devices", {
    method: "DELETE",
    body: { token: trimmed }
  });
}

function extractCodeFromParams(params: URLSearchParams): string | null {
  const direct = params.get("code") ?? params.get("pickup_code") ?? params.get("pickupCode");
  if (!direct) return null;
  const trimmed = direct.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

function extractCodeFromUrlOrFragment(raw: string): string | null {
  if (raw.startsWith("?")) {
    return extractCodeFromParams(new URLSearchParams(raw.slice(1)));
  }
  if (raw.startsWith("#")) {
    return extractCodeFromParams(new URLSearchParams(raw.slice(1)));
  }
  try {
    const parsed = raw.startsWith("/")
      ? new URL(raw, "https://mio.local")
      : new URL(raw);
    const fromQuery = extractCodeFromParams(parsed.searchParams);
    if (fromQuery) return fromQuery;
    if (parsed.hash && parsed.hash.length > 1) {
      return extractCodeFromParams(new URLSearchParams(parsed.hash.slice(1)));
    }
  } catch {
    // Không phải URL hợp lệ
  }
  return null;
}

/**
 * Đối chiếu mã nhận hàng 6 ký tự (hoặc QR JSON `{ pickup_code }` / URL `?code=...` / `#code=...`).
 */
export function verifyPickupCodeOrQr(scannedRaw: string, expectedCode: string): boolean {
  if (typeof scannedRaw !== "string" || typeof expectedCode !== "string") {
    return false;
  }
  const normalizedExpected = expectedCode.trim().toUpperCase();
  if (!PICKUP_CODE_REGEX.test(normalizedExpected)) {
    return false;
  }

  const trimmedRaw = scannedRaw.trim();
  if (!trimmedRaw) {
    return false;
  }

  // 1. Mã nhận hàng nhập trực tiếp (không phân biệt hoa/thường, bỏ khoảng trắng thừa)
  const directUpper = trimmedRaw.toUpperCase();
  if (PICKUP_CODE_REGEX.test(directUpper)) {
    return directUpper === normalizedExpected;
  }

  // 2. Payload QR dạng JSON: { "pickup_code": "AB12CD" } (hoặc pickupCode / code)
  if (trimmedRaw.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmedRaw) as Record<string, unknown>;
      const candidate =
        typeof parsed.pickup_code === "string"
          ? parsed.pickup_code
          : typeof parsed.pickupCode === "string"
            ? parsed.pickupCode
            : typeof parsed.code === "string"
              ? parsed.code
              : null;
      if (candidate) {
        return candidate.trim().toUpperCase() === normalizedExpected;
      }
    } catch {
      return false;
    }
    return false;
  }

  // 3. Payload QR dạng URL (?code=... hoặc #code=...)
  const fromUrl = extractCodeFromUrlOrFragment(trimmedRaw);
  if (fromUrl) {
    return fromUrl === normalizedExpected;
  }

  return false;
}
