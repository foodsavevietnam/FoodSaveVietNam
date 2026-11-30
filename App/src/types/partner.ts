import type { ComplaintRecord, OrderRecord, ProductItem } from "./api";

export type FoodGroup = "cooked" | "fresh" | "packaged";
export type ComplaintRespondAction = "accept" | "dispute";

export interface PartnerDashboardData {
  store?: {
    id: string;
    name: string;
    address?: string;
    is_open?: boolean;
    status?: string;
  } | null;
  orders_pending?: number;
  orders_ready?: number;
  orders_completed_today?: number;
  revenue_today_cents?: number;
  open_complaints?: number;
  active_products?: number;
}

export interface PartnerCustomerEtaData {
  available: boolean;
  distance_km?: number | null;
  eta_minutes?: number | null;
  updated_at?: string | null;
}

export interface PartnerPayoutAccountSummary {
  id?: string;
  bank_name: string;
  account_holder_name: string;
  account_last4?: string;
  masked_account_number?: string;
  status: "pending" | "verified" | "rejected" | string;
}

export interface PartnerLedgerEntry {
  id: string;
  entry_type: string;
  amount_cents: number;
  order_id?: string | null;
  created_at: string;
  note?: string | null;
}

export interface PartnerWithdrawalRecord {
  id: string;
  store_id: string;
  amount_cents: number;
  status: "requested" | "approved" | "processing" | "paid" | "rejected" | "cancelled" | string;
  created_at: string;
  updated_at?: string | null;
  note?: string | null;
}

export interface PartnerWalletData {
  store_id: string;
  balance_cents: number;
  pending_cents?: number;
  entries: PartnerLedgerEntry[];
  withdrawals: PartnerWithdrawalRecord[];
  payout_account: PartnerPayoutAccountSummary | null;
}

export interface CreatePartnerProductInput {
  name: string;
  description?: string;
  image_url?: string | null;
  image_urls?: string[];
  category: string;
  food_group?: FoodGroup;
  original_price_cents: number;
  expires_at: string;
  stock_quantity: number;
  estimated_weight_kg?: number | null;
  servings_count?: number | null;
  metadata?: Record<string, unknown>;
  is_active?: boolean;
}

export interface UpdatePartnerProductInput {
  name?: string;
  description?: string;
  image_url?: string | null;
  image_urls?: string[];
  category?: string;
  food_group?: FoodGroup;
  original_price_cents?: number;
  expires_at?: string;
  stock_quantity?: number;
  estimated_weight_kg?: number | null;
  servings_count?: number | null;
  metadata?: Record<string, unknown>;
  is_active?: boolean;
}

export type PartnerHandoffQrPayload =
  | {
      kind: "order";
      orderId?: string;
      orderNumber?: string;
      pickupCode?: string;
      qrCode?: string;
    }
  | {
      kind: "donation";
      donationId: string;
      donationCode?: string;
      pickupCode: string;
    };

export type PartnerOrderItem = OrderRecord;
export interface PartnerProductItem extends ProductItem {
  food_group?: FoodGroup;
  metadata?: Record<string, unknown>;
  image_urls?: string[];
  is_active?: boolean;
  estimated_weight_kg?: number | null;
  servings_count?: number | null;
}
export type PartnerComplaintItem = ComplaintRecord;
