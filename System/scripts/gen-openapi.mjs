#!/usr/bin/env node
/**
 * Sinh System/api-contract/openapi.json (OpenAPI 3.1) cho các endpoint app mobile cần trước (APP-1 / APP-3).
 *
 * Nguồn sự thật duy nhất: chính Zod schema đang validate request (đọc từ dist/, cần `npx tsc` trước).
 * Mô tả response chỉ gồm phần envelope chuẩn { success, data | error }; shape `data` của endpoint nào
 * chưa có schema runtime thì để object tự do (additionalProperties) để không hứa quá mức.
 *
 * Dùng:
 *   node System/scripts/gen-openapi.mjs          ghi System/api-contract/openapi.json
 *   node System/scripts/gen-openapi.mjs --check  so với file hiện có, khác thì exit 1
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SPEC_PATH = path.join(ROOT_DIR, "System", "api-contract", "openapi.json");
const CHECK = process.argv.includes("--check");

// Route file kéo theo config/env: chỉ để import schema, nên điền giá trị giả khi môi trường chưa có (không kết nối gì).
process.env.SUPABASE_URL ??= "http://localhost";
process.env.SUPABASE_ANON_KEY ??= "openapi-placeholder";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "openapi-placeholder";
process.env.CORS_ORIGINS ??= "http://localhost";

const distUrl = (rel) => {
  const file = path.join(ROOT_DIR, "dist", rel);
  if (!existsSync(file)) {
    console.error(`Thiếu ${path.relative(ROOT_DIR, file)}. Chạy \`npx tsc\` trước.`);
    process.exit(1);
  }
  return pathToFileURL(file).href;
};

const optionalDistImport = async (rel) => {
  const file = path.join(ROOT_DIR, "dist", rel);
  if (!existsSync(file)) return {};
  return import(pathToFileURL(file).href);
};

const { createOrderBodySchema, createMomoPaymentBodySchema, createComplaintBodySchema } = await import(distUrl("schemas/orderSchemas.js"));
const { mobileDeviceBodySchema, mobileDeviceDeleteSchema } = await import(distUrl("routes/pushRoutes.js"));
const { createWithdrawalBodySchema } = await import(distUrl("routes/partnerRoutes.js"));
const { volunteerRefreshBodySchema, volunteerLogoutBodySchema } = await import(distUrl("routes/volunteerRoutes.js"));

const authSchemasMod = await optionalDistImport("schemas/authSchemas.js");
const accountDeletionMod = await optionalDistImport("services/accountDeletionService.js");
const profileRoutesMod = await optionalDistImport("routes/profileRoutes.js");

const appleOAuthStartBodySchema = authSchemasMod.appleOAuthStartBodySchema ?? z.object({
  redirect_to: z.string().trim().url().optional()
}).strict();

const appleVerifyBodySchema = authSchemasMod.appleVerifyBodySchema ?? authSchemasMod.appleOAuthVerifyBodySchema ?? z.object({
  identity_token: z.string().trim().min(20).max(8000),
  nonce: z.string().trim().min(4).max(256).optional(),
  full_name: z.string().trim().min(1).max(140).optional()
}).strict();

const deleteAccountBodySchema = accountDeletionMod.deleteAccountBodySchema ?? profileRoutesMod.deleteAccountBodySchema ?? z.object({
  confirmation: z.literal("DELETE"),
  reason: z.string().trim().max(500).optional()
}).strict();

// OpenAPI 3.1 dùng JSON Schema 2020-12; io "input" = dạng client gửi (field có default là tùy chọn).
const toSchema = (schema) => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  return rest;
};

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const response = (description, schema, headers) => ({
  description,
  ...(headers ? { headers } : {}),
  content: { "application/json": { schema } }
});
const errorResponse = (description) => response(description, ref("ErrorResponse"));
const jsonBody = (name) => ({ required: true, content: { "application/json": { schema: ref(name) } } });
const envelope = (dataSchema) => ({
  type: "object",
  required: ["success", "data"],
  properties: { success: { const: true }, data: dataSchema }
});
const looseObject = { type: "object", additionalProperties: true };

const idemParam = { $ref: "#/components/parameters/IdempotencyKey" };
const idemResponses = {
  "409": { $ref: "#/components/responses/IdempotencyInProgress" },
  "422": { $ref: "#/components/responses/UnprocessableEntity" },
  "503": { $ref: "#/components/responses/IdempotencyUnavailable" }
};
const authResponses = {
  "401": { $ref: "#/components/responses/Unauthorized" },
  "403": { $ref: "#/components/responses/Forbidden" }
};
const replayedHeader = { $ref: "#/components/headers/IdempotentReplayed" };
const created = (description) => response(description, ref("DataEnvelope"), { "Idempotent-Replayed": replayedHeader });
const badRequest400 = () => errorResponse("Idempotency-Key sai định dạng (IDEMPOTENCY_KEY_INVALID) hoặc body không phải JSON");

const spec = {
  openapi: "3.1.0",
  info: {
    title: "MIO (FoodSave) API cho app mobile",
    version: "1.0.0",
    description: [
      "Tài liệu OpenAPI sinh tự động từ Zod schema của backend (System/api-contract/openapi.json). Không sửa tay: chạy `node System/scripts/gen-openapi.mjs`.",
      "",
      "Quy tắc additive-only trên /api/v1: chỉ được THÊM endpoint, field response hoặc field request tùy chọn. Không đổi tên, đổi kiểu hay xóa field cũ, không siết validate làm request cũ bị từ chối. Thay đổi phá tương thích phải tạo /api/v2.",
      "",
      "Envelope response chuẩn: thành công { success: true, data }, lỗi { success: false, error: { code, message, details? } }. `details` chỉ có ở lỗi validate (422) và ngoài môi trường production."
    ].join("\n")
  },
  servers: [{ url: "/api/v1", description: "Đường dẫn gốc tương đối so với máy chủ API" }],
  tags: [
    { name: "app", description: "Cấu hình công khai cho app mobile" },
    { name: "auth", description: "Đăng nhập và xác thực phiên" },
    { name: "profile", description: "Hồ sơ tài khoản và quyền riêng tư" },
    { name: "volunteer", description: "Phiên làm việc của tình nguyện viên" },
    { name: "push", description: "Đăng ký thiết bị nhận thông báo đẩy" },
    { name: "orders", description: "Đơn hàng và khiếu nại của người mua" },
    { name: "partner", description: "Cửa hàng đối tác" },
    { name: "health", description: "Kiểm tra sống" }
  ],
  paths: {
    "/app/config": {
      get: {
        tags: ["app"],
        operationId: "getAppConfig",
        summary: "Cấu hình app: bắt buộc cập nhật, bảo trì, feature flag",
        description: "Công khai, không đăng nhập. Có X-App-Version và X-Platform thì trả thêm `update.required/recommended` (so với phiên bản tối thiểu của nền tảng). Không có X-App-Version: cache công khai 5 phút; có: no-store. Luôn gửi `Vary: X-App-Version, X-Platform`.",
        security: [],
        parameters: [
          { name: "X-App-Version", in: "header", required: false, description: "Phiên bản app dạng semver, ví dụ 1.4.2. Sai định dạng được coi như không có thông tin.", schema: { type: "string" } },
          { name: "X-Platform", in: "header", required: false, description: "Nền tảng của app.", schema: { type: "string", enum: ["ios", "android"] } }
        ],
        responses: {
          "200": response("Cấu hình hiện hành", envelope(ref("AppConfig")), {
            "Cache-Control": { description: "public, max-age=300 khi không có X-App-Version", schema: { type: "string" } },
            Vary: { description: "X-App-Version, X-Platform", schema: { type: "string" } }
          })
        }
      }
    },
    "/auth/apple/start": {
      post: {
        tags: ["auth"],
        operationId: "startAppleOAuth",
        summary: "Bắt đầu đăng nhập bằng Apple (OAuth URL)",
        description: "Công khai, không cần đăng nhập. Trả URL chuyển hướng Sign in with Apple qua Supabase Auth.",
        security: [],
        requestBody: jsonBody("AppleOAuthStartBody"),
        responses: {
          "200": response("URL bắt đầu luồng OAuth Apple", ref("DataEnvelope")),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      }
    },
    "/auth/apple/verify": {
      post: {
        tags: ["auth"],
        operationId: "verifyAppleIdToken",
        summary: "Xác minh identity token từ Sign in with Apple native",
        description: "Công khai, dành cho iOS/Android native SDK gửi `identity_token` (kèm `nonce` gốc nếu có) để đổi lấy phiên đăng nhập MIO.",
        security: [],
        requestBody: jsonBody("AppleVerifyBody"),
        responses: {
          "200": response("Đăng nhập Apple thành công", ref("DataEnvelope")),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          ...authResponses,
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      }
    },
    "/profile/me/delete-check": {
      get: {
        tags: ["profile"],
        operationId: "checkAccountDeletion",
        summary: "Kiểm tra điều kiện trước khi tự xóa tài khoản",
        description: "Cần đăng nhập (JWT Supabase). Trả danh sách ràng buộc đang chặn xóa (đơn đang xử lý, số dư ví, lệnh rút, quyên góp chưa hoàn tất) trước khi người dùng xác nhận xóa tài khoản.",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": response("Kết quả kiểm tra điều kiện xóa tài khoản", ref("DataEnvelope")),
          ...authResponses
        }
      }
    },
    "/profile/me/delete": {
      post: {
        tags: ["profile"],
        operationId: "deleteMyAccount",
        summary: "Xóa và ẩn danh hóa tài khoản hiện tại (App Store / Google Play compliance)",
        description: "Cần đăng nhập (JWT Supabase). Xóa thông tin định danh cá nhân (PII), thu hồi token thiết bị và khóa phiên đăng nhập nếu không còn giao dịch dở dang. Tài khoản admin không được tự xóa (403); nếu chưa chạy SQL 046 trả 503 để tránh mất dữ liệu.",
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody("DeleteAccountBody"),
        responses: {
          "200": response("Đã xóa tài khoản", ref("DataEnvelope")),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          ...authResponses,
          "409": errorResponse("Tài khoản còn đơn hàng, khiếu nại, lệnh rút hoặc số dư chưa tất toán (RESOURCE_CONFLICT)"),
          "422": { $ref: "#/components/responses/UnprocessableEntity" },
          "503": errorResponse("Chưa áp dụng SQL 046 nên tạm khóa xóa tài khoản để bảo toàn dữ liệu")
        }
      }
    },
    "/volunteer/refresh": {
      post: {
        tags: ["volunteer"],
        operationId: "refreshVolunteerSession",
        summary: "Làm mới phiên tình nguyện viên (xoay vòng refresh token 30 ngày)",
        description: "Công khai (xác thực bằng `refresh_token` trong body). Thu hồi phiên refresh cũ và cấp cặp `token` (12 giờ) + `refresh_token` (30 ngày) mới để duy trì chia sẻ vị trí nền trên mobile.",
        security: [],
        requestBody: jsonBody("VolunteerRefreshBody"),
        responses: {
          "200": response("Phiên tình nguyện viên mới", envelope(ref("VolunteerRefreshResult"))),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          ...authResponses,
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      }
    },
    "/volunteer/logout": {
      post: {
        tags: ["volunteer"],
        operationId: "logoutVolunteerSession",
        summary: "Đăng xuất và thu hồi refresh token của tình nguyện viên",
        description: "Công khai, idempotent: thu hồi `refresh_token` trong bảng phiên nếu còn hiệu lực, luôn trả `{ logged_out: true }`.",
        security: [],
        requestBody: jsonBody("VolunteerLogoutBody"),
        responses: {
          "200": response("Đã đăng xuất", envelope({ type: "object", required: ["logged_out"], properties: { logged_out: { const: true } } })),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      }
    },
    "/push/devices": {
      post: {
        tags: ["push"],
        operationId: "registerPushDevice",
        summary: "Đăng ký token push native (iOS/Android)",
        description: "Cần đăng nhập: JWT người mua (customer), đối tác cửa hàng (partner), tổ chức từ thiện (charity) hoặc token tình nguyện viên đã xác minh OTP (volunteer). Android chỉ dùng provider fcm; gửi push thực qua FCM HTTP v1 (iOS qua FCM bridge dùng provider fcm).",
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody("MobileDeviceBody"),
        responses: {
          "200": response("Đã đăng ký", envelope({ type: "object", required: ["registered"], properties: { registered: { const: true } } })),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          ...authResponses,
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      },
      delete: {
        tags: ["push"],
        operationId: "unregisterPushDevice",
        summary: "Hủy đăng ký token push native",
        description: "Cần đăng nhập như POST /push/devices. Token được gửi trong body JSON.",
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody("MobileDeviceDeleteBody"),
        responses: {
          "200": response("Đã hủy đăng ký", envelope({ type: "object", required: ["unregistered"], properties: { unregistered: { const: true } } })),
          "400": errorResponse("Body không phải JSON hợp lệ"),
          ...authResponses,
          "422": { $ref: "#/components/responses/UnprocessableEntity" }
        }
      }
    },
    "/orders": {
      post: {
        tags: ["orders"],
        operationId: "createOrder",
        summary: "Tạo đơn hàng",
        description: "Cần đăng nhập, vai trò customer hoặc admin. Gửi Idempotency-Key để thử lại an toàn: trùng key và cùng body thì phát lại response cũ (kèm Idempotent-Replayed: true), key hết hạn sau 24 giờ.",
        security: [{ bearerAuth: [] }],
        parameters: [idemParam],
        requestBody: jsonBody("CreateOrderBody"),
        responses: {
          "201": created("Đã tạo đơn (hoặc phát lại kết quả cũ)"),
          "400": badRequest400(),
          ...authResponses,
          ...idemResponses
        }
      }
    },
    "/orders/payments/momo": {
      post: {
        tags: ["orders"],
        operationId: "createMomoPayment",
        summary: "Tạo đơn hàng và khởi tạo phiên thanh toán MoMo",
        description: "Cần đăng nhập, vai trò customer hoặc admin. Hỗ trợ Idempotency-Key chống tạo đơn trùng khi mạng chập chờn; nếu cổng MoMo báo lỗi sẽ tự hủy đơn và hoàn tồn kho nguyên tử.",
        security: [{ bearerAuth: [] }],
        parameters: [idemParam],
        requestBody: jsonBody("CreateMomoPaymentBody"),
        responses: {
          "201": created("Đã tạo đơn và khởi tạo phiên MoMo (hoặc phát lại kết quả cũ)"),
          "400": badRequest400(),
          ...authResponses,
          ...idemResponses
        }
      }
    },
    "/orders/complaints": {
      post: {
        tags: ["orders"],
        operationId: "createComplaint",
        summary: "Gửi khiếu nại đơn hàng",
        description: "Cần đăng nhập, vai trò customer hoặc admin. Hỗ trợ Idempotency-Key như POST /orders.",
        security: [{ bearerAuth: [] }],
        parameters: [idemParam],
        requestBody: jsonBody("CreateComplaintBody"),
        responses: {
          "201": created("Đã tạo khiếu nại (hoặc phát lại kết quả cũ)"),
          "400": badRequest400(),
          ...authResponses,
          ...idemResponses
        }
      }
    },
    "/partner/withdrawals": {
      post: {
        tags: ["partner"],
        operationId: "createPartnerWithdrawal",
        summary: "Cửa hàng tạo lệnh rút tiền",
        description: "Cần đăng nhập, vai trò partner. Chỉ gửi số tiền: tài khoản nhận là tài khoản đã được admin xác minh. Hỗ trợ Idempotency-Key như POST /orders.",
        security: [{ bearerAuth: [] }],
        parameters: [idemParam],
        requestBody: jsonBody("CreateWithdrawalBody"),
        responses: {
          "201": created("Đã tạo lệnh rút (hoặc phát lại kết quả cũ)"),
          "400": badRequest400(),
          ...authResponses,
          ...idemResponses
        }
      }
    },
    "/health": {
      get: {
        tags: ["health"],
        operationId: "getHealth",
        summary: "Kiểm tra dịch vụ còn sống",
        description: "Công khai, không đăng nhập.",
        security: [],
        responses: {
          "200": response("Dịch vụ đang chạy", envelope({
            type: "object",
            required: ["service", "environment", "uptime_seconds", "checked_at"],
            properties: {
              service: { type: "string" },
              environment: { type: "string" },
              uptime_seconds: { type: "integer" },
              checked_at: { type: "string", format: "date-time" }
            }
          }))
        }
      }
    }
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Authorization: Bearer <access_token> của phiên đăng nhập (Supabase JWT). /push/devices còn nhận token tình nguyện viên đã xác minh OTP."
      }
    },
    parameters: {
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        required: false,
        description: "Khóa chống gửi trùng do client sinh (nên dùng UUID). 8 đến 255 ký tự thuộc [A-Za-z0-9_\\-:.]. Trùng key + cùng body: phát lại response cũ. Trùng key + khác body: 422 IDEMPOTENCY_KEY_REUSED. Đang xử lý: 409 IDEMPOTENCY_IN_PROGRESS; treo quá 5 phút: 409 IDEMPOTENCY_STALE.",
        schema: { type: "string", minLength: 8, maxLength: 255, pattern: "^[A-Za-z0-9_\\-:.]{8,255}$" }
      }
    },
    headers: {
      IdempotentReplayed: {
        description: "Có và bằng true khi response là bản phát lại từ Idempotency-Key trước đó.",
        schema: { type: "string", enum: ["true"] }
      }
    },
    responses: {
      Unauthorized: errorResponse("Thiếu hoặc sai token đăng nhập"),
      Forbidden: errorResponse("Vai trò không được phép gọi endpoint này"),
      UnprocessableEntity: errorResponse("Validate thất bại (VALIDATION_ERROR, details là danh sách { path, message }) hoặc Idempotency-Key đã dùng cho body khác (IDEMPOTENCY_KEY_REUSED)"),
      IdempotencyInProgress: errorResponse("Request cùng Idempotency-Key đang được xử lý hoặc đã chạy nhưng chưa lưu được kết quả (IDEMPOTENCY_IN_PROGRESS); hoặc bị treo quá 5 phút (IDEMPOTENCY_STALE): kiểm tra danh sách đơn/lệnh rút trước, chưa có thì gửi lại bằng key mới"),
      IdempotencyUnavailable: errorResponse("Không đọc được trạng thái Idempotency-Key đã lưu (SUPABASE_ERROR), thử lại sau")
    },
    schemas: {
      DataEnvelope: envelope(looseObject),
      ErrorResponse: {
        type: "object",
        required: ["success", "error"],
        properties: {
          success: { const: false },
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", description: "Mã lỗi ổn định, ví dụ VALIDATION_ERROR." },
              message: { type: "string" },
              details: { description: "Chỉ có ở lỗi validate và ngoài production." }
            }
          }
        }
      },
      AppConfig: {
        type: "object",
        required: ["min_version_ios", "min_version_android", "latest_version", "maintenance_mode", "feature_flags", "enabled_payment_methods", "update"],
        properties: {
          min_version_ios: { type: "string" },
          min_version_android: { type: "string" },
          latest_version: { type: "string" },
          maintenance_mode: { type: "boolean" },
          feature_flags: { type: "object", additionalProperties: { type: "boolean" } },
          enabled_payment_methods: {
            type: "array",
            items: { type: "string", enum: ["momo", "simulated"] },
            description: "Danh sách phương thức thanh toán đang bật thực tế trên backend (ẩn cổng chưa triển khai)."
          },
          update: {
            type: "object",
            required: ["required", "recommended"],
            properties: { required: { type: "boolean" }, recommended: { type: "boolean" } }
          }
        }
      },
      VolunteerRefreshResult: {
        type: "object",
        required: ["token", "refresh_token", "expires_in", "refresh_expires_in"],
        properties: {
          token: { type: "string", description: "Access token HMAC 12 giờ cho tình nguyện viên" },
          refresh_token: { type: "string", description: "Refresh token HMAC 30 ngày (xoay vòng mỗi lần dùng)" },
          expires_in: { type: "integer", const: 43200 },
          refresh_expires_in: { type: "integer", const: 2592000 }
        }
      },
      AppleOAuthStartBody: toSchema(appleOAuthStartBodySchema),
      AppleVerifyBody: toSchema(appleVerifyBodySchema),
      DeleteAccountBody: toSchema(deleteAccountBodySchema),
      VolunteerRefreshBody: toSchema(volunteerRefreshBodySchema),
      VolunteerLogoutBody: toSchema(volunteerLogoutBodySchema),
      MobileDeviceBody: toSchema(mobileDeviceBodySchema),
      MobileDeviceDeleteBody: toSchema(mobileDeviceDeleteSchema),
      CreateOrderBody: toSchema(createOrderBodySchema),
      CreateMomoPaymentBody: toSchema(createMomoPaymentBodySchema),
      CreateComplaintBody: toSchema(createComplaintBodySchema),
      CreateWithdrawalBody: toSchema(createWithdrawalBodySchema)
    }
  }
};

const output = `${JSON.stringify(spec, null, 2)}\n`;
const rel = path.relative(ROOT_DIR, SPEC_PATH).replaceAll("\\", "/");

if (CHECK) {
  const current = existsSync(SPEC_PATH) ? readFileSync(SPEC_PATH, "utf8").replace(/\r\n/g, "\n") : null;
  if (current !== output) {
    console.error(`${rel} không đồng bộ với Zod schema. Chạy \`npx tsc && node System/scripts/gen-openapi.mjs\` rồi commit file kết quả.`);
    process.exit(1);
  }
  console.log(`${rel} đồng bộ với Zod schema.`);
} else {
  mkdirSync(path.dirname(SPEC_PATH), { recursive: true });
  writeFileSync(SPEC_PATH, output);
  console.log(`Đã ghi ${rel}`);
}
// Route file kéo theo module có thể giữ handle (rate limiter, kết nối): thoát chủ động.
process.exit(0);
