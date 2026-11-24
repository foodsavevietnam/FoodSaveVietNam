import { z } from "zod";

const optionalTrimmedString = (max: number) =>
  z.string().trim().max(max).nullable().optional();

const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .refine((value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
    message: "Invalid email address"
  })
  .nullable()
  .optional();

const optionalCoordinate = (min: number, max: number) =>
  z.number().finite().min(min).max(max).nullable().optional();

export const partnerOnboardingBodySchema = z
  .object({
    // Representative info
    full_name: optionalTrimmedString(160),
    email: optionalEmail,
    phone: optionalTrimmedString(30),
    representative_name: optionalTrimmedString(160),
    representative_title: optionalTrimmedString(120),
    cccd_number: optionalTrimmedString(40),

    // Store info
    store_name: z.string().trim().min(1).max(200),
    slug: optionalTrimmedString(200),
    description: optionalTrimmedString(2000),
    hashtags: z.array(z.string().trim().max(60)).max(30).optional(),
    logo_url: optionalTrimmedString(2048),
    cover_url: optionalTrimmedString(2048),
    address: optionalTrimmedString(500),
    district: optionalTrimmedString(120),
    city: optionalTrimmedString(120),
    latitude: optionalCoordinate(-90, 90),
    longitude: optionalCoordinate(-180, 180),
    business_type: optionalTrimmedString(80),
    opening_hours: optionalTrimmedString(500),
    opening_schedule: z.array(z.record(z.string(), z.unknown())).max(14).optional(),
    charity_transfer_enabled: z.boolean().optional(),
    service_tier: optionalTrimmedString(60),

    // Legal / tax / contact
    legal_name: optionalTrimmedString(200),
    tax_code: optionalTrimmedString(40),
    business_license_number: optionalTrimmedString(80),
    public_hotline: optionalTrimmedString(30),
    admin_email: optionalEmail,
    admin_phone: optionalTrimmedString(30),

    // Masked finance summary & metadata
    bank_name: optionalTrimmedString(120),
    bank_account_number: optionalTrimmedString(60),
    bank_account_holder: optionalTrimmedString(160),
    documents: z.record(z.string(), z.unknown()).optional(),
    automation: z.record(z.string(), z.unknown()).optional(),
    terms_accepted_at: optionalTrimmedString(64),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

export type PartnerOnboardingBody = z.infer<typeof partnerOnboardingBodySchema>;

export const charityOnboardingBodySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    slug: optionalTrimmedString(200),
    full_name: optionalTrimmedString(160),
    email: optionalEmail,
    phone: optionalTrimmedString(30),
    avatar_url: optionalTrimmedString(2048),
    address: optionalTrimmedString(500),
    district: optionalTrimmedString(120),
    city: optionalTrimmedString(120),
    latitude: optionalCoordinate(-90, 90),
    longitude: optionalCoordinate(-180, 180),
    service_radius_km: z.number().finite().positive().max(100).nullable().optional(),
    representative_name: optionalTrimmedString(160),
    description: optionalTrimmedString(2000),
    beneficiaries_count: z.number().int().min(0).max(1_000_000).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

export type CharityOnboardingBody = z.infer<typeof charityOnboardingBodySchema>;
