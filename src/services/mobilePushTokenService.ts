/**
 * Token push native (FCM/APNs) của app iOS/Android, lưu ở public.mobile_push_tokens (SQL 045).
 * Đợt này CHỈ lưu/hủy token, chưa gửi push FCM. Không bao giờ log hoặc trả lại token đầy đủ.
 */
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import { AppError } from "../utils/appError";
import { logger } from "../utils/logger";
import { handleSupabaseError, supabaseAdmin } from "./supabaseService";

type Owner = { kind: "user"; id: string } | { kind: "volunteer"; id: string };

export interface MobileDeviceInput {
  token: string;
  platform: "ios" | "android";
  provider: "fcm" | "apns";
  deviceId?: string | undefined;
  appVersion?: string | undefined;
  locale?: string | undefined;
}

interface DbError { code?: string; message?: string }

/** 42P01: Postgres thiếu bảng; PGRST205: PostgREST không thấy bảng trong schema cache */
const isMissingTable = (error: DbError): boolean =>
  error.code === "42P01" || error.code === "PGRST205";

const failOnError = (error: DbError, fallback: string): void => {
  if (isMissingTable(error)) {
    logger.warn("Bảng mobile_push_tokens chưa tồn tại (chưa chạy SQL 045?)", { code: error.code });
    throw new AppError("Tính năng thông báo trên app chưa sẵn sàng", HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.MOBILE_PUSH_UNAVAILABLE);
  }
  handleSupabaseError(error as Parameters<typeof handleSupabaseError>[0], fallback);
};

export const mobilePushTokenService = {
  /** Upsert theo token: token đã thuộc người khác thì chuyển sang chủ hiện tại (thiết bị đổi tài khoản) */
  async register(owner: Owner, input: MobileDeviceInput): Promise<{ registered: true }> {
    const { error } = await supabaseAdmin.from("mobile_push_tokens").upsert({
      token: input.token,
      platform: input.platform,
      provider: input.provider,
      device_id: input.deviceId ?? null,
      user_id: owner.kind === "user" ? owner.id : null,
      volunteer_id: owner.kind === "volunteer" ? owner.id : null,
      role: owner.kind === "user" ? "customer" : "volunteer",
      app_version: input.appVersion ?? null,
      locale: input.locale ?? null,
      last_seen_at: new Date().toISOString()
    }, { onConflict: "token" });
    if (error) failOnError(error, "Failed to save mobile push token");
    return { registered: true };
  },

  /** Chỉ xóa token của chính người gọi; không có cũng trả thành công (không lộ token tồn tại hay không) */
  async unregister(owner: Owner, token: string): Promise<{ unregistered: true }> {
    const column = owner.kind === "user" ? "user_id" : "volunteer_id";
    const { error } = await supabaseAdmin.from("mobile_push_tokens").delete().eq("token", token).eq(column, owner.id);
    if (error) failOnError(error, "Failed to remove mobile push token");
    return { unregistered: true };
  }
};
