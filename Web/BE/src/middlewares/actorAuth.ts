import type { NextFunction, Request, RequestHandler, Response } from "express";
import { authMiddleware, requireRoles } from "./authMiddleware";
import { verifyVolunteerToken } from "../utils/volunteerToken";
import { isVolunteerTokenUsable } from "../utils/volunteerTokenPolicy";
import { assertVolunteerActive } from "./volunteerAuth";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import { AppError } from "../utils/appError";

export interface VerifiedActor {
  kind: "volunteer" | "customer";
  id: string;
}

export interface VolunteerOrCustomerAuthOptions<T = void> {
  unverifiedVolunteerMessage: string;
  assign: (res: Response, actor: VerifiedActor) => T;
}

/**
 * Factory middleware xác thực chung cho các endpoint chấp nhận tình nguyện viên (HMAC token)
 * HOẶC người mua (Supabase JWT với vai trò "customer").
 * Vai trò khác (cửa hàng, tổ chức, admin) → 403.
 */
export const createVolunteerOrCustomerAuth = <T = void>(
  options: VolunteerOrCustomerAuthOptions<T>
): RequestHandler => {
  const { unverifiedVolunteerMessage, assign } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const [scheme, token] = (req.headers.authorization ?? "").split(" ");
    const volunteer = scheme === "Bearer" && token ? verifyVolunteerToken(token) : null;
    if (volunteer) {
      // Token OTP dùng được mọi nơi; token demo chỉ khi DEMO_MODE ngoài production
      if (!isVolunteerTokenUsable(volunteer)) {
        next(new AppError(
          unverifiedVolunteerMessage,
          HTTP_STATUS.FORBIDDEN,
          ERROR_CODES.AUTH_VERIFICATION_REQUIRED,
        ));
        return;
      }
      assertVolunteerActive(volunteer.vid).then(() => {
        assign(res, { kind: "volunteer", id: volunteer.vid });
        next();
      }, (error: unknown) => next(error));
      return;
    }

    void authMiddleware(req, res, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      requireRoles("customer")(req, res, (roleError?: unknown) => {
        if (roleError) {
          next(roleError);
          return;
        }
        assign(res, { kind: "customer", id: req.user?.id as string });
        next();
      });
    });
  };
};
