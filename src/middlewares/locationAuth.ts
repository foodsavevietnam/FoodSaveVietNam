import type { RequestHandler } from "express";
import type { LocationActor } from "../services/locationService";
import { createVolunteerOrCustomerAuth } from "./actorAuth";

/**
 * Xác thực "người gửi vị trí": token tình nguyện viên (HMAC) HOẶC phiên Supabase của người mua.
 * Kết quả: res.locals.locationActor. Vai trò khác (cửa hàng, tổ chức, admin) → 403.
 * Cùng cổng isVolunteerTokenUsable với pushActor và volunteerAuth.
 */
export const locationActor: RequestHandler = createVolunteerOrCustomerAuth<LocationActor>({
  unverifiedVolunteerMessage: "Phiên tình nguyện viên cần xác minh OTP để chia sẻ vị trí.",
  assign: (res, actor) => {
    const location: LocationActor = { kind: actor.kind, id: actor.id };
    res.locals.locationActor = location;
    return location;
  }
});
