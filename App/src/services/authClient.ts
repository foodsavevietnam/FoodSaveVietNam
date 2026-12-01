import type {
  AuthSessionTokens,
  AuthUserProfile,
  DeleteAccountResultData,
  DeletionCheckData,
  UserRole
} from "../types/api";
import { MobileApiError, apiRequest } from "./apiClient";
import { STORAGE_KEYS, secureStorage } from "./secureStorage";

export const DEFAULT_OAUTH_REDIRECT_URI = "mio://auth/callback";

export interface RegisterCustomerInput {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  terms_accepted: true;
  marketing_opt_in?: boolean;
  date_of_birth?: string;
  gender?: string;
  referral_code?: string;
}

export interface PhoneOtpSentData {
  phone: string;
  channel: "sms";
  expires_in_seconds: number;
  otp_sent: true;
}

export interface GoogleOAuthStartData {
  provider: "google";
  auth_url: string;
  redirect_to: string;
}

export interface AppleNativeSignInInput {
  identity_token: string;
  nonce?: string;
  full_name?: string;
}

export interface AppleSignInResult extends AuthSessionTokens {
  is_private_relay: boolean;
}

export interface StoredSessionData {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUserProfile | null;
}

interface RawAuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number | null;
  session?: {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number | null;
    token_type?: string;
  };
  profile?: Partial<AuthUserProfile>;
  user?: Partial<AuthUserProfile> & { id?: string; email?: string | null; phone?: string | null };
  is_private_relay?: boolean;
}

function isPrivateRelayEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith("@privaterelay.appleid.com");
}

function normalizeUserProfile(raw: RawAuthResponse): AuthUserProfile {
  const source = raw.profile ?? raw.user;
  const fallbackUser = raw.user;
  const id = source?.id ?? fallbackUser?.id ?? "";
  const rawEmail = source?.email ?? fallbackUser?.email ?? null;
  const email = typeof rawEmail === "string" && rawEmail.trim().length > 0 ? rawEmail.trim() : null;
  const rawPhone = source?.phone ?? fallbackUser?.phone ?? null;
  const phone = typeof rawPhone === "string" && rawPhone.trim().length > 0 ? rawPhone.trim() : null;
  const role: UserRole =
    source?.role === "customer" ||
    source?.role === "partner" ||
    source?.role === "charity" ||
    source?.role === "admin"
      ? source.role
      : "customer";
  const status: AuthUserProfile["status"] =
    source?.status === "pending" || source?.status === "active" || source?.status === "suspended"
      ? source.status
      : "active";

  return {
    id,
    email,
    full_name: source?.full_name ?? null,
    phone,
    avatar_url: source?.avatar_url ?? null,
    role,
    status
  };
}

function normalizeAuthSession(raw: RawAuthResponse): AuthSessionTokens {
  const accessToken = raw.session?.access_token ?? raw.access_token ?? "";
  const refreshToken = raw.session?.refresh_token ?? raw.refresh_token ?? "";
  const expiresAt = raw.session?.expires_at ?? raw.expires_at ?? null;

  if (!accessToken || !refreshToken) {
    throw new MobileApiError("Máy chủ không trả về thông tin phiên đăng nhập hợp lệ.", 500, "INVALID_AUTH_SESSION");
  }

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    user: normalizeUserProfile(raw)
  };
}

export async function persistSession(session: AuthSessionTokens): Promise<void> {
  await Promise.all([
    secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, session.access_token),
    secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, session.refresh_token),
    secureStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(session.user))
  ]);
}

const DEVICE_SCOPED_SESSION_KEYS = [
  "mio_push_device_token_v1",
  "mio_partner_push_device_token_v1",
  "mio_partner_withdraw_idem_v1"
] as const;

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    secureStorage.deleteItem(STORAGE_KEYS.ACCESS_TOKEN),
    secureStorage.deleteItem(STORAGE_KEYS.REFRESH_TOKEN),
    secureStorage.deleteItem(STORAGE_KEYS.USER_PROFILE),
    ...DEVICE_SCOPED_SESSION_KEYS.map((k) => secureStorage.deleteItem(k))
  ]);
}

export async function getStoredSession(): Promise<StoredSessionData> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN),
    secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN),
    secureStorage.getItem(STORAGE_KEYS.USER_PROFILE)
  ]);

  let user: AuthUserProfile | null = null;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as AuthUserProfile;
    } catch {
      user = null;
    }
  }

  return { accessToken, refreshToken, user };
}

/**
 * Đăng nhập bằng email hoặc số điện thoại + mật khẩu (`POST /auth/login`).
 */
export async function loginWithEmail(
  email: string,
  password: string,
  expectedRole?: UserRole
): Promise<AuthSessionTokens> {
  const body: Record<string, unknown> = {
    identifier: email.trim(),
    password
  };
  if (expectedRole) {
    body.expected_role = expectedRole;
  }

  const raw = await apiRequest<RawAuthResponse>("/auth/login", {
    method: "POST",
    body,
    auth: false
  });
  const session = normalizeAuthSession(raw);
  await persistSession(session);
  return session;
}

/**
 * Đăng ký tài khoản người mua MIO (`POST /auth/register/customer`).
 */
export async function registerCustomer(input: RegisterCustomerInput): Promise<AuthSessionTokens> {
  const body: Record<string, unknown> = {
    full_name: input.full_name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    password: input.password,
    terms_accepted: true
  };
  if (typeof input.marketing_opt_in === "boolean") body.marketing_opt_in = input.marketing_opt_in;
  if (input.date_of_birth?.trim()) body.date_of_birth = input.date_of_birth.trim();
  if (input.gender?.trim()) body.gender = input.gender.trim();
  if (input.referral_code?.trim()) body.referral_code = input.referral_code.trim();

  const raw = await apiRequest<RawAuthResponse>("/auth/register/customer", {
    method: "POST",
    body,
    auth: false
  });
  const session = normalizeAuthSession(raw);
  await persistSession(session);
  return session;
}

/**
 * Yêu cầu mã OTP SMS tới số điện thoại đã đăng ký (`POST /auth/phone/otp`).
 */
export async function requestPhoneOtp(phone: string, expectedRole?: UserRole): Promise<PhoneOtpSentData> {
  const body: Record<string, unknown> = {
    phone: phone.trim()
  };
  if (expectedRole) body.expected_role = expectedRole;

  return apiRequest<PhoneOtpSentData>("/auth/phone/otp", {
    method: "POST",
    body,
    auth: false
  });
}

/**
 * Xác thực mã OTP SMS (`POST /auth/phone/verify`).
 */
export async function verifyPhoneOtp(
  phone: string,
  token: string,
  expectedRole?: UserRole
): Promise<AuthSessionTokens> {
  const body: Record<string, unknown> = {
    phone: phone.trim(),
    otp: token.trim()
  };
  if (expectedRole) body.expected_role = expectedRole;

  const raw = await apiRequest<RawAuthResponse>("/auth/phone/verify", {
    method: "POST",
    body,
    auth: false
  });
  const session = normalizeAuthSession(raw);
  await persistSession(session);
  return session;
}

/**
 * Khởi tạo luồng đăng nhập Google OAuth (`POST /auth/google/start`).
 */
export async function startGoogleOAuth(redirectTo = DEFAULT_OAUTH_REDIRECT_URI): Promise<GoogleOAuthStartData> {
  return apiRequest<GoogleOAuthStartData>("/auth/google/start", {
    method: "POST",
    body: { redirect_to: redirectTo },
    auth: false
  });
}

/**
 * Trích xuất access_token và refresh_token từ deep link OAuth callback (`mio://auth/callback#...` hoặc `?`).
 */
export function parseOAuthCallbackUrl(
  callbackUrl: string
): { access_token: string; refresh_token: string; expires_at?: number | null } | null {
  try {
    const hashIndex = callbackUrl.indexOf("#");
    const queryIndex = callbackUrl.indexOf("?");
    const params = new URLSearchParams();

    if (queryIndex !== -1) {
      const end = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : callbackUrl.length;
      const queryPart = callbackUrl.slice(queryIndex + 1, end);
      for (const [k, v] of new URLSearchParams(queryPart).entries()) {
        params.set(k, v);
      }
    }
    if (hashIndex !== -1) {
      const hashPart = callbackUrl.slice(hashIndex + 1);
      for (const [k, v] of new URLSearchParams(hashPart).entries()) {
        params.set(k, v);
      }
    }

    const accessToken = params.get("access_token")?.trim();
    const refreshToken = params.get("refresh_token")?.trim();
    if (!accessToken || !refreshToken) return null;

    const rawExpires = params.get("expires_at");
    const parsedExpires = rawExpires ? Number(rawExpires) : null;
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: parsedExpires !== null && Number.isFinite(parsedExpires) ? parsedExpires : null
    };
  } catch {
    return null;
  }
}

/**
 * Hoàn tất phiên OAuth sau khi nhận token từ deep link callback.
 */
export async function completeOAuthCallbackSession(tokens: {
  access_token: string;
  refresh_token: string;
  expires_at?: number | null;
}): Promise<AuthUserProfile> {
  await Promise.all([
    secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.access_token),
    secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refresh_token)
  ]);

  try {
    return await fetchMyProfile();
  } catch (error) {
    await clearStoredSession();
    throw error;
  }
}

/**
 * Đăng nhập bằng Apple Native (`POST /auth/apple/verify`, tuân thủ Apple Guideline 4.8).
 * Hỗ trợ đầy đủ Private Relay email (`@privaterelay.appleid.com`) và SHA-256 nonce.
 */
export async function signInWithAppleNative(input: AppleNativeSignInInput): Promise<AppleSignInResult> {
  const body: Record<string, unknown> = {
    identity_token: input.identity_token.trim()
  };
  if (input.nonce?.trim()) {
    body.nonce = input.nonce.trim();
  }
  if (input.full_name?.trim()) {
    body.full_name = input.full_name.trim();
  }

  const raw = await apiRequest<RawAuthResponse>("/auth/apple/verify", {
    method: "POST",
    body,
    auth: false
  });

  const session = normalizeAuthSession(raw);
  const isPrivateRelay =
    typeof raw.is_private_relay === "boolean"
      ? raw.is_private_relay
      : isPrivateRelayEmail(session.user.email);

  await persistSession(session);
  return {
    ...session,
    is_private_relay: isPrivateRelay
  };
}

/**
 * Lấy hồ sơ người dùng hiện tại (`GET /profile/me`) và đồng bộ bản sao vào `secureStorage`.
 */
export async function fetchMyProfile(): Promise<AuthUserProfile> {
  const profile = await apiRequest<AuthUserProfile>("/profile/me", {
    method: "GET",
    auth: true
  });
  await secureStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(profile));
  return profile;
}

/**
 * Đăng xuất: gọi `POST /auth/logout` (best-effort) và LUÔN xóa sạch toàn bộ token & hồ sơ trong `secureStorage`.
 */
export async function logout(): Promise<void> {
  try {
    const token = await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    if (token) {
      // Hủy đăng ký token push của tài khoản hiện tại (người mua & đối tác) trước khi đăng xuất
      // để tránh rò rỉ thông báo đơn mới cho tài khoản kế tiếp trên thiết bị dùng chung tại quầy.
      const pushTokens = await Promise.all([
        secureStorage.getItem("mio_push_device_token_v1"),
        secureStorage.getItem("mio_partner_push_device_token_v1")
      ]);
      const uniqueTokens = [...new Set(pushTokens.filter((t): t is string => Boolean(t && t.length >= 16)))];
      await Promise.all(
        uniqueTokens.map((deviceToken) =>
          apiRequest<{ unregistered?: boolean }>("/push/devices", {
            method: "DELETE",
            auth: true,
            skipAutoRefresh: true,
            body: { token: deviceToken }
          }).catch(() => undefined)
        )
      );

      await apiRequest<{ revoked?: boolean }>("/auth/logout", {
        method: "POST",
        auth: true,
        skipAutoRefresh: true
      });
    }
  } catch {
    // Best-effort: vẫn xóa sạch token cục bộ dù ngoại tuyến hoặc phiên đã hết hạn
  } finally {
    await clearStoredSession();
  }
}

/**
 * Kiểm tra điều kiện xóa tài khoản (`GET /profile/me/delete-check`).
 */
export async function checkAccountDeletion(): Promise<DeletionCheckData> {
  return apiRequest<DeletionCheckData>("/profile/me/delete-check", {
    method: "GET",
    auth: true
  });
}

/**
 * Thực hiện xóa tài khoản vĩnh viễn (`POST /profile/me/delete`) và xóa sạch token sau khi thành công.
 */
export async function deleteMyAccount(reason?: string): Promise<DeleteAccountResultData> {
  const body: Record<string, unknown> = {
    confirmation: "DELETE"
  };
  if (reason && reason.trim().length > 0) {
    body.reason = reason.trim();
  }

  const result = await apiRequest<DeleteAccountResultData>("/profile/me/delete", {
    method: "POST",
    body,
    auth: true
  });

  await clearStoredSession();
  return result;
}
