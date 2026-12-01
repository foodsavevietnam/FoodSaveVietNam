import type {
  MobilePlatform,
  NotificationRecord,
  PaginatedData,
  PushProvider
} from "../types/api";
import { apiRequest, MobileApiError } from "./apiClient";

export interface RegisterPushDeviceInput {
  token: string;
  platform: MobilePlatform;
  provider?: PushProvider;
  device_id?: string;
  app_version?: string;
  locale?: string;
}

export interface RegisterPushDeviceResult {
  registered: true;
}

export interface UnregisterPushDeviceResult {
  unregistered: true;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRUSTED_HTTPS_HOSTS = new Set([
  "makeitorganized.netlify.app",
  "mio.vn",
  "www.mio.vn"
]);

function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Đăng ký push token native (FCM/APNs) tới POST /push/devices.
 * - Trên Android bắt buộc provider = "fcm".
 * - Mặc định dùng "fcm" trên cả iOS & Android để backend FCM HTTP v1 gửi được ngay.
 */
export async function registerPushDevice(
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

  // Android luôn bắt buộc "fcm"; iOS mặc định "fcm" để khớp FCM HTTP v1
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

  return apiRequest<RegisterPushDeviceResult>("/push/devices", {
    method: "POST",
    auth: true,
    body: payload
  });
}

/**
 * Hủy đăng ký push token thiết bị khi người dùng tắt thông báo hoặc đăng xuất.
 */
export async function unregisterPushDevice(token: string): Promise<UnregisterPushDeviceResult> {
  const trimmed = (token ?? "").trim();
  if (trimmed.length < 16 || trimmed.length > 4096) {
    throw new MobileApiError("Push token không hợp lệ.", 400, "INVALID_PUSH_TOKEN");
  }

  return apiRequest<UnregisterPushDeviceResult>("/push/devices", {
    method: "DELETE",
    auth: true,
    body: { token: trimmed }
  });
}

/**
 * Danh sách thông báo của người dùng hiện tại.
 */
export async function listNotifications(
  page = 1,
  unreadOnly = false,
  limit = 20
): Promise<PaginatedData<NotificationRecord>> {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const safeLimit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 20;

  return apiRequest<PaginatedData<NotificationRecord>>("/notifications", {
    method: "GET",
    auth: true,
    query: {
      page: safePage,
      limit: safeLimit,
      unread_only: unreadOnly
    }
  });
}

/**
 * Đánh dấu một thông báo đã đọc.
 */
export async function markNotificationRead(id: string): Promise<NotificationRecord> {
  const trimmed = (id ?? "").trim();
  if (!isValidUuid(trimmed)) {
    throw new MobileApiError("Mã thông báo không hợp lệ.", 400, "INVALID_NOTIFICATION_ID");
  }

  return apiRequest<NotificationRecord>(`/notifications/${encodeURIComponent(trimmed)}/read`, {
    method: "PATCH",
    auth: true
  });
}

/**
 * Đánh dấu tất cả thông báo đã đọc.
 */
export async function markAllNotificationsRead(): Promise<{ updated: boolean }> {
  return apiRequest<{ updated: boolean }>("/notifications/read-all", {
    method: "PATCH",
    auth: true
  });
}

function resolveHashFragment(hash: string): string | null {
  const cleanHash = hash.replace(/^#/, "").trim();
  if (!cleanHash) return null;

  if (cleanHash === "voucher" || cleanHash === "vouchers") {
    return "/(buyer)/profile?tab=vouchers";
  }

  const eqIdx = cleanHash.indexOf("=");
  if (eqIdx === -1) return null;

  const key = cleanHash.slice(0, eqIdx).trim().toLowerCase();
  const value = cleanHash.slice(eqIdx + 1).trim();
  if (!isValidUuid(value)) return null;

  if (key === "order") return `/order/${value}`;
  if (key === "chat") return `/order/${value}/chat`;
  if (key === "complaint") return `/order/${value}/complaint`;

  return null;
}

function extractUuidFromMomoExtraData(extraData: string | null): string | null {
  if (!extraData) return null;
  try {
    const normalized = extraData.trim().replace(/-/g, "+").replace(/_/g, "/");
    const decoded =
      typeof globalThis.atob === "function"
        ? globalThis.atob(normalized)
        : Buffer.from(normalized, "base64").toString("utf8");
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const candidate =
      (typeof parsed.order_id === "string" && parsed.order_id.trim()) ||
      (typeof parsed.orderId === "string" && parsed.orderId.trim()) ||
      null;
    return isValidUuid(candidate) ? candidate.trim() : null;
  } catch {
    return null;
  }
}

function resolvePartnerHashFragment(hash: string): string | null {
  const cleanHash = hash.replace(/^#/, "").trim();
  if (!cleanHash) {
    return "/(partner)";
  }

  const eqIdx = cleanHash.indexOf("=");
  if (eqIdx === -1) return null;

  const key = cleanHash.slice(0, eqIdx).trim().toLowerCase();
  const value = cleanHash.slice(eqIdx + 1).trim();
  if (!isValidUuid(value)) return null;

  if (key === "order") return `/(partner)?orderId=${value}`;
  if (key === "chat") return `/order/${value}/chat`;
  if (key === "complaint") return "/(partner)/complaints";
  if (key === "donation") return `/(partner)?donationId=${value}`;

  return null;
}

function resolveVolunteerHashFragment(hash: string): string | null {
  const cleanHash = hash.replace(/^#/, "").trim();
  if (!cleanHash) {
    return "/(volunteer)";
  }

  const eqIdx = cleanHash.indexOf("=");
  if (eqIdx === -1) return null;

  const key = cleanHash.slice(0, eqIdx).trim().toLowerCase();
  const value = cleanHash.slice(eqIdx + 1).trim();
  if (!isValidUuid(value)) return null;

  if (key === "task" || key === "donation") {
    return `/(volunteer)/task/${value}`;
  }

  return null;
}

function resolveStructuredPath(pathname: string, searchParams: URLSearchParams, hash: string): string | null {
  const normalizedPath = pathname.replace(/\/+$/, "");

  // Đường dẫn web-push tương đối hoặc tuyệt đối: /FOODSAVE_APP.html#...
  if (normalizedPath === "/FOODSAVE_APP.html" || normalizedPath === "/FOODSAVE_USER.html") {
    return resolveHashFragment(hash);
  }

  // Đường dẫn push cho Đối tác / Tổ chức từ thiện: /FOODSAVE_PARTNER.html | /FOODSAVE_CHARITY.html
  if (normalizedPath === "/FOODSAVE_PARTNER.html" || normalizedPath === "/FOODSAVE_CHARITY.html") {
    return resolvePartnerHashFragment(hash);
  }

  // Đường dẫn push cho Tình nguyện viên: /FOODSAVE_VOLUNTEER.html#task=<uuid>
  if (normalizedPath === "/FOODSAVE_VOLUNTEER.html") {
    return resolveVolunteerHashFragment(hash);
  }

  const segments = normalizedPath.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  // Chặn mọi nỗ lực path traversal
  if (segments.some((seg) => seg === "." || seg === ".." || seg.includes("\\"))) {
    return null;
  }

  const first = segments[0]?.toLowerCase();
  const second = segments[1];
  const third = segments[2]?.toLowerCase();

  if ((first === "orders" || first === "order") && second && isValidUuid(second)) {
    if (segments.length === 2) return `/order/${second}`;
    if (segments.length === 3 && third === "chat") return `/order/${second}/chat`;
    if (segments.length === 3 && third === "complaint") return `/order/${second}/complaint`;
    return null;
  }

  if ((first === "deals" || first === "deal") && segments.length === 2 && second && isValidUuid(second)) {
    return `/product/${second}`;
  }

  if ((first === "stores" || first === "store") && segments.length === 2 && second && isValidUuid(second)) {
    return `/store/${second}`;
  }

  if (
    (first === "tinh-nguyen" || first === "volunteer") &&
    segments.length === 3 &&
    second?.toLowerCase() === "task" &&
    segments[2] &&
    isValidUuid(segments[2])
  ) {
    return `/(volunteer)/task/${segments[2]}`;
  }

  if (
    first === "partner" &&
    segments.length === 3 &&
    second?.toLowerCase() === "orders" &&
    segments[2] &&
    isValidUuid(segments[2])
  ) {
    return `/(partner)?orderId=${segments[2]}`;
  }

  if (first === "payment" && segments.length === 2 && second?.toLowerCase() === "return") {
    const directOrderId = searchParams.get("orderId") ?? searchParams.get("order_id");
    const resolvedOrderId = isValidUuid(directOrderId)
      ? directOrderId.trim()
      : extractUuidFromMomoExtraData(searchParams.get("extraData"));
    if (resolvedOrderId) {
      return `/order/${resolvedOrderId}?paymentReturn=1`;
    }
    return null;
  }

  return null;
}

/**
 * Bộ định tuyến Deep-Link & Universal Link an toàn sang Expo Router.
 * Trả về `null` cho mọi URL ngoài miền tin cậy, giao thức nguy hiểm hoặc tham số không hợp lệ (chống open-redirect).
 */
export function resolveDeepLinkRoute(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Chặn ký tự điều khiển / backslash / protocol-relative (//evil.com)
  if (/[\r\n\t\\]/.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }

  // Trường hợp đường dẫn tương đối từ payload web/mobile push: /FOODSAVE_APP.html#...
  if (trimmed.startsWith("/")) {
    try {
      const parsed = new URL(trimmed, "https://makeitorganized.netlify.app");
      if (parsed.hostname.toLowerCase() !== "makeitorganized.netlify.app") return null;
      return resolveStructuredPath(parsed.pathname, parsed.searchParams, parsed.hash);
    } catch {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();

  // Custom scheme của 2 app: mio://... (Buyer) và miopartner://... (MIO Partner)
  if (protocol === "mio:" || protocol === "miopartner:") {
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;
    const combinedPath = `/${host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
    return resolveStructuredPath(combinedPath, parsed.searchParams, parsed.hash);
  }

  // Universal Links chỉ chấp nhận HTTPS thuộc miền chính thức của MIO
  if (protocol === "https:") {
    if (!TRUSTED_HTTPS_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return resolveStructuredPath(parsed.pathname, parsed.searchParams, parsed.hash);
  }

  return null;
}
