import type {
  FreshnessLabel,
  PaginatedData,
  ProductItem,
  StoreSummary,
  VoucherItem
} from "../types/api";
import { apiRequest } from "./apiClient";

export type ProductSortOption =
  | "nearest"
  | "urgent"
  | "discount"
  | "price_low"
  | "price_high"
  | "rating"
  | "newest";

export interface ListProductsParams {
  page?: number;
  limit?: number;
  label?: FreshnessLabel;
  search?: string;
  category?: string;
  store_id?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  sort?: ProductSortOption;
}

export interface ListStoresParams {
  page?: number;
  limit?: number;
  search?: string;
  district?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  open?: boolean;
}

export interface OrderPolicyLabelRule {
  pay_minutes: number;
  pickup_minutes: number;
  cancel_free_before_pickup_minutes: number;
}

export interface OrderPolicyData {
  labels: Record<FreshnessLabel, OrderPolicyLabelRule>;
  grace_cancel_minutes: number;
  no_show_ban_count: number;
  no_show_window_days: number;
  red_ban_days: number;
  complaint: {
    window_hours_cooked: number;
    window_hours_other: number;
    store_response_hours: number;
  };
  reputation: {
    initial: number;
    pickup_success: number;
    no_show: number;
    late_cancel: number;
    false_complaint: number;
    blocked_below: number;
  };
}

interface RawBackendProduct extends Partial<ProductItem> {
  id: string;
  store_id: string;
  name: string;
  label: FreshnessLabel;
  price_cents?: number;
  stock_quantity?: number;
  stores?: StoreSummary | null;
}

interface RawBackendVoucher extends Partial<VoucherItem> {
  id: string;
  code: string;
  name?: string;
  percent_off?: number | null;
  fixed_discount_cents?: number | null;
}

const URGENCY_RANK: Record<FreshnessLabel, number> = {
  red: 0,
  yellow: 1,
  green: 2
};

export function computeDiscountPercent(original: number, sale: number): number {
  if (!Number.isFinite(original) || !Number.isFinite(sale) || original <= 0 || sale >= original) {
    return 0;
  }
  if (sale <= 0) {
    return 100;
  }
  const raw = Math.round(((original - sale) / original) * 100);
  return Math.min(100, Math.max(0, raw));
}

function normalizeProduct(raw: RawBackendProduct): ProductItem {
  const salePrice = raw.sale_price_cents ?? raw.price_cents ?? 0;
  const originalPrice = raw.original_price_cents ?? salePrice;
  const store = raw.store ?? raw.stores ?? null;
  const distanceKm = raw.distance_km ?? store?.distance_km ?? null;
  const discountPercent =
    typeof raw.discount_percent === "number" && Number.isFinite(raw.discount_percent)
      ? Math.min(100, Math.max(0, Math.round(raw.discount_percent)))
      : computeDiscountPercent(originalPrice, salePrice);

  return {
    id: raw.id,
    store_id: raw.store_id,
    name: raw.name,
    description: raw.description ?? null,
    category: raw.category ?? null,
    image_url: raw.image_url ?? null,
    original_price_cents: originalPrice,
    sale_price_cents: salePrice,
    discount_percent: discountPercent,
    quantity_available: raw.quantity_available ?? raw.stock_quantity ?? 0,
    label: raw.label,
    expires_at: raw.expires_at ?? null,
    pickup_window: raw.pickup_window ?? null,
    store,
    distance_km: distanceKm
  };
}

function normalizeVoucher(raw: RawBackendVoucher): VoucherItem {
  const isPercent =
    raw.discount_type === "percent" ||
    (raw.discount_type === undefined && typeof raw.percent_off === "number" && raw.percent_off > 0);
  const discountValue =
    typeof raw.discount_value === "number"
      ? raw.discount_value
      : isPercent
        ? (raw.percent_off ?? 0)
        : (raw.fixed_discount_cents ?? 0);

  return {
    id: raw.id,
    code: raw.code,
    title: raw.title ?? raw.name,
    description: raw.description ?? null,
    discount_type: isPercent ? "percent" : "fixed",
    discount_value: discountValue,
    min_order_cents: raw.min_order_cents,
    max_discount_cents: raw.max_discount_cents ?? null,
    expires_at: raw.expires_at ?? null
  };
}

function getEffectiveDistance(item: ProductItem): number | null {
  const candidate = item.distance_km ?? item.store?.distance_km;
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : null;
}

function getEffectiveDiscount(item: ProductItem): number {
  if (typeof item.discount_percent === "number" && Number.isFinite(item.discount_percent)) {
    return item.discount_percent;
  }
  return computeDiscountPercent(item.original_price_cents, item.sale_price_cents);
}

/**
 * Sắp xếp ưu đãi theo mức độ khẩn cấp: Nhãn Đỏ -> Nhãn Vàng -> Nhãn Xanh,
 * sau đó ưu tiên khoảng cách gần hơn và phần trăm giảm giá sâu hơn.
 */
export function sortDealsByUrgency(items: readonly ProductItem[]): ProductItem[] {
  return [...items].sort((a, b) => {
    const rankDiff = (URGENCY_RANK[a.label] ?? 9) - (URGENCY_RANK[b.label] ?? 9);
    if (rankDiff !== 0) return rankDiff;

    const distA = getEffectiveDistance(a);
    const distB = getEffectiveDistance(b);
    if (distA !== null && distB !== null && distA !== distB) {
      return distA - distB;
    }
    if (distA !== null && distB === null) return -1;
    if (distA === null && distB !== null) return 1;

    const discountDiff = getEffectiveDiscount(b) - getEffectiveDiscount(a);
    if (discountDiff !== 0) return discountDiff;

    return a.sale_price_cents - b.sale_price_cents;
  });
}

export async function listProducts(params: ListProductsParams = {}): Promise<PaginatedData<ProductItem>> {
  const data = await apiRequest<PaginatedData<RawBackendProduct>>("/catalog/products", {
    method: "GET",
    auth: false,
    query: {
      page: params.page,
      limit: params.limit,
      label: params.label,
      search: params.search?.trim() || undefined,
      category: params.category?.trim() || undefined,
      store_id: params.store_id,
      lat: params.lat,
      lng: params.lng,
      radius_km: params.radius_km,
      sort: params.sort
    }
  });

  return {
    items: (data.items ?? []).map(normalizeProduct),
    pagination: data.pagination
  };
}

export async function getProduct(id: string): Promise<ProductItem> {
  const data = await apiRequest<RawBackendProduct>(`/catalog/products/${encodeURIComponent(id)}`, {
    method: "GET",
    auth: false
  });
  return normalizeProduct(data);
}

export async function listStores(params: ListStoresParams = {}): Promise<PaginatedData<StoreSummary>> {
  return apiRequest<PaginatedData<StoreSummary>>("/catalog/stores", {
    method: "GET",
    auth: false,
    query: {
      page: params.page,
      limit: params.limit,
      search: params.search?.trim() || undefined,
      district: params.district?.trim() || undefined,
      lat: params.lat,
      lng: params.lng,
      radius_km: params.radius_km,
      open: params.open
    }
  });
}

export async function getStore(id: string): Promise<StoreSummary> {
  return apiRequest<StoreSummary>(`/catalog/stores/${encodeURIComponent(id)}`, {
    method: "GET",
    auth: false
  });
}

export async function listVouchers(storeId?: string): Promise<VoucherItem[]> {
  const data = await apiRequest<RawBackendVoucher[] | { items: RawBackendVoucher[] }>("/catalog/vouchers", {
    method: "GET",
    auth: false,
    query: storeId ? { store_id: storeId } : undefined
  });

  const rows = Array.isArray(data) ? data : (data.items ?? []);
  return rows.map(normalizeVoucher);
}

export async function getOrderPolicy(): Promise<OrderPolicyData> {
  return apiRequest<OrderPolicyData>("/catalog/policy", {
    method: "GET",
    auth: false
  });
}
