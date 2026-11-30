import { Router } from "express";
import { appConfigService } from "../services/appConfigService";
import { sendSuccess } from "../utils/response";

export const appRoutes = Router();

// Công khai, không đăng nhập: app mobile gọi lúc khởi động để kiểm tra bắt buộc cập nhật / bảo trì.
appRoutes.get("/config", (req, res) => {
  const appVersion = req.header("X-App-Version");
  // Kết quả phụ thuộc header: giữ no-store, private (app.ts) và khai báo Vary để cache trung gian không trộn.
  // Không phụ thuộc header: cho phép cache công khai 5 phút.
  res.setHeader("Vary", "X-App-Version, X-Platform");
  if (appVersion === undefined) {
    res.setHeader("Cache-Control", "public, max-age=300");
  }
  sendSuccess(res, appConfigService.getConfig(appVersion, req.header("X-Platform")));
});
