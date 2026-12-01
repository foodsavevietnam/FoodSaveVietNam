import type {
  CancelPreviewData,
  CartData,
  CartItemRow,
  MomoPaymentInitData,
  OrderItemSummary,
  OrderRecord,
  OrderStatus,
  PaginatedData,
  PaymentMethod,
  ProductItem,
  StoreSummary
} from "../types/api";
import { MobileApiError, apiRequest, generateIdempotencyKey } from "./apiClient";
import { STORAGE_KEYS, secureStorage } from "./secureStorage";

export interface CheckoutItemInput {
  product_id: string;
  quantity: number;
}

export interface CheckoutOrderBody {
  items: CheckoutItemInput[];
  payment_method?: PaymentMethod;
  voucher_code?: string;
  donation_cents?: number;
  customer_note?: string;
  pickup_slot_key?: "policy" | "now" | "2h" | "tonight" | "tomorrow";
  receiver_name?: string;
  receiver_phone?: string;
  receiver_email?: string;
}

export interface CancelPreviewResult extends CancelPreviewData {
  paid?: boolean;
  free?: boolean;
  penalty_points?: number;
  cancel_free_until?: string | null;
  message?: string;
}

export interface CancelOrderResult {
  order: OrderRecord;
  refunded?: boolean;
  refund_cents?: number;
}

export interface ListOrdersParams {
  page?: number;
  limit?: number;
  status?: OrderStatus;
}

export interface SubmitOrderReviewBody {
  order_id: string;
  product_id?: string;
  rating: number;
  comment?: string;
}

export interface MomoPaymentStatusData {
  order: OrderRecord;
  payment: {
    resultCode?: number;
    result_code?: number;
    message?: string;
    transId?: string | number;
    payType?: string;
    [key: string]: unknown;
  };
}

export interface MomoReturnParams {
  orderId: string;
  resultCode: number | null;
}

interface PendingIdempotencyRecord {
  fingerprint: string;
  key: string;
  created_at: number;
}

const VALID_RETURN_HOSTS = new Set([
  "makeitorganized.netlify.app",
  "www.makeitorganized.netlify.app",
  "mio.vn",
  "www.mio.vn"
]);

function normalizeProduct(raw: unknown): ProductItem | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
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

  return {
    id: String(r.id ?? ""),
    store_id: String(r.store_id ?? ""),
    name: String(r.name ?? ""),
    description: typeof r.description === "string" ? r.description : null,
    category: typeof r.category === "string" ? r.category : null,
    image_url: typeof r.image_url === "string" ? r.image_url : null,
    original_price_cents: originalPrice,
    sale_price_cents: salePrice,
    discount_percent: typeof r.discount_percent === "number" ? r.discount_percent : undefined,
    quantity_available: quantityAvailable,
    label: (r.label === "red" || r.label === "yellow" || r.label === "green" ? r.label : "green"),
    expires_at: typeof r.expires_at === "string" ? r.expires_at : null,
    pickup_window: typeof r.pickup_window === "string" ? r.pickup_window : null,
    store: normalizeStore(r.store ?? r.stores),
    distance_km: typeof r.distance_km === "number" ? r.distance_km : null
  };
}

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

function normalizeCartRow(raw: unknown): CartItemRow {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const product = normalizeProduct(r.product ?? r.products);
  return {
    id: String(r.id ?? r.product_id ?? ""),
    product_id: String(r.product_id ?? product?.id ?? ""),
    quantity: typeof r.quantity === "number" && r.quantity > 0 ? Math.floor(r.quantity) : 1,
    product
  };
}

function normalizeCartData(raw: unknown): CartData {
  if (Array.isArray(raw)) {
    const items = raw.map(normalizeCartRow);
    const subtotal_cents = items.reduce(
      (sum, row) => sum + (row.product?.sale_price_cents ?? 0) * row.quantity,
      0
    );
    const store_id = items[0]?.product?.store_id ?? null;
    return { items, subtotal_cents, store_id };
  }

  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items = rawItems.map(normalizeCartRow);
  const computedSubtotal = items.reduce(
    (sum, row) => sum + (row.product?.sale_price_cents ?? 0) * row.quantity,
    0
  );
  const subtotal_cents =
    typeof obj.subtotal_cents === "number" ? obj.subtotal_cents : computedSubtotal;
  const store_id =
    typeof obj.store_id === "string"
      ? obj.store_id
      : (items[0]?.product?.store_id ?? null);

  return { items, subtotal_cents, store_id };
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

function normalizeOrderRecord(raw: unknown): OrderRecord {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const store = normalizeStore(r.store ?? r.stores);
  const items = normalizeOrderItems(r.items ?? r.order_items);

  return {
    id: String(r.id ?? ""),
    order_number: String(r.order_number ?? ""),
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
    pickup_code: typeof r.pickup_code === "string" ? r.pickup_code : null,
    qr_code: typeof r.qr_code === "string" ? r.qr_code : null,
    pickup_deadline: typeof r.pickup_deadline === "string" ? r.pickup_deadline : null,
    pay_deadline: typeof r.pay_deadline === "string" ? r.pay_deadline : null,
    created_at: typeof r.created_at === "string" ? r.created_at : new Date().toISOString(),
    updated_at: typeof r.updated_at === "string" ? r.updated_at : undefined,
    store,
    items
  };
}

function normalizeMomoInitData(raw: unknown): MomoPaymentInitData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const order = normalizeOrderRecord(r.order);
  const p = (r.payment && typeof r.payment === "object" ? r.payment : {}) as Record<string, unknown>;

  const pay_url =
    typeof p.pay_url === "string"
      ? p.pay_url
      : typeof p.payUrl === "string"
        ? p.payUrl
        : null;
  const deeplink = typeof p.deeplink === "string" ? p.deeplink : null;
  const qr_code_url =
    typeof p.qr_code_url === "string"
      ? p.qr_code_url
      : typeof p.qrCodeUrl === "string"
        ? p.qrCodeUrl
        : null;

  return {
    order,
    payment: {
      pay_url,
      deeplink,
      qr_code_url,
      provider: typeof p.provider === "string" ? p.provider : "momo",
      simulated: typeof p.simulated === "boolean" ? p.simulated : undefined
    }
  };
}

function normalizeCancelPreview(raw: unknown): CancelPreviewResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const can_cancel = Boolean(r.can_cancel);
  const paid = typeof r.paid === "boolean" ? r.paid : undefined;
  const free = typeof r.free === "boolean" ? r.free : undefined;
  const refund_cents = typeof r.refund_cents === "number" ? r.refund_cents : 0;
  const penalty_cents = typeof r.penalty_cents === "number" ? r.penalty_cents : 0;
  const penalty_points = typeof r.penalty_points === "number" ? r.penalty_points : undefined;
  const refund_percent =
    typeof r.refund_percent === "number"
      ? r.refund_percent
      : paid === false
        ? 0
        : free === true
          ? 100
          : 0;
  const message = typeof r.message === "string" ? r.message : undefined;
  const reason = typeof r.reason === "string" ? r.reason : message;

  return {
    can_cancel,
    refund_percent,
    refund_cents,
    penalty_cents,
    reason,
    paid,
    free,
    penalty_points,
    cancel_free_until: typeof r.cancel_free_until === "string" ? r.cancel_free_until : null,
    message
  };
}

/**
 * Tạo dấu vân tay ổn định cho giỏ hàng thanh toán để tái sử dụng đúng một Idempotency-Key
 * khi người dùng thử lại sau lỗi mạng/timeout 4G.
 */
export function computeCheckoutFingerprint(body: CheckoutOrderBody): string {
  const canonicalItems = [...body.items]
    .sort((a, b) => a.product_id.localeCompare(b.product_id))
    .map((item) => `${item.product_id}:${item.quantity}`)
    .join(",");
  const paymentMethod = body.payment_method ?? "momo";
  const voucher = (body.voucher_code ?? "").trim().toUpperCase();
  const donation = typeof body.donation_cents === "number" ? body.donation_cents : 0;
  const note = (body.customer_note ?? "").trim();
  return `pm=${paymentMethod}|items=${canonicalItems}|v=${voucher}|d=${donation}|n=${note}`;
}

async function readPendingIdempotency(): Promise<PendingIdempotencyRecord | null> {
  const raw = await secureStorage.getItem(STORAGE_KEYS.PENDING_CHECKOUT_IDEM);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingIdempotencyRecord>;
    if (
      typeof parsed.fingerprint === "string" &&
      typeof parsed.key === "string" &&
      parsed.key.length >= 8
    ) {
      return {
        fingerprint: parsed.fingerprint,
        key: parsed.key,
        created_at: typeof parsed.created_at === "number" ? parsed.created_at : Date.now()
      };
    }
  } catch {
    // Dữ liệu lưu trữ hỏng -> tạo khóa mới
  }
  return null;
}

export async function clearPendingCheckoutIdempotencyKey(): Promise<void> {
  await secureStorage.deleteItem(STORAGE_KEYS.PENDING_CHECKOUT_IDEM);
}

async function resolveCheckoutIdempotencyKey(
  fingerprint: string,
  explicitKey?: string
): Promise<{ key: string; managed: boolean }> {
  if (explicitKey && explicitKey.trim().length > 0) {
    return { key: explicitKey.trim(), managed: false };
  }

  const existing = await readPendingIdempotency();
  if (existing && existing.fingerprint === fingerprint) {
    return { key: existing.key, managed: true };
  }

  const key = generateIdempotencyKey("checkout");
  const record: PendingIdempotencyRecord = {
    fingerprint,
    key,
    created_at: Date.now()
  };
  await secureStorage.setItem(STORAGE_KEYS.PENDING_CHECKOUT_IDEM, JSON.stringify(record));
  return { key, managed: true };
}

function isTerminalValidation4xx(err: unknown): boolean {
  if (!(err instanceof MobileApiError)) return false;
  // 408 (timeout) và 429 (rate limit) là lỗi tạm thời, giữ nguyên key để retry an toàn
  return err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
}

function buildCheckoutPayload(body: CheckoutOrderBody, paymentMethod: PaymentMethod): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    items: body.items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity
    })),
    payment_method: paymentMethod
  };

  if (body.voucher_code && body.voucher_code.trim().length > 0) {
    payload.voucher_code = body.voucher_code.trim().toUpperCase();
  }
  if (typeof body.donation_cents === "number" && body.donation_cents > 0) {
    payload.donation_cents = Math.floor(body.donation_cents);
  }
  if (body.customer_note && body.customer_note.trim().length > 0) {
    payload.customer_note = body.customer_note.trim();
  }
  if (body.pickup_slot_key) {
    payload.pickup_slot_key = body.pickup_slot_key;
  }
  if (body.receiver_name && body.receiver_name.trim().length > 0) {
    payload.receiver_name = body.receiver_name.trim();
  }
  if (body.receiver_phone && body.receiver_phone.trim().length > 0) {
    payload.receiver_phone = body.receiver_phone.trim();
  }
  if (body.receiver_email && body.receiver_email.trim().length > 0) {
    payload.receiver_email = body.receiver_email.trim();
  }

  return payload;
}

// --- Cart endpoints ---

export async function getCart(): Promise<CartData> {
  const data = await apiRequest<unknown>("/cart", {
    method: "GET",
    auth: true
  });
  return normalizeCartData(data);
}

export async function addCartItem(product_id: string, quantity: number): Promise<CartItemRow> {
  const data = await apiRequest<unknown>("/cart/items", {
    method: "POST",
    auth: true,
    body: { product_id, quantity }
  });
  return normalizeCartRow(data);
}

export async function updateCartItem(itemId: string, quantity: number): Promise<CartItemRow> {
  const data = await apiRequest<unknown>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    auth: true,
    body: { quantity }
  });
  return normalizeCartRow(data);
}

export async function removeCartItem(itemId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
    auth: true
  });
}

export async function clearCart(): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>("/cart", {
    method: "DELETE",
    auth: true
  });
}

// --- Idempotent Checkout & MoMo Payment endpoints ---

export async function checkoutWithMomo(
  body: Omit<CheckoutOrderBody, "payment_method"> & { payment_method?: "momo" },
  idempotencyKey?: string
): Promise<MomoPaymentInitData> {
  const normalizedBody: CheckoutOrderBody = {
    ...body,
    payment_method: "momo"
  };
  const fingerprint = computeCheckoutFingerprint(normalizedBody);
  const { key, managed } = await resolveCheckoutIdempotencyKey(fingerprint, idempotencyKey);

  try {
    const data = await apiRequest<unknown>("/orders/payments/momo", {
      method: "POST",
      auth: true,
      idempotencyKey: key,
      body: buildCheckoutPayload(normalizedBody, "momo")
    });
    if (managed) {
      await clearPendingCheckoutIdempotencyKey();
    }
    return normalizeMomoInitData(data);
  } catch (err) {
    if (managed && isTerminalValidation4xx(err)) {
      await clearPendingCheckoutIdempotencyKey();
    }
    throw err;
  }
}

export async function createOrder(
  body: CheckoutOrderBody,
  idempotencyKey?: string
): Promise<MomoPaymentInitData> {
  // Backend src/schemas/orderSchemas.ts chỉ chấp nhận payment_method hợp lệ ("momo", ...), không nhận "simulated".
  // Khi backend bật PAYMENT_PROVIDER=simulated, client vẫn gửi payment_method="momo" rồi xác nhận qua /confirm-payment nếu cần.
  const requestedMethod: PaymentMethod = body.payment_method ?? "momo";
  const wirePaymentMethod = "momo" as const;
  const normalizedBody: CheckoutOrderBody = {
    ...body,
    payment_method: requestedMethod
  };
  const fingerprint = computeCheckoutFingerprint(normalizedBody);
  const { key, managed } = await resolveCheckoutIdempotencyKey(fingerprint, idempotencyKey);

  try {
    const data = await apiRequest<unknown>("/orders", {
      method: "POST",
      auth: true,
      idempotencyKey: key,
      body: buildCheckoutPayload(normalizedBody, wirePaymentMethod)
    });
    if (managed) {
      await clearPendingCheckoutIdempotencyKey();
    }
    return normalizeMomoInitData(data);
  } catch (err) {
    if (managed && isTerminalValidation4xx(err)) {
      await clearPendingCheckoutIdempotencyKey();
    }
    throw err;
  }
}

export async function pollMomoPaymentStatus(orderId: string): Promise<MomoPaymentStatusData> {
  const data = await apiRequest<Record<string, unknown>>(
    `/orders/${encodeURIComponent(orderId)}/payments/momo/status`,
    {
      method: "GET",
      auth: true
    }
  );
  return {
    order: normalizeOrderRecord(data.order),
    payment:
      data.payment && typeof data.payment === "object"
        ? (data.payment as MomoPaymentStatusData["payment"])
        : {}
  };
}

export async function refreshMomoPayment(orderId: string): Promise<MomoPaymentInitData> {
  const data = await apiRequest<unknown>(
    `/orders/${encodeURIComponent(orderId)}/payments/momo/refresh`,
    {
      method: "POST",
      auth: true
    }
  );
  return normalizeMomoInitData(data);
}

// --- Order Lifecycle endpoints ---

export async function listOrders(params: ListOrdersParams = {}): Promise<PaginatedData<OrderRecord>> {
  const data = await apiRequest<PaginatedData<unknown>>("/orders", {
    method: "GET",
    auth: true,
    query: {
      page: params.page,
      limit: params.limit,
      status: params.status
    }
  });
  const items = Array.isArray(data.items) ? data.items.map(normalizeOrderRecord) : [];
  return {
    items,
    pagination: data.pagination ?? {
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      total: items.length,
      total_pages: 1
    }
  };
}

export async function getOrder(orderId: string): Promise<OrderRecord> {
  const data = await apiRequest<unknown>(`/orders/${encodeURIComponent(orderId)}`, {
    method: "GET",
    auth: true
  });
  return normalizeOrderRecord(data);
}

export async function previewCancelOrder(orderId: string): Promise<CancelPreviewResult> {
  const data = await apiRequest<unknown>(`/orders/${encodeURIComponent(orderId)}/cancel-preview`, {
    method: "GET",
    auth: true
  });
  return normalizeCancelPreview(data);
}

export async function cancelOrder(orderId: string, reason?: string): Promise<CancelOrderResult> {
  const trimmedReason = reason?.trim();
  const data = await apiRequest<Record<string, unknown>>(
    `/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: "POST",
      auth: true,
      body: trimmedReason ? { reason: trimmedReason } : {}
    }
  );
  const orderRaw = data.order ?? data;
  return {
    order: normalizeOrderRecord(orderRaw),
    refunded: typeof data.refunded === "boolean" ? data.refunded : undefined,
    refund_cents: typeof data.refund_cents === "number" ? data.refund_cents : undefined
  };
}

export async function submitOrderReview(
  input: SubmitOrderReviewBody
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = {
    order_id: input.order_id,
    rating: input.rating
  };
  if (input.product_id) {
    payload.product_id = input.product_id;
  }
  const trimmedComment = input.comment?.trim();
  if (trimmedComment && trimmedComment.length > 0) {
    payload.comment = trimmedComment;
  }

  return apiRequest<Record<string, unknown>>("/orders/reviews", {
    method: "POST",
    auth: true,
    body: payload
  });
}

function extractOrderIdFromExtraData(extraData: string | null): string | null {
  if (!extraData) return null;
  try {
    const base64 = extraData.replace(/-/g, "+").replace(/_/g, "/");
    const decoded =
      typeof globalThis.atob === "function"
        ? globalThis.atob(base64)
        : Buffer.from(base64, "base64").toString("utf8");
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (typeof parsed.order_id === "string" && parsed.order_id.trim()) {
      return parsed.order_id.trim();
    }
    if (typeof parsed.orderId === "string" && parsed.orderId.trim()) {
      return parsed.orderId.trim();
    }
  } catch {
    // Bỏ qua nếu extraData không phải JSON base64
  }
  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Phân tích URL trả về từ ứng dụng MoMo (custom scheme `mio://payment/return?...`
 * hoặc Universal Link `https://makeitorganized.netlify.app/payment/return?...`).
 */
export function parseMomoReturnUrl(url: string): MomoReturnParams | null {
  if (!url || typeof url !== "string") return null;

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.replace(/\/+$/, "").toLowerCase();

  let isMomoReturnRoute = false;
  if (protocol === "mio:") {
    isMomoReturnRoute =
      (host === "payment" && (pathname === "/return" || pathname === "")) ||
      (host === "" && pathname === "/payment/return");
  } else if (protocol === "https:" || protocol === "http:") {
    isMomoReturnRoute =
      VALID_RETURN_HOSTS.has(host) &&
      (pathname === "/payment/return" || pathname.startsWith("/payment/return/"));
  }

  if (!isMomoReturnRoute) return null;

  const directOrderId =
    parsed.searchParams.get("orderId")?.trim() ||
    parsed.searchParams.get("order_id")?.trim() ||
    parsed.searchParams.get("id")?.trim() ||
    "";
  const extraOrderId = extractOrderIdFromExtraData(parsed.searchParams.get("extraData"));
  // Backend momoPaymentService gửi order_number trong orderId và UUID thật trong extraData
  const orderId =
    (directOrderId && UUID_RE.test(directOrderId) ? directOrderId : null) ??
    (extraOrderId && UUID_RE.test(extraOrderId) ? extraOrderId : null) ??
    directOrderId ??
    extraOrderId ??
    "";

  if (!orderId) return null;

  const rawResultCode =
    parsed.searchParams.get("resultCode") ?? parsed.searchParams.get("result_code");
  let resultCode: number | null = null;
  if (rawResultCode !== null && rawResultCode.trim() !== "") {
    const numeric = Number(rawResultCode);
    if (Number.isFinite(numeric)) {
      resultCode = numeric;
    }
  }

  return { orderId, resultCode };
}
