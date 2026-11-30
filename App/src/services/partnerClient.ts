import type {
  ComplaintRecord,
  FreshnessLabel,
  OrderItemSummary,
  OrderRecord,
  OrderStatus,
  ProductItem,
  StoreSummary
} from "../types/api";
import type {
  ComplaintRespondAction,
  CreatePartnerProductInput,
  FoodGroup,
  PartnerComplaintItem,
  PartnerCustomerEtaData,
  PartnerDashboardData,
  PartnerHandoffQrPayload,
  PartnerLedgerEntry,
  PartnerOrderItem,
  PartnerPayoutAccountSummary,
  PartnerProductItem,
  PartnerWalletData,
  PartnerWithdrawalRecord,
  UpdatePartnerProductInput
} from "../types/partner";
import { apiRequest, generateIdempotencyKey, MobileApiError } from "./apiClient";
import { derivePickupCode } from "./offlineQrCache";
import { secureStorage } from "./secureStorage";

/**
 * Hạn mức rút tiền tối thiểu & tối đa khớp 100% với createWithdrawalBodySchema (src/routes/partnerRoutes.ts:28).
 */
export const MIN_WITHDRAWAL_CENTS = 50_000;
export const MAX_WITHDRAWAL_CENTS = 1_000_000_000;
export const PARTNER_WITHDRAW_IDEM_STORAGE_KEY = "mio_partner_withdraw_idem_v1";

export type PartnerOrderTransitionStatus =
  | "confirmed"
  | "ready"
  | "completed"
  | "cancelled"
  | "no_show";

export type PartnerImageContentType = "image/jpeg" | "image/png" | "image/webp";

export interface ProductImageUploadUrlData {
  path: string;
  token: string;
  signed_url: string;
  public_url: string;
}

export interface RespondComplaintInput {
  action: ComplaintRespondAction;
  note?: string;
  image_urls?: string[];
}

interface PendingWithdrawalIdempotencyRecord {
  amount_cents: number;
  key: string;
  created_at: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{3,128}$/;
const SAFE_CODE_REGEX = /^[A-Za-z0-9_-]{2,64}$/;
const RAW_PICKUP_CODE_REGEX = /^[A-Z0-9]{6}$/;
const JSON_PICKUP_CODE_REGEX = /^[A-Z0-9]{4,20}$/;

const ALLOWED_ORDER_TRANSITIONS = new Set<PartnerOrderTransitionStatus>([
  "confirmed",
  "ready",
  "completed",
  "cancelled",
  "no_show"
]);

const ALLOWED_ORDER_FILTER_STATUSES = new Set<OrderStatus>([
  "awaiting_payment",
  "pending",
  "confirmed",
  "ready",
  "completed",
  "cancelled",
  "no_show"
]);

const ALLOWED_IMAGE_CONTENT_TYPES = new Set<PartnerImageContentType>([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

const ALLOWED_FOOD_GROUPS = new Set<FoodGroup>(["cooked", "fresh", "packaged"]);

const ALLOWED_COMPLAINT_STATUSES = new Set<ComplaintRecord["status"]>([
  "open",
  "in_review",
  "resolved",
  "rejected"
]);

const ALLOWED_COMPLAINT_ACTIONS = new Set<ComplaintRespondAction>(["accept", "dispute"]);

const TRUSTED_QR_HOSTS = new Set([
  "makeitorganized.netlify.app",
  "www.makeitorganized.netlify.app",
  "mio.vn",
  "www.mio.vn"
]);

function normalizeStore(raw: unknown): StoreSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  if (!s.id && !s.name) return null;
  return {
    id: String(s.id ?? ""),
    name: String(s.name ?? ""),
    slug: typeof s.slug === "string" ? s.slug : undefined,
    logo_url: typeof s.logo_url === "string" ? s.logo_url : null,
    address: typeof s.address === "string" ? s.address : "",
    district: typeof s.district === "string" ? s.district : null,
    city: typeof s.city === "string" ? s.city : undefined,
    latitude: typeof s.latitude === "number" ? s.latitude : null,
    longitude: typeof s.longitude === "number" ? s.longitude : null,
    rating: typeof s.rating === "number" ? s.rating : undefined,
    is_open: typeof s.is_open === "boolean" ? s.is_open : undefined,
    opening_hours: typeof s.opening_hours === "string" ? s.opening_hours : null,
    distance_km: typeof s.distance_km === "number" ? s.distance_km : null
  };
}

function computeDiscountPercent(original: number, sale: number): number {
  if (!Number.isFinite(original) || !Number.isFinite(sale) || original <= 0 || sale >= original) {
    return 0;
  }
  if (sale <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round(((original - sale) / original) * 100)));
}

function normalizePartnerProduct(
  raw: unknown,
  fallbackStore: StoreSummary | null = null
): PartnerProductItem {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const salePrice =
    typeof r.sale_price_cents === "number"
      ? r.sale_price_cents
      : typeof r.price_cents === "number"
        ? r.price_cents
        : 0;
  const originalPrice =
    typeof r.original_price_cents === "number" ? r.original_price_cents : salePrice;
  const quantityAvailable =
    typeof r.quantity_available === "number"
      ? r.quantity_available
      : typeof r.stock_quantity === "number"
        ? r.stock_quantity
        : 0;
  const label: FreshnessLabel =
    r.label === "red" || r.label === "yellow" || r.label === "green" ? r.label : "green";
  const store = normalizeStore(r.store ?? r.stores) ?? fallbackStore;
  const discountPercent =
    typeof r.discount_percent === "number" && Number.isFinite(r.discount_percent)
      ? Math.min(100, Math.max(0, Math.round(r.discount_percent)))
      : computeDiscountPercent(originalPrice, salePrice);

  const foodGroup =
    r.food_group === "cooked" || r.food_group === "fresh" || r.food_group === "packaged"
      ? r.food_group
      : undefined;
  const imageUrls = Array.isArray(r.image_urls)
    ? r.image_urls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    : undefined;
  const metadata =
    r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata)
      ? (r.metadata as Record<string, unknown>)
      : undefined;

  return {
    id: String(r.id ?? ""),
    store_id: String(r.store_id ?? store?.id ?? ""),
    name: String(r.name ?? ""),
    description: typeof r.description === "string" ? r.description : null,
    category: typeof r.category === "string" ? r.category : null,
    image_url: typeof r.image_url === "string" ? r.image_url : null,
    ...(imageUrls ? { image_urls: imageUrls } : {}),
    ...(foodGroup ? { food_group: foodGroup } : {}),
    ...(metadata ? { metadata } : {}),
    ...(typeof r.is_active === "boolean" ? { is_active: r.is_active } : {}),
    ...(typeof r.estimated_weight_kg === "number" ? { estimated_weight_kg: r.estimated_weight_kg } : {}),
    ...(typeof r.servings_count === "number" ? { servings_count: r.servings_count } : {}),
    original_price_cents: originalPrice,
    sale_price_cents: salePrice,
    discount_percent: discountPercent,
    quantity_available: quantityAvailable,
    label,
    expires_at: typeof r.expires_at === "string" ? r.expires_at : null,
    pickup_window: typeof r.pickup_window === "string" ? r.pickup_window : null,
    store,
    distance_km: typeof r.distance_km === "number" ? r.distance_km : (store?.distance_km ?? null)
  };
}

function normalizeOrderItems(raw: unknown): OrderItemSummary[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((entry) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    return {
      id: String(item.id ?? ""),
      product_id: String(item.product_id ?? ""),
      product_name: String(item.product_name ?? ""),
      unit_price_cents: typeof item.unit_price_cents === "number" ? item.unit_price_cents : 0,
      original_unit_price_cents:
        typeof item.original_unit_price_cents === "number"
          ? item.original_unit_price_cents
          : undefined,
      quantity: typeof item.quantity === "number" ? item.quantity : 1
    };
  });
}

function normalizeOrderRecord(raw: unknown): PartnerOrderItem {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const store = normalizeStore(r.store ?? r.stores);
  const items = normalizeOrderItems(r.items ?? r.order_items);

  const id = String(r.id ?? "");
  const orderNumber = String(r.order_number ?? "");
  const qrCode = typeof r.qr_code === "string" && r.qr_code.trim() ? r.qr_code.trim() : null;
  const explicitPickupCode =
    typeof r.pickup_code === "string" && r.pickup_code.trim() ? r.pickup_code.trim() : null;
  const derivedPickupCode =
    explicitPickupCode ??
    (qrCode || orderNumber || id
      ? derivePickupCode({ id, order_number: orderNumber, qr_code: qrCode, pickup_code: null })
      : null);

  return {
    id,
    order_number: orderNumber,
    customer_id: String(r.customer_id ?? ""),
    store_id: String(r.store_id ?? store?.id ?? ""),
    status: (typeof r.status === "string" ? r.status : "pending") as OrderStatus,
    payment_method: String(r.payment_method ?? "momo"),
    payment_status:
      r.payment_status === "pending" ||
      r.payment_status === "paid" ||
      r.payment_status === "refunded" ||
      r.payment_status === "failed"
        ? r.payment_status
        : undefined,
    total_cents: typeof r.total_cents === "number" ? r.total_cents : 0,
    discount_cents: typeof r.discount_cents === "number" ? r.discount_cents : undefined,
    pickup_code: derivedPickupCode,
    qr_code: qrCode,
    pickup_deadline: typeof r.pickup_deadline === "string" ? r.pickup_deadline : null,
    pay_deadline: typeof r.pay_deadline === "string" ? r.pay_deadline : null,
    created_at: typeof r.created_at === "string" ? r.created_at : new Date().toISOString(),
    updated_at: typeof r.updated_at === "string" ? r.updated_at : undefined,
    store,
    items
  };
}

function normalizeDashboard(raw: unknown): PartnerDashboardData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const metrics =
    r.metrics && typeof r.metrics === "object" ? (r.metrics as Record<string, unknown>) : null;
  const storesArr = Array.isArray(r.stores) ? r.stores : [];
  const rawStoreCandidate = r.store !== undefined ? r.store : (storesArr[0] ?? null);

  let store: PartnerDashboardData["store"] = null;
  if (rawStoreCandidate && typeof rawStoreCandidate === "object") {
    const s = rawStoreCandidate as Record<string, unknown>;
    store = {
      id: String(s.id ?? ""),
      name: String(s.name ?? ""),
      ...(typeof s.address === "string" ? { address: s.address } : {}),
      ...(typeof s.is_open === "boolean" ? { is_open: s.is_open } : {}),
      ...(typeof s.status === "string" ? { status: s.status } : {})
    };
  }

  return {
    store,
    orders_pending:
      typeof r.orders_pending === "number"
        ? r.orders_pending
        : typeof metrics?.active_order_count === "number"
          ? metrics.active_order_count
          : 0,
    orders_ready: typeof r.orders_ready === "number" ? r.orders_ready : 0,
    orders_completed_today:
      typeof r.orders_completed_today === "number"
        ? r.orders_completed_today
        : typeof metrics?.completed_order_count === "number"
          ? metrics.completed_order_count
          : 0,
    revenue_today_cents:
      typeof r.revenue_today_cents === "number"
        ? r.revenue_today_cents
        : typeof metrics?.total_revenue_cents === "number"
          ? metrics.total_revenue_cents
          : 0,
    open_complaints:
      typeof r.open_complaints === "number"
        ? r.open_complaints
        : typeof metrics?.open_complaint_count === "number"
          ? metrics.open_complaint_count
          : 0,
    active_products:
      typeof r.active_products === "number"
        ? r.active_products
        : typeof metrics?.active_product_count === "number"
          ? metrics.active_product_count
          : 0
  };
}

function normalizeLedgerEntry(raw: unknown): PartnerLedgerEntry {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const amountCents =
    typeof r.amount_cents === "number"
      ? r.amount_cents
      : typeof r.amount === "number"
        ? r.amount
        : Number(r.amount_cents ?? r.amount ?? 0) || 0;
  const entryType =
    typeof r.entry_type === "string"
      ? r.entry_type
      : typeof r.type === "string"
        ? r.type
        : "release";
  const note =
    typeof r.note === "string"
      ? r.note
      : typeof r.reason === "string"
        ? r.reason
        : typeof r.order_number === "string"
          ? r.order_number
          : null;

  return {
    id: String(r.id ?? ""),
    entry_type: entryType,
    amount_cents: amountCents,
    order_id: typeof r.order_id === "string" ? r.order_id : null,
    created_at: typeof r.created_at === "string" ? r.created_at : new Date().toISOString(),
    note
  };
}

function normalizeWithdrawalRecord(raw: unknown): PartnerWithdrawalRecord {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const createdAt =
    typeof r.created_at === "string"
      ? r.created_at
      : typeof r.requested_at === "string"
        ? r.requested_at
        : new Date().toISOString();

  return {
    id: String(r.id ?? ""),
    store_id: String(r.store_id ?? ""),
    amount_cents:
      typeof r.amount_cents === "number" ? r.amount_cents : Number(r.amount_cents ?? 0) || 0,
    status: typeof r.status === "string" ? r.status : "requested",
    created_at: createdAt,
    updated_at: typeof r.updated_at === "string" ? r.updated_at : null,
    note: typeof r.note === "string" ? r.note : null
  };
}

function normalizePayoutAccount(raw: unknown): PartnerPayoutAccountSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!r.bank_name && !r.account_holder_name) return null;
  const last4 = typeof r.account_last4 === "string" ? r.account_last4 : undefined;
  const masked =
    typeof r.masked_account_number === "string"
      ? r.masked_account_number
      : last4
        ? `••••${last4}`
        : undefined;

  return {
    ...(typeof r.id === "string" ? { id: r.id } : {}),
    bank_name: String(r.bank_name ?? ""),
    account_holder_name: String(r.account_holder_name ?? ""),
    ...(last4 !== undefined ? { account_last4: last4 } : {}),
    ...(masked !== undefined ? { masked_account_number: masked } : {}),
    status: typeof r.status === "string" ? r.status : "pending"
  };
}

function normalizeComplaintRecord(raw: unknown): PartnerComplaintItem {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const reasonCode =
    r.reason_code === "wrong_item" ||
    r.reason_code === "spoiled_expired" ||
    r.reason_code === "missing_items" ||
    r.reason_code === "other"
      ? r.reason_code
      : "other";
  const status =
    r.status === "open" ||
    r.status === "in_review" ||
    r.status === "resolved" ||
    r.status === "rejected"
      ? r.status
      : "open";
  const imageUrls = Array.isArray(r.image_urls)
    ? r.image_urls.filter((u): u is string => typeof u === "string")
    : [];

  return {
    ...(r as unknown as ComplaintRecord),
    id: String(r.id ?? ""),
    order_id: String(r.order_id ?? ""),
    reason_code: reasonCode,
    issue: String(r.issue ?? ""),
    status,
    image_urls: imageUrls,
    resolution: typeof r.resolution === "string" ? r.resolution : null,
    created_at: typeof r.created_at === "string" ? r.created_at : new Date().toISOString()
  };
}

// ───── 1. Counter Order & Donation Handover Ops

export async function getPartnerDashboard(): Promise<PartnerDashboardData> {
  const raw = await apiRequest<unknown>("/partner/dashboard", {
    method: "GET",
    auth: true
  });
  return normalizeDashboard(raw);
}

export async function listPartnerOrders(status?: OrderStatus): Promise<OrderRecord[]> {
  if (status !== undefined && !ALLOWED_ORDER_FILTER_STATUSES.has(status)) {
    throw new MobileApiError("Trạng thái lọc đơn hàng không hợp lệ.", 400, "INVALID_ORDER_STATUS");
  }

  const data = await apiRequest<unknown>("/orders", {
    method: "GET",
    auth: true,
    query: status ? { status } : undefined
  });

  if (Array.isArray(data)) {
    return data.map(normalizeOrderRecord);
  }
  const obj = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const items = Array.isArray(obj.items) ? obj.items : [];
  return items.map(normalizeOrderRecord);
}

export async function getPartnerOrderCustomerEta(orderId: string): Promise<PartnerCustomerEtaData> {
  const cleanId = (orderId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");
  }

  const raw = await apiRequest<Record<string, unknown>>(
    `/partner/orders/${encodeURIComponent(cleanId)}/customer-eta`,
    {
      method: "GET",
      auth: true
    }
  );

  const distanceKm = typeof raw?.distance_km === "number" ? raw.distance_km : null;
  const etaMinutes = typeof raw?.eta_minutes === "number" ? raw.eta_minutes : null;
  const updatedAt = typeof raw?.updated_at === "string" ? raw.updated_at : null;
  const available =
    typeof raw?.available === "boolean"
      ? raw.available
      : distanceKm !== null || etaMinutes !== null;

  return {
    available,
    distance_km: distanceKm,
    eta_minutes: etaMinutes,
    updated_at: updatedAt
  };
}

export async function updatePartnerOrderStatus(
  orderId: string,
  status: PartnerOrderTransitionStatus
): Promise<OrderRecord> {
  const cleanId = (orderId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");
  }
  if (!ALLOWED_ORDER_TRANSITIONS.has(status)) {
    throw new MobileApiError(
      "Trạng thái cập nhật đơn hàng không hợp lệ.",
      400,
      "INVALID_ORDER_STATUS"
    );
  }

  const raw = await apiRequest<unknown>(`/orders/${encodeURIComponent(cleanId)}/status`, {
    method: "PATCH",
    auth: true,
    body: { status }
  });
  return normalizeOrderRecord(raw);
}

/**
 * Xác nhận bàn giao lô quyên góp cho TNV tại quầy.
 * Khớp 100% với handoverBodySchema (`z.object({ code: z.string().trim().min(4).max(20) }).strict()`)
 * tại src/schemas/donationSchemas.ts:69.
 */
export async function confirmDonationHandover(
  donationId: string,
  pickupCode: string
): Promise<Record<string, unknown>> {
  const cleanDonationId = (donationId ?? "").trim();
  if (!cleanDonationId) {
    throw new MobileApiError("Mã lô quyên góp không hợp lệ.", 400, "INVALID_DONATION_ID");
  }

  const normalizedCode = (pickupCode ?? "").trim().toUpperCase();
  if (normalizedCode.length < 4 || normalizedCode.length > 20 || !JSON_PICKUP_CODE_REGEX.test(normalizedCode)) {
    throw new MobileApiError(
      "Mã nhận hàng bàn giao phải gồm từ 4 đến 20 ký tự chữ/số.",
      400,
      "INVALID_PICKUP_CODE"
    );
  }

  return apiRequest<Record<string, unknown>>(
    `/donations/${encodeURIComponent(cleanDonationId)}/handover`,
    {
      method: "PATCH",
      auth: true,
      body: { code: normalizedCode }
    }
  );
}

// ───── 2. Counter Product Ops (strict createProductBodySchema / updateProductBodySchema)

export async function listPartnerProducts(): Promise<ProductItem[]> {
  const raw = await apiRequest<unknown>("/partner/products", {
    method: "GET",
    auth: true
  });

  if (Array.isArray(raw)) {
    return raw.map((item) => normalizePartnerProduct(item));
  }

  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const topLevelStore = normalizeStore(obj.store);
  const rows = Array.isArray(obj.products)
    ? obj.products
    : Array.isArray(obj.items)
      ? obj.items
      : [];

  return rows.map((item) => normalizePartnerProduct(item, topLevelStore));
}

export async function requestProductImageUploadUrl(
  contentType: PartnerImageContentType = "image/jpeg"
): Promise<ProductImageUploadUrlData> {
  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(contentType)) {
    throw new MobileApiError(
      "Định dạng ảnh sản phẩm chỉ chấp nhận JPG, PNG hoặc WEBP.",
      400,
      "INVALID_CONTENT_TYPE"
    );
  }

  return apiRequest<ProductImageUploadUrlData>("/partner/product-images/upload-url", {
    method: "POST",
    auth: true,
    body: { content_type: contentType }
  });
}

export async function createPartnerProduct(
  input: CreatePartnerProductInput
): Promise<ProductItem> {
  const name = (input?.name ?? "").trim();
  if (name.length < 2 || name.length > 180) {
    throw new MobileApiError(
      "Tên sản phẩm phải từ 2 đến 180 ký tự.",
      400,
      "INVALID_PRODUCT_NAME"
    );
  }

  const category = (input?.category ?? "").trim();
  if (category.length < 2 || category.length > 80) {
    throw new MobileApiError(
      "Danh mục sản phẩm phải từ 2 đến 80 ký tự.",
      400,
      "INVALID_PRODUCT_CATEGORY"
    );
  }

  if (!Number.isInteger(input.original_price_cents) || input.original_price_cents < 1) {
    throw new MobileApiError(
      "Giá gốc sản phẩm phải là số nguyên lớn hơn hoặc bằng 1đ.",
      400,
      "INVALID_ORIGINAL_PRICE"
    );
  }

  if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0) {
    throw new MobileApiError(
      "Số lượng tồn kho phải là số nguyên không âm.",
      400,
      "INVALID_STOCK_QUANTITY"
    );
  }

  const expiresAt = (input?.expires_at ?? "").trim();
  const expiresMs = Date.parse(expiresAt);
  if (!expiresAt || !Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    throw new MobileApiError(
      "Hạn sử dụng phải là thời điểm hợp lệ sau thời điểm hiện tại.",
      400,
      "INVALID_EXPIRES_AT"
    );
  }

  if (input.food_group !== undefined && !ALLOWED_FOOD_GROUPS.has(input.food_group)) {
    throw new MobileApiError("Nhóm thực phẩm không hợp lệ.", 400, "INVALID_FOOD_GROUP");
  }

  // Chỉ trích xuất đúng các trường được phép trong createProductBodySchema (.strict())
  const payload: Record<string, unknown> = {
    name,
    category,
    original_price_cents: input.original_price_cents,
    expires_at: expiresAt,
    stock_quantity: input.stock_quantity
  };

  if (input.description !== undefined) {
    payload.description = input.description.trim();
  }
  if (input.image_url !== undefined) {
    payload.image_url = input.image_url;
  }
  if (input.image_urls !== undefined) {
    payload.image_urls = input.image_urls.slice(0, 3);
  }
  if (input.food_group !== undefined) {
    payload.food_group = input.food_group;
  }
  if (input.estimated_weight_kg !== undefined) {
    payload.estimated_weight_kg = input.estimated_weight_kg;
  }
  if (input.servings_count !== undefined) {
    payload.servings_count = input.servings_count;
  }
  if (input.metadata !== undefined) {
    payload.metadata = input.metadata;
  }
  if (input.is_active !== undefined) {
    payload.is_active = Boolean(input.is_active);
  }

  const raw = await apiRequest<unknown>("/catalog/products", {
    method: "POST",
    auth: true,
    body: payload
  });
  return normalizePartnerProduct(raw);
}

export async function updatePartnerProduct(
  productId: string,
  input: UpdatePartnerProductInput
): Promise<ProductItem> {
  const cleanId = (productId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã sản phẩm không hợp lệ.", 400, "INVALID_PRODUCT_ID");
  }

  // Chỉ trích xuất đúng các trường được phép trong updateProductBodySchema (.strict())
  const payload: Record<string, unknown> = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 180) {
      throw new MobileApiError(
        "Tên sản phẩm phải từ 2 đến 180 ký tự.",
        400,
        "INVALID_PRODUCT_NAME"
      );
    }
    payload.name = name;
  }

  if (input.description !== undefined) {
    payload.description = input.description.trim();
  }

  if (input.image_url !== undefined) {
    payload.image_url = input.image_url;
  }

  if (input.image_urls !== undefined) {
    payload.image_urls = input.image_urls.slice(0, 3);
  }

  if (input.category !== undefined) {
    const category = input.category.trim();
    if (category.length < 2 || category.length > 80) {
      throw new MobileApiError(
        "Danh mục sản phẩm phải từ 2 đến 80 ký tự.",
        400,
        "INVALID_PRODUCT_CATEGORY"
      );
    }
    payload.category = category;
  }

  if (input.food_group !== undefined) {
    if (!ALLOWED_FOOD_GROUPS.has(input.food_group)) {
      throw new MobileApiError("Nhóm thực phẩm không hợp lệ.", 400, "INVALID_FOOD_GROUP");
    }
    payload.food_group = input.food_group;
  }

  if (input.original_price_cents !== undefined) {
    if (!Number.isInteger(input.original_price_cents) || input.original_price_cents < 1) {
      throw new MobileApiError(
        "Giá gốc sản phẩm phải là số nguyên lớn hơn hoặc bằng 1đ.",
        400,
        "INVALID_ORIGINAL_PRICE"
      );
    }
    payload.original_price_cents = input.original_price_cents;
  }

  if (input.expires_at !== undefined) {
    const expiresAt = input.expires_at.trim();
    const expiresMs = Date.parse(expiresAt);
    if (!expiresAt || !Number.isFinite(expiresMs)) {
      throw new MobileApiError("Hạn sử dụng không hợp lệ.", 400, "INVALID_EXPIRES_AT");
    }
    payload.expires_at = expiresAt;
  }

  if (input.stock_quantity !== undefined) {
    if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0) {
      throw new MobileApiError(
        "Số lượng tồn kho phải là số nguyên không âm.",
        400,
        "INVALID_STOCK_QUANTITY"
      );
    }
    payload.stock_quantity = input.stock_quantity;
  }

  if (input.estimated_weight_kg !== undefined) {
    payload.estimated_weight_kg = input.estimated_weight_kg;
  }

  if (input.servings_count !== undefined) {
    payload.servings_count = input.servings_count;
  }

  if (input.metadata !== undefined) {
    payload.metadata = input.metadata;
  }

  if (input.is_active !== undefined) {
    payload.is_active = Boolean(input.is_active);
  }

  if (Object.keys(payload).length === 0) {
    throw new MobileApiError(
      "Không có thông tin sản phẩm nào để cập nhật.",
      400,
      "EMPTY_PRODUCT_UPDATE"
    );
  }

  const raw = await apiRequest<unknown>(`/catalog/products/${encodeURIComponent(cleanId)}`, {
    method: "PATCH",
    auth: true,
    body: payload
  });
  return normalizePartnerProduct(raw);
}

export async function deletePartnerProduct(productId: string): Promise<{ deleted: boolean }> {
  const cleanId = (productId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã sản phẩm không hợp lệ.", 400, "INVALID_PRODUCT_ID");
  }

  return apiRequest<{ deleted: boolean }>(`/catalog/products/${encodeURIComponent(cleanId)}`, {
    method: "DELETE",
    auth: true
  });
}

// ───── 3. Counter Complaint Ops

export async function listPartnerComplaints(
  status?: ComplaintRecord["status"]
): Promise<ComplaintRecord[]> {
  if (status !== undefined && !ALLOWED_COMPLAINT_STATUSES.has(status)) {
    throw new MobileApiError("Trạng thái lọc khiếu nại không hợp lệ.", 400, "INVALID_STATUS");
  }

  const raw = await apiRequest<unknown>("/orders/complaints/list", {
    method: "GET",
    auth: true,
    query: status ? { status } : undefined
  });

  if (Array.isArray(raw)) {
    return raw.map(normalizeComplaintRecord);
  }
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const items = Array.isArray(obj.items) ? obj.items : [];
  return items.map(normalizeComplaintRecord);
}

export async function respondToComplaint(
  complaintId: string,
  input: RespondComplaintInput
): Promise<ComplaintRecord> {
  const cleanId = (complaintId ?? "").trim();
  if (!cleanId) {
    throw new MobileApiError("Mã khiếu nại không hợp lệ.", 400, "INVALID_COMPLAINT_ID");
  }

  if (!input || !ALLOWED_COMPLAINT_ACTIONS.has(input.action)) {
    throw new MobileApiError(
      "Hành động phản hồi khiếu nại phải là 'accept' hoặc 'dispute'.",
      400,
      "INVALID_COMPLAINT_ACTION"
    );
  }

  const body: {
    action: ComplaintRespondAction;
    note?: string;
    image_urls?: string[];
  } = {
    action: input.action
  };

  if (input.note !== undefined) {
    const trimmedNote = input.note.trim();
    if (trimmedNote.length > 1000) {
      throw new MobileApiError("Ghi chú phản hồi tối đa 1000 ký tự.", 400, "NOTE_TOO_LONG");
    }
    if (trimmedNote.length > 0) {
      body.note = trimmedNote;
    }
  }

  if (input.image_urls !== undefined) {
    const cleanUrls = input.image_urls.map((u) => u.trim()).filter(Boolean);
    if (cleanUrls.length > 8) {
      throw new MobileApiError("Chỉ được đính kèm tối đa 8 ảnh minh chứng.", 400, "TOO_MANY_IMAGES");
    }
    if (cleanUrls.length > 0) {
      body.image_urls = cleanUrls;
    }
  }

  const raw = await apiRequest<unknown>(
    `/orders/complaints/${encodeURIComponent(cleanId)}/respond`,
    {
      method: "POST",
      auth: true,
      body
    }
  );
  return normalizeComplaintRecord(raw);
}

// ───── 4. Wallet & Idempotent Withdrawal

export async function getPartnerWallet(): Promise<PartnerWalletData> {
  const raw = await apiRequest<Record<string, unknown>>("/partner/wallet", {
    method: "GET",
    auth: true
  });

  const balanceCents =
    typeof raw?.balance_cents === "number"
      ? raw.balance_cents
      : typeof raw?.available === "number"
        ? raw.available
        : typeof raw?.balance === "number"
          ? raw.balance
          : 0;

  const pendingCents =
    typeof raw?.pending_cents === "number"
      ? raw.pending_cents
      : typeof raw?.pending_withdrawals === "number"
        ? raw.pending_withdrawals
        : typeof raw?.held === "number"
          ? raw.held
          : undefined;

  const rawEntries = Array.isArray(raw?.entries) ? raw.entries : [];
  const rawWithdrawals = Array.isArray(raw?.withdrawals) ? raw.withdrawals : [];

  return {
    store_id: String(raw?.store_id ?? ""),
    balance_cents: balanceCents,
    ...(pendingCents !== undefined ? { pending_cents: pendingCents } : {}),
    entries: rawEntries.map(normalizeLedgerEntry),
    withdrawals: rawWithdrawals.map(normalizeWithdrawalRecord),
    payout_account: normalizePayoutAccount(raw?.payout_account)
  };
}

export async function listPartnerWithdrawals(): Promise<PartnerWithdrawalRecord[]> {
  const raw = await apiRequest<unknown>("/partner/withdrawals", {
    method: "GET",
    auth: true
  });

  if (Array.isArray(raw)) {
    return raw.map(normalizeWithdrawalRecord);
  }
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const items = Array.isArray(obj.items) ? obj.items : [];
  return items.map(normalizeWithdrawalRecord);
}

async function readPendingWithdrawalIdempotency(): Promise<PendingWithdrawalIdempotencyRecord | null> {
  const raw = await secureStorage.getItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingWithdrawalIdempotencyRecord>;
    if (
      typeof parsed.amount_cents === "number" &&
      Number.isInteger(parsed.amount_cents) &&
      typeof parsed.key === "string" &&
      parsed.key.length >= 8
    ) {
      return {
        amount_cents: parsed.amount_cents,
        key: parsed.key,
        created_at: typeof parsed.created_at === "number" ? parsed.created_at : Date.now()
      };
    }
  } catch {
    // Bản ghi lưu trữ không hợp lệ -> sinh khóa mới
  }
  return null;
}

export async function clearPendingPartnerWithdrawalIdempotencyKey(): Promise<void> {
  await secureStorage.deleteItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY);
}

async function resolveWithdrawalIdempotencyKey(
  amountCents: number,
  explicitKey?: string
): Promise<{ key: string; managed: boolean }> {
  if (explicitKey && explicitKey.trim().length >= 8) {
    return { key: explicitKey.trim(), managed: false };
  }

  const existing = await readPendingWithdrawalIdempotency();
  if (existing && existing.amount_cents === amountCents) {
    return { key: existing.key, managed: true };
  }

  const key = generateIdempotencyKey("withdraw");
  const record: PendingWithdrawalIdempotencyRecord = {
    amount_cents: amountCents,
    key,
    created_at: Date.now()
  };
  await secureStorage.setItem(PARTNER_WITHDRAW_IDEM_STORAGE_KEY, JSON.stringify(record));
  return { key, managed: true };
}

function isTerminalValidation4xx(err: unknown): boolean {
  if (!(err instanceof MobileApiError)) return false;
  // Giữ nguyên key khi gặp 408 (timeout) và 429 (rate limit) để retry an toàn không tạo lệnh rút trùng
  return err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
}

/**
 * Tạo lệnh rút tiền về tài khoản ngân hàng đã xác minh của cửa hàng (POST /partner/withdrawals).
 * - Kiểm tra số nguyên >= 50.000đ và <= 1.000.000.000đ.
 * - Lưu Idempotency-Key theo amountCents vào secureStorage ("mio_partner_withdraw_idem_v1")
 *   để thử lại sau timeout 4G dùng lại ĐÚNG một key, xóa khi thành công hoặc gặp lỗi 4xx đầu cuối.
 */
export async function createPartnerWithdrawal(
  amountCents: number,
  idempotencyKey?: string
): Promise<PartnerWithdrawalRecord> {
  if (!Number.isInteger(amountCents)) {
    throw new MobileApiError(
      "Số tiền rút phải là số nguyên hợp lệ.",
      400,
      "INVALID_WITHDRAWAL_AMOUNT"
    );
  }
  if (amountCents < MIN_WITHDRAWAL_CENTS) {
    throw new MobileApiError(
      `Số tiền rút tối thiểu là ${MIN_WITHDRAWAL_CENTS.toLocaleString("vi-VN")}đ.`,
      400,
      "WITHDRAWAL_BELOW_MINIMUM"
    );
  }
  if (amountCents > MAX_WITHDRAWAL_CENTS) {
    throw new MobileApiError(
      `Số tiền rút tối đa mỗi lần là ${MAX_WITHDRAWAL_CENTS.toLocaleString("vi-VN")}đ.`,
      400,
      "WITHDRAWAL_ABOVE_MAXIMUM"
    );
  }

  const { key, managed } = await resolveWithdrawalIdempotencyKey(amountCents, idempotencyKey);

  try {
    const raw = await apiRequest<unknown>("/partner/withdrawals", {
      method: "POST",
      auth: true,
      idempotencyKey: key,
      body: { amount_cents: amountCents }
    });
    if (managed) {
      await clearPendingPartnerWithdrawalIdempotencyKey();
    }
    return normalizeWithdrawalRecord(raw);
  } catch (err) {
    if (managed && isTerminalValidation4xx(err)) {
      await clearPendingPartnerWithdrawalIdempotencyKey();
    }
    throw err;
  }
}

// ───── 5. Counter QR Handoff Parser

function sanitizeSafeId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return SAFE_ID_REGEX.test(trimmed) ? trimmed : undefined;
}

function sanitizeSafeCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return SAFE_CODE_REGEX.test(trimmed) ? trimmed : undefined;
}

function sanitizePickupCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const upper = value.trim().toUpperCase();
  return JSON_PICKUP_CODE_REGEX.test(upper) ? upper : undefined;
}

function parseJsonHandoffQr(trimmed: string): PartnerHandoffQrPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;

  // 1. Volunteer Donation Handover JSON QR: { donation_id, donation_code?, pickup_code }
  const hasDonationField =
    obj.donation_id !== undefined ||
    obj.donationId !== undefined ||
    obj.kind === "donation";

  if (hasDonationField) {
    const donationId = sanitizeSafeId(obj.donation_id ?? obj.donationId);
    const pickupCode = sanitizePickupCode(obj.pickup_code ?? obj.pickupCode ?? obj.code);
    if (!donationId || !pickupCode) {
      return null;
    }
    const donationCode = sanitizeSafeCode(obj.donation_code ?? obj.donationCode);
    return {
      kind: "donation",
      donationId,
      ...(donationCode ? { donationCode } : {}),
      pickupCode
    };
  }

  // 2. Buyer Order Pickup JSON QR: { order_id?, order_number?, pickup_code? }
  const orderId = sanitizeSafeId(obj.order_id ?? obj.orderId);
  const orderNumber = sanitizeSafeCode(obj.order_number ?? obj.orderNumber);
  const pickupCode = sanitizePickupCode(obj.pickup_code ?? obj.pickupCode);

  if (!orderId && !orderNumber && !pickupCode) {
    return null;
  }

  return {
    kind: "order",
    ...(orderId ? { orderId } : {}),
    ...(orderNumber ? { orderNumber } : {}),
    ...(pickupCode ? { pickupCode } : {})
  };
}

function parseOrderUrlHandoffQr(trimmed: string): PartnerHandoffQrPayload | null {
  if (trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }

  let pathname = "";
  let searchParams: URLSearchParams | null = null;
  let hash = "";

  if (trimmed.startsWith("/")) {
    try {
      const parsed = new URL(trimmed, "https://makeitorganized.netlify.app");
      if (parsed.hostname.toLowerCase() !== "makeitorganized.netlify.app") return null;
      pathname = parsed.pathname;
      searchParams = parsed.searchParams;
      hash = parsed.hash;
    } catch {
      return null;
    }
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "mio:") {
      const host = parsed.hostname.toLowerCase();
      if (!host) return null;
      pathname = `/${host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
      searchParams = parsed.searchParams;
      hash = parsed.hash;
    } else if (protocol === "https:") {
      if (!TRUSTED_QR_HOSTS.has(parsed.hostname.toLowerCase())) return null;
      pathname = parsed.pathname;
      searchParams = parsed.searchParams;
      hash = parsed.hash;
    } else {
      return null;
    }
  } else {
    return null;
  }

  const cleanPath = pathname.replace(/\/+$/, "");
  const segments = cleanPath.split("/").filter(Boolean);

  if (
    segments.length === 2 &&
    segments[0]?.toLowerCase() === "orders" &&
    segments[1] &&
    UUID_REGEX.test(segments[1])
  ) {
    const queryCode = sanitizePickupCode(
      searchParams?.get("pickup_code") ?? searchParams?.get("pickupCode") ?? searchParams?.get("code")
    );
    return {
      kind: "order",
      orderId: segments[1],
      ...(queryCode ? { pickupCode: queryCode } : {})
    };
  }

  if (
    (cleanPath === "/FOODSAVE_APP.html" ||
      cleanPath === "/FOODSAVE_USER.html" ||
      cleanPath === "/FOODSAVE_PARTNER.html") &&
    hash.startsWith("#")
  ) {
    const hashParams = new URLSearchParams(hash.slice(1));
    const hashOrderId = hashParams.get("order")?.trim();
    if (hashOrderId && UUID_REGEX.test(hashOrderId)) {
      const hashCode = sanitizePickupCode(
        hashParams.get("pickup_code") ?? hashParams.get("code")
      );
      return {
        kind: "order",
        orderId: hashOrderId,
        ...(hashCode ? { pickupCode: hashCode } : {})
      };
    }
  }

  return null;
}

/**
 * Bộ phân tích mã QR tại quầy dành cho Đối tác (cả đơn khách mua lẫn bàn giao lô quyên góp cho TNV):
 * - JSON TNV `{ donation_id, donation_code?, pickup_code }` -> `{ kind: "donation", donationId, donationCode, pickupCode }`
 * - JSON Người mua `{ order_id?, order_number?, pickup_code? }` -> `{ kind: "order", ... }`
 * - Đường dẫn MIO `/orders/<uuid>` (hoặc `mio://orders/<uuid>`, `https://makeitorganized.netlify.app/orders/<uuid>`) -> `{ kind: "order", orderId }`
 * - Mã nhận hàng 6 ký tự chữ/số (vd: `AB12CD`) -> `{ kind: "order", pickupCode }`
 * - Đầu vào rỗng, sai định dạng hoặc rác -> `null`
 */
export function parsePartnerHandoffQr(raw: string): PartnerHandoffQrPayload | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\r\n\0]/.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith("{")) {
    if (!trimmed.endsWith("}")) return null;
    return parseJsonHandoffQr(trimmed);
  }

  const fromUrl = parseOrderUrlHandoffQr(trimmed);
  if (fromUrl) {
    return fromUrl;
  }

  // Mã QR thực tế từ backend orders.qr_code có định dạng "QR-<32 hex>"
  if (/^QR-[A-Z0-9_-]{8,128}$/i.test(trimmed)) {
    return {
      kind: "order",
      qrCode: trimmed
    };
  }

  const directUpper = trimmed.toUpperCase();
  if (RAW_PICKUP_CODE_REGEX.test(directUpper)) {
    return {
      kind: "order",
      pickupCode: directUpper
    };
  }

  return null;
}
