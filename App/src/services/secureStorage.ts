/**
 * Lưu trữ khóa phiên an toàn (Keychain iOS / EncryptedSharedPreferences Android qua expo-secure-store).
 * Tuyệt đối KHÔNG dùng localStorage cho JWT / refresh token.
 * Hỗ trợ driver giả lập bộ nhớ cho kiểm thử tự động Node offline.
 */
export interface SecureKVStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

const memoryFallback = new Map<string, string>();
let customStore: SecureKVStore | null = null;

type ExpoSecureStoreModule = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

let cachedNativeModule: ExpoSecureStoreModule | null | undefined;

function loadNativeSecureStore(): ExpoSecureStoreModule | null {
  if (cachedNativeModule !== undefined) return cachedNativeModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as ExpoSecureStoreModule;
    if (mod && typeof mod.getItemAsync === "function") {
      cachedNativeModule = mod;
      return mod;
    }
  } catch {
    // Chạy trong môi trường Node test không có runtime Expo native
  }
  cachedNativeModule = null;
  return null;
}

export function setSecureStoreOverride(store: SecureKVStore | null): void {
  customStore = store;
}

export function resetMemorySecureStore(): void {
  memoryFallback.clear();
}

export const secureStorage: SecureKVStore = {
  async getItem(key: string): Promise<string | null> {
    if (customStore) return customStore.getItem(key);
    const native = loadNativeSecureStore();
    if (native) return native.getItemAsync(key);
    return memoryFallback.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (customStore) return customStore.setItem(key, value);
    const native = loadNativeSecureStore();
    if (native) return native.setItemAsync(key, value);
    memoryFallback.set(key, value);
  },
  async deleteItem(key: string): Promise<void> {
    if (customStore) return customStore.deleteItem(key);
    const native = loadNativeSecureStore();
    if (native) return native.deleteItemAsync(key);
    memoryFallback.delete(key);
  }
};

export const STORAGE_KEYS = {
  ACCESS_TOKEN: "mio_access_token",
  REFRESH_TOKEN: "mio_refresh_token",
  USER_PROFILE: "mio_user_profile",
  VOLUNTEER_ACCESS_TOKEN: "mio_volunteer_access_token",
  VOLUNTEER_REFRESH_TOKEN: "mio_volunteer_refresh_token",
  OFFLINE_QR_CACHE: "mio_offline_qr_cache_v1",
  PENDING_CHECKOUT_IDEM: "mio_pending_checkout_idem_v1"
} as const;
