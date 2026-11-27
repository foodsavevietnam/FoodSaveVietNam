import { env } from "../config/env";
import { compareSemver } from "../utils/semver";

export type AppPlatform = "ios" | "android";
export type EnabledPaymentMethod = "momo" | "simulated";

export interface AppConfigPayload {
  min_version_ios: string;
  min_version_android: string;
  latest_version: string;
  maintenance_mode: boolean;
  enabled_payment_methods: Array<EnabledPaymentMethod>;
  feature_flags: Record<string, boolean>;
  update: { required: boolean; recommended: boolean };
}

const parsePlatform = (value: unknown): AppPlatform | null => {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return normalized === "ios" || normalized === "android" ? normalized : null;
};

export const appConfigService = {
  /** Cấu hình công khai cho app mobile. Chỉ chứa boolean/phiên bản, không có khóa hay URL nội bộ. */
  getConfig(appVersion: unknown, platform: unknown): AppConfigPayload {
    const minIos = env.APP_MIN_VERSION_IOS;
    const minAndroid = env.APP_MIN_VERSION_ANDROID;
    const latest = env.APP_LATEST_VERSION;

    const update = { required: false, recommended: false };
    const resolvedPlatform = parsePlatform(platform);
    if (resolvedPlatform && typeof appVersion === "string") {
      const min = resolvedPlatform === "ios" ? minIos : minAndroid;
      // compareSemver trả null khi header sai định dạng: coi như không có thông tin, không ép cập nhật
      update.required = compareSemver(appVersion, min) === -1;
      update.recommended = compareSemver(appVersion, latest) === -1;
    }

    const enabledPaymentMethods: Array<EnabledPaymentMethod> =
      env.PAYMENT_PROVIDER === "momo" ? ["momo"] : ["simulated"];

    return {
      min_version_ios: minIos,
      min_version_android: minAndroid,
      latest_version: latest,
      maintenance_mode: env.APP_MAINTENANCE_MODE,
      enabled_payment_methods: enabledPaymentMethods,
      feature_flags: {
        push_enabled: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
        momo_payment_enabled: env.PAYMENT_PROVIDER === "momo",
        fcm_push_enabled: Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY),
        apple_sign_in_enabled: Boolean(env.APPLE_SIGN_IN_ENABLED),
        account_deletion_enabled: true
      },
      update
    };
  }
};
