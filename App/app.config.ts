import type { ExpoConfig } from "expo/config";

export type AppVariant = "buyer" | "partner";

const APP_VARIANT: AppVariant = process.env.APP_VARIANT === "partner" ? "partner" : "buyer";
const IS_PARTNER = APP_VARIANT === "partner";
const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "https://makeitorganized.netlify.app/api/v1";
const MAP_PROVIDER = process.env.EXPO_PUBLIC_MAP_PROVIDER ?? "openfreemap";

const BUNDLE_ID = IS_PARTNER ? "vn.mio.partner" : "vn.mio.foodsave";
const APP_SCHEME = IS_PARTNER ? "miopartner" : "mio";

const config: ExpoConfig = {
  name: IS_PARTNER ? "MIO Partner" : "MIO — FoodSave Việt Nam",
  slug: IS_PARTNER ? "mio-partner" : "mio-foodsave",
  version: "1.0.0",
  orientation: "portrait",
  scheme: APP_SCHEME,
  userInterfaceStyle: "light",
  newArchEnabled: true,
  ios: {
    supportsTablet: IS_PARTNER,
    bundleIdentifier: BUNDLE_ID,
    usesAppleSignIn: !IS_PARTNER,
    associatedDomains: [
      "applinks:makeitorganized.netlify.app",
      "applinks:mio.vn"
    ],
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        "MIO dùng vị trí của bạn để tìm cửa hàng thực phẩm giảm giá gần bạn và ước tính thời gian tới lấy đơn hàng.",
      ...(IS_PARTNER
        ? {
            NSLocationAlwaysAndWhenInUseUsageDescription:
              "Chế độ Tình nguyện viên MIO cần vị trí chạy nền trong lúc bạn đang vận chuyển lô thực phẩm quyên góp để điều phối tuyến đường và tự tắt ngay khi hoàn tất.",
            NSFaceIDUsageDescription:
              "MIO Partner dùng Face ID / Touch ID để bảo vệ thao tác xem số dư ví và rút tiền cửa hàng.",
            UIBackgroundModes: ["location", "remote-notification"]
          }
        : {
            UIBackgroundModes: ["remote-notification"]
          }),
      NSCameraUsageDescription:
        "MIO cần quyền camera để quét mã QR nhận/giao hàng, quét mã vạch sản phẩm và chụp ảnh minh chứng khiếu nại hoặc bàn giao.",
      NSPhotoLibraryUsageDescription:
        "MIO cần truy cập thư viện ảnh khi bạn chọn ảnh gửi khiếu nại đơn hàng hoặc đăng ảnh sản phẩm."
    }
  },
  android: {
    package: BUNDLE_ID,
    permissions: IS_PARTNER
      ? [
          "ACCESS_COARSE_LOCATION",
          "ACCESS_FINE_LOCATION",
          "ACCESS_BACKGROUND_LOCATION",
          "FOREGROUND_SERVICE",
          "FOREGROUND_SERVICE_LOCATION",
          "CAMERA",
          "POST_NOTIFICATIONS",
          "USE_BIOMETRIC",
          "USE_FINGERPRINT"
        ]
      : [
          "ACCESS_COARSE_LOCATION",
          "ACCESS_FINE_LOCATION",
          "CAMERA",
          "POST_NOTIFICATIONS"
        ],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: IS_PARTNER
          ? [
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/partner" },
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/tinh-nguyen" },
              { scheme: "https", host: "mio.vn", pathPrefix: "/partner" },
              { scheme: "https", host: "mio.vn", pathPrefix: "/tinh-nguyen" }
            ]
          : [
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/orders" },
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/deals" },
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/stores" },
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/app" },
              { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/payment" },
              { scheme: "https", host: "mio.vn", pathPrefix: "/orders" },
              { scheme: "https", host: "mio.vn", pathPrefix: "/deals" },
              { scheme: "https", host: "mio.vn", pathPrefix: "/stores" }
            ],
        category: ["BROWSABLE", "DEFAULT"]
      }
    ]
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ...(IS_PARTNER ? [] : ["expo-apple-authentication" as const]),
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission:
          "Chế độ Tình nguyện viên MIO dùng vị trí nền khi bạn đang thực hiện nhiệm vụ nhận/giao thực phẩm quyên góp và tự dừng ngay khi hoàn tất.",
        isIosBackgroundLocationEnabled: IS_PARTNER,
        isAndroidBackgroundLocationEnabled: IS_PARTNER
      }
    ],
    [
      "expo-camera",
      {
        cameraPermission: "MIO cần camera để quét mã QR đơn hàng và chụp ảnh minh chứng."
      }
    ],
    [
      "expo-notifications",
      {
        color: "#1B7F4B"
      }
    ]
  ],
  extra: {
    appVariant: APP_VARIANT,
    apiBaseUrl: API_BASE_URL,
    mapProvider: MAP_PROVIDER,
    privacyPolicyUrl: "https://makeitorganized.netlify.app/chinh-sach.html",
    termsUrl: "https://makeitorganized.netlify.app/dieu-khoan.html",
    eas: {
      projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "REPLACE_WITH_EAS_PROJECT_ID"
    }
  }
};

export default config;
