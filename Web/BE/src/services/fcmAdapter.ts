/**
 * Zero-dependency Firebase Cloud Messaging (FCM) HTTP v1 adapter.
 * - Ký JWT Service Account bằng RS256 (node:crypto) và đổi lấy OAuth2 Bearer token (~50 phút TTL).
 * - Đọc trực tiếp FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY từ process.env.
 * - Không bao giờ ném ngoại lệ ra ngoài hay ghi log chứa token thiết bị đầy đủ.
 */
import crypto from "crypto";

const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const HTTP_TIMEOUT_MS = 5000;
const DEFAULT_TOKEN_TTL_SEC = 50 * 60; // ~50 phút cho token 3600s

export interface FcmTarget {
  token: string;
  platform: "ios" | "android";
  provider: "fcm" | "apns";
}

export interface FcmPayload {
  title: string;
  body: string;
  url: string;
  tag?: string | undefined;
  type?: string | undefined;
}

export interface FcmV1Request {
  message: {
    token: string;
    notification: {
      title: string;
      body: string;
    };
    data: Record<string, string>;
    android: {
      priority: "HIGH";
      notification?: { tag: string };
    };
    apns: {
      headers: { "apns-priority": "10" };
      payload: {
        aps: {
          sound: "default";
        };
      };
    };
  };
}

export interface FcmSendResult {
  ok: boolean;
  unregistered: boolean;
  error?: string | undefined;
}

export type FcmTransport = (
  target: FcmTarget,
  requestBody: FcmV1Request,
  payload: FcmPayload
) => Promise<FcmSendResult>;

interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

interface CachedAccessToken {
  accessToken: string;
  expiresAtMs: number;
  projectId: string;
  clientEmail: string;
}

let transportOverride: FcmTransport | null = null;
let cachedToken: CachedAccessToken | null = null;
let inflightToken: { key: string; promise: Promise<string> } | null = null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const normalizePrivateKey = (rawKey: string): string =>
  rawKey.replace(/\\n/g, "\n").trim();

const readFcmConfig = (): FcmConfig | null => {
  const projectId = (process.env.FCM_PROJECT_ID ?? "").trim();
  const clientEmail = (process.env.FCM_CLIENT_EMAIL ?? "").trim();
  const privateKey = normalizePrivateKey(process.env.FCM_PRIVATE_KEY ?? "");
  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
};

export const isFcmConfigured = (): boolean => readFcmConfig() !== null;

export const hasFcmTransport = (): boolean =>
  transportOverride !== null || isFcmConfigured();

export const setFcmTransport = (fn: FcmTransport | null): void => {
  transportOverride = fn;
};

export const resetFcmTokenCache = (): void => {
  cachedToken = null;
  inflightToken = null;
};

export const createServiceAccountJwt = (
  clientEmail: string,
  privateKey: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): string => {
  const normalizedKey = normalizePrivateKey(privateKey);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" }), "utf8").toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      sub: clientEmail,
      aud: OAUTH_TOKEN_URL,
      scope: FCM_SCOPE,
      iat: nowSec,
      exp: nowSec + 3600
    }),
    "utf8"
  ).toString("base64url");

  const signingInput = `${header}.${claims}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(normalizedKey).toString("base64url");
  return `${signingInput}.${signature}`;
};

const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const fetchAccessToken = async (config: FcmConfig): Promise<string> => {
  const jwt = createServiceAccountJwt(config.clientEmail, config.privateKey);
  const response = await fetchWithTimeout(
    OAUTH_TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt
      }).toString()
    },
    HTTP_TIMEOUT_MS
  );

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }

  if (!response.ok || !isRecord(parsed) || typeof parsed.access_token !== "string" || !parsed.access_token) {
    const errDesc = isRecord(parsed) && typeof parsed.error_description === "string"
      ? parsed.error_description
      : `oauth_http_${response.status}`;
    throw new Error(`FCM OAuth2 token error: ${errDesc}`);
  }

  const rawExpiresIn = typeof parsed.expires_in === "number" && Number.isFinite(parsed.expires_in)
    ? parsed.expires_in
    : 3600;
  const ttlSec = Math.max(60, Math.min(rawExpiresIn - 600, DEFAULT_TOKEN_TTL_SEC));

  cachedToken = {
    accessToken: parsed.access_token,
    expiresAtMs: Date.now() + ttlSec * 1000,
    projectId: config.projectId,
    clientEmail: config.clientEmail
  };

  return parsed.access_token;
};

const getAccessToken = async (config: FcmConfig): Promise<string> => {
  if (
    cachedToken &&
    cachedToken.projectId === config.projectId &&
    cachedToken.clientEmail === config.clientEmail &&
    cachedToken.expiresAtMs > Date.now()
  ) {
    return cachedToken.accessToken;
  }

  const cacheKey = `${config.projectId}:${config.clientEmail}`;
  if (inflightToken && inflightToken.key === cacheKey) {
    return inflightToken.promise;
  }

  const promise = fetchAccessToken(config).finally(() => {
    if (inflightToken?.key === cacheKey) {
      inflightToken = null;
    }
  });
  inflightToken = { key: cacheKey, promise };
  return promise;
};

export const buildFcmV1Request = (target: FcmTarget, payload: FcmPayload): FcmV1Request => {
  const data: Record<string, string> = {
    url: String(payload.url),
    platform: String(target.platform),
    provider: String(target.provider)
  };
  if (payload.tag !== undefined) data.tag = String(payload.tag);
  if (payload.type !== undefined) data.type = String(payload.type);

  return {
    message: {
      token: target.token,
      notification: {
        title: payload.title,
        body: payload.body
      },
      data,
      android: {
        priority: "HIGH",
        ...(payload.tag ? { notification: { tag: payload.tag } } : {})
      },
      apns: {
        headers: { "apns-priority": "10" },
        payload: {
          aps: {
            sound: "default"
          }
        }
      }
    }
  };
};

const parseFcmErrorResponse = (status: number, rawBody: string): FcmSendResult => {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    parsed = null;
  }

  const errObj = isRecord(parsed) && isRecord(parsed.error) ? parsed.error : null;
  const errStatus = typeof errObj?.status === "string" ? errObj.status : "";
  const errMessage = typeof errObj?.message === "string" ? errObj.message : "";
  const detailCodes: string[] = [];

  if (Array.isArray(errObj?.details)) {
    for (const detail of errObj.details) {
      if (isRecord(detail) && typeof detail.errorCode === "string") {
        detailCodes.push(detail.errorCode);
      }
    }
  }

  const unregistered =
    status === 404 ||
    status === 410 ||
    errStatus === "UNREGISTERED" ||
    errStatus === "INVALID_ARGUMENT" ||
    detailCodes.includes("UNREGISTERED") ||
    detailCodes.includes("INVALID_ARGUMENT");

  const codeLabel = detailCodes[0] ?? (errStatus || `HTTP_${status}`);
  const error = errMessage ? `${codeLabel}: ${errMessage}` : codeLabel;

  return { ok: false, unregistered, error };
};

export const sendFcmMessage = async (
  target: FcmTarget,
  payload: FcmPayload
): Promise<FcmSendResult> => {
  try {
    const requestBody = buildFcmV1Request(target, payload);

    if (transportOverride !== null) {
      const res = await transportOverride(target, requestBody, payload);
      return {
        ok: Boolean(res.ok),
        unregistered: Boolean(res.unregistered),
        ...(res.error !== undefined ? { error: res.error } : {})
      };
    }

    const config = readFcmConfig();
    if (!config) {
      return { ok: false, unregistered: false, error: "fcm_not_configured" };
    }

    const accessToken = await getAccessToken(config);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`;
    const response = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      },
      HTTP_TIMEOUT_MS
    );

    if (response.ok) {
      return { ok: true, unregistered: false };
    }

    if (response.status === 401) {
      resetFcmTokenCache();
    }

    const rawBody = await response.text();
    return parseFcmErrorResponse(response.status, rawBody);
  } catch (error) {
    return {
      ok: false,
      unregistered: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
};
