import { supabaseAdmin } from "../config/supabase";
import { ERROR_CODES } from "../constants/errors";
import { HTTP_STATUS } from "../constants/http";
import type { CharityOnboardingBody, PartnerOnboardingBody } from "../schemas/onboardingSchemas";
import type { ProfileStatus } from "../types/domain";
import { AppError } from "../utils/appError";
import { handleSupabaseError } from "./supabaseService";

export interface OnboardingActor {
  id: string;
  email?: string | null;
  role: string;
  status: string;
}

const CHARITY_GEO_COLUMNS = ["latitude", "longitude", "service_radius_km"] as const;

const assertCanSubmitOnboarding = (actor: OnboardingActor): void => {
  if (actor.role === "admin") {
    throw new AppError(
      "Admin accounts cannot submit partner or charity onboarding",
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.AUTH_FORBIDDEN
    );
  }
  if (actor.status === "suspended") {
    throw new AppError(
      "Suspended accounts cannot submit onboarding",
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.AUTH_FORBIDDEN
    );
  }
};

const normalizeEmail = (value?: string | null): string | null => {
  const trimmed = String(value || "").trim().toLowerCase();
  return trimmed || null;
};

const normalizeOptionalText = (value?: string | null): string | null => {
  const trimmed = String(value || "").trim();
  return trimmed || null;
};

const slugify = (value: string, fallbackPrefix: string, id: string): string => {
  const base = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const suffix = id.replace(/-/g, "").slice(0, 8) || "mio";
  return `${base || fallbackPrefix}-${suffix}`;
};

const isMissingColumnError = (error: { code?: string; message?: string } | null | undefined, columns?: readonly string[]): boolean => {
  if (!error) return false;
  const code = String(error.code || "");
  const message = String(error.message || "");
  const isSchemaCode = code === "42703" || code === "PGRST204" || /column/i.test(message);
  if (!isSchemaCode) return false;
  if (!columns || columns.length === 0) return true;
  return columns.some((column) => message.includes(column));
};

const stripCharityGeoColumns = (payload: Record<string, unknown>): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...payload };
  const geo: Record<string, unknown> = {};
  for (const column of CHARITY_GEO_COLUMNS) {
    if (Object.prototype.hasOwnProperty.call(copy, column)) {
      geo[column] = copy[column];
      delete copy[column];
    }
  }
  const existingMeta =
    copy.metadata && typeof copy.metadata === "object" && !Array.isArray(copy.metadata)
      ? (copy.metadata as Record<string, unknown>)
      : {};
  copy.metadata = { ...existingMeta, location: geo };
  return copy;
};

const pickAllowed = (payload: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined) {
      out[key] = payload[key];
    }
  }
  return out;
};

export const onboardingService = {
  async submitPartnerOnboarding(actor: OnboardingActor, body: PartnerOnboardingBody) {
    assertCanSubmitOnboarding(actor);

    const email = normalizeEmail(body.email) ?? normalizeEmail(actor.email);
    const phone = normalizeOptionalText(body.phone);
    const fullName =
      normalizeOptionalText(body.full_name) ??
      normalizeOptionalText(body.representative_name) ??
      body.store_name;
    const isExistingActivePartner = actor.role === "partner" && actor.status === "active";
    const nextProfileStatus: ProfileStatus = isExistingActivePartner ? "active" : "pending";
    const baseMetadata = body.metadata ?? {};

    // 1. Upsert profiles (never elevates to admin, never touches points/rank/red_ban_until)
    const profilePayload: Record<string, unknown> = {
      id: actor.id,
      role: "partner",
      email,
      full_name: fullName,
      phone,
      status: nextProfileStatus,
      metadata: {
        ...baseMetadata,
        role: "partner",
        store_name: body.store_name,
        business_type: body.business_type || "other",
        tax_code: body.tax_code || "",
        cccd_number: body.cccd_number || "",
        onboarding_status: nextProfileStatus
      },
      ...(body.terms_accepted_at ? { terms_accepted_at: body.terms_accepted_at } : {})
    };

    let { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" })
      .select("*")
      .single();

    if (profileError && isMissingColumnError(profileError)) {
      const compatible = pickAllowed(profilePayload, ["id", "role", "full_name", "phone", "status", "metadata"]);
      ({ data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .upsert(compatible, { onConflict: "id" })
        .select("*")
        .single());
    }
    if (profileError) handleSupabaseError(profileError, "Failed to save partner profile");

    // 2. Lookup & upsert store by owner_id (never overwrites is_verified, commission_rate, rating, or active status)
    const { data: existingStores, error: findStoreError } = await supabaseAdmin
      .from("stores")
      .select("*")
      .eq("owner_id", actor.id)
      .limit(1);

    if (findStoreError) handleSupabaseError(findStoreError, "Failed to lookup partner store");
    const existingStore = Array.isArray(existingStores) ? (existingStores[0] as Record<string, unknown> | undefined) : undefined;

    const mutableStoreFields: Record<string, unknown> = {
      name: body.store_name,
      address: normalizeOptionalText(body.address) ?? "Chưa cập nhật địa chỉ",
      city: normalizeOptionalText(body.city) ?? "TP.HCM",
      ...(body.district !== undefined ? { district: normalizeOptionalText(body.district) } : {}),
      ...(body.latitude !== undefined ? { latitude: body.latitude } : {}),
      ...(body.longitude !== undefined ? { longitude: body.longitude } : {}),
      ...(body.description !== undefined ? { description: normalizeOptionalText(body.description) } : {}),
      ...(body.hashtags !== undefined ? { hashtags: body.hashtags } : {}),
      ...(body.public_hotline !== undefined ? { public_hotline: normalizeOptionalText(body.public_hotline) } : {}),
      ...(body.legal_name !== undefined ? { legal_name: normalizeOptionalText(body.legal_name) } : {}),
      ...(body.tax_code !== undefined ? { tax_code: normalizeOptionalText(body.tax_code) } : {}),
      ...(body.logo_url !== undefined ? { logo_url: normalizeOptionalText(body.logo_url) } : {}),
      ...(body.cover_url !== undefined ? { cover_url: normalizeOptionalText(body.cover_url) } : {}),
      ...(body.service_tier !== undefined ? { service_tier: normalizeOptionalText(body.service_tier) ?? "Starter" } : {}),
      ...(body.opening_hours !== undefined ? { opening_hours: normalizeOptionalText(body.opening_hours) } : {}),
      ...(body.opening_schedule !== undefined ? { opening_schedule: body.opening_schedule } : {}),
      ...(body.charity_transfer_enabled !== undefined ? { charity_transfer_enabled: body.charity_transfer_enabled } : {})
    };

    const writeStore = async (payload: Record<string, unknown>) => {
      if (existingStore?.id) {
        return supabaseAdmin
          .from("stores")
          .update(payload)
          .eq("id", String(existingStore.id))
          .select("*")
          .single();
      }
      return supabaseAdmin
        .from("stores")
        .insert(payload)
        .select("*")
        .single();
    };

    const storePayload: Record<string, unknown> = existingStore?.id
      ? {
          ...mutableStoreFields,
          ...(existingStore.status === "rejected"
            ? { status: "pending", onboarding_status: "pending" }
            : {})
        }
      : {
          owner_id: actor.id,
          slug: normalizeOptionalText(body.slug) ?? slugify(body.store_name, "store", actor.id),
          service_tier: "Starter",
          ...mutableStoreFields,
          is_verified: false,
          is_open: true,
          status: "pending",
          onboarding_status: "pending"
        };

    let { data: store, error: storeError } = await writeStore(storePayload);
    if (storeError && isMissingColumnError(storeError)) {
      const compatible = pickAllowed(storePayload, [
        "owner_id",
        "name",
        "slug",
        "address",
        "district",
        "city",
        "latitude",
        "longitude",
        "logo_url",
        "service_tier",
        "is_verified",
        "is_open",
        "opening_hours",
        "opening_schedule",
        "charity_transfer_enabled",
        "status"
      ]);
      ({ data: store, error: storeError } = await writeStore(compatible));
    }
    if (storeError) handleSupabaseError(storeError, "Failed to save partner store");

    // 3. Upsert partner_profiles keeping onboarding_status if already active
    const { data: existingPartnerRows, error: findPartnerError } = await supabaseAdmin
      .from("partner_profiles")
      .select("profile_id, onboarding_status")
      .eq("profile_id", actor.id)
      .limit(1);

    if (findPartnerError) handleSupabaseError(findPartnerError, "Failed to lookup partner details");
    const existingPartner = Array.isArray(existingPartnerRows)
      ? (existingPartnerRows[0] as { onboarding_status?: string } | undefined)
      : undefined;
    const nextOnboardingStatus: ProfileStatus =
      existingPartner?.onboarding_status === "active" && isExistingActivePartner ? "active" : "pending";

    const storeRecord = store as Record<string, unknown> | null;
    const partnerProfilePayload: Record<string, unknown> = {
      profile_id: actor.id,
      store_id: storeRecord?.id ?? null,
      email,
      phone,
      representative_name: normalizeOptionalText(body.representative_name) ?? fullName,
      representative_title: normalizeOptionalText(body.representative_title),
      cccd_number: normalizeOptionalText(body.cccd_number),
      legal_name: normalizeOptionalText(body.legal_name) ?? body.store_name,
      tax_code: normalizeOptionalText(body.tax_code),
      business_license_number: normalizeOptionalText(body.business_license_number),
      business_type: normalizeOptionalText(body.business_type) ?? "other",
      public_hotline: normalizeOptionalText(body.public_hotline) ?? phone,
      admin_email: normalizeEmail(body.admin_email) ?? email,
      admin_phone: normalizeOptionalText(body.admin_phone) ?? phone,
      bank_name: normalizeOptionalText(body.bank_name),
      bank_account_number: normalizeOptionalText(body.bank_account_number),
      bank_account_holder: normalizeOptionalText(body.bank_account_holder),
      documents: body.documents ?? {},
      opening_schedule: body.opening_schedule ?? [],
      automation: body.automation ?? { dynamicPricing: true, charityTransfer: true },
      onboarding_status: nextOnboardingStatus,
      ...(body.terms_accepted_at ? { terms_accepted_at: body.terms_accepted_at } : {}),
      metadata: baseMetadata
    };

    let { data: partnerProfile, error: partnerProfileError } = await supabaseAdmin
      .from("partner_profiles")
      .upsert(partnerProfilePayload, { onConflict: "profile_id" })
      .select("*")
      .single();

    if (partnerProfileError && isMissingColumnError(partnerProfileError)) {
      const compatible = pickAllowed(partnerProfilePayload, [
        "profile_id",
        "store_id",
        "email",
        "phone",
        "representative_name",
        "business_type",
        "onboarding_status",
        "metadata"
      ]);
      ({ data: partnerProfile, error: partnerProfileError } = await supabaseAdmin
        .from("partner_profiles")
        .upsert(compatible, { onConflict: "profile_id" })
        .select("*")
        .single());
    }
    if (partnerProfileError) handleSupabaseError(partnerProfileError, "Failed to save partner details");

    return {
      profile,
      store,
      partner_profile: partnerProfile
    };
  },

  async submitCharityOnboarding(actor: OnboardingActor, body: CharityOnboardingBody) {
    assertCanSubmitOnboarding(actor);

    const email = normalizeEmail(body.email) ?? normalizeEmail(actor.email) ?? "";
    const phone = normalizeOptionalText(body.phone);
    const fullName =
      normalizeOptionalText(body.representative_name) ??
      normalizeOptionalText(body.full_name) ??
      body.name;
    const isExistingActiveCharity = actor.role === "charity" && actor.status === "active";
    const nextProfileStatus: ProfileStatus = isExistingActiveCharity ? "active" : "pending";
    const metadata: Record<string, unknown> = {
      ...(body.metadata ?? {}),
      role: "charity",
      ...(body.description ? { description: body.description } : {}),
      ...(body.representative_name ? { representative_name: body.representative_name } : {})
    };

    // 1. Upsert profiles (never elevates to admin, never touches points/rank/red_ban_until)
    const profilePayload: Record<string, unknown> = {
      id: actor.id,
      role: "charity",
      email: email || null,
      full_name: fullName,
      phone,
      status: nextProfileStatus,
      metadata
    };

    let { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" })
      .select("*")
      .single();

    if (profileError && isMissingColumnError(profileError)) {
      const compatible = pickAllowed(profilePayload, ["id", "role", "full_name", "phone", "status", "metadata"]);
      ({ data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .upsert(compatible, { onConflict: "id" })
        .select("*")
        .single());
    }
    if (profileError) handleSupabaseError(profileError, "Failed to save charity owner profile");

    // 2. Lookup & upsert charity_profiles by owner_id
    const { data: existingRows, error: findError } = await supabaseAdmin
      .from("charity_profiles")
      .select("*")
      .eq("owner_id", actor.id)
      .limit(1);

    if (findError) handleSupabaseError(findError, "Failed to lookup charity organization");
    const existing = Array.isArray(existingRows) ? (existingRows[0] as Record<string, unknown> | undefined) : undefined;

    const deterministicSlug = `charity-${actor.id.replace(/-/g, "")}`;
    const baseCharityFields: Record<string, unknown> = {
      name: body.name,
      email,
      phone: phone ?? "Chưa cập nhật",
      address: normalizeOptionalText(body.address) ?? "Chưa cập nhật",
      city: normalizeOptionalText(body.city) ?? "TP.HCM",
      ...(body.district !== undefined ? { district: normalizeOptionalText(body.district) } : {}),
      ...(body.avatar_url !== undefined ? { avatar_url: normalizeOptionalText(body.avatar_url) } : {}),
      ...(body.beneficiaries_count !== undefined && body.beneficiaries_count !== null
        ? { beneficiaries_count: body.beneficiaries_count }
        : {}),
      ...(body.latitude !== undefined ? { latitude: body.latitude } : {}),
      ...(body.longitude !== undefined ? { longitude: body.longitude } : {}),
      ...(body.service_radius_km !== undefined && body.service_radius_km !== null
        ? { service_radius_km: body.service_radius_km }
        : {}),
      metadata
    };

    const writeCharity = async (payload: Record<string, unknown>) => {
      if (existing?.id) {
        return supabaseAdmin
          .from("charity_profiles")
          .update(payload)
          .eq("id", String(existing.id))
          .select("*")
          .single();
      }
      return supabaseAdmin
        .from("charity_profiles")
        .insert(payload)
        .select("*")
        .single();
    };

    const charityPayload: Record<string, unknown> = existing?.id
      ? {
          ...baseCharityFields,
          slug: (typeof existing.slug === "string" && existing.slug.trim()) || deterministicSlug,
          ...(existing.status === "rejected" ? { status: "pending" } : {})
        }
      : {
          owner_id: actor.id,
          slug: deterministicSlug,
          ...baseCharityFields,
          status: "pending"
        };

    let { data: charityProfile, error: charityError } = await writeCharity(charityPayload);
    if (charityError && isMissingColumnError(charityError, CHARITY_GEO_COLUMNS)) {
      ({ data: charityProfile, error: charityError } = await writeCharity(stripCharityGeoColumns(charityPayload)));
    }
    if (charityError) handleSupabaseError(charityError, "Failed to save charity organization profile");

    return {
      profile,
      charity_profile: charityProfile
    };
  }
};
