import type {
  CustomerTrustData,
  EcoImpactData,
  OrderChatMessage,
  ProductItem,
  StoreSummary
} from "../types/api";
import { apiRequest, MobileApiError } from "./apiClient";

export const MAX_CHAT_MESSAGE_LENGTH = 500;

export interface FavoriteProductEntry {
  id?: string;
  product_id: string;
  created_at?: string;
  products?: ProductItem | null;
  product?: ProductItem | null;
}

export interface FavoriteStoreEntry {
  id?: string;
  store_id: string;
  created_at?: string;
  stores?: StoreSummary | null;
  store?: StoreSummary | null;
}

export interface CustomerFavoritesData {
  products: FavoriteProductEntry[];
  stores: FavoriteStoreEntry[];
}

export interface CustomerTrustSummary extends CustomerTrustData {
  points: number;
  rank: string;
  red_ban_until: string | null;
  red_banned: boolean;
  blocked: boolean;
  no_show_limit: number;
  window_days: number;
}

export interface EcoImpactSummaryResult extends EcoImpactData {
  water_liters_saved?: number;
  completed_orders?: number;
  period?: string;
}

export interface OrderChatThreadData {
  messages: Array<OrderChatMessage | (Omit<OrderChatMessage, "sender_role" | "sender_id"> & {
    sender_id: string | null;
    sender_role: "customer" | "partner" | "admin" | "system";
  })>;
  can_send: boolean;
}

export interface UnreadChatCountsData {
  by_order: Record<string, number>;
  total: number;
}

function normalizeFavoriteProductItem(raw: unknown): ProductItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const sale =
    typeof r.sale_price_cents === "number"
      ? r.sale_price_cents
      : typeof r.price_cents === "number"
        ? r.price_cents
        : 0;
  const orig =
    typeof r.original_price_cents === "number"
      ? r.original_price_cents
      : sale;
  const qty =
    typeof r.quantity_available === "number"
      ? r.quantity_available
      : typeof r.stock_quantity === "number"
        ? r.stock_quantity
        : 0;
  const storeObj =
    r.store && typeof r.store === "object"
      ? (r.store as StoreSummary)
      : r.stores && typeof r.stores === "object"
        ? (r.stores as StoreSummary)
        : null;

  return {
    ...(r as unknown as ProductItem),
    sale_price_cents: sale,
    original_price_cents: orig,
    quantity_available: qty,
    store: storeObj
  };
}

// ───── Yêu thích (Favorites)

export async function listFavorites(): Promise<CustomerFavoritesData> {
  const data = await apiRequest<Partial<CustomerFavoritesData>>("/customers/favorites", {
    method: "GET",
    auth: true
  });
  const products = Array.isArray(data?.products)
    ? data.products.map((entry) => {
        const normalized = normalizeFavoriteProductItem(entry.product ?? entry.products);
        return {
          ...entry,
          product: normalized,
          products: normalized
        };
      })
    : [];
  const stores = Array.isArray(data?.stores) ? data.stores : [];
  return { products, stores };
}

export async function addFavoriteProduct(productId: string): Promise<FavoriteProductEntry> {
  const id = (productId ?? "").trim();
  if (!id) throw new MobileApiError("Mã sản phẩm không hợp lệ.", 400, "INVALID_PRODUCT_ID");

  return apiRequest<FavoriteProductEntry>("/customers/favorites/products", {
    method: "POST",
    auth: true,
    body: { product_id: id }
  });
}

export async function removeFavoriteProduct(productId: string): Promise<{ deleted: boolean }> {
  const id = (productId ?? "").trim();
  if (!id) throw new MobileApiError("Mã sản phẩm không hợp lệ.", 400, "INVALID_PRODUCT_ID");

  return apiRequest<{ deleted: boolean }>(
    `/customers/favorites/products/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      auth: true
    }
  );
}

export async function addFavoriteStore(storeId: string): Promise<FavoriteStoreEntry> {
  const id = (storeId ?? "").trim();
  if (!id) throw new MobileApiError("Mã cửa hàng không hợp lệ.", 400, "INVALID_STORE_ID");

  return apiRequest<FavoriteStoreEntry>("/customers/favorites/stores", {
    method: "POST",
    auth: true,
    body: { store_id: id }
  });
}

export async function removeFavoriteStore(storeId: string): Promise<{ deleted: boolean }> {
  const id = (storeId ?? "").trim();
  if (!id) throw new MobileApiError("Mã cửa hàng không hợp lệ.", 400, "INVALID_STORE_ID");

  return apiRequest<{ deleted: boolean }>(
    `/customers/favorites/stores/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      auth: true
    }
  );
}

// ───── Uy tín & Ví hoàn tiền (Trust / Wallet / Reputation)

type RawTrustPayload = Partial<CustomerTrustSummary> & {
  trust_score?: number;
  points?: number;
  red_label_banned_until?: string | null;
  red_ban_until?: string | null;
  wallet_balance_cents?: number;
};

export async function getMyTrust(): Promise<CustomerTrustSummary> {
  const raw = await apiRequest<RawTrustPayload>("/customers/me/trust", {
    method: "GET",
    auth: true
  });

  const points =
    typeof raw.points === "number"
      ? raw.points
      : typeof raw.trust_score === "number"
        ? raw.trust_score
        : 100;
  const redBanUntil = raw.red_ban_until ?? raw.red_label_banned_until ?? null;

  return {
    points,
    trust_score: points,
    rank: raw.rank ?? (points >= 70 ? "Tin cậy" : points >= 40 ? "Hạn chế" : "Chặn"),
    no_show_count: typeof raw.no_show_count === "number" ? raw.no_show_count : 0,
    no_show_limit: typeof raw.no_show_limit === "number" ? raw.no_show_limit : 3,
    window_days: typeof raw.window_days === "number" ? raw.window_days : 60,
    red_ban_until: redBanUntil,
    red_label_banned_until: redBanUntil,
    red_banned: Boolean(raw.red_banned ?? redBanUntil),
    blocked: Boolean(raw.blocked ?? points < 40),
    wallet_balance_cents:
      typeof raw.wallet_balance_cents === "number" ? raw.wallet_balance_cents : 0
  };
}

// ───── Tác động xanh (Eco-Impact)

type RawEcoImpactPayload = {
  period?: string;
  totals?: {
    meals_equivalent?: number;
    food_saved_kg?: number;
    co2_avoided_kg?: number;
    water_saved_liters?: number;
    money_saved_cents?: number;
    completed_orders?: number;
  };
  meals_saved?: number;
  food_kg_saved?: number;
  co2_kg_saved?: number;
  money_saved_cents?: number;
};

export async function getMyEcoImpact(period?: string): Promise<EcoImpactSummaryResult> {
  const raw = await apiRequest<RawEcoImpactPayload>("/eco-impact/me", {
    method: "GET",
    auth: true,
    query: period ? { period } : undefined
  });

  const totals = raw?.totals;
  return {
    meals_saved: Number(totals?.meals_equivalent ?? raw?.meals_saved ?? 0),
    food_kg_saved: Number(totals?.food_saved_kg ?? raw?.food_kg_saved ?? 0),
    co2_kg_saved: Number(totals?.co2_avoided_kg ?? raw?.co2_kg_saved ?? 0),
    money_saved_cents: Number(totals?.money_saved_cents ?? raw?.money_saved_cents ?? 0),
    water_liters_saved:
      totals?.water_saved_liters !== undefined ? Number(totals.water_saved_liters) : undefined,
    completed_orders:
      totals?.completed_orders !== undefined ? Number(totals.completed_orders) : undefined,
    period: raw?.period
  };
}

// ───── Chat đơn hàng (Order Chat)

export async function listOrderMessages(orderId: string): Promise<OrderChatThreadData> {
  const id = (orderId ?? "").trim();
  if (!id) throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");

  const raw = await apiRequest<OrderChatThreadData | OrderChatMessage[]>(
    `/orders/${encodeURIComponent(id)}/messages`,
    {
      method: "GET",
      auth: true
    }
  );

  if (Array.isArray(raw)) {
    return { messages: raw, can_send: true };
  }

  return {
    messages: Array.isArray(raw?.messages) ? raw.messages : [],
    can_send: Boolean(raw?.can_send)
  };
}

export async function sendOrderMessage(
  orderId: string,
  body: string
): Promise<OrderChatMessage> {
  const id = (orderId ?? "").trim();
  if (!id) throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");

  const trimmed = (body ?? "").trim();
  if (!trimmed) {
    throw new MobileApiError("Nội dung tin nhắn không được để trống.", 400, "EMPTY_MESSAGE");
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new MobileApiError(
      `Tin nhắn tối đa ${MAX_CHAT_MESSAGE_LENGTH} ký tự.`,
      400,
      "MESSAGE_TOO_LONG"
    );
  }

  return apiRequest<OrderChatMessage>(`/orders/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    auth: true,
    body: { body: trimmed }
  });
}

export async function markOrderMessagesRead(orderId: string): Promise<{ updated: number }> {
  const id = (orderId ?? "").trim();
  if (!id) throw new MobileApiError("Mã đơn hàng không hợp lệ.", 400, "INVALID_ORDER_ID");

  return apiRequest<{ updated: number }>(`/orders/${encodeURIComponent(id)}/messages/read`, {
    method: "POST",
    auth: true
  });
}

export async function getUnreadChatCount(): Promise<UnreadChatCountsData> {
  const raw = await apiRequest<
    Record<string, number> | { total?: number; by_order?: Record<string, number> }
  >("/orders/chat/unread", {
    method: "GET",
    auth: true
  });

  if (raw && typeof raw === "object" && "by_order" in raw && typeof raw.by_order === "object") {
    const byOrder = (raw.by_order ?? {}) as Record<string, number>;
    const computedTotal = Object.values(byOrder).reduce((acc, n) => acc + (Number(n) || 0), 0);
    return {
      by_order: byOrder,
      total: typeof raw.total === "number" ? raw.total : computedTotal
    };
  }

  if (raw && typeof raw === "object" && "total" in raw && typeof raw.total === "number" && Object.keys(raw).length === 1) {
    return {
      by_order: {},
      total: raw.total
    };
  }

  const byOrder: Record<string, number> = {};
  let total = 0;
  if (raw && typeof raw === "object") {
    for (const [orderId, count] of Object.entries(raw)) {
      const n = Number(count);
      if (Number.isFinite(n) && n > 0) {
        byOrder[orderId] = n;
        total += n;
      }
    }
  }
  return { by_order: byOrder, total };
}
