/**
 * Hợp đồng kiểu dữ liệu đồng bộ 100% với backend /api/v1 & docs/api/openapi.json (Waves 1–8).
 */

export type UserRole = "customer" | "partner" | "charity" | "admin";
export type MobilePlatform = "ios" | "android";
export type PushProvider = "fcm" | "apns";
export type FreshnessLabel = "green" | "yellow" | "red";
export type OrderStatus =
  | "awaiting_payment"
  | "pending"
  | "confirmed"
  | "ready"
  | "completed"
  | "cancelled"
  | "no_show";
export type PaymentMethod = "momo" | "simulated";
export type ComplaintReasonCode = "wrong_item" | "spoiled_expired" | "missing_items" | "other";

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface PaginatedData<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface AppConfigData {
  min_version_ios: string;
  min_version_android: string;
  latest_version: string;
  maintenance_mode: boolean;
  feature_flags: Record<string, boolean>;
  enabled_payment_methods: PaymentMethod[];
  update: {
    required: boolean;
    recommended: boolean;
  };
}

export interface AuthUserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: "pending" | "active" | "suspended";
}

export interface AuthSessionTokens {
  access_token: string;
  refresh_token: string;
  expires_at?: number | null;
  user: AuthUserProfile;
}

export interface DeletionBlocker {
  code: string;
  message: string;
  count?: number;
  balance_cents?: number;
}

export interface DeletionCheckData {
  eligible: boolean;
  blockers: DeletionBlocker[];
}

export interface DeleteAccountResultData {
  deleted: true;
  deleted_at: string;
  retained_accounting_records: true;
}

export interface StoreSummary {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string | null;
  address: string;
  district?: string | null;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  rating?: number;
  is_open?: boolean;
  opening_hours?: string | null;
  distance_km?: number | null;
}

export interface ProductItem {
  id: string;
  store_id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  image_url?: string | null;
  original_price_cents: number;
  sale_price_cents: number;
  discount_percent?: number;
  quantity_available: number;
  label: FreshnessLabel;
  expires_at?: string | null;
  pickup_window?: string | null;
  store?: StoreSummary | null;
  distance_km?: number | null;
}

export interface VoucherItem {
  id: string;
  code: string;
  title?: string;
  description?: string | null;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_cents?: number;
  max_discount_cents?: number | null;
  expires_at?: string | null;
}

export interface CartItemRow {
  id: string;
  product_id: string;
  quantity: number;
  product?: ProductItem;
}

export interface CartData {
  items: CartItemRow[];
  subtotal_cents: number;
  store_id?: string | null;
}

export interface OrderItemSummary {
  id: string;
  product_id: string;
  product_name: string;
  unit_price_cents: number;
  original_unit_price_cents?: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  customer_id: string;
  store_id: string;
  status: OrderStatus;
  payment_method: string;
  payment_status?: "pending" | "paid" | "refunded" | "failed";
  total_cents: number;
  discount_cents?: number;
  pickup_code?: string | null;
  qr_code?: string | null;
  pickup_deadline?: string | null;
  pay_deadline?: string | null;
  created_at: string;
  updated_at?: string;
  store?: StoreSummary | null;
  items?: OrderItemSummary[];
}

export interface MomoPaymentInitData {
  order: OrderRecord;
  payment: {
    pay_url?: string | null;
    deeplink?: string | null;
    qr_code_url?: string | null;
    provider?: string;
    simulated?: boolean;
  };
}

export interface CancelPreviewData {
  can_cancel: boolean;
  refund_percent: number;
  refund_cents: number;
  penalty_cents: number;
  reason?: string;
}

export interface OrderChatMessage {
  id: string;
  order_id: string;
  sender_id: string;
  sender_role: "customer" | "partner" | "admin";
  body: string;
  created_at: string;
  read_at?: string | null;
}

export interface ComplaintRecord {
  id: string;
  order_id: string;
  reason_code: ComplaintReasonCode;
  issue: string;
  status: "open" | "in_review" | "resolved" | "rejected";
  image_urls: string[];
  resolution?: string | null;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  body: string;
  related_type?: string | null;
  related_id?: string | null;
  read_at?: string | null;
  created_at: string;
}

export interface CustomerTrustData {
  trust_score?: number;
  no_show_count?: number;
  red_label_banned_until?: string | null;
  wallet_balance_cents?: number;
}

export interface EcoImpactData {
  meals_saved: number;
  food_kg_saved: number;
  co2_kg_saved: number;
  money_saved_cents: number;
}
