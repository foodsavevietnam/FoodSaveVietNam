import type { RequestHandler } from "express";
import { createVolunteerOrCustomerAuth } from "./actorAuth";

/**
 * Xác thực cho /push/subscribe và /push/unsubscribe: nhận token tình nguyện viên (HMAC) HOẶC phiên Supabase của người mua.
 * Người mua: res.locals.pushOwner = { kind: "user", id }. Tình nguyện viên: { kind: "volunteer", id }.
 * Các vai trò khác (cửa hàng, tổ chức, admin) không được đăng ký push.
 */
export const pushActor: RequestHandler = createVolunteerOrCustomerAuth({
  unverifiedVolunteerMessage: "Phiên tình nguyện viên cần xác minh OTP để đăng ký thông báo.",
  assign: (res, actor) => {
    res.locals.pushOwner = actor.kind === "volunteer"
      ? { kind: "volunteer", id: actor.id }
      : { kind: "user", id: actor.id };
  }
});
