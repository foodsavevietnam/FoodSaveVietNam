import { z } from "zod";
import { loadEnvironment } from "./loadEnvironment";

loadEnvironment();

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional()
);

const optionalUrlString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().url().optional()
);

const optionalSecret32 = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(32).optional()
);

const optionalLogFormat = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.enum(["json", "text"]).optional()
);

const semverString = z.string().trim().regex(/^\d{1,9}\.\d{1,9}\.\d{1,9}$/, "phải có dạng x.y.z");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  API_BASE_PATH: z.string().min(1).default("/api/v1"),
  PASSWORD_RESET_REDIRECT_URL: z.string().url().default("http://localhost:8080/reset-password"),
  GOOGLE_OAUTH_REDIRECT_URL: optionalNonEmptyString,
  FACEBOOK_OAUTH_REDIRECT_URL: optionalNonEmptyString,
  GOOGLE_OTP_EXPIRES_SECONDS: z.coerce.number().int().min(60).max(1800).default(600),
  PHONE_OTP_EXPIRES_SECONDS: z.coerce.number().int().min(60).max(1800).default(600),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  CORS_ORIGINS: z.string().min(1),
  SOCKET_CORS_ORIGINS: z.string().min(1).default("http://localhost:3000,http://localhost:5173,http://localhost:8081,http://10.0.2.2:8081"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_REDIS_URL: optionalUrlString,
  RATE_LIMIT_REDIS_TOKEN: optionalNonEmptyString,
  VOLUNTEER_TOKEN_SECRET: optionalSecret32,
  NEON_ACTIVITY_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  // Định dạng log: "json" (1 dòng chuẩn cho log aggregator) hoặc "text" (dễ đọc ở dev/test). Mặc định json khi production.
  LOG_FORMAT: optionalLogFormat,
  // Sentry DSN tùy chọn để gửi cảnh báo lỗi 5xx bất đồng bộ (best-effort, không chặn response)
  SENTRY_DSN: optionalUrlString,
  // Chu kỳ chạy tác vụ đổi nhãn khi chạy backend ở máy (npm run dev). 0 = tắt. Trên Netlify dùng Scheduled Function.
  LABEL_AUTOMATION_INTERVAL_MS: z.coerce.number().int().min(0).default(300000),
  AUTOMATION_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  // Ảnh minh chứng của TNV: thời hạn tổ chức duyệt (phút) trước khi tự gửi sang cửa hàng. Demo: đặt 1-2.
  PHOTO_REVIEW_MINUTES: z.coerce.number().int().min(1).max(10080).default(360),
  // Cho phép TNV tải ảnh từ thư viện (chỉ để demo trên laptop). Bản thật để false.
  DEMO_MODE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  // Rút ngắn mọi hạn của đơn hàng khi demo (0.05: 60 phút thành 3 phút). CHỈ có tác dụng khi DEMO_MODE=true; môi trường thật luôn là 1.
  ORDER_POLICY_TIME_SCALE: z.coerce.number().min(0.01).max(1).default(1),
  // Nhà cung cấp thanh toán (thu tiền): simulated = nút "Đã thanh toán" mô phỏng (mặc định); momo = khung chưa cấu hình
  PAYMENT_PROVIDER: z.enum(["simulated", "momo"]).default("simulated"),
  // Nhà cung cấp chi trả (rút tiền cho cửa hàng): manual = admin chuyển khoản thủ công (mặc định); bank_api = khung chưa nối
  PAYOUT_PROVIDER: z.enum(["manual", "bank_api"]).default("manual"),
  // Khóa mã hóa số tài khoản nhận tiền (AES-256-GCM): 32 byte dạng base64 hoặc hex 64 ký tự. KHÔNG ghi vào repo.
  // Sinh khóa: node scripts/generate-payout-key.js
  PAYOUT_ENCRYPTION_KEY: optionalNonEmptyString,
  // Danh sách đa khóa xoay vòng dạng "v2:<64hex>,v1:<64hex>". Khóa đầu dùng để mã hóa mới; các khóa sau dùng để giải mã dữ liệu cũ.
  PAYOUT_ENCRYPTION_KEYS: optionalNonEmptyString,
  // Web Push (người mua + tình nguyện viên). Sinh khóa: npm run gen:vapid. Thiếu thì thông báo đẩy tự tắt (thông báo trong app vẫn chạy).
  VAPID_PUBLIC_KEY: optionalNonEmptyString,
  VAPID_PRIVATE_KEY: optionalNonEmptyString,
  VAPID_SUBJECT: optionalNonEmptyString,
  // Ảnh chụp cách cửa hàng / tổ chức quá số mét này thì bị gắn cờ GPS
  PHOTO_GPS_MAX_METERS: z.coerce.number().int().min(50).max(50000).default(500),
  // Marketing Studio: n8n nhận lệnh đăng bài. Để trống = chỉ gửi thông báo trong FoodSave, không đăng mạng xã hội.
  N8N_WEBHOOK_URL: optionalNonEmptyString,
  // Mật khẩu chung giữa FoodSave và n8n (n8n gửi kèm header x-n8n-secret khi đọc danh sách hàng cần đăng)
  N8N_SECRET: optionalNonEmptyString,
  // Phương án dự phòng: nếu n8n không gọi được thì FoodSave đăng Facebook trực tiếp. JSON: {"MA_FANPAGE":"TOKEN_FANPAGE"}
  FACEBOOK_PAGE_TOKENS: optionalNonEmptyString,
  // Fanpage trung tâm của FoodSave (bài tổng hợp, do trang Admin điều khiển)
  CENTRAL_PAGE_ID: optionalNonEmptyString,
  CENTRAL_PAGE_NAME: optionalNonEmptyString,
  // Webhook n8n của workflow Fanpage FoodSave (để nút "Chạy thử ngay" của Admin). Trống = suy ra từ N8N_WEBHOOK_URL
  N8N_CENTRAL_WEBHOOK_URL: optionalNonEmptyString,
  // Địa chỉ trang người mua, dùng làm link trong bài đăng
  PUBLIC_SITE_URL: z.string().url().default("http://localhost:5500/FOODSAVE_USER.html"),
  MOMO_API_BASE_URL: z.string().url().default("https://test-payment.momo.vn/v2/gateway/api"),
  MOMO_PARTNER_CODE: z.string().min(1).default("MOMO"),
  MOMO_ACCESS_KEY: optionalNonEmptyString,
  MOMO_SECRET_KEY: optionalNonEmptyString,
  MOMO_REDIRECT_URL: z.string().url().default("http://localhost:8080/api/v1/orders/payments/momo/return"),
  MOMO_IPN_URL: z.string().url().default("http://localhost:8080/api/v1/orders/payments/momo/webhook/mock"),
  DATABASE_URL: optionalNonEmptyString,
  SUPABASE_DATABASE_URL: optionalNonEmptyString,
  NEON_DATABASE_URL: optionalNonEmptyString,
  DATABASE_URL_UNPOOLED: optionalNonEmptyString,
  NEON_REALTIME_URL: optionalNonEmptyString,
  NEON_REALTIME_SECRET: optionalNonEmptyString,
  DATABASE_HOST: z.string().min(1).default("localhost"),
  DATABASE_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DATABASE_NAME: z.string().min(1).default("foodsave"),
  DATABASE_USER: z.string().min(1).default("postgres"),
  DATABASE_PASSWORD: optionalNonEmptyString,
  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  // Cờ tính năng mở rộng Wave 4B (mặc định tắt để giữ nguyên hành vi trước khi áp dụng SQL 041/042)
  ORDER_ATOMIC_RPC_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SELLER_REPUTATION_RPC_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  LOCATION_RPC_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  OUTBOX_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  AUTH_LOCAL_JWT_VERIFY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SUPABASE_JWT_SECRET: optionalNonEmptyString,
  // Bucket lưu ảnh minh chứng khiếu nại (mặc định partner-assets; có thể chuyển sang complaint-evidence sau khi chạy SQL 043b)
  COMPLAINT_STORAGE_BUCKET: z.string().trim().min(1).default("partner-assets"),
  // App mobile (force-update): phiên bản tối thiểu theo nền tảng, phiên bản mới nhất, chế độ bảo trì
  APP_MIN_VERSION_IOS: semverString.default("1.0.0"),
  APP_MIN_VERSION_ANDROID: semverString.default("1.0.0"),
  APP_LATEST_VERSION: semverString.default("1.0.0"),
  APP_MAINTENANCE_MODE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  // Wave 8: Sign in with Apple, FCM Push & Universal/App Links
  APPLE_SIGN_IN_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  FCM_PROJECT_ID: optionalNonEmptyString,
  FCM_CLIENT_EMAIL: optionalNonEmptyString,
  FCM_PRIVATE_KEY: optionalNonEmptyString,
  APPLE_TEAM_ID: optionalNonEmptyString,
  ANDROID_SHA256_CERT_FINGERPRINTS: optionalNonEmptyString
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const message = parsedEnv.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  throw new Error(`Invalid environment configuration: ${message}`);
}

export const env = {
  ...parsedEnv.data,
  CORS_ORIGINS: parsedEnv.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  SOCKET_CORS_ORIGINS: parsedEnv.data.SOCKET_CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
} as const;
