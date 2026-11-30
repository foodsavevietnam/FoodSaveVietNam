import type { ApiEnvelope, MobilePlatform } from "../types/api";
import { STORAGE_KEYS, secureStorage } from "./secureStorage";

export class MobileApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = "MobileApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  appVersion: string;
  platform: MobilePlatform;
  fetchImpl?: typeof fetch;
  onUnauthorized?: () => void;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  auth?: boolean;
  bearerOverride?: string | null;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  skipAutoRefresh?: boolean;
}

const DEFAULT_BASE_URL =
  (typeof process !== "undefined" && process.env?.EXPO_PUBLIC_API_BASE_URL) ||
  "https://makeitorganized.netlify.app/api/v1";

let clientConfig: ApiClientConfig = {
  baseUrl: DEFAULT_BASE_URL.replace(/\/+$/, ""),
  appVersion: "1.0.0",
  platform: "ios"
};

let refreshInFlight: Promise<string | null> | null = null;

export function configureApiClient(patch: Partial<ApiClientConfig>): void {
  clientConfig = {
    ...clientConfig,
    ...patch,
    baseUrl: (patch.baseUrl ?? clientConfig.baseUrl).replace(/\/+$/, "")
  };
}

export function getApiClientConfig(): ApiClientConfig {
  return clientConfig;
}

/**
 * Sinh Idempotency-Key hợp lệ theo regex backend `^[A-Za-z0-9_\-:.]{8,255}$`.
 */
export function generateIdempotencyKey(prefix = "mio"): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 10)}`;
  const sanitizedPrefix = prefix.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 24) || "mio";
  return `${sanitizedPrefix}:${randomPart}`.slice(0, 120);
}

function buildUrl(path: string, query?: ApiRequestOptions["query"]): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${clientConfig.baseUrl}${cleanPath}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === "") continue;
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = await secureStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    if (!refreshToken) return null;

    const fetcher = clientConfig.fetchImpl ?? globalThis.fetch;
    try {
      const res = await fetcher(buildUrl("/auth/refresh"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-App-Version": clientConfig.appVersion,
          "X-Platform": clientConfig.platform
        },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      if (!res.ok) {
        await secureStorage.deleteItem(STORAGE_KEYS.ACCESS_TOKEN);
        await secureStorage.deleteItem(STORAGE_KEYS.REFRESH_TOKEN);
        return null;
      }
      const json = (await res.json()) as ApiEnvelope<{
        access_token?: string;
        refresh_token?: string;
        session?: { access_token?: string; refresh_token?: string };
      }>;
      if (!json.success) return null;
      const newAccess = json.data.access_token ?? json.data.session?.access_token ?? null;
      const newRefresh = json.data.refresh_token ?? json.data.session?.refresh_token ?? null;
      if (!newAccess) return null;
      await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, newAccess);
      if (newRefresh) {
        await secureStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, newRefresh);
      }
      return newAccess;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const fetcher = clientConfig.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 15000;

  const execute = async (tokenOverride?: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      "X-App-Version": clientConfig.appVersion,
      "X-Platform": clientConfig.platform,
      ...options.headers
    };

    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    if (tokenOverride !== undefined) {
      if (tokenOverride) headers.Authorization = `Bearer ${tokenOverride}`;
    } else if (options.bearerOverride) {
      headers.Authorization = `Bearer ${options.bearerOverride}`;
    } else if (options.auth) {
      const token = await secureStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetcher(buildUrl(path, options.query), {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new MobileApiError("Kết nối quá thời gian chờ. Vui lòng thử lại.", 408, "TIMEOUT");
      }
      throw new MobileApiError("Không thể kết nối máy chủ MIO. Kiểm tra mạng và thử lại.", 0, "NETWORK_ERROR");
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await execute();

  // Tự động làm mới phiên khi JWT hết hạn (chỉ với luồng auth chuẩn, không lặp vô hạn)
  if (res.status === 401 && options.auth && !options.bearerOverride && !options.skipAutoRefresh) {
    const renewed = await tryRefreshAccessToken();
    if (renewed) {
      res = await execute(renewed);
    } else {
      clientConfig.onUnauthorized?.();
    }
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new MobileApiError("Phản hồi máy chủ không hợp lệ.", res.status, "BAD_RESPONSE");
  }

  if (!res.ok || !parsed.success) {
    const errObj = !parsed.success ? parsed.error : undefined;
    throw new MobileApiError(
      errObj?.message || `Yêu cầu thất bại (${res.status})`,
      res.status,
      errObj?.code || "API_ERROR",
      errObj?.details
    );
  }

  return parsed.data;
}
