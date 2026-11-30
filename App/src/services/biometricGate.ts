/**
 * Cổng xác thực sinh trắc học (Face ID / Touch ID / Vân tay / Mã khóa máy) bảo vệ các thao tác nhạy cảm của Đối tác
 * (vd: yêu cầu rút tiền về ngân hàng).
 * - Không import cứng module native ở top-level để chạy sạch 100% trong môi trường kiểm thử Node.
 * - Luôn đóng an toàn (fail-closed): bất kỳ lỗi phần cứng, hủy bỏ hoặc ngoại lệ nào đều trả `{ authenticated: false }`.
 */

export interface BiometricAuthenticateOptions {
  promptMessage: string;
  cancelLabel?: string;
  fallbackLabel?: string;
  disableDeviceFallback?: boolean;
}

export interface BiometricAuthenticateResult {
  success: boolean;
  error?: string;
  warning?: string;
}

export interface BiometricDriver {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  authenticateAsync(options: BiometricAuthenticateOptions): Promise<BiometricAuthenticateResult>;
}

export interface RequireBiometricAuthOptions {
  promptMessage?: string;
  fallbackLabel?: string;
  cancelLabel?: string;
  allowDevicePasscode?: boolean;
  driver?: BiometricDriver | null;
}

export type BiometricGateResult =
  | { authenticated: true }
  | {
      authenticated: false;
      reason: string;
      message: string;
    };

let customBiometricDriver: BiometricDriver | null | undefined;
let cachedNativeDriver: BiometricDriver | null | undefined;

function loadNativeBiometricDriver(): BiometricDriver | null {
  if (cachedNativeDriver !== undefined) return cachedNativeDriver;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-local-authentication") as Partial<BiometricDriver> | null;
    if (
      mod &&
      typeof mod.hasHardwareAsync === "function" &&
      typeof mod.isEnrolledAsync === "function" &&
      typeof mod.authenticateAsync === "function"
    ) {
      cachedNativeDriver = {
        hasHardwareAsync: () => mod.hasHardwareAsync!(),
        isEnrolledAsync: () => mod.isEnrolledAsync!(),
        authenticateAsync: (opts) => mod.authenticateAsync!(opts)
      };
      return cachedNativeDriver;
    }
  } catch {
    // Chạy trên Node test không có runtime Expo native
  }
  cachedNativeDriver = null;
  return null;
}

export function setBiometricDriverOverride(driver: BiometricDriver | null | undefined): void {
  customBiometricDriver = driver;
}

function mapFailureMessage(reason: string): string {
  switch (reason) {
    case "unavailable":
      return "Thiết bị chưa hỗ trợ hoặc chưa thiết lập sinh trắc học / khóa màn hình.";
    case "user_cancel":
    case "system_cancel":
    case "app_cancel":
    case "cancelled":
      return "Đã hủy xác thực bảo mật.";
    case "lockout":
      return "Xác thực sinh trắc học tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau.";
    case "not_enrolled":
      return "Thiết bị chưa đăng ký vân tay hoặc khuôn mặt.";
    default:
      return "Xác thực bảo mật không thành công. Vui lòng thử lại.";
  }
}

export async function requireBiometricAuth(
  options: RequireBiometricAuthOptions = {}
): Promise<BiometricGateResult> {
  const promptMessage =
    options.promptMessage?.trim() || "Xác thực để tiếp tục thao tác bảo mật";

  const driver: BiometricDriver | null =
    options.driver !== undefined
      ? options.driver
      : customBiometricDriver !== undefined
        ? customBiometricDriver
        : loadNativeBiometricDriver();

  if (!driver) {
    return {
      authenticated: false,
      reason: "unavailable",
      message: mapFailureMessage("unavailable")
    };
  }

  try {
    const hasHardware = await driver.hasHardwareAsync();
    if (!hasHardware) {
      return {
        authenticated: false,
        reason: "unavailable",
        message: mapFailureMessage("unavailable")
      };
    }

    const isEnrolled = await driver.isEnrolledAsync();
    if (!isEnrolled && !options.allowDevicePasscode) {
      return {
        authenticated: false,
        reason: "unavailable",
        message: mapFailureMessage("unavailable")
      };
    }

    const authOptions: BiometricAuthenticateOptions = {
      promptMessage,
      cancelLabel: options.cancelLabel?.trim() || "Hủy",
      disableDeviceFallback: false,
      ...(options.fallbackLabel?.trim() ? { fallbackLabel: options.fallbackLabel.trim() } : {})
    };

    const res = await driver.authenticateAsync(authOptions);
    if (res && res.success === true) {
      return { authenticated: true };
    }

    const reason =
      typeof res?.error === "string" && res.error.trim().length > 0
        ? res.error.trim()
        : "cancelled";

    return {
      authenticated: false,
      reason,
      message: mapFailureMessage(reason)
    };
  } catch {
    return {
      authenticated: false,
      reason: "unavailable",
      message: mapFailureMessage("unavailable")
    };
  }
}
