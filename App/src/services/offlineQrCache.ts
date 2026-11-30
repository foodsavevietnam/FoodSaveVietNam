import type { OrderRecord, OrderStatus } from "../types/api";
import { STORAGE_KEYS } from "./secureStorage";

export interface OfflineKVStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem?(key: string): Promise<void>;
  deleteItem?(key: string): Promise<void>;
}

export interface OfflineOrderQrEntry {
  orderId: string;
  order_number: string;
  status: OrderStatus;
  pickup_code: string;
  qr_code: string;
  store_name: string;
  store_address: string;
  pickup_deadline: string | null;
  total_cents?: number;
  cached_at: number;
}

export interface OfflineQrPruneResult {
  removedCount: number;
  remaining: OfflineOrderQrEntry[];
}

export interface BrightnessDriver {
  getBrightnessAsync(): Promise<number>;
  setBrightnessAsync(brightnessValue: number): Promise<void>;
}

export interface BrightnessBooster {
  boost(): Promise<{ boosted: boolean; originalBrightness: number | null }>;
  restore(): Promise<boolean>;
  isBoosted(): boolean;
  getOriginalBrightness(): number | null;
}

export const OFFLINE_QR_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const TERMINAL_ORDER_STATUSES = new Set<OrderStatus>(["completed", "cancelled", "no_show"]);

const memoryStore = new Map<string, string>();
let customStoreOverride: OfflineKVStore | null = null;

type AsyncStorageLike = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem?: (key: string) => Promise<void>;
  default?: {
    getItem: (key: string) => Promise<string | null>;
    setItem: (key: string, value: string) => Promise<void>;
    removeItem?: (key: string) => Promise<void>;
  };
};

let cachedAsyncStorage: OfflineKVStore | null | undefined;

function loadNativeAsyncStorage(): OfflineKVStore | null {
  if (cachedAsyncStorage !== undefined) return cachedAsyncStorage;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-async-storage/async-storage") as AsyncStorageLike;
    const candidate = mod?.default ?? mod;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function"
    ) {
      cachedAsyncStorage = candidate;
      return candidate;
    }
  } catch {
    // Môi trường Node test không có runtime React Native
  }
  cachedAsyncStorage = null;
  return null;
}

const defaultMemoryStore: OfflineKVStore = {
  async getItem(key: string): Promise<string | null> {
    return memoryStore.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    memoryStore.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    memoryStore.delete(key);
  }
};

function resolveStore(store?: OfflineKVStore): OfflineKVStore {
  if (store) return store;
  if (customStoreOverride) return customStoreOverride;
  return loadNativeAsyncStorage() ?? defaultMemoryStore;
}

export function setOfflineQrStoreOverride(store: OfflineKVStore | null): void {
  customStoreOverride = store;
}

export function resetOfflineQrCacheMemory(): void {
  memoryStore.clear();
}

export function derivePickupCode(order: {
  pickup_code?: string | null;
  order_number?: string;
  qr_code?: string | null;
  id?: string;
}): string {
  const direct = order.pickup_code?.trim();
  if (direct && direct.length > 0) {
    return direct.toUpperCase();
  }
  const source = (order.order_number || order.qr_code || order.id || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  if (source.length >= 6) {
    return source.slice(-6);
  }
  return source.padStart(6, "0");
}

async function readCacheMap(store?: OfflineKVStore): Promise<Record<string, OfflineOrderQrEntry>> {
  const kv = resolveStore(store);
  const raw = await kv.getItem(STORAGE_KEYS.OFFLINE_QR_CACHE);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, OfflineOrderQrEntry>;
    }
  } catch {
    // JSON hỏng -> khởi tạo lại rỗng
  }
  return {};
}

async function writeCacheMap(
  map: Record<string, OfflineOrderQrEntry>,
  store?: OfflineKVStore
): Promise<void> {
  const kv = resolveStore(store);
  await kv.setItem(STORAGE_KEYS.OFFLINE_QR_CACHE, JSON.stringify(map));
}

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return TERMINAL_ORDER_STATUSES.has(status);
}

/**
 * Lưu thông tin mã QR nhận hàng của đơn đang xử lý vào bộ nhớ máy
 * để người mua mở quét tại quầy ngay cả khi không có sóng 4G/Wi-Fi.
 * Nếu đơn đã hoàn tất/hủy/no_show thì tự động xóa khỏi cache.
 */
export async function saveOrderQrOffline(
  order: OrderRecord | OfflineOrderQrEntry,
  options?: { nowMs?: number; store?: OfflineKVStore }
): Promise<OfflineOrderQrEntry | null> {
  const nowMs = options?.nowMs ?? Date.now();
  const store = options?.store;
  const orderId = "orderId" in order ? order.orderId : order.id;
  if (!orderId) return null;

  const map = await readCacheMap(store);

  if (isTerminalOrderStatus(order.status)) {
    if (orderId in map) {
      delete map[orderId];
      await writeCacheMap(map, store);
    }
    return null;
  }

  const entry: OfflineOrderQrEntry =
    "orderId" in order
      ? {
          ...order,
          pickup_code: derivePickupCode({
            pickup_code: order.pickup_code,
            order_number: order.order_number,
            qr_code: order.qr_code,
            id: order.orderId
          }),
          cached_at: typeof order.cached_at === "number" ? order.cached_at : nowMs
        }
      : {
          orderId: order.id,
          order_number: order.order_number,
          status: order.status,
          pickup_code: derivePickupCode(order),
          qr_code: order.qr_code?.trim() || order.order_number || order.id,
          store_name: order.store?.name?.trim() || "Cửa hàng MIO",
          store_address: order.store?.address?.trim() || "",
          pickup_deadline: order.pickup_deadline ?? null,
          total_cents: order.total_cents,
          cached_at: nowMs
        };

  map[orderId] = entry;
  await writeCacheMap(map, store);
  return entry;
}

export async function getOfflineOrderQr(
  orderId: string,
  store?: OfflineKVStore
): Promise<OfflineOrderQrEntry | null> {
  if (!orderId) return null;
  const map = await readCacheMap(store);
  return map[orderId] ?? null;
}

export async function listOfflineOrderQrs(store?: OfflineKVStore): Promise<OfflineOrderQrEntry[]> {
  const map = await readCacheMap(store);
  return Object.values(map).sort((a, b) => b.cached_at - a.cached_at);
}

export async function removeOfflineOrderQr(
  orderId: string,
  store?: OfflineKVStore
): Promise<void> {
  if (!orderId) return;
  const map = await readCacheMap(store);
  if (orderId in map) {
    delete map[orderId];
    await writeCacheMap(map, store);
  }
}

/**
 * Dọn các mã QR ngoại tuyến đã kết thúc (completed/cancelled/no_show)
 * hoặc lưu quá 48 giờ.
 */
export async function pruneExpiredOfflineQrs(
  nowMs: number = Date.now(),
  store?: OfflineKVStore
): Promise<OfflineQrPruneResult> {
  const map = await readCacheMap(store);
  const nextMap: Record<string, OfflineOrderQrEntry> = {};
  let removedCount = 0;

  for (const [id, entry] of Object.entries(map)) {
    const isExpired =
      typeof entry.cached_at !== "number" || nowMs - entry.cached_at > OFFLINE_QR_MAX_AGE_MS;
    const isTerminal = isTerminalOrderStatus(entry.status);
    if (isExpired || isTerminal) {
      removedCount += 1;
      continue;
    }
    nextMap[id] = entry;
  }

  if (removedCount > 0) {
    await writeCacheMap(nextMap, store);
  }

  const remaining = Object.values(nextMap).sort((a, b) => b.cached_at - a.cached_at);
  return { removedCount, remaining };
}

function loadExpoBrightnessDriver(): BrightnessDriver | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-brightness") as Partial<BrightnessDriver>;
    if (
      mod &&
      typeof mod.getBrightnessAsync === "function" &&
      typeof mod.setBrightnessAsync === "function"
    ) {
      return {
        getBrightnessAsync: () => mod.getBrightnessAsync!(),
        setBrightnessAsync: (value: number) => mod.setBrightnessAsync!(value)
      };
    }
  } catch {
    // Môi trường Node test hoặc thiết bị không hỗ trợ expo-brightness
  }
  return null;
}

/**
 * Tăng độ sáng màn hình lên 100% (1.0) khi hiển thị mã QR nhận hàng
 * và đảm bảo khôi phục đúng độ sáng gốc khi đóng modal / unmount màn hình.
 */
export function createBrightnessBooster(driver?: BrightnessDriver | null): BrightnessBooster {
  let originalBrightness: number | null = null;
  let boosted = false;
  let epoch = 0;

  const getDriver = (): BrightnessDriver | null => {
    if (driver !== undefined) return driver;
    return loadExpoBrightnessDriver();
  };

  return {
    async boost(): Promise<{ boosted: boolean; originalBrightness: number | null }> {
      if (boosted) {
        return { boosted: true, originalBrightness };
      }

      const activeDriver = getDriver();
      if (!activeDriver) {
        return { boosted: false, originalBrightness: null };
      }

      const startEpoch = epoch;
      try {
        const current = await activeDriver.getBrightnessAsync();
        const captured =
          typeof current === "number" && Number.isFinite(current)
            ? Math.min(1, Math.max(0, current))
            : 0.5;

        // Nếu restore() được gọi trong lúc đang await getBrightnessAsync(), hủy boost ngay
        if (epoch !== startEpoch) {
          return { boosted: false, originalBrightness: null };
        }

        originalBrightness = captured;
        await activeDriver.setBrightnessAsync(1.0);

        // Nếu restore() được gọi trong lúc đang await setBrightnessAsync(1.0), khôi phục ngay lập tức
        if (epoch !== startEpoch) {
          originalBrightness = null;
          boosted = false;
          await activeDriver.setBrightnessAsync(captured).catch(() => undefined);
          return { boosted: false, originalBrightness: null };
        }

        boosted = true;
        return { boosted: true, originalBrightness };
      } catch {
        return { boosted: false, originalBrightness };
      }
    },

    async restore(): Promise<boolean> {
      epoch += 1;
      if (!boosted && originalBrightness === null) {
        return false;
      }

      const activeDriver = getDriver();
      const toRestore = originalBrightness;
      boosted = false;
      originalBrightness = null;

      if (!activeDriver || toRestore === null) {
        return false;
      }

      try {
        await activeDriver.setBrightnessAsync(toRestore);
        return true;
      } catch {
        return false;
      }
    },

    isBoosted(): boolean {
      return boosted;
    },

    getOriginalBrightness(): number | null {
      return originalBrightness;
    }
  };
}
