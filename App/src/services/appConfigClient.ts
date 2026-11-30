import type { AppConfigData, PaymentMethod } from "../types/api";
import { apiRequest } from "./apiClient";

/**
 * Danh sách phương thức thanh toán đã được tích hợp thực tế trên app mobile.
 * Tuyệt đối không hiển thị vnpay, zalopay, vietqr hay card (chưa triển khai) theo quy định App Store §5.3.
 */
export const IMPLEMENTED_MOBILE_PAYMENT_METHODS: readonly PaymentMethod[] = ["momo", "simulated"] as const;

const IMPLEMENTED_SET = new Set<string>(IMPLEMENTED_MOBILE_PAYMENT_METHODS);

export const DEFAULT_OFFLINE_APP_CONFIG: AppConfigData = {
  min_version_ios: "1.0.0",
  min_version_android: "1.0.0",
  latest_version: "1.0.0",
  maintenance_mode: false,
  feature_flags: {},
  enabled_payment_methods: ["momo"],
  update: {
    required: false,
    recommended: false
  }
};

function cloneOfflineFallback(): AppConfigData {
  return {
    ...DEFAULT_OFFLINE_APP_CONFIG,
    feature_flags: { ...DEFAULT_OFFLINE_APP_CONFIG.feature_flags },
    enabled_payment_methods: [...DEFAULT_OFFLINE_APP_CONFIG.enabled_payment_methods],
    update: { ...DEFAULT_OFFLINE_APP_CONFIG.update }
  };
}

/**
 * Lọc danh sách phương thức thanh toán từ cấu hình server,
 * chỉ giữ lại phương thức đã triển khai trên mobile (`momo`, `simulated`).
 * KHÔNG BAO GIỜ trả về `vnpay`, `zalopay`, `vietqr`, `card` hay giá trị lạ.
 */
export function getAvailablePaymentMethods(
  config: { enabled_payment_methods?: readonly string[] | null } | null | undefined
): PaymentMethod[] {
  const rawList = config?.enabled_payment_methods;
  if (!Array.isArray(rawList)) return [];

  const result: PaymentMethod[] = [];
  for (const entry of rawList) {
    if (typeof entry !== "string") continue;
    const normalized = entry.trim().toLowerCase();
    if (IMPLEMENTED_SET.has(normalized) && !result.includes(normalized as PaymentMethod)) {
      result.push(normalized as PaymentMethod);
    }
  }
  return result;
}

type RawAppConfigResponse = Partial<Omit<AppConfigData, "enabled_payment_methods" | "update">> & {
  enabled_payment_methods?: readonly string[] | null;
  update?: {
    required?: boolean;
    recommended?: boolean;
  } | null;
};

/**
 * Gọi `GET /app/config` (công khai, tự đính kèm `X-App-Version` & `X-Platform` qua `apiClient`).
 * Nếu ngoại tuyến hoặc lỗi mạng, tự động trả fallback an toàn để app vẫn mở được.
 */
export async function fetchAppConfig(): Promise<AppConfigData> {
  try {
    const raw = await apiRequest<RawAppConfigResponse>("/app/config", {
      method: "GET",
      auth: false
    });

    if (!raw || typeof raw !== "object") {
      return cloneOfflineFallback();
    }

    return {
      min_version_ios:
        typeof raw.min_version_ios === "string" && raw.min_version_ios.trim().length > 0
          ? raw.min_version_ios.trim()
          : DEFAULT_OFFLINE_APP_CONFIG.min_version_ios,
      min_version_android:
        typeof raw.min_version_android === "string" && raw.min_version_android.trim().length > 0
          ? raw.min_version_android.trim()
          : DEFAULT_OFFLINE_APP_CONFIG.min_version_android,
      latest_version:
        typeof raw.latest_version === "string" && raw.latest_version.trim().length > 0
          ? raw.latest_version.trim()
          : DEFAULT_OFFLINE_APP_CONFIG.latest_version,
      maintenance_mode: Boolean(raw.maintenance_mode),
      feature_flags:
        raw.feature_flags && typeof raw.feature_flags === "object"
          ? { ...raw.feature_flags }
          : {},
      enabled_payment_methods: getAvailablePaymentMethods(raw),
      update: {
        required: Boolean(raw.update?.required),
        recommended: Boolean(raw.update?.recommended)
      }
    };
  } catch {
    return cloneOfflineFallback();
  }
}
