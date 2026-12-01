import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import { AppError } from "../utils/appError";
import { verifyVolunteerToken } from "../utils/volunteerToken";
import { isVolunteerTokenUsable } from "../utils/volunteerTokenPolicy";
import { createVolunteerOrCustomerAuth } from "./actorAuth";
import { authMiddleware, requireRoles } from "./authMiddleware";
import { assertVolunteerActive } from "./volunteerAuth";

const UNVERIFIED_VOLUNTEER_PUSH_MSG = "Phiên tình nguyện viên cần xác minh OTP để đăng ký thông báo.";

/**
 * Xác thực cho /push/subscribe và /push/unsubscribe: nhận token tình nguyện viên (HMAC) HOẶC phiên Supabase của người mua.
 * Người mua: res.locals.pushOwner = { kind: "user", id }. Tình nguyện viên: { kind: "volunteer", id }.
 * Các vai trò khác (cửa hàng, tổ chức, admin) không được đăng ký Web Push.
 */
export const pushActor: RequestHandler = createVolunteerOrCustomerAuth({
  unverifiedVolunteerMessage: UNVERIFIED_VOLUNTEER_PUSH_MSG,
  assign: (res, actor) => {
    res.locals.pushOwner = actor.kind === "volunteer"
      ? { kind: "volunteer", id: actor.id }
      : { kind: "user", id: actor.id };
  }
});

/**
 * Xác thực cho /push/devices (app di động iOS/Android): cho phép tình nguyện viên (HMAC OTP),
 * người mua ("customer"), đối tác cửa hàng ("partner") VÀ tổ chức từ thiện ("charity" — MIO Partner).
 * Quản trị viên ("admin") bị từ chối 403.
 */
export const mobileDeviceActor: RequestHandler = (req: Request, res: Response, next: NextFunction): void => {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  const volunteer = scheme === "Bearer" && token ? verifyVolunteerToken(token) : null;
  if (volunteer) {
    if (!isVolunteerTokenUsable(volunteer)) {
      next(new AppError(
        UNVERIFIED_VOLUNTEER_PUSH_MSG,
        HTTP_STATUS.FORBIDDEN,
        ERROR_CODES.AUTH_VERIFICATION_REQUIRED
      ));
      return;
    }
    assertVolunteerActive(volunteer.vid).then(() => {
      res.locals.pushOwner = { kind: "volunteer", id: volunteer.vid };
      next();
    }, (error: unknown) => next(error));
    return;
  }

  void authMiddleware(req, res, (error?: unknown) => {
    if (error) {
      next(error);
      return;
    }
    requireRoles("customer", "partner", "charity")(req, res, (roleError?: unknown) => {
      if (roleError) {
        next(roleError);
        return;
      }
      res.locals.pushOwner = {
        kind: "user",
        id: req.user?.id as string,
        role: req.profile?.role
      };
      next();
    });
  });
};
