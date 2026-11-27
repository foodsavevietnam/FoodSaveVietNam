import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { mobileDeviceActor, pushActor } from "../middlewares/pushAuth";
import { validateRequest } from "../middlewares/validateRequest";
import { mobilePushTokenService, type MobilePushOwner } from "../services/mobilePushTokenService";
import { pushService } from "../services/pushService";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/response";

const subscribeBodySchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(300),
    auth: z.string().min(10).max(300)
  }).strict(),
  client: z.enum(["web", "app"]).optional()
}).strict();

const unsubscribeBodySchema = z.object({ endpoint: z.string().url().max(1000) }).strict();

export const mobileDeviceBodySchema = z.object({
  token: z.string().min(16).max(4096),
  platform: z.enum(["ios", "android"]),
  provider: z.enum(["fcm", "apns"]),
  device_id: z.string().max(200).optional(),
  app_version: z.string().max(40).optional(),
  locale: z.string().max(20).optional()
}).strict().refine((body) => body.platform === "ios" || body.provider === "fcm", {
  message: "Android chỉ dùng provider fcm",
  path: ["provider"]
});

export const mobileDeviceDeleteSchema = z.object({ token: z.string().min(16).max(4096) }).strict();

export const pushRoutes = Router();

// Khóa công khai (không bí mật): giao diện dùng để đăng ký thiết bị
pushRoutes.get("/public-key", (_req: Request, res: Response) => {
  sendSuccess(res, pushService.publicKey());
});

pushRoutes.post(
  "/subscribe",
  pushActor,
  validateRequest({ body: subscribeBodySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof subscribeBodySchema>;
    const owner = res.locals.pushOwner as { kind: "user" | "volunteer"; id: string };
    sendSuccess(res, await pushService.subscribe(owner, { endpoint: body.endpoint, keys: body.keys, userAgent: req.headers["user-agent"], client: body.client }));
  })
);

pushRoutes.post(
  "/unsubscribe",
  pushActor,
  validateRequest({ body: unsubscribeBodySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof unsubscribeBodySchema>;
    const owner = res.locals.pushOwner as { kind: "user" | "volunteer"; id: string };
    sendSuccess(res, await pushService.unsubscribe(owner, body.endpoint));
  })
);

// Token push native của app iOS/Android (người mua, cửa hàng MIO Partner, tình nguyện viên)
pushRoutes.post(
  "/devices",
  mobileDeviceActor,
  validateRequest({ body: mobileDeviceBodySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof mobileDeviceBodySchema>;
    const owner = res.locals.pushOwner as MobilePushOwner;
    sendSuccess(res, await mobilePushTokenService.register(owner, {
      token: body.token, platform: body.platform, provider: body.provider,
      deviceId: body.device_id, appVersion: body.app_version, locale: body.locale
    }));
  })
);

pushRoutes.delete(
  "/devices",
  mobileDeviceActor,
  validateRequest({ body: mobileDeviceDeleteSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof mobileDeviceDeleteSchema>;
    const owner = res.locals.pushOwner as MobilePushOwner;
    sendSuccess(res, await mobilePushTokenService.unregister(owner, body.token));
  })
);
