import type { MobilePlatform, StoreSummary } from "../types/api";

export type MapProviderName = "openfreemap" | "goong" | "vietmap" | "mapbox";

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface DirectionsTarget extends GeoPoint {
  label?: string;
}

export interface MapProviderInput {
  provider?: string | null;
  apiKey?: string | null;
}

export interface MapProviderConfig {
  provider: MapProviderName;
  styleUrl: string | null;
  hasApiKey: boolean;
  attribution: string;
}

const FORBIDDEN_OSM_DOMAINS = ["openstreetmap.org", "tile.osm.org", "opentopomap.org"] as const;

const OPENFREEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

const PROVIDER_ATTRIBUTION: Record<MapProviderName, string> = {
  openfreemap: "© OpenFreeMap · OpenMapTiles",
  goong: "© Goong Maps",
  vietmap: "© VietMap",
  mapbox: "© Mapbox"
};

/**
 * Hàng rào cứng cấm tuyệt đối việc tải tile trực tiếp từ máy chủ cộng đồng OpenStreetMap.
 */
export function assertNoDirectOsmTiles(url: string): void {
  const normalized = url.trim().toLowerCase();
  for (const forbidden of FORBIDDEN_OSM_DOMAINS) {
    if (normalized.includes(forbidden)) {
      throw new Error(`Direct OSM tile URL is forbidden by MIO SLA policy: ${url}`);
    }
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    for (const forbidden of FORBIDDEN_OSM_DOMAINS) {
      if (host === forbidden || host.endsWith(`.${forbidden}`)) {
        throw new Error(`Direct OSM tile host is forbidden by MIO SLA policy: ${host}`);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("forbidden by MIO SLA policy")) {
      throw err;
    }
  }
}

function resolveEnvApiKey(provider: MapProviderName): string | null {
  if (provider === "openfreemap") return null;
  if (typeof process === "undefined" || !process.env) return null;
  const providerKey =
    provider === "goong"
      ? process.env.EXPO_PUBLIC_GOONG_API_KEY
      : provider === "vietmap"
        ? process.env.EXPO_PUBLIC_VIETMAP_API_KEY
        : process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

  const raw = providerKey || process.env.EXPO_PUBLIC_MAP_API_KEY || "";
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeProvider(raw?: string | null): MapProviderName {
  const candidate = (
    raw ??
    (typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_MAP_PROVIDER : undefined) ??
    "openfreemap"
  )
    .trim()
    .toLowerCase();

  if (candidate === "" || candidate === "openfreemap") return "openfreemap";
  if (candidate === "goong") return "goong";
  if (candidate === "vietmap") return "vietmap";
  if (candidate === "mapbox") return "mapbox";

  throw new Error(
    `Unsupported map provider "${candidate}". Only approved providers ("openfreemap", "goong", "vietmap", "mapbox") are allowed.`
  );
}

export function resolveMapProviderConfig(input: MapProviderInput = {}): MapProviderConfig {
  const provider = normalizeProvider(input.provider);

  if (provider === "openfreemap") {
    assertNoDirectOsmTiles(OPENFREEMAP_STYLE_URL);
    return {
      provider: "openfreemap",
      styleUrl: OPENFREEMAP_STYLE_URL,
      hasApiKey: true,
      attribution: PROVIDER_ATTRIBUTION.openfreemap
    };
  }

  const rawKey = input.apiKey === undefined ? resolveEnvApiKey(provider) : (input.apiKey ?? "");
  const apiKey = rawKey ? rawKey.trim() : "";

  if (!apiKey) {
    return {
      provider,
      styleUrl: null,
      hasApiKey: false,
      attribution: PROVIDER_ATTRIBUTION[provider]
    };
  }

  const encodedKey = encodeURIComponent(apiKey);
  const styleUrl =
    provider === "goong"
      ? `https://tiles.goong.io/assets/goong_map_web.json?api_key=${encodedKey}`
      : provider === "vietmap"
        ? `https://maps.vietmap.vn/api/maps/light/styles.json?apikey=${encodedKey}`
        : `https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token=${encodedKey}`;

  assertNoDirectOsmTiles(styleUrl);

  return {
    provider,
    styleUrl,
    hasApiKey: true,
    attribution: PROVIDER_ATTRIBUTION[provider]
  };
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  if (
    !Number.isFinite(a.latitude) ||
    !Number.isFinite(a.longitude) ||
    !Number.isFinite(b.latitude) ||
    !Number.isFinite(b.longitude)
  ) {
    return Number.NaN;
  }
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * c;
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) {
    return "";
  }
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function buildDirectionsUrl(dest: DirectionsTarget, platform: MobilePlatform): string {
  if (!Number.isFinite(dest.latitude) || !Number.isFinite(dest.longitude)) {
    throw new Error("Invalid destination coordinates for directions URL.");
  }
  const lat = Number(dest.latitude.toFixed(6));
  const lng = Number(dest.longitude.toFixed(6));
  if (platform === "ios") {
    const query = dest.label ? `&q=${encodeURIComponent(dest.label)}` : "";
    return `maps://?daddr=${lat},${lng}${query}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/`/g, "&#96;");
}

function serializeSafeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

interface SanitizedStorePin {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceText: string;
  isOpen: boolean;
  rating: number | null;
}

function toSanitizedPins(center: GeoPoint, stores: readonly StoreSummary[]): SanitizedStorePin[] {
  const pins: SanitizedStorePin[] = [];
  for (const store of stores) {
    if (
      typeof store.latitude !== "number" ||
      typeof store.longitude !== "number" ||
      !Number.isFinite(store.latitude) ||
      !Number.isFinite(store.longitude)
    ) {
      continue;
    }
    const km =
      typeof store.distance_km === "number" && Number.isFinite(store.distance_km)
        ? store.distance_km
        : haversineDistanceKm(center, { latitude: store.latitude, longitude: store.longitude });

    pins.push({
      id: store.id,
      name: store.name,
      address: store.address,
      latitude: store.latitude,
      longitude: store.longitude,
      distanceText: formatDistanceKm(km),
      isOpen: store.is_open !== false,
      rating: typeof store.rating === "number" && Number.isFinite(store.rating) ? store.rating : null
    });
  }
  return pins;
}

/**
 * Tạo trang HTML MapLibre GL độc lập dùng DUY NHẤT style URL từ nhà cung cấp có SLA (Goong/VietMap/Mapbox),
 * hoặc danh sách thẻ cửa hàng gọn sạch khi dev chưa cấu hình API key. Mọi dữ liệu cửa hàng được escape chống XSS.
 */
export function buildMapHtmlDocument(
  config: MapProviderConfig,
  center: GeoPoint,
  stores: readonly StoreSummary[]
): string {
  const safeCenter: GeoPoint = {
    latitude: Number.isFinite(center.latitude) ? center.latitude : 10.7769,
    longitude: Number.isFinite(center.longitude) ? center.longitude : 106.7009
  };

  if (config.styleUrl) {
    assertNoDirectOsmTiles(config.styleUrl);
  }

  const pins = toSanitizedPins(safeCenter, stores);

  if (!config.hasApiKey || !config.styleUrl) {
    const cardsHtml =
      pins.length === 0
        ? `<div class="empty">Chưa có cửa hàng nào trong bán kính đã chọn.</div>`
        : pins
            .map(
              (pin) => `
      <button type="button" class="card" data-store-id="${escapeHtml(pin.id)}">
        <div class="row">
          <strong class="name">${escapeHtml(pin.name)}</strong>
          ${pin.distanceText ? `<span class="badge">${escapeHtml(pin.distanceText)}</span>` : ""}
        </div>
        <div class="addr">${escapeHtml(pin.address)}</div>
        <div class="meta">
          <span class="${pin.isOpen ? "open" : "closed"}">${pin.isOpen ? "Đang mở cửa" : "Tạm đóng"}</span>
          ${pin.rating !== null ? `<span>★ ${escapeHtml(pin.rating.toFixed(1))}</span>` : ""}
        </div>
      </button>`
            )
            .join("");

    return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
  <title>MIO Bản đồ cửa hàng</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; padding: 12px; background: #F8FAF9; color: #0F172A; }
    .banner { background: #E8F6EE; color: #135D36; border: 1px solid #BBF7D0; border-radius: 12px; padding: 10px 12px; font-size: 13px; margin-bottom: 12px; }
    .card { display: block; width: 100%; text-align: left; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 12px; margin-bottom: 10px; cursor: pointer; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .name { font-size: 15px; color: #0F172A; }
    .badge { background: #E8F6EE; color: #1B7F4B; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
    .addr { font-size: 13px; color: #475569; margin-top: 4px; }
    .meta { display: flex; gap: 12px; font-size: 12px; margin-top: 6px; color: #475569; }
    .open { color: #166534; font-weight: 600; }
    .closed { color: #991B1B; font-weight: 600; }
    .empty { text-align: center; padding: 24px 12px; color: #475569; font-size: 14px; }
  </style>
</head>
<body>
  <div class="banner">Chế độ danh sách dự phòng (${escapeHtml(config.provider.toUpperCase())} chưa cấu hình API key). Chạm vào cửa hàng để xem chi tiết.</div>
  <div id="list">${cardsHtml}</div>
  <script>
    document.querySelectorAll(".card").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-store-id");
        if (id && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: "select_store", storeId: id }));
        }
      });
    });
  </script>
</body>
</html>`;
  }

  const payloadJson = serializeSafeJsonForScript({
    styleUrl: config.styleUrl,
    attribution: config.attribution,
    center: safeCenter,
    stores: pins
  });

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>MIO Bản đồ</title>
  <link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #F8FAF9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .mio-pin { display: flex; align-items: center; gap: 4px; background: #1B7F4B; color: #FFFFFF; border: 2px solid #FFFFFF; border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 700; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25); cursor: pointer; white-space: nowrap; }
    .mio-pin.closed { background: #64748B; }
    .mio-user { width: 16px; height: 16px; border-radius: 999px; background: #2563EB; border: 3px solid #FFFFFF; box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.22); }
    .mio-attr { position: absolute; left: 8px; bottom: 8px; background: rgba(255,255,255,0.9); color: #475569; font-size: 11px; padding: 2px 6px; border-radius: 6px; z-index: 2; }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="mio-attr">${escapeHtml(config.attribution)}</div>
  <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
  <script>
    (function () {
      var data = ${payloadJson};
      function postSelect(storeId) {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: "select_store", storeId: storeId }));
        }
      }
      if (typeof maplibregl === "undefined") {
        var el = document.getElementById("map");
        el.style.padding = "16px";
        el.textContent = "Không thể tải bản đồ. Vui lòng kiểm tra kết nối mạng.";
        return;
      }
      var map = new maplibregl.Map({
        container: "map",
        style: data.styleUrl,
        center: [data.center.longitude, data.center.latitude],
        zoom: 13.5,
        attributionControl: false
      });

      var userDot = document.createElement("div");
      userDot.className = "mio-user";
      new maplibregl.Marker({ element: userDot })
        .setLngLat([data.center.longitude, data.center.latitude])
        .addTo(map);

      data.stores.forEach(function (store) {
        var pin = document.createElement("button");
        pin.type = "button";
        pin.className = store.isOpen ? "mio-pin" : "mio-pin closed";
        pin.textContent = store.name;
        pin.addEventListener("click", function (ev) {
          ev.stopPropagation();
          postSelect(store.id);
        });
        new maplibregl.Marker({ element: pin })
          .setLngLat([store.longitude, store.latitude])
          .addTo(map);
      });
    })();
  </script>
</body>
</html>`;
}
