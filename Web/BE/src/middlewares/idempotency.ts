import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import { hashRequestBody, idempotencyService, type IdempotencyIdentity } from "../services/idempotencyService";
import { AppError } from "../utils/appError";

export const IDEMPOTENCY_HEADER = "idempotency-key";
export const IDEMPOTENT_REPLAYED_HEADER = "Idempotent-Replayed";
const KEY_PATTERN = /^[A-Za-z0-9_\-:.]{8,255}$/;

const isSuccessStatus = (status: number): boolean => status >= 200 && status < 300;

/**
 * Middleware Idempotency-Key (APP-1). Đặt SAU requireRoles + validateRequest, TRƯỚC controller.
 * - Không có header: chạy y như cũ.
 * - Có header: giữ chỗ key theo (người dùng, scope); trùng key đã xong thì phát lại response cũ, không gọi controller.
 * - Response 2xx được lưu để phát lại (không bao giờ xóa); response lỗi thì xóa key để client thử lại được.
 */
export const idempotency = (scope: string): RequestHandler => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const raw = req.headers[IDEMPOTENCY_HEADER];
    if (raw === undefined) {
      next();
      return;
    }

    const key = Array.isArray(raw) ? raw.join(",") : raw;
    if (!KEY_PATTERN.test(key)) {
      next(new AppError(
        "Idempotency-Key không hợp lệ: cần 8-255 ký tự gồm chữ, số và _ - : .",
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.IDEMPOTENCY_KEY_INVALID
      ));
      return;
    }

    const volunteerId = typeof res.locals.volunteerId === "string" ? res.locals.volunteerId : undefined;
    const ownerId = req.user?.id ?? req.profile?.id ?? volunteerId;
    if (!ownerId) {
      next();
      return;
    }

    const identity: IdempotencyIdentity = { ownerId, scope, key };
    let outcome;
    try {
      outcome = await idempotencyService.acquire(identity, hashRequestBody(req.validated?.body ?? null));
    } catch (error) {
      next(error);
      return;
    }

    if (outcome.kind === "bypass") {
      next();
      return;
    }

    if (outcome.kind === "replay") {
      res.setHeader(IDEMPOTENT_REPLAYED_HEADER, "true");
      res.status(outcome.status).json(outcome.body);
      return;
    }

    // Đã giữ chỗ key: bắt response để lưu (2xx) hoặc xóa key (lỗi) TRƯỚC khi gửi cho client,
    // để lần gửi lại ngay sau đó thấy đúng trạng thái cuối.
    const originalJson = res.json.bind(res);
    let settled = false;
    res.json = ((body: unknown) => {
      if (settled) return originalJson(body);
      settled = true;
      const status = res.statusCode;
      const persist = isSuccessStatus(status)
        ? idempotencyService.complete(identity, status, body)
        : idempotencyService.release(identity);
      void persist.finally(() => {
        originalJson(body);
      });
      return res;
    }) as Response["json"];

    // Response kết thúc mà không đi qua res.json (res.send/res.end): không phát lại được, xóa key
    res.once("finish", () => {
      if (settled) return;
      settled = true;
      void idempotencyService.release(identity);
    });

    next();
  };
};
