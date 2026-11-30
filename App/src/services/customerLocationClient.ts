import { apiRequest, MobileApiError } from "./apiClient";

/**
 * Chu kỳ tối thiểu 55 giây giữa hai lần gửi tọa độ ETA cho cùng một đơn hàng
 * (khớp quy tắc THROTTLE_MS = 55_000 trên backend locationService).
 */
export const MIN_REPORT_INTERVAL_MS = 55_000;
export const MAX_ACCURACY_METERS = 2000;
export const DEFAULT_LOCATION_POLICY_VERSION = "2026-11";

export interface ReportCustomerEtaLocationInput {
  orderId: string;
  lat: number;
  lng: number;
  accuracy_m?: number;
  recorded_at?: string;
  nowMs?: number;
}

export interface LocationConsentResult {
  granted: boolean;
}

export interface LocationReportResult {
  stored: boolean;
  throttled: boolean;
}

export interface ClearLocationResult {
  cleared: boolean;
}

const lastReportByOrder = new Map<string, number>();

export function resetCustomerLocationThrottle(): void {
  lastReportByOrder.clear();
}

export function getLastCustomerLocationReportAt(orderId: string): number | undefined {
  return lastReportByOrder.get(orderId);
}

/**
 * Lưu hoặc thu hồi sự đồng ý chia sẻ vị trí ETA (POST /location/consent).
 */
export async function setLocationConsent(
  granted: boolean,
  policyVersion: string = DEFAULT_LOCATION_POLICY_VERSION
): Promise<LocationConsentResult> {
  const cleanPolicy = (policyVersion ?? "").trim();
  if (!cleanPolicy || cleanPolicy.length > 40) {
    throw new MobileApiError("Phiên bản chính sách vị trí không hợp lệ.", 400, "INVALID_POLICY_VERSION");
  }

  const result = await apiRequest<LocationConsentResult>("/location/consent", {
    method: "POST",
    auth: true,
    body: {
      granted: Boolean(granted),
      policy_version: cleanPolicy
    }
  });

  if (!granted) {
    lastReportByOrder.clear();
  }

  return result;
}

/**
 * Gửi tọa độ ETA khi người mua đang di chuyển tới cửa hàng lấy đơn (POST /location).
 * - Chặn tọa độ rác: (0,0), ngoài khoảng [-90..90] / [-180..180], accuracy_m > 2000m.
 * - Tự điều tiết (throttle) tối thiểu 55 giây mỗi đơn để tránh spam server và tiết kiệm pin.
 */
export async function reportCustomerEtaLocation(
  input: ReportCustomerEtaLocationInput
): Promise<LocationReportResult> {
  const orderId = (input.orderId ?? "").trim();
  if (!orderId) {
    throw new MobileApiError("Thiếu mã đơn hàng cho vị trí ETA.", 400, "INVALID_ORDER_ID");
  }

  const { lat, lng, accuracy_m, recorded_at } = input;
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new MobileApiError("Vĩ độ (lat) không hợp lệ.", 400, "INVALID_COORDINATES");
  }
  if (typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new MobileApiError("Kinh độ (lng) không hợp lệ.", 400, "INVALID_COORDINATES");
  }
  if (lat === 0 && lng === 0) {
    throw new MobileApiError("Tọa độ (0, 0) không hợp lệ.", 400, "INVALID_COORDINATES");
  }
  if (accuracy_m !== undefined) {
    if (
      typeof accuracy_m !== "number" ||
      !Number.isFinite(accuracy_m) ||
      accuracy_m < 0 ||
      accuracy_m > MAX_ACCURACY_METERS
    ) {
      throw new MobileApiError(
        `Độ chính xác vị trí vượt quá ${MAX_ACCURACY_METERS}m hoặc không hợp lệ.`,
        400,
        "ACCURACY_TOO_LOW"
      );
    }
  }

  const nowMs = typeof input.nowMs === "number" && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const previousMs = lastReportByOrder.get(orderId);
  if (previousMs !== undefined && nowMs - previousMs < MIN_REPORT_INTERVAL_MS) {
    return { stored: false, throttled: true };
  }

  const body: {
    lat: number;
    lng: number;
    accuracy_m?: number;
    recorded_at?: string;
    context: { kind: "order"; id: string };
  } = {
    lat,
    lng,
    context: {
      kind: "order",
      id: orderId
    }
  };

  if (accuracy_m !== undefined) {
    body.accuracy_m = accuracy_m;
  }
  if (recorded_at) {
    body.recorded_at = recorded_at;
  }

  const result = await apiRequest<LocationReportResult>("/location", {
    method: "POST",
    auth: true,
    body
  });

  lastReportByOrder.set(orderId, nowMs);
  return result;
}

/**
 * Xóa ngay vị trí đang chia sẻ của người mua (DELETE /location).
 */
export async function clearCustomerLocation(): Promise<ClearLocationResult> {
  lastReportByOrder.clear();
  return apiRequest<ClearLocationResult>("/location", {
    method: "DELETE",
    auth: true
  });
}
