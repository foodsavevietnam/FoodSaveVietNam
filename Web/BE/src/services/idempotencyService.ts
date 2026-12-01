import crypto from "node:crypto";
import { supabaseAdmin } from "../config/supabase";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import { AppError } from "../utils/appError";
import { logger } from "../utils/logger";

/**
 * Idempotency-Key cho các lệnh POST quan trọng (đặt đơn, khiếu nại, rút tiền) — APP-1.
 * Bảng `public.idempotency_keys` tạo bởi database/Orders/045_mobile_devices_and_auth.sql.
 * Fail-open: nếu bảng chưa có (SQL 045 chưa chạy) hoặc lỗi DB tạm thời khi ghi khóa mà key chưa có dòng nào,
 * request chạy như không có key.
 */

const TABLE = "idempotency_keys";
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const UNIQUE_VIOLATION = "23505";
/** Dòng processing quá thời gian này coi là treo: vẫn chặn chạy lại nhưng báo mã riêng */
export const STALE_PROCESSING_MS = 5 * 60 * 1000;
const COMPLETE_ATTEMPTS = 3;

interface DbError {
  code?: string | null;
  message?: string | null;
}

interface IdempotencyRow {
  id: string;
  request_hash: string;
  status: "processing" | "completed";
  response_status: number | null;
  response_body: unknown;
  expires_at: string;
  created_at?: string | null;
}

export interface IdempotencyIdentity {
  ownerId: string;
  scope: string;
  key: string;
}

export type AcquireOutcome =
  | { kind: "acquired" }
  | { kind: "replay"; status: number; body: unknown }
  | { kind: "bypass" };

/** Bảng chưa tồn tại: Postgres 42P01, PostgREST PGRST205 hoặc thông điệp tương đương */
export const isMissingTableError = (error: DbError | null | undefined): boolean => {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const message = String(error.message ?? "");
  return /relation .* does not exist/i.test(message) || /could not find the table/i.test(message);
};

/** JSON chuẩn hóa: khóa object sắp xếp tăng dần (đệ quy), mảng giữ nguyên thứ tự */
export const canonicalJson = (value: unknown): string => {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map((item) => (item === undefined ? null : normalize(item)));
    if (input !== null && typeof input === "object" && !(input instanceof Date)) {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(input as Record<string, unknown>).sort()) {
        const entry = (input as Record<string, unknown>)[key];
        if (entry !== undefined) out[key] = normalize(entry);
      }
      return out;
    }
    return input;
  };
  return JSON.stringify(normalize(value === undefined ? null : value));
};

export const hashRequestBody = (body: unknown): string =>
  crypto.createHash("sha256").update(canonicalJson(body), "utf8").digest("hex");

const warnBypass = (reason: string, scope: string, error: DbError | null | undefined): void => {
  // Không ghi key, body hay owner: chỉ scope + mã lỗi để chẩn đoán
  logger.warn(`Idempotency bị bỏ qua (fail-open): ${reason}`, { scope, code: error?.code ?? null });
};

const insertProcessing = async (id: IdempotencyIdentity, requestHash: string): Promise<DbError | null> => {
  const { error } = await supabaseAdmin.from(TABLE).insert({
    owner_id: id.ownerId,
    scope: id.scope,
    idem_key: id.key,
    request_hash: requestHash,
    status: "processing",
    expires_at: new Date(Date.now() + IDEMPOTENCY_TTL_MS).toISOString()
  });
  return (error as DbError | null) ?? null;
};

const readExisting = async (id: IdempotencyIdentity): Promise<IdempotencyRow | null> => {
  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .select("id, request_hash, status, response_status, response_body, expires_at, created_at")
    .eq("owner_id", id.ownerId)
    .eq("scope", id.scope)
    .eq("idem_key", id.key)
    .maybeSingle();
  if (error) {
    // Đã có key trùng nhưng không đọc được kết quả cũ: KHÔNG fail-open (tránh tạo đơn/rút tiền lần 2)
    logger.warn("Idempotency: không đọc được bản ghi key trùng", { scope: id.scope, code: (error as DbError).code ?? null });
    throw new AppError("Không kiểm tra được Idempotency-Key, vui lòng thử lại sau", HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.SUPABASE_ERROR);
  }
  return (data as IdempotencyRow | null) ?? null;
};

const isExpired = (row: IdempotencyRow): boolean => {
  const expiresAt = Date.parse(row.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= Date.now();
};

const inProgressError = (): AppError =>
  new AppError("Yêu cầu với Idempotency-Key này đang được xử lý", HTTP_STATUS.CONFLICT, ERROR_CODES.IDEMPOTENCY_IN_PROGRESS);

/** Quyết định theo dòng cũ còn hạn: hash khác -> 422; đã xong -> phát lại; processing quá lâu -> 409 STALE; còn lại -> 409 */
const evaluateExisting = (existing: IdempotencyRow, requestHash: string): AcquireOutcome => {
  if (existing.request_hash !== requestHash) {
    throw new AppError("Idempotency-Key đã được dùng cho một yêu cầu có nội dung khác", HTTP_STATUS.UNPROCESSABLE_ENTITY, ERROR_CODES.IDEMPOTENCY_KEY_REUSED);
  }
  if (existing.status === "completed" && typeof existing.response_status === "number") {
    return { kind: "replay", status: existing.response_status, body: existing.response_body };
  }
  const createdAt = Date.parse(existing.created_at ?? "");
  if (Number.isFinite(createdAt) && Date.now() - createdAt > STALE_PROCESSING_MS) {
    throw new AppError(
      "Yêu cầu trước với Idempotency-Key này chưa xác nhận được kết quả. Vui lòng kiểm tra danh sách đơn hàng/lệnh rút tiền trước, nếu chưa có thì gửi lại bằng Idempotency-Key mới",
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.IDEMPOTENCY_STALE
    );
  }
  throw inProgressError();
};

export const idempotencyService = {
  /**
   * Giữ chỗ key: chèn dòng `processing`. Trùng key (hoặc lỗi DB khác) thì quyết định theo dòng cũ:
   * hết hạn → xóa và thử lại một lần; hash khác → 422; đã xong → trả lại kết quả cũ;
   * đang xử lý → 409 (quá 5 phút → 409 IDEMPOTENCY_STALE). Lỗi DB mà không có dòng cũ → fail-open.
   */
  async acquire(id: IdempotencyIdentity, requestHash: string): Promise<AcquireOutcome> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const insertError = await insertProcessing(id, requestHash);
      if (!insertError) return { kind: "acquired" };

      // Chỉ bỏ qua ngay khi bảng chưa tồn tại (SQL 045 chưa chạy)
      if (isMissingTableError(insertError)) {
        warnBypass("bảng idempotency_keys chưa tồn tại", id.scope, insertError);
        return { kind: "bypass" };
      }

      // Trùng key hoặc lỗi DB khác: luôn đọc dòng cũ trước (đọc lỗi -> 503), tránh chạy controller lần 2
      const existing = await readExisting(id);
      if (!existing) {
        if (insertError.code !== UNIQUE_VIOLATION) {
          warnBypass("lỗi DB khi ghi key", id.scope, insertError);
          return { kind: "bypass" };
        }
        continue; // dòng cũ vừa bị xóa: thử chèn lại
      }
      if (isExpired(existing)) {
        await supabaseAdmin.from(TABLE).delete().eq("id", existing.id);
        continue;
      }
      return evaluateExisting(existing, requestHash);
    }
    throw inProgressError();
  },

  /**
   * Lưu kết quả 2xx để phát lại. Response 2xx KHÔNG BAO GIỜ xóa dòng (controller đã tạo đơn/lệnh rút):
   * thử update thêm vài lần, vẫn lỗi thì để nguyên `processing` (client nhận 409, an toàn hơn tạo trùng).
   */
  async complete(id: IdempotencyIdentity, status: number, body: unknown): Promise<void> {
    let lastCode: string | null = null;
    for (let attempt = 0; attempt < COMPLETE_ATTEMPTS; attempt += 1) {
      try {
        const { error } = await supabaseAdmin
          .from(TABLE)
          .update({ status: "completed", response_status: status, response_body: body ?? null })
          .eq("owner_id", id.ownerId)
          .eq("scope", id.scope)
          .eq("idem_key", id.key);
        if (!error) return;
        lastCode = (error as DbError).code ?? null;
      } catch (error) {
        lastCode = (error as DbError)?.code ?? null;
      }
    }
    logger.warn("Idempotency: không lưu được kết quả 2xx, giữ dòng processing để chặn tạo trùng", { scope: id.scope, code: lastCode });
  },

  /** Xóa dòng key (response lỗi) để client gửi lại được. Không bao giờ ném lỗi. */
  async release(id: IdempotencyIdentity): Promise<void> {
    try {
      const { error } = await supabaseAdmin
        .from(TABLE)
        .delete()
        .eq("owner_id", id.ownerId)
        .eq("scope", id.scope)
        .eq("idem_key", id.key);
      if (error) logger.warn("Idempotency: không xóa được key", { scope: id.scope, code: (error as DbError).code ?? null });
    } catch (error) {
      logger.warn("Idempotency: lỗi khi xóa key", { scope: id.scope, code: (error as DbError)?.code ?? null });
    }
  },

  /** Dọn dòng hết hạn (cron). Fail-safe: không ném lỗi, bảng thiếu thì bỏ qua. */
  async purgeExpired(): Promise<{ purged: boolean }> {
    try {
      const { error } = await supabaseAdmin.from(TABLE).delete().lt("expires_at", new Date().toISOString());
      if (error) {
        if (!isMissingTableError(error as DbError)) {
          logger.warn("Idempotency: dọn key hết hạn thất bại", { code: (error as DbError).code ?? null });
        }
        return { purged: false };
      }
      return { purged: true };
    } catch (error) {
      logger.warn("Idempotency: lỗi khi dọn key hết hạn", { code: (error as DbError)?.code ?? null });
      return { purged: false };
    }
  }
};
