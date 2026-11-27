import type { ExpoConfig } from "expo/config";

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "https://makeitorganized.netlify.app/api/v1";
const MAP_PROVIDER = process.env.EXPO_PUBLIC_MAP_PROVIDER ?? "goong";

const config: ExpoConfig = {
  name: "MIO — FoodSave Việt Nam",
  slug: "mio-foodsave",
  version: "1.0.0",
  orientation: "portrait",
  scheme: "mio",
  userInterfaceStyle: "light",
  newArchEnabled: true,
  ios: {
    supportsTablet: false,
    bundleIdentifier: "vn.mio.foodsave",
    usesAppleSignIn: true,
    associatedDomains: [
      "applinks:makeitorganized.netlify.app",
      "applinks:mio.vn"
    ],
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        "MIO dùng vị trí của bạn để tìm cửa hàng thực phẩm giảm giá gần bạn và ước tính thời gian tới lấy đơn hàng.",
      NSLocationAlwaysAndWhenInUseUsageDescription:
        "Chế độ Tình nguyện viên MIO cần vị trí chạy nền trong lúc bạn đang vận chuyển lô thực phẩm quyên góp để điều phối tuyến đường và tự tắt ngay khi hoàn tất.",
      NSCameraUsageDescription:
        "MIO cần quyền camera để quét mã QR nhận/giao hàng, quét mã vạch sản phẩm và chụp ảnh minh chứng khiếu nại hoặc bàn giao.",
      NSPhotoLibraryUsageDescription:
        "MIO cần truy cập thư viện ảnh khi bạn chọn ảnh gửi khiếu nại đơn hàng hoặc đăng ảnh sản phẩm.",
      NSFaceIDUsageDescription:
        "MIO Partner dùng Face ID / Touch ID để bảo vệ thao tác xem số dư ví và rút tiền cửa hàng.",
      UIBackgroundModes: ["location", "remote-notification"]
    }
  },
  android: {
    package: "vn.mio.foodsave",
    permissions: [
      "ACCESS_COARSE_LOCATION",
      "ACCESS_FINE_LOCATION",
      "ACCESS_BACKGROUND_LOCATION",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_LOCATION",
      "CAMERA",
      "POST_NOTIFICATIONS",
      "USE_BIOMETRIC",
      "USE_FINGERPRINT"
    ],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/orders" },
          { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/deals" },
          { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/app" },
          { scheme: "https", host: "makeitorganized.netlify.app", pathPrefix: "/payment" },
          { scheme: "https", host: "mio.vn", pathPrefix: "/orders" },
          { scheme: "https", host: "mio.vn", pathPrefix: "/deals" }
        ],
        category: ["BROWSABLE", "DEFAULT"]
      }
    ]
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-apple-authentication",
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission:
          "Chế độ Tình nguyện viên MIO dùng vị trí nền khi bạn đang thực hiện nhiệm vụ nhận/giao thực phẩm quyên góp và tự dừng ngay khi hoàn tất.",
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true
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
