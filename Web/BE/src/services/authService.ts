import type { Session, User } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import { env } from "../config/env";
import { supabaseAdmin, supabaseAuth } from "../config/supabase";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import type {
  AppleOAuthStartBody,
  AppleVerifyBody,
  FacebookOAuthCallbackBody,
  FacebookOAuthStartBody,
  GoogleOAuthStartBody,
  GoogleOtpRequestBody,
  GoogleOtpVerifyBody,
  LoginBody,
  PasswordResetBody,
  PhoneOtpRequestBody,
  PhoneOtpVerifyBody,
  RegisterCharityBody,
  RegisterCustomerBody,
  RegisterPartnerBody
} from "../schemas/authSchemas";
import type { Profile, UserRole } from "../types/domain";
import { AppError } from "../utils/appError";
import { logger } from "../utils/logger";
import { handleSupabaseError } from "./supabaseService";
import { payoutAccountService } from "./payoutAccountService";
import { maskAccountNumber, normalizeAccountNumber } from "../utils/payoutCrypto";
import { normalizePhone, normalizePhoneForSms, vnPhoneLookupVariants } from "../utils/phone";

type AuthAuditEvent =
  | "REGISTER_SUCCESS"
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "LOGOUT"
  | "TOKEN_REFRESH"
  | "PASSWORD_RESET_REQUESTED"
  | "GOOGLE_OAUTH_STARTED"
  | "GOOGLE_OTP_SENT"
  | "GOOGLE_OTP_VERIFIED"
  | "GOOGLE_OTP_FAILED"
  | "FACEBOOK_OAUTH_STARTED"
  | "FACEBOOK_OAUTH_COMPLETED"
  | "FACEBOOK_OAUTH_FAILED"
  | "PHONE_OTP_SENT"
  | "PHONE_OTP_VERIFIED"
  | "PHONE_OTP_FAILED";

interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

interface AuthContext {
  customer: unknown | null;
  partner: unknown | null;
  store: unknown | null;
  charity: unknown | null;
}

export interface AuthResult {
  user: {
    id: string;
    email: string;
    phone: string;
    created_at: string;
  };
  profile: Profile;
  session: {
    access_token: string;
    refresh_token: string;
    expires_at: number | null;
    token_type: string;
  };
  context: AuthContext;
}

type OAuthProvider = "google" | "facebook";

interface OAuthProviderConfig {
  provider: OAuthProvider;
  label: string;
  emailLabel: string;
  scopes: string;
  queryParams?: Record<string, string>;
  audit: {
    started: AuthAuditEvent;
    oauthCompleted?: AuthAuditEvent;
    oauthFailed?: AuthAuditEvent;
    otpSent?: AuthAuditEvent;
    otpVerified?: AuthAuditEvent;
    otpFailed?: AuthAuditEvent;
  };
  missingEmailMessage: string;
  duplicateEmailMessage: string;
  invalidSessionMessage: string;
  invalidProviderMessage: string;
  invalidOtpMessage?: string;
  otpSendFailureMessage?: string;
  oauthStartFailureMessage: string;
}

export interface OAuthStartResult {
  provider: OAuthProvider;
  auth_url: string;
  redirect_to: string;
}

export interface OAuthOtpSentResult {
  challenge_id: string;
  email: string;
  provider: OAuthProvider;
  expires_at: string;
  expires_in_seconds: number;
  otp_sent: true;
}

export interface PhoneOtpSentResult {
  phone: string;
  channel: "sms";
  expires_in_seconds: number;
  otp_sent: true;
}

interface OAuthOtpChallenge {
  id: string;
  user_id: string;
  email: string;
  expected_role: UserRole | null;
  expires_at: string;
  verified_at: string | null;
}

export type GoogleOAuthStartResult = OAuthStartResult & { provider: "google" };
export type GoogleOtpSentResult = OAuthOtpSentResult & { provider: "google" };
export type FacebookOAuthStartResult = OAuthStartResult & { provider: "facebook" };

export interface AppleOAuthStartResult {
  url: string;
  provider: "apple";
}

export interface AppleVerifyResult extends AuthResult {
  is_private_relay: boolean;
}

const slugify = (value: string): string => {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);

  return slug.length > 0 ? slug : "foodsave";
};

const uniqueSlug = (name: string): string => {
  return `${slugify(name)}-${randomUUID().slice(0, 8)}`;
};

const compactObject = (value: Record<string, unknown>): Record<string, unknown> => {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== ""));
};

const metadataText = (metadata: Record<string, unknown>, ...keys: string[]): string | null => {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
};

const oauthProviderConfigs: Record<OAuthProvider, OAuthProviderConfig> = {
  google: {
    provider: "google",
    label: "Google",
    emailLabel: "Gmail",
    scopes: "email profile",
    queryParams: {
      prompt: "select_account"
    },
    audit: {
      started: "GOOGLE_OAUTH_STARTED",
      otpSent: "GOOGLE_OTP_SENT",
      otpVerified: "GOOGLE_OTP_VERIFIED",
      otpFailed: "GOOGLE_OTP_FAILED"
    },
    missingEmailMessage: "Google không trả về Gmail hợp lệ cho tài khoản này",
    duplicateEmailMessage: "Gmail này đã thuộc một tài khoản MIO khác. Vui lòng đăng nhập bằng tài khoản hiện có rồi kết nối Google trong hồ sơ.",
    invalidSessionMessage: "Phiên Google không hợp lệ hoặc đã hết hạn",
    invalidProviderMessage: "Phiên đăng nhập không phải Google",
    invalidOtpMessage: "Mã OTP Google không hợp lệ hoặc đã hết hạn",
    otpSendFailureMessage: "Không thể gửi OTP về Gmail của bạn",
    oauthStartFailureMessage: "Không thể khởi tạo đăng nhập Google"
  },
  facebook: {
    provider: "facebook",
    label: "Facebook",
    emailLabel: "email Facebook",
    scopes: "email,public_profile",
    audit: {
      started: "FACEBOOK_OAUTH_STARTED",
      oauthCompleted: "FACEBOOK_OAUTH_COMPLETED",
      oauthFailed: "FACEBOOK_OAUTH_FAILED"
    },
    missingEmailMessage: "Facebook không trả về email cho tài khoản này. Facebook chỉ cung cấp email khi tài khoản có email đã xác minh và bạn cấp quyền email; vui lòng cập nhật email trong Facebook hoặc dùng Google/email mật khẩu.",
    duplicateEmailMessage: "Email Facebook này đã thuộc một tài khoản MIO khác. Vui lòng đăng nhập bằng tài khoản hiện có rồi kết nối Facebook trong hồ sơ.",
    invalidSessionMessage: "Phiên Facebook không hợp lệ hoặc đã hết hạn",
    invalidProviderMessage: "Phiên đăng nhập không phải Facebook",
    oauthStartFailureMessage: "Không thể khởi tạo đăng nhập Facebook"
  }
};

const isOAuthAuthUser = (user: User, oauthProvider: OAuthProvider): boolean => {
  const appMetadata = user.app_metadata as Record<string, unknown>;
  const provider = typeof appMetadata.provider === "string" ? appMetadata.provider : "";
  const providers = Array.isArray(appMetadata.providers)
    ? appMetadata.providers.filter((item): item is string => typeof item === "string")
    : [];
  const identities = Array.isArray(user.identities) ? user.identities : [];

  return provider === oauthProvider || providers.includes(oauthProvider) || identities.some((identity) => identity.provider === oauthProvider);
};

const authError = (message: string, statusCode = HTTP_STATUS.UNAUTHORIZED, code = ERROR_CODES.AUTH_INVALID_TOKEN): AppError => {
  return new AppError(message, statusCode, code);
};

const writeAuditLog = async (
  eventType: AuthAuditEvent,
  userId: string | null,
  role: UserRole | null,
  meta: RequestMeta,
  metadata: Record<string, unknown> = {}
): Promise<void> => {
  const { error } = await supabaseAdmin.from("auth_audit_logs").insert({
    user_id: userId,
    role,
    event_type: eventType,
    ip_address: meta.ipAddress,
    user_agent: meta.userAgent,
    metadata
  });

  if (error) {
    logger.warn("Không thể ghi auth audit log", error);
  }
};

const loadProfile = async (userId: string): Promise<Profile> => {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error || !data) {
    throw authError("Không tìm thấy hồ sơ người dùng", HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.AUTH_INVALID_TOKEN);
  }

  return data as Profile;
};

const firstRecordByPhone = async (
  table: "customer_profiles" | "partner_profiles",
  columns: string,
  phoneColumns: string[],
  candidates: string[],
  fallbackMessage: string
): Promise<Record<string, unknown> | null> => {
  for (const column of phoneColumns) {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select(columns)
      .in(column, candidates)
      .limit(1);

    if (error) handleSupabaseError(error, fallbackMessage);
    const record = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (record) return record;
  }

  return null;
};

const resolveRoleEmailByPhone = async (role: UserRole | undefined, candidates: string[]): Promise<string | null> => {
  if (role === "customer") {
    const record = await firstRecordByPhone("customer_profiles", "email", ["phone"], candidates, "Failed to resolve customer login phone");
    const email = record?.email;
    return typeof email === "string" && email.length > 0 ? email : null;
  }

  if (role === "partner") {
    const record = await firstRecordByPhone(
      "partner_profiles",
      "email,admin_email",
      ["phone", "admin_phone", "public_hotline"],
      candidates,
      "Failed to resolve partner login phone"
    );
    const email = record?.admin_email ?? record?.email;
    return typeof email === "string" && email.length > 0 ? email : null;
  }

  return null;
};

const loadRoleProfileByPhone = async (role: UserRole | undefined, candidates: string[]): Promise<Profile | null> => {
  if (role === "customer") {
    const record = await firstRecordByPhone("customer_profiles", "profile_id", ["phone"], candidates, "Failed to load customer profile by phone");
    const profileId = record?.profile_id;
    return typeof profileId === "string" ? loadProfile(profileId) : null;
  }

  if (role === "partner") {
    const record = await firstRecordByPhone(
      "partner_profiles",
      "profile_id",
      ["phone", "admin_phone", "public_hotline"],
      candidates,
      "Failed to load partner profile by phone"
    );
    const profileId = record?.profile_id;
    return typeof profileId === "string" ? loadProfile(profileId) : null;
  }

  return null;
};

const loadContext = async (userId: string, role: UserRole): Promise<AuthContext> => {
  if (role === "partner") {
    const [{ data: partner, error: partnerError }, { data: stores, error: storeError }] = await Promise.all([
      supabaseAdmin
        .from("partner_profiles")
        .select("*")
        .eq("profile_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("stores")
        .select("*")
        .eq("owner_id", userId)
        .order("created_at", { ascending: true })
        .limit(1)
    ]);

    if (partnerError) handleSupabaseError(partnerError, "Failed to load partner profile context");
    if (storeError) handleSupabaseError(storeError, "Failed to load partner store context");
    return {
      customer: null,
      partner: partner ?? null,
      store: (stores ?? [])[0] ?? null,
      charity: null
    };
  }

  if (role === "customer") {
    const { data, error } = await supabaseAdmin
      .from("customer_profiles")
      .select("*")
      .eq("profile_id", userId)
      .maybeSingle();

    if (error) handleSupabaseError(error, "Failed to load customer profile context");
    return {
      customer: data ?? null,
      partner: null,
      store: null,
      charity: null
    };
  }

  if (role === "charity") {
    const { data, error } = await supabaseAdmin
      .from("charity_profiles")
      .select("*")
      .eq("owner_id", userId)
      .order("created_at", { ascending: true })
      .limit(1);

    if (error) handleSupabaseError(error, "Failed to load charity profile context");
    return {
      customer: null,
      partner: null,
      store: null,
      charity: (data ?? [])[0] ?? null
    };
  }

  return {
    customer: null,
    partner: null,
    store: null,
    charity: null
  };
};

const buildAuthResult = async (user: User, session: Session): Promise<AuthResult> => {
  const profile = await loadProfile(user.id);
  const context = await loadContext(user.id, profile.role);

  return {
    user: {
      id: user.id,
      email: user.email ?? "",
      phone: user.phone ?? "",
      created_at: user.created_at ?? ""
    },
    profile,
    session: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at ?? null,
      token_type: session.token_type
    },
    context
  };
};

const resolveEmailFromIdentifier = async (identifier: string, expectedRole?: UserRole): Promise<string> => {
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) return trimmed.toLowerCase();

  const candidates = vnPhoneLookupVariants(trimmed);
  const roleEmail = await resolveRoleEmailByPhone(expectedRole, candidates);
  if (roleEmail) return roleEmail.toLowerCase();

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("email")
    .in("phone", candidates);

  if (error) handleSupabaseError(error, "Failed to resolve login phone");
  if (!data || data.length === 0) {
    throw authError("Email, số điện thoại hoặc mật khẩu không chính xác");
  }

  const email = (data[0] as { email: string | null }).email;
  if (!email) {
    throw authError("Tài khoản này chưa có email đăng nhập hợp lệ");
  }

  return email;
};

const loadProfileByPhone = async (phone: string, expectedRole?: UserRole): Promise<Profile> => {
  const candidates = vnPhoneLookupVariants(phone);
  const roleProfile = await loadRoleProfileByPhone(expectedRole, candidates);
  if (roleProfile) return roleProfile;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .in("phone", candidates)
    .limit(1);

  if (error) handleSupabaseError(error, "Failed to load profile by phone");
  if (!data || data.length === 0) {
    throw authError("Số điện thoại hoặc mã OTP không chính xác");
  }

  return data[0] as Profile;
};

const assertProfileCanLoginWithPhoneOtp = async (
  profile: Profile,
  expectedRole: UserRole | undefined,
  meta: RequestMeta,
  metadata: Record<string, unknown>
): Promise<void> => {
  if (expectedRole && profile.role !== expectedRole) {
    await writeAuditLog("PHONE_OTP_FAILED", profile.id, profile.role, meta, {
      ...metadata,
      reason: "ROLE_MISMATCH",
      expected_role: expectedRole
    });
    throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (profile.status === "suspended") {
    await writeAuditLog("PHONE_OTP_FAILED", profile.id, profile.role, meta, {
      ...metadata,
      reason: "SUSPENDED"
    });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }
};

const syncAuthUserPhoneForOtp = async (profile: Profile, smsPhone: string): Promise<void> => {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
    phone: smsPhone
  });

  if (error) {
    logger.warn("Không thể đồng bộ số điện thoại Auth user trước khi gửi OTP", {
      userId: profile.id,
      providerMessage: error.message
    });
    throw new AppError("Không thể chuẩn bị OTP SMS cho số điện thoại này", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }
};

const createAuthUser = async (
  role: UserRole,
  email: string,
  password: string,
  fullName: string,
  phone: string,
  extraMetadata: Record<string, unknown>
): Promise<User> => {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    phone: normalizePhoneForSms(phone),
    password,
    email_confirm: true,
    user_metadata: {
      role,
      full_name: fullName,
      phone,
      terms_accepted: true,
      ...extraMetadata
    }
  });

  if (error || !data.user) {
    const message = error?.message.toLowerCase().includes("already") ? "Email đã được đăng ký" : "Không thể tạo tài khoản";
    const status = error?.message.toLowerCase().includes("already") ? HTTP_STATUS.CONFLICT : HTTP_STATUS.INTERNAL_SERVER_ERROR;
    throw new AppError(message, status, status === HTTP_STATUS.CONFLICT ? ERROR_CODES.RESOURCE_CONFLICT : ERROR_CODES.INTERNAL_SERVER_ERROR);
  }

  return data.user;
};

const signInWithEmailPassword = async (email: string, password: string): Promise<{ user: User; session: Session }> => {
  const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password });

  if (error || !data.user || !data.session) {
    throw authError("Email, số điện thoại hoặc mật khẩu không chính xác");
  }

  return {
    user: data.user,
    session: data.session
  };
};

const updateLastLogin = async (userId: string, role?: UserRole): Promise<void> => {
  const lastLoginAt = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ last_login_at: lastLoginAt })
    .eq("id", userId);

  if (error) handleSupabaseError(error, "Failed to update last login");

  if (role === "customer") {
    const { error: customerError } = await supabaseAdmin
      .from("customer_profiles")
      .update({ last_login_at: lastLoginAt })
      .eq("profile_id", userId);

    if (customerError) handleSupabaseError(customerError, "Failed to update customer last login");
  }

  if (role === "partner") {
    const { error: partnerError } = await supabaseAdmin
      .from("partner_profiles")
      .update({ last_login_at: lastLoginAt })
      .eq("profile_id", userId);

    if (partnerError) handleSupabaseError(partnerError, "Failed to update partner last login");
  }
};

const upsertProfile = async (
  userId: string,
  role: UserRole,
  email: string,
  fullName: string,
  phone: string,
  status: "active" | "pending",
  metadata: Record<string, unknown>,
  marketingOptIn = false
): Promise<void> => {
  const { error } = await supabaseAdmin.from("profiles").upsert({
    id: userId,
    role,
    email,
    full_name: fullName,
    phone,
    status,
    marketing_opt_in: marketingOptIn,
    terms_accepted_at: new Date().toISOString(),
    metadata
  });

  if (error) handleSupabaseError(error, "Failed to upsert auth profile");
};

const upsertCustomerProfile = async (userId: string, body: RegisterCustomerBody, phone: string): Promise<void> => {
  const { error } = await supabaseAdmin
    .from("customer_profiles")
    .upsert({
      profile_id: userId,
      email: body.email,
      phone,
      display_name: body.full_name,
      date_of_birth: body.date_of_birth ?? null,
      gender: body.gender ?? null,
      referral_code: body.referral_code ?? null,
      marketing_opt_in: body.marketing_opt_in,
      metadata: compactObject({
        registration_source: "FOODSAVE_USER.html",
        terms_accepted: body.terms_accepted
      })
    }, { onConflict: "profile_id" });

  if (error) handleSupabaseError(error, "Failed to upsert customer profile");
};

const partnerOpeningHoursText = (schedule: RegisterPartnerBody["opening_schedule"]): string => {
  const openSlots = (schedule ?? [])
    .filter((item) => item.open !== false && item.from && item.to)
    .map((item) => `${item.day} ${item.from}-${item.to}`);

  return openSlots.length > 0 ? openSlots.join("; ") : "08:00-22:00";
};

const partnerAutomationDefaults = (automation: RegisterPartnerBody["automation"]): Record<string, boolean> => {
  const values: Record<string, boolean> = {
    dynamicPricing: automation?.dynamicPricing ?? true,
    charityTransfer: automation?.charityTransfer ?? true
  };

  Object.entries(automation ?? {}).forEach(([key, value]) => {
    if (typeof value === "boolean") values[key] = value;
  });

  return values;
};

/**
 * Số tài khoản đầy đủ KHÔNG được lưu trong hồ sơ cửa hàng / đơn đăng ký. Mã hóa vào store_payout_accounts (chờ admin xác minh);
 * hồ sơ chỉ giữ dạng che (4 số cuối). Thiếu khóa mã hóa thì đăng ký vẫn thành công, cửa hàng thêm tài khoản sau trong mục Ví.
 */
const capturePayoutAccount = async (storeId: string, body: RegisterPartnerBody): Promise<string | null> => {
  const raw = body.bank_account_number;
  if (!raw) return null;
  const digits = normalizeAccountNumber(raw);
  if (!digits) return maskAccountNumber(String(raw).replace(/\D/g, ""));
  if (body.bank_name && body.bank_account_holder) {
    try {
      await payoutAccountService.submit(storeId, { bank_name: body.bank_name, account_holder_name: body.bank_account_holder, account_number: digits });
    } catch (error) {
      logger.warn("Chưa lưu được tài khoản nhận tiền khi đăng ký (cửa hàng sẽ thêm lại trong mục Ví)", error instanceof Error ? error.message : error);
    }
  }
  return maskAccountNumber(digits);
};

const upsertPartnerProfile = async (
  userId: string,
  storeId: string,
  body: RegisterPartnerBody,
  phone: string
): Promise<string | null> => {
  const maskedAccount = await capturePayoutAccount(storeId, body);
  const adminPhone = normalizePhone(body.admin_phone ?? body.phone);
  const publicHotline = body.public_hotline ? normalizePhone(body.public_hotline) : adminPhone;
  const { error } = await supabaseAdmin
    .from("partner_profiles")
    .upsert({
      profile_id: userId,
      store_id: storeId,
      email: body.email,
      phone,
      representative_name: body.representative_name,
      representative_title: body.representative_title ?? null,
      cccd_number: body.cccd_number ?? null,
      legal_name: body.legal_name ?? null,
      tax_code: body.tax_code ?? null,
      business_license_number: body.business_license_number ?? null,
      business_type: body.business_type,
      public_hotline: publicHotline,
      admin_email: body.admin_email ?? body.email,
      admin_phone: adminPhone,
      bank_name: body.bank_name ?? null,
      bank_account_number: maskedAccount,
      bank_account_holder: body.bank_account_holder ?? null,
      documents: body.documents ?? {},
      opening_schedule: body.opening_schedule ?? [],
      automation: partnerAutomationDefaults(body.automation),
      onboarding_status: "pending",
      terms_accepted_at: new Date().toISOString(),
      metadata: compactObject({
        registration_source: "FOODSAVE_PARTNER.html",
        description: body.description,
        hashtags: body.hashtags,
        address: body.address,
        district: body.district,
        city: body.city,
        latitude: body.latitude,
        longitude: body.longitude
      })
    }, { onConflict: "profile_id" });

  if (error) handleSupabaseError(error, "Failed to upsert partner profile");
  return maskedAccount;
};

const deleteCreatedUser = async (userId: string | null): Promise<void> => {
  if (!userId) return;

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) {
    logger.error("Không thể xóa Auth user sau lỗi đăng ký", error);
  }
};

const ensureOAuthProfile = async (user: User, oauthProvider: OAuthProvider, requireEmail = true): Promise<Profile> => {
  const config = oauthProviderConfigs[oauthProvider];
  const email = user.email?.trim().toLowerCase() || null;

  if (!email && requireEmail) {
    throw new AppError(config.missingEmailMessage, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  if (email) {
    const { data: emailOwner, error: emailOwnerError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", email)
      .neq("id", user.id)
      .maybeSingle();

    if (emailOwnerError) handleSupabaseError(emailOwnerError, `Failed to check ${oauthProvider} email owner`);
    if (emailOwner) {
      throw new AppError(config.duplicateEmailMessage, HTTP_STATUS.CONFLICT, ERROR_CODES.RESOURCE_CONFLICT);
    }
  }

  const userMetadata = user.user_metadata as Record<string, unknown>;
  const fullName = metadataText(userMetadata, "full_name", "name") ?? email?.split("@")[0] ?? `${config.label} user`;
  const avatarUrl = metadataText(userMetadata, "avatar_url", "picture");
  const providerMetadata = compactObject({
    auth_provider: oauthProvider,
    [`${oauthProvider}_email`]: email,
    [`${oauthProvider}_full_name`]: fullName,
    [`${oauthProvider}_avatar_url`]: avatarUrl,
    [`${oauthProvider}_email_verified`]: user.email_confirmed_at ? true : userMetadata.email_verified === true ? true : undefined
  });

  const { data: existing, error: loadError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (loadError) handleSupabaseError(loadError, `Failed to load ${oauthProvider} profile`);

  if (!existing) {
    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("profiles")
      .insert({
        id: user.id,
        role: "customer",
        email,
        full_name: fullName,
        avatar_url: avatarUrl,
        status: "active",
        auth_provider: oauthProvider,
        metadata: providerMetadata
      })
      .select("*")
      .single();

    if (insertError) handleSupabaseError(insertError, `Failed to create ${oauthProvider} profile`);
    return inserted as Profile;
  }

  const existingProfile = existing as Profile;
  const updatePayload: Record<string, unknown> = {
    auth_provider: oauthProvider,
    metadata: {
      ...(existingProfile.metadata ?? {}),
      ...providerMetadata
    }
  };

  if (email) updatePayload.email = email;
  if (!existingProfile.full_name) updatePayload.full_name = fullName;
  if (!existingProfile.avatar_url && avatarUrl) updatePayload.avatar_url = avatarUrl;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id)
    .select("*")
    .single();

  if (updateError) handleSupabaseError(updateError, `Failed to update ${oauthProvider} profile`);
  return updated as Profile;
};

const createOAuthOtpChallenge = async (
  oauthProvider: OAuthProvider,
  userId: string,
  email: string,
  expectedRole: UserRole | undefined,
  meta: RequestMeta
): Promise<{ challengeId: string; expiresAt: string }> => {
  if (oauthProvider !== "google") {
    throw new AppError("Only Google uses OTP challenges", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.GOOGLE_OTP_EXPIRES_SECONDS * 1000).toISOString();
  const challengeId = randomUUID();

  const { error: cleanupError } = await supabaseAdmin
    .from("auth_google_otp_challenges")
    .delete()
    .lt("expires_at", now.toISOString());

  if (cleanupError) {
    logger.warn("Không thể dọn Google OTP challenge hết hạn", cleanupError);
  }

  const { error } = await supabaseAdmin.from("auth_google_otp_challenges").insert({
    id: challengeId,
    user_id: userId,
    email,
    expected_role: expectedRole ?? null,
    expires_at: expiresAt,
    metadata: compactObject({
      ip_address: meta.ipAddress,
      user_agent: meta.userAgent
    })
  });

  if (error) handleSupabaseError(error, "Failed to create Google OTP challenge");

  return {
    challengeId,
    expiresAt
  };
};

const loadOAuthOtpChallenge = async (challengeId: string, oauthProvider: OAuthProvider): Promise<OAuthOtpChallenge> => {
  if (oauthProvider !== "google") {
    throw new AppError("Only Google uses OTP challenges", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const config = oauthProviderConfigs[oauthProvider];
  const invalidOtpMessage = config.invalidOtpMessage ?? "Mã OTP Google không hợp lệ hoặc đã hết hạn";
  const { data, error } = await supabaseAdmin
    .from("auth_google_otp_challenges")
    .select("id,user_id,email,expected_role,expires_at,verified_at")
    .eq("id", challengeId)
    .single();

  if (error || !data) {
    throw authError(invalidOtpMessage);
  }

  const challenge = data as OAuthOtpChallenge;
  if (challenge.verified_at || new Date(challenge.expires_at).getTime() <= Date.now()) {
    throw authError(invalidOtpMessage);
  }

  return challenge;
};

const OTP_MAX_FAILED = 5;
const OTP_WINDOW_MS = 15 * 60 * 1000;
const OTP_LOCK_MS = 15 * 60 * 1000;

interface OtpAttemptRow {
  key: string;
  failed_count: number;
  window_started_at: string;
  locked_until: string | null;
}

const isMissingOtpAttemptTableError = (error: { code?: string | null; message?: string | null } | null | undefined): boolean => {
  if (!error) return false;
  const code = String(error.code ?? "");
  const message = String(error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("auth_otp_attempts") ||
    message.includes("does not exist") ||
    message.includes("schema cache")
  );
};

const reserveAuthOtpAttempt = async (key: string): Promise<void> => {
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const now = Date.now();
      const { data, error } = await supabaseAdmin
        .from("auth_otp_attempts")
        .select("key,failed_count,window_started_at,locked_until")
        .eq("key", key)
        .maybeSingle();

      if (error) {
        if (isMissingOtpAttemptTableError(error)) {
          logger.warn("Bảng auth_otp_attempts chưa sẵn sàng, tạm bỏ qua khóa brute-force OTP", { code: error.code });
          return;
        }
        logger.warn("Không đọc được bộ đếm OTP trong auth_otp_attempts, tạm fail-open", { code: error.code });
        return;
      }

      const row = data as OtpAttemptRow | null;
      if (!row) {
        const { error: insertError } = await supabaseAdmin.from("auth_otp_attempts").insert({
          key,
          failed_count: 1,
          window_started_at: new Date(now).toISOString(),
          locked_until: null
        });
        if (!insertError) return;
        if (insertError.code === "23505") continue;
        if (isMissingOtpAttemptTableError(insertError)) {
          logger.warn("Bảng auth_otp_attempts chưa sẵn sàng khi ghi, tạm fail-open", { code: insertError.code });
          return;
        }
        logger.warn("Không ghi được bộ đếm OTP trong auth_otp_attempts, tạm fail-open", { code: insertError.code });
        return;
      }

      const lockedUntil = row.locked_until ? new Date(row.locked_until).getTime() : null;
      if (lockedUntil !== null && lockedUntil > now) {
        throw new AppError(
          "Bạn đã nhập sai mã OTP quá nhiều lần. Vui lòng thử lại sau 15 phút.",
          HTTP_STATUS.TOO_MANY_REQUESTS,
          ERROR_CODES.OTP_LOCKED
        );
      }

      const fresh = new Date(row.window_started_at).getTime() < now - OTP_WINDOW_MS || lockedUntil !== null;
      const count = (fresh ? 0 : Number(row.failed_count) || 0) + 1;
      const patch = {
        failed_count: count,
        window_started_at: fresh ? new Date(now).toISOString() : row.window_started_at,
        locked_until: count >= OTP_MAX_FAILED ? new Date(now + OTP_LOCK_MS).toISOString() : null
      };

      const { data: updated, error: updateError } = await supabaseAdmin
        .from("auth_otp_attempts")
        .update(patch)
        .eq("key", key)
        .eq("failed_count", row.failed_count)
        .select("key");

      if (updateError) {
        logger.warn("Không cập nhật được bộ đếm OTP trong auth_otp_attempts, tạm fail-open", { code: updateError.code });
        return;
      }
      if (((updated ?? []) as unknown[]).length === 1) return;
    }

    throw new AppError(
      "Bạn đã nhập sai mã OTP quá nhiều lần. Vui lòng thử lại sau 15 phút.",
      HTTP_STATUS.TOO_MANY_REQUESTS,
      ERROR_CODES.OTP_LOCKED
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.warn("Lỗi bất ngờ khi kiểm tra bộ đếm OTP, tạm fail-open", error);
  }
};

const resetAuthOtpAttempts = async (key: string): Promise<void> => {
  try {
    const { error } = await supabaseAdmin
      .from("auth_otp_attempts")
      .update({ failed_count: 0, locked_until: null, window_started_at: new Date().toISOString() })
      .eq("key", key);
    if (error && !isMissingOtpAttemptTableError(error)) {
      logger.warn("Không đặt lại được bộ đếm OTP sau khi xác minh thành công", { code: error.code });
    }
  } catch {
    // Best-effort cleanup; never break successful OTP login
  }
};

const collectAllowedRedirectOrigins = (): Set<string> => {
  const candidates: Array<string | undefined> = [
    ...env.CORS_ORIGINS,
    env.PUBLIC_SITE_URL,
    env.GOOGLE_OAUTH_REDIRECT_URL,
    env.FACEBOOK_OAUTH_REDIRECT_URL
  ];
  const origins = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed env entries
    }
  }
  return origins;
};

export const assertAllowedRedirectUrl = (rawUrl: string): string => {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError("redirect_to không phải là URL hợp lệ", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  if (parsed.username || parsed.password) {
    throw new AppError("redirect_to không được chứa thông tin đăng nhập", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  if (parsed.protocol === "mio:") {
    return trimmed;
  }

  const isHttps = parsed.protocol === "https:";
  const isAllowedHttp = parsed.protocol === "http:" && env.NODE_ENV !== "production";
  if (!isHttps && !isAllowedHttp) {
    throw new AppError("Giao thức của redirect_to không được phép", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const allowedOrigins = collectAllowedRedirectOrigins();
  if (!allowedOrigins.has(parsed.origin)) {
    throw new AppError("redirect_to không thuộc danh sách tên miền được phép", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  return trimmed;
};

export const assertAllowedOAuthRedirect = assertAllowedRedirectUrl;

const startOAuth = async (
  oauthProvider: OAuthProvider,
  body: GoogleOAuthStartBody | FacebookOAuthStartBody,
  meta: RequestMeta
): Promise<OAuthStartResult> => {
  const config = oauthProviderConfigs[oauthProvider];
  const rawRedirectTo = body.redirect_to ?? (oauthProvider === "facebook" ? env.FACEBOOK_OAUTH_REDIRECT_URL : env.GOOGLE_OAUTH_REDIRECT_URL);

  if (!rawRedirectTo) {
    throw new AppError(`redirect_to is required for ${config.label} OAuth`, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const redirectTo = assertAllowedRedirectUrl(rawRedirectTo);

  const { data, error } = await supabaseAuth.auth.signInWithOAuth({
    provider: oauthProvider,
    options: {
      redirectTo,
      scopes: config.scopes,
      ...(config.queryParams ? { queryParams: config.queryParams } : {})
    }
  });

  if (error || !data.url) {
    throw new AppError(config.oauthStartFailureMessage, HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }

  await writeAuditLog(config.audit.started, null, null, meta, {
    provider: oauthProvider,
    redirect_to: redirectTo
  });

  return {
    provider: oauthProvider,
    auth_url: data.url,
    redirect_to: redirectTo
  };
};

const requestOAuthOtp = async (
  oauthProvider: OAuthProvider,
  body: GoogleOtpRequestBody,
  meta: RequestMeta
): Promise<OAuthOtpSentResult> => {
  const config = oauthProviderConfigs[oauthProvider];
  const otpFailedEvent = config.audit.otpFailed;
  const otpSentEvent = config.audit.otpSent;
  const otpSendFailureMessage = config.otpSendFailureMessage;
  if (!otpFailedEvent || !otpSentEvent || !otpSendFailureMessage) {
    throw new AppError(`${config.label} does not support OTP login`, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const { data, error } = await supabaseAuth.auth.getUser(body.access_token);

  if (error || !data.user) {
    await writeAuditLog(otpFailedEvent, null, body.expected_role ?? null, meta, { reason: "INVALID_OAUTH_SESSION" });
    throw authError(config.invalidSessionMessage);
  }

  if (!isOAuthAuthUser(data.user, oauthProvider)) {
    await writeAuditLog(otpFailedEvent, data.user.id, body.expected_role ?? null, meta, { reason: "WRONG_OAUTH_PROVIDER" });
    throw new AppError(config.invalidProviderMessage, HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  const email = data.user.email?.trim().toLowerCase();
  if (!email) {
    await writeAuditLog(otpFailedEvent, data.user.id, body.expected_role ?? null, meta, {
      reason: "MISSING_PROVIDER_EMAIL",
      provider: oauthProvider
    });
    throw new AppError(config.missingEmailMessage, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const profile = await ensureOAuthProfile(data.user, oauthProvider);

  if (body.expected_role && profile.role !== body.expected_role) {
    await writeAuditLog(otpFailedEvent, data.user.id, profile.role, meta, {
      reason: "ROLE_MISMATCH",
      expected_role: body.expected_role
    });
    throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (profile.status === "suspended") {
    await writeAuditLog(otpFailedEvent, data.user.id, profile.role, meta, { reason: "SUSPENDED" });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  const challenge = await createOAuthOtpChallenge(oauthProvider, data.user.id, email, body.expected_role, meta);
  const { error: otpError } = await supabaseAuth.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      data: {
        auth_provider: oauthProvider,
        role: profile.role
      }
    }
  });

  if (otpError) {
    await supabaseAdmin.from("auth_google_otp_challenges").delete().eq("id", challenge.challengeId);
    await writeAuditLog(otpFailedEvent, data.user.id, profile.role, meta, {
      reason: "OTP_SEND_FAILED",
      provider: oauthProvider,
      provider_message: otpError.message
    });
    throw new AppError(otpSendFailureMessage, HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }

  await writeAuditLog(otpSentEvent, data.user.id, profile.role, meta, {
    provider: oauthProvider,
    email,
    challenge_id: challenge.challengeId,
    expires_at: challenge.expiresAt
  });

  return {
    challenge_id: challenge.challengeId,
    email,
    provider: oauthProvider,
    expires_at: challenge.expiresAt,
    expires_in_seconds: env.GOOGLE_OTP_EXPIRES_SECONDS,
    otp_sent: true
  };
};

const verifyOAuthOtp = async (
  oauthProvider: OAuthProvider,
  body: GoogleOtpVerifyBody,
  meta: RequestMeta
): Promise<AuthResult> => {
  const config = oauthProviderConfigs[oauthProvider];
  const otpFailedEvent = config.audit.otpFailed;
  const otpVerifiedEvent = config.audit.otpVerified;
  const invalidOtpMessage = config.invalidOtpMessage;
  if (!otpFailedEvent || !otpVerifiedEvent || !invalidOtpMessage) {
    throw new AppError(`${config.label} does not support OTP verification`, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const challenge = await loadOAuthOtpChallenge(body.challenge_id, oauthProvider);
  const email = challenge.email.trim().toLowerCase();

  if (challenge.expected_role && body.expected_role && challenge.expected_role !== body.expected_role) {
    await writeAuditLog(otpFailedEvent, challenge.user_id, challenge.expected_role, meta, {
      reason: "EXPECTED_ROLE_CHANGED",
      challenge_id: challenge.id
    });
    throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  const otpAttemptKey = `oauth-otp:${oauthProvider}:${email}`;
  await reserveAuthOtpAttempt(otpAttemptKey);

  const { data, error } = await supabaseAuth.auth.verifyOtp({
    email,
    token: body.otp,
    type: "email"
  });

  if (error || !data.user || !data.session) {
    await writeAuditLog(otpFailedEvent, challenge.user_id, challenge.expected_role ?? body.expected_role ?? null, meta, {
      reason: "OTP_VERIFY_FAILED",
      challenge_id: challenge.id
    });
    throw authError(invalidOtpMessage);
  }

  if (data.user.id !== challenge.user_id) {
    await writeAuditLog(otpFailedEvent, data.user.id, challenge.expected_role ?? body.expected_role ?? null, meta, {
      reason: "USER_MISMATCH",
      challenge_id: challenge.id
    });
    throw authError(invalidOtpMessage);
  }

  await resetAuthOtpAttempts(otpAttemptKey);

  const profile = await ensureOAuthProfile(data.user, oauthProvider);
  const expectedRole = body.expected_role ?? challenge.expected_role ?? undefined;

  if (expectedRole && profile.role !== expectedRole) {
    await writeAuditLog(otpFailedEvent, data.user.id, profile.role, meta, {
      reason: "ROLE_MISMATCH",
      challenge_id: challenge.id,
      expected_role: expectedRole
    });
    throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (profile.status === "suspended") {
    await writeAuditLog(otpFailedEvent, data.user.id, profile.role, meta, {
      reason: "SUSPENDED",
      challenge_id: challenge.id
    });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  const verifiedAt = new Date().toISOString();
  const { error: challengeError } = await supabaseAdmin
    .from("auth_google_otp_challenges")
    .update({
      verified_at: verifiedAt,
      consumed_at: verifiedAt
    })
    .eq("id", challenge.id);

  if (challengeError) handleSupabaseError(challengeError, `Failed to verify ${oauthProvider} OTP challenge`);

  await updateLastLogin(data.user.id, profile.role);
  await writeAuditLog(otpVerifiedEvent, data.user.id, profile.role, meta, {
    provider: oauthProvider,
    challenge_id: challenge.id,
    expected_role: expectedRole ?? null
  });
  await writeAuditLog("LOGIN_SUCCESS", data.user.id, profile.role, meta, {
    provider: oauthProvider,
    expected_role: expectedRole ?? null
  });

  return buildAuthResult(data.user, data.session);
};

const buildAuthResultFromOAuthCallback = async (user: User, body: FacebookOAuthCallbackBody): Promise<AuthResult> => {
  const profile = await loadProfile(user.id);
  const context = await loadContext(user.id, profile.role);

  return {
    user: {
      id: user.id,
      email: user.email ?? "",
      phone: user.phone ?? "",
      created_at: user.created_at ?? ""
    },
    profile,
    session: {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: body.expires_at ?? null,
      token_type: body.token_type
    },
    context
  };
};

const completeFacebookOAuthCallback = async (body: FacebookOAuthCallbackBody, meta: RequestMeta): Promise<AuthResult> => {
  const config = oauthProviderConfigs.facebook;
  const { data, error } = await supabaseAuth.auth.getUser(body.access_token);

  if (error || !data.user) {
    await writeAuditLog("FACEBOOK_OAUTH_FAILED", null, body.expected_role ?? null, meta, { reason: "INVALID_FACEBOOK_SESSION" });
    throw authError(config.invalidSessionMessage);
  }

  if (!isOAuthAuthUser(data.user, "facebook")) {
    await writeAuditLog("FACEBOOK_OAUTH_FAILED", data.user.id, body.expected_role ?? null, meta, { reason: "NOT_FACEBOOK_PROVIDER" });
    throw new AppError(config.invalidProviderMessage, HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  const profile = await ensureOAuthProfile(data.user, "facebook", false);

  if (body.expected_role && profile.role !== body.expected_role) {
    await writeAuditLog("FACEBOOK_OAUTH_FAILED", data.user.id, profile.role, meta, {
      reason: "ROLE_MISMATCH",
      expected_role: body.expected_role
    });
    throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (profile.status === "suspended") {
    await writeAuditLog("FACEBOOK_OAUTH_FAILED", data.user.id, profile.role, meta, { reason: "SUSPENDED" });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  await updateLastLogin(data.user.id, profile.role);
  await writeAuditLog("FACEBOOK_OAUTH_COMPLETED", data.user.id, profile.role, meta, {
    provider: "facebook",
    email: data.user.email ?? null,
    expected_role: body.expected_role ?? null
  });
  await writeAuditLog("LOGIN_SUCCESS", data.user.id, profile.role, meta, {
    provider: "facebook",
    expected_role: body.expected_role ?? null
  });

  return buildAuthResultFromOAuthCallback(data.user, body);
};

const isPrivateRelayEmail = (email: string | null | undefined): boolean => {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith("@privaterelay.appleid.com");
};

const isEmptyOrPlaceholderFullName = (currentName: string | null | undefined, email: string | null): boolean => {
  if (!currentName) return true;
  const trimmed = currentName.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (lower === "apple user" || lower === "user" || lower === "khách hàng" || lower === "người dùng") {
    return true;
  }
  if (email) {
    const emailLower = email.trim().toLowerCase();
    const localPart = emailLower.split("@")[0];
    if (lower === emailLower || (localPart && lower === localPart)) {
      return true;
    }
  }
  return false;
};

const writeAuditLogBestEffort = async (
  eventType: AuthAuditEvent,
  userId: string | null,
  role: UserRole | null,
  meta: RequestMeta,
  metadata: Record<string, unknown> = {}
): Promise<void> => {
  try {
    await writeAuditLog(eventType, userId, role, meta, metadata);
  } catch (error) {
    logger.warn("Bỏ qua lỗi ghi auth audit log", error);
  }
};

const revokeSessionBestEffort = async (accessToken: string, userId: string): Promise<void> => {
  try {
    const adminAuth = supabaseAdmin.auth?.admin;
    if (adminAuth && typeof adminAuth.signOut === "function") {
      const { error } = await adminAuth.signOut(accessToken, "local");
      if (error) {
        logger.warn("Không thể thu hồi phiên của tài khoản bị chặn", { userId });
      }
    }
  } catch (error) {
    logger.warn("Lỗi thu hồi phiên của tài khoản bị chặn", { userId, error });
  }
};

const startAppleOAuthFlow = async (
  body: AppleOAuthStartBody,
  meta: RequestMeta = { ipAddress: null, userAgent: null }
): Promise<AppleOAuthStartResult> => {
  const rawRedirectTo = body?.redirect_to ?? env.PUBLIC_SITE_URL;
  if (!rawRedirectTo) {
    throw new AppError("redirect_to is required for Apple OAuth", HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
  }

  const redirectTo = assertAllowedOAuthRedirect(rawRedirectTo);

  const { data, error } = await supabaseAuth.auth.signInWithOAuth({
    provider: "apple",
    options: {
      redirectTo,
      skipBrowserRedirect: true
    }
  });

  if (error || !data?.url) {
    throw new AppError("Không thể khởi tạo đăng nhập Apple", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }

  void meta;
  return {
    url: data.url,
    provider: "apple"
  };
};

const verifyAppleIdentityTokenFlow = async (
  body: AppleVerifyBody,
  meta: RequestMeta = { ipAddress: null, userAgent: null }
): Promise<AppleVerifyResult> => {
  const { data, error } = await supabaseAuth.auth.signInWithIdToken({
    provider: "apple",
    token: body.identity_token,
    ...(body.nonce ? { nonce: body.nonce } : {})
  });

  if (error || !data?.user || !data?.session) {
    await writeAuditLogBestEffort("LOGIN_FAILED", null, null, meta, {
      provider: "apple",
      reason: "INVALID_APPLE_ID_TOKEN"
    });
    throw authError("Token đăng nhập Apple không hợp lệ hoặc đã hết hạn", HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.AUTH_INVALID_TOKEN);
  }

  const user = data.user;
  const session = data.session;
  const tokenEmail = user.email?.trim().toLowerCase() || null;

  const { data: existingData, error: loadError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (loadError) handleSupabaseError(loadError, "Failed to load apple profile");

  const existing = (existingData ?? null) as (Profile & { deleted_at?: string | null }) | null;

  if (existing && (existing.status === "suspended" || existing.deleted_at != null)) {
    await revokeSessionBestEffort(session.access_token, user.id);
    await writeAuditLogBestEffort("LOGIN_FAILED", user.id, existing.role, meta, {
      provider: "apple",
      reason: existing.status === "suspended" ? "SUSPENDED" : "DELETED"
    });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (tokenEmail && (!existing || existing.email?.trim().toLowerCase() !== tokenEmail)) {
    const emailQuery = supabaseAdmin.from("profiles").select("id").eq("email", tokenEmail);
    if (typeof emailQuery.neq === "function") {
      const { data: emailOwner, error: emailOwnerError } = await emailQuery.neq("id", user.id).maybeSingle();
      if (emailOwnerError) handleSupabaseError(emailOwnerError, "Failed to check apple email owner");
      if (emailOwner && (emailOwner as { id?: string }).id !== user.id) {
        throw new AppError(
          "Email Apple này đã thuộc một tài khoản MIO khác. Vui lòng đăng nhập bằng tài khoản hiện có.",
          HTTP_STATUS.CONFLICT,
          ERROR_CODES.RESOURCE_CONFLICT
        );
      }
    }
  }

  const resolvedEmail = tokenEmail ?? existing?.email?.trim().toLowerCase() ?? null;
  const isPrivateRelay = isPrivateRelayEmail(resolvedEmail);
  const requestedFullName = body.full_name?.trim() || null;
  const userMetadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metadataFullName = metadataText(userMetadata, "full_name", "name");
  const lastLoginAt = new Date().toISOString();
  const providerMetadata = compactObject({
    auth_provider: "apple",
    apple_email: resolvedEmail,
    apple_is_private_relay: isPrivateRelay,
    apple_full_name: requestedFullName ?? metadataFullName ?? undefined,
    apple_email_verified: user.email_confirmed_at ? true : userMetadata.email_verified === true ? true : undefined
  });

  let profile: Profile & { deleted_at?: string | null };

  if (!existing) {
    const fallbackName = resolvedEmail && !isPrivateRelay ? resolvedEmail.split("@")[0] : null;
    const initialFullName = requestedFullName ?? metadataFullName ?? fallbackName ?? "Apple user";

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("profiles")
      .insert({
        id: user.id,
        role: "customer",
        email: resolvedEmail,
        full_name: initialFullName,
        status: "active",
        auth_provider: "apple",
        last_login_at: lastLoginAt,
        metadata: providerMetadata
      })
      .select("*")
      .single();

    if (insertError) handleSupabaseError(insertError, "Failed to create apple profile");
    profile = inserted as Profile & { deleted_at?: string | null };
  } else {
    const updatePayload: Record<string, unknown> = {
      auth_provider: "apple",
      last_login_at: lastLoginAt,
      metadata: {
        ...(existing.metadata ?? {}),
        ...providerMetadata
      }
    };

    if (tokenEmail && !existing.email) {
      updatePayload.email = tokenEmail;
    }
    if (requestedFullName && isEmptyOrPlaceholderFullName(existing.full_name, resolvedEmail)) {
      updatePayload.full_name = requestedFullName;
    } else if (!existing.full_name && metadataFullName) {
      updatePayload.full_name = metadataFullName;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from("profiles")
      .update(updatePayload)
      .eq("id", user.id)
      .select("*")
      .single();

    if (updateError) handleSupabaseError(updateError, "Failed to update apple profile");
    profile = updated as Profile & { deleted_at?: string | null };
  }

  if (profile.status === "suspended" || profile.deleted_at != null) {
    await revokeSessionBestEffort(session.access_token, user.id);
    await writeAuditLogBestEffort("LOGIN_FAILED", user.id, profile.role, meta, {
      provider: "apple",
      reason: profile.status === "suspended" ? "SUSPENDED" : "DELETED"
    });
    throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
  }

  if (profile.role === "customer") {
    try {
      await supabaseAdmin
        .from("customer_profiles")
        .update({ last_login_at: lastLoginAt })
        .eq("profile_id", user.id);
    } catch {
      // Best-effort customer_profiles last_login_at sync
    }
  }

  const context = await loadContext(user.id, profile.role);

  await writeAuditLogBestEffort("LOGIN_SUCCESS", user.id, profile.role, meta, {
    provider: "apple",
    is_private_relay: isPrivateRelay
  });

  return {
    user: {
      id: user.id,
      email: user.email ?? profile.email ?? "",
      phone: user.phone ?? profile.phone ?? "",
      created_at: user.created_at ?? ""
    },
    profile,
    session: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at ?? null,
      token_type: session.token_type ?? "bearer"
    },
    context,
    is_private_relay: isPrivateRelay
  };
};

const requestPhoneOtp = async (body: PhoneOtpRequestBody, meta: RequestMeta): Promise<PhoneOtpSentResult> => {
  const profile = await loadProfileByPhone(body.phone, body.expected_role);
  const smsPhone = normalizePhoneForSms(profile.phone ?? body.phone);

  await assertProfileCanLoginWithPhoneOtp(profile, body.expected_role, meta, {
    phone: smsPhone,
    phase: "REQUEST"
  });
  await syncAuthUserPhoneForOtp(profile, smsPhone);

  const { error } = await supabaseAuth.auth.signInWithOtp({
    phone: smsPhone,
    options: {
      shouldCreateUser: false,
      data: {
        auth_provider: "phone_otp",
        role: profile.role
      }
    }
  });

  if (error) {
    await writeAuditLog("PHONE_OTP_FAILED", profile.id, profile.role, meta, {
      phone: smsPhone,
      reason: "OTP_SEND_FAILED",
      provider_message: error.message
    });
    throw new AppError("Không thể gửi OTP về số điện thoại này", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
  }

  await writeAuditLog("PHONE_OTP_SENT", profile.id, profile.role, meta, {
    phone: smsPhone,
    expected_role: body.expected_role ?? null
  });

  return {
    phone: smsPhone,
    channel: "sms",
    expires_in_seconds: env.PHONE_OTP_EXPIRES_SECONDS,
    otp_sent: true
  };
};

const verifyPhoneOtp = async (body: PhoneOtpVerifyBody, meta: RequestMeta): Promise<AuthResult> => {
  const profile = await loadProfileByPhone(body.phone, body.expected_role);
  const smsPhone = normalizePhoneForSms(profile.phone ?? body.phone);

  await assertProfileCanLoginWithPhoneOtp(profile, body.expected_role, meta, {
    phone: smsPhone,
    phase: "VERIFY"
  });

  const otpAttemptKey = `phone-otp:${smsPhone}`;
  await reserveAuthOtpAttempt(otpAttemptKey);

  const { data, error } = await supabaseAuth.auth.verifyOtp({
    phone: smsPhone,
    token: body.otp,
    type: "sms"
  });

  if (error || !data.user || !data.session) {
    await writeAuditLog("PHONE_OTP_FAILED", profile.id, profile.role, meta, {
      phone: smsPhone,
      reason: "OTP_VERIFY_FAILED",
      provider_message: error?.message ?? null
    });
    throw authError("Mã OTP SMS không hợp lệ hoặc đã hết hạn");
  }

  if (data.user.id !== profile.id) {
    await writeAuditLog("PHONE_OTP_FAILED", data.user.id, profile.role, meta, {
      phone: smsPhone,
      reason: "USER_MISMATCH",
      expected_user_id: profile.id
    });
    throw authError("Mã OTP SMS không hợp lệ hoặc đã hết hạn");
  }

  await resetAuthOtpAttempts(otpAttemptKey);

  await updateLastLogin(data.user.id, profile.role);
  await writeAuditLog("PHONE_OTP_VERIFIED", data.user.id, profile.role, meta, {
    phone: smsPhone,
    expected_role: body.expected_role ?? null
  });
  await writeAuditLog("LOGIN_SUCCESS", data.user.id, profile.role, meta, {
    provider: "phone_otp",
    expected_role: body.expected_role ?? null
  });

  return buildAuthResult(data.user, data.session);
};

export const authService = {
  async registerCustomer(body: RegisterCustomerBody, meta: RequestMeta): Promise<AuthResult> {
    let createdUserId: string | null = null;
    const phone = normalizePhone(body.phone);

    try {
      const user = await createAuthUser("customer", body.email, body.password, body.full_name, phone, {
        marketing_opt_in: body.marketing_opt_in
      });
      createdUserId = user.id;

      await upsertProfile(user.id, "customer", body.email, body.full_name, phone, "active", compactObject({
        date_of_birth: body.date_of_birth,
        gender: body.gender,
        referral_code: body.referral_code,
        registration_source: "FOODSAVE_USER.html"
      }), body.marketing_opt_in);
      await upsertCustomerProfile(user.id, body, phone);

      await writeAuditLog("REGISTER_SUCCESS", user.id, "customer", meta, { channel: "customer" });

      return authService.login({
        identifier: body.email,
        password: body.password,
        expected_role: "customer"
      }, meta);
    } catch (error) {
      await deleteCreatedUser(createdUserId);
      throw error;
    }
  },

  async registerPartner(body: RegisterPartnerBody, meta: RequestMeta): Promise<AuthResult> {
    let createdUserId: string | null = null;
    const phone = normalizePhone(body.phone);
    const adminPhone = normalizePhone(body.admin_phone ?? body.phone);
    const publicHotline = body.public_hotline ? normalizePhone(body.public_hotline) : adminPhone;

    try {
      const user = await createAuthUser("partner", body.email, body.password, body.representative_name, phone, {
        business_type: body.business_type,
        store_name: body.store_name,
        legal_name: body.legal_name,
        tax_code: body.tax_code,
        admin_email: body.admin_email ?? body.email,
        admin_phone: adminPhone
      });
      createdUserId = user.id;

      await upsertProfile(user.id, "partner", body.email, body.representative_name, phone, "pending", compactObject({
        registration_source: "FOODSAVE_PARTNER.html",
        business_type: body.business_type,
        store_name: body.store_name,
        legal_name: body.legal_name,
        tax_code: body.tax_code,
        business_license_number: body.business_license_number,
        cccd_number: body.cccd_number,
        representative_title: body.representative_title,
        admin_email: body.admin_email ?? body.email,
        admin_phone: adminPhone,
        public_hotline: publicHotline
      }));

      const { data: store, error: storeError } = await supabaseAdmin
        .from("stores")
        .insert({
          owner_id: user.id,
          name: body.store_name,
          slug: uniqueSlug(body.store_name),
          description: body.description ?? null,
          hashtags: body.hashtags ?? [],
          public_hotline: publicHotline,
          legal_name: body.legal_name ?? null,
          tax_code: body.tax_code ?? null,
          address: body.address,
          district: body.district ?? null,
          city: body.city,
          latitude: body.latitude ?? null,
          longitude: body.longitude ?? null,
          status: "pending",
          onboarding_status: "pending",
          service_tier: "Starter",
          opening_hours: partnerOpeningHoursText(body.opening_schedule)
        })
        .select("*")
        .single();

      if (storeError) handleSupabaseError(storeError, "Failed to create partner store");
      if (!store) {
        throw new AppError("Không thể tạo hồ sơ cửa hàng", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
      }

      const storeId = (store as { id: string }).id;
      const maskedAccount = await upsertPartnerProfile(user.id, storeId, body, phone);

      const { error: reputationError } = await supabaseAdmin.from("seller_reputation").insert({
        seller_id: storeId
      });

      if (reputationError) handleSupabaseError(reputationError, "Failed to create seller reputation");

      const { error: applicationError } = await supabaseAdmin.from("applications").insert({
        user_id: user.id,
        type: "partner",
        org_name: body.store_name,
        contact_name: body.representative_name,
        email: body.email,
        phone,
        status: "pending",
        payload: compactObject({
          store_id: storeId,
          business_type: body.business_type,
          legal_name: body.legal_name,
          description: body.description,
          hashtags: body.hashtags,
          address: body.address,
          district: body.district,
          city: body.city,
          latitude: body.latitude,
          longitude: body.longitude,
          representative_name: body.representative_name,
          representative_title: body.representative_title,
          cccd_number: body.cccd_number,
          business_license_number: body.business_license_number,
          tax_code: body.tax_code,
          public_hotline: publicHotline,
          admin_email: body.admin_email ?? body.email,
          admin_phone: adminPhone,
          bank_name: body.bank_name,
          bank_account_number: maskedAccount ?? undefined,
          bank_account_holder: body.bank_account_holder,
          documents: body.documents,
          opening_schedule: body.opening_schedule,
          automation: partnerAutomationDefaults(body.automation)
        })
      });

      if (applicationError) handleSupabaseError(applicationError, "Failed to create partner application");

      await writeAuditLog("REGISTER_SUCCESS", user.id, "partner", meta, { channel: "partner", store_id: storeId });

      return authService.login({
        identifier: body.email,
        password: body.password,
        expected_role: "partner"
      }, meta);
    } catch (error) {
      await deleteCreatedUser(createdUserId);
      throw error;
    }
  },

  async registerCharity(body: RegisterCharityBody, meta: RequestMeta): Promise<AuthResult> {
    let createdUserId: string | null = null;
    const phone = normalizePhone(body.phone);

    try {
      const user = await createAuthUser("charity", body.email, body.password, body.representative_name, phone, {
        organization_type: body.organization_type,
        organization_name: body.organization_name
      });
      createdUserId = user.id;

      await upsertProfile(user.id, "charity", body.email, body.representative_name, phone, "pending", compactObject({
        registration_source: "FOODSAVE_CHARITY.html",
        organization_type: body.organization_type,
        organization_name: body.organization_name,
        representative_title: body.representative_title
      }));

      const { data: charity, error: charityError } = await supabaseAdmin
        .from("charity_profiles")
        .insert({
          owner_id: user.id,
          name: body.organization_name,
          slug: uniqueSlug(body.organization_name),
          phone,
          email: body.email,
          address: body.address,
          district: body.district ?? null,
          city: body.city,
          beneficiaries_count: body.beneficiaries_count,
          status: "pending"
        })
        .select("*")
        .single();

      if (charityError) handleSupabaseError(charityError, "Failed to create charity profile");
      if (!charity) {
        throw new AppError("Không thể tạo hồ sơ tổ chức từ thiện", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
      }

      const { error: applicationError } = await supabaseAdmin.from("applications").insert({
        user_id: user.id,
        type: "charity",
        org_name: body.organization_name,
        contact_name: body.representative_name,
        email: body.email,
        phone,
        status: "pending",
        payload: compactObject({
          charity_id: (charity as { id: string }).id,
          organization_type: body.organization_type,
          representative_title: body.representative_title,
          beneficiaries_count: body.beneficiaries_count,
          meals_per_day: body.meals_per_day,
          volunteer_count: body.volunteer_count,
          service_radius_km: body.service_radius_km,
          address: body.address,
          district: body.district,
          city: body.city
        })
      });

      if (applicationError) handleSupabaseError(applicationError, "Failed to create charity application");

      await writeAuditLog("REGISTER_SUCCESS", user.id, "charity", meta, { channel: "charity", charity_id: (charity as { id: string }).id });

      return authService.login({
        identifier: body.email,
        password: body.password,
        expected_role: "charity"
      }, meta);
    } catch (error) {
      await deleteCreatedUser(createdUserId);
      throw error;
    }
  },

  async startGoogleOAuth(body: GoogleOAuthStartBody, meta: RequestMeta): Promise<GoogleOAuthStartResult> {
    return startOAuth("google", body, meta) as Promise<GoogleOAuthStartResult>;
  },

  async requestGoogleOtp(body: GoogleOtpRequestBody, meta: RequestMeta): Promise<GoogleOtpSentResult> {
    return requestOAuthOtp("google", body, meta) as Promise<GoogleOtpSentResult>;
  },

  async verifyGoogleOtp(body: GoogleOtpVerifyBody, meta: RequestMeta): Promise<AuthResult> {
    return verifyOAuthOtp("google", body, meta);
  },

  async startFacebookOAuth(body: FacebookOAuthStartBody, meta: RequestMeta): Promise<FacebookOAuthStartResult> {
    return startOAuth("facebook", body, meta) as Promise<FacebookOAuthStartResult>;
  },

  async completeFacebookOAuth(body: FacebookOAuthCallbackBody, meta: RequestMeta): Promise<AuthResult> {
    return completeFacebookOAuthCallback(body, meta);
  },

  async startAppleOAuth(body: AppleOAuthStartBody, meta: RequestMeta = { ipAddress: null, userAgent: null }): Promise<AppleOAuthStartResult> {
    return startAppleOAuthFlow(body, meta);
  },

  async verifyAppleIdentityToken(body: AppleVerifyBody, meta: RequestMeta = { ipAddress: null, userAgent: null }): Promise<AppleVerifyResult> {
    return verifyAppleIdentityTokenFlow(body, meta);
  },

  async requestPhoneOtp(body: PhoneOtpRequestBody, meta: RequestMeta): Promise<PhoneOtpSentResult> {
    return requestPhoneOtp(body, meta);
  },

  async verifyPhoneOtp(body: PhoneOtpVerifyBody, meta: RequestMeta): Promise<AuthResult> {
    return verifyPhoneOtp(body, meta);
  },

  async login(body: LoginBody, meta: RequestMeta): Promise<AuthResult> {
    let resolvedEmail = "";
    let failureAudited = false;

    try {
      resolvedEmail = await resolveEmailFromIdentifier(body.identifier, body.expected_role);
      const { user, session } = await signInWithEmailPassword(resolvedEmail, body.password);
      const profile = await loadProfile(user.id);

      if (body.expected_role && profile.role !== body.expected_role) {
        await writeAuditLog("LOGIN_FAILED", user.id, profile.role, meta, {
          reason: "ROLE_MISMATCH",
          expected_role: body.expected_role
        });
        failureAudited = true;
        throw new AppError("Tài khoản không thuộc đúng cổng đăng nhập", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
      }

      if (profile.status === "suspended") {
        await writeAuditLog("LOGIN_FAILED", user.id, profile.role, meta, { reason: "SUSPENDED" });
        failureAudited = true;
        throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
      }

      await updateLastLogin(user.id, profile.role);
      await writeAuditLog("LOGIN_SUCCESS", user.id, profile.role, meta, { expected_role: body.expected_role ?? null });

      return buildAuthResult(user, session);
    } catch (error) {
      if (!failureAudited) {
        await writeAuditLog("LOGIN_FAILED", null, body.expected_role ?? null, meta, {
          identifier: resolvedEmail || body.identifier,
          reason: error instanceof AppError ? error.code : "AUTH_PROVIDER_ERROR"
        });
      }

      throw error;
    }
  },

  async refreshSession(body: { refresh_token: string }, meta: RequestMeta): Promise<AuthResult> {
    const { data, error } = await supabaseAuth.auth.refreshSession({
      refresh_token: body.refresh_token
    });

    if (error || !data.user || !data.session) {
      throw authError("Refresh token không hợp lệ hoặc đã hết hạn");
    }

    const profile = await loadProfile(data.user.id);
    if (profile.status === "suspended") {
      try {
        const { error: signOutError } = await supabaseAdmin.auth.admin.signOut(data.session.access_token, "local");
        if (signOutError) {
          logger.warn("Không thể thu hồi phiên của tài khoản bị tạm khóa khi refresh", { userId: data.user.id });
        }
      } catch (signOutErr) {
        logger.warn("Lỗi thu hồi phiên của tài khoản bị tạm khóa khi refresh", { userId: data.user.id, error: signOutErr });
      }
      await writeAuditLog("LOGIN_FAILED", data.user.id, profile.role, meta, {
        reason: "SUSPENDED",
        phase: "TOKEN_REFRESH"
      });
      throw new AppError("Tài khoản đã bị tạm khóa", HTTP_STATUS.FORBIDDEN, ERROR_CODES.AUTH_FORBIDDEN);
    }

    await writeAuditLog("TOKEN_REFRESH", data.user.id, profile.role, meta);

    return buildAuthResult(data.user, data.session);
  },

  async requestPasswordReset(body: PasswordResetBody, meta: RequestMeta): Promise<{ sent: true }> {
    let email = "";

    try {
      email = await resolveEmailFromIdentifier(body.identifier);
    } catch (error) {
      await writeAuditLog("PASSWORD_RESET_REQUESTED", null, null, meta, {
        identifier: body.identifier,
        result: "ACCOUNT_NOT_DISCLOSED"
      });
      return { sent: true };
    }

    const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, {
      redirectTo: env.PASSWORD_RESET_REDIRECT_URL
    });

    if (error) {
      throw new AppError("Không thể gửi email đặt lại mật khẩu", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
    }

    await writeAuditLog("PASSWORD_RESET_REQUESTED", null, null, meta, { email });
    return { sent: true };
  },

  async logout(accessToken: string, userId: string, role: UserRole, meta: RequestMeta): Promise<{ revoked: true }> {
    const { error } = await supabaseAdmin.auth.admin.signOut(accessToken, "local");

    if (error) {
      throw new AppError("Không thể đăng xuất phiên hiện tại", HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_SERVER_ERROR);
    }

    await writeAuditLog("LOGOUT", userId, role, meta);
    return { revoked: true };
  }
};
