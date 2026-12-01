import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { configureApiClient } from "../dist/test-build/services/apiClient.js";
import {
  STORAGE_KEYS,
  resetMemorySecureStore,
  secureStorage
} from "../dist/test-build/services/secureStorage.js";
import {
  computeDiscountPercent,
  getOrderPolicy,
  getProduct,
  getStore,
  listProducts,
  listStores,
  listVouchers,
  sortDealsByUrgency
} from "../dist/test-build/services/catalogClient.js";
import {
  assertNoDirectOsmTiles,
  buildDirectionsUrl,
  buildMapHtmlDocument,
  formatDistanceKm,
  haversineDistanceKm,
  resolveMapProviderConfig
} from "../dist/test-build/services/mapProvider.js";

function mockJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return { success: true, data };
    }
  };
}

describe("catalogClient", () => {
  const captured = [];

  beforeEach(async () => {
    captured.length = 0;
    resetMemorySecureStore();
    // Seed an active token to verify catalog endpoints NEVER attach Authorization header (CDN-cacheable)
    await secureStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, "secret-jwt-must-not-be-sent");

    configureApiClient({
      baseUrl: "https://api.mio.test/api/v1",
      appVersion: "1.0.0",
      platform: "ios",
      fetchImpl: async (url, init) => {
        captured.push({ url: String(url), init });
        const parsed = new URL(String(url));
        if (parsed.pathname.endsWith("/catalog/products")) {
          return mockJsonResponse({
            items: [
              {
                id: "p1",
                store_id: "s1",
                name: "Bánh mì bơ tỏi",
                original_price_cents: 50000,
                price_cents: 20000,
                stock_quantity: 4,
                label: "red",
                stores: { id: "s1", name: "Tiệm Bánh MIO", address: "12 Lê Lợi" }
              }
            ],
            pagination: { page: 1, limit: 20, total: 1, total_pages: 1 }
          });
        }
        if (parsed.pathname.includes("/catalog/products/")) {
          return mockJsonResponse({
            id: "p1",
            store_id: "s1",
            name: "Bánh mì bơ tỏi",
            original_price_cents: 50000,
            sale_price_cents: 20000,
            quantity_available: 4,
            label: "red"
          });
        }
        if (parsed.pathname.endsWith("/catalog/stores")) {
          return mockJsonResponse({
            items: [{ id: "s1", name: "Tiệm Bánh MIO", address: "12 Lê Lợi" }],
            pagination: { page: 1, limit: 20, total: 1, total_pages: 1 }
          });
        }
        if (parsed.pathname.includes("/catalog/stores/")) {
          return mockJsonResponse({ id: "s1", name: "Tiệm Bánh MIO", address: "12 Lê Lợi" });
        }
        if (parsed.pathname.endsWith("/catalog/vouchers")) {
          return mockJsonResponse([
            {
              id: "v1",
              code: "SAVE20",
              name: "Giảm 20%",
              percent_off: 20,
              min_order_cents: 50000
            }
          ]);
        }
        if (parsed.pathname.endsWith("/catalog/policy")) {
          return mockJsonResponse({
            labels: {
              green: { pay_minutes: 15, pickup_minutes: 180, cancel_free_before_pickup_minutes: 60 },
              yellow: { pay_minutes: 10, pickup_minutes: 90, cancel_free_before_pickup_minutes: 30 },
              red: { pay_minutes: 5, pickup_minutes: 45, cancel_free_before_pickup_minutes: 15 }
            },
            grace_cancel_minutes: 5,
            no_show_ban_count: 3,
            no_show_window_days: 30,
            red_ban_days: 7,
            complaint: { window_hours_cooked: 2, window_hours_other: 6, store_response_hours: 12 },
            reputation: {
              initial: 100,
              pickup_success: 2,
              no_show: -25,
              late_cancel: -10,
              false_complaint: -15,
              blocked_below: 30
            }
          });
        }
        return mockJsonResponse({});
      }
    });
  });

  it("serializes lat, lng, radius_km, label, search and omits Authorization header on listProducts", async () => {
    const res = await listProducts({
      page: 2,
      limit: 15,
      label: "red",
      search: "  bánh mì  ",
      store_id: "store-1",
      lat: 10.7769,
      lng: 106.7009,
      radius_km: 5,
      sort: "nearest"
    });

    assert.equal(captured.length, 1);
    const reqUrl = new URL(captured[0].url);
    assert.equal(reqUrl.pathname, "/api/v1/catalog/products");
    assert.equal(reqUrl.searchParams.get("page"), "2");
    assert.equal(reqUrl.searchParams.get("limit"), "15");
    assert.equal(reqUrl.searchParams.get("label"), "red");
    assert.equal(reqUrl.searchParams.get("search"), "bánh mì");
    assert.equal(reqUrl.searchParams.get("store_id"), "store-1");
    assert.equal(reqUrl.searchParams.get("lat"), "10.7769");
    assert.equal(reqUrl.searchParams.get("lng"), "106.7009");
    assert.equal(reqUrl.searchParams.get("radius_km"), "5");
    assert.equal(reqUrl.searchParams.get("sort"), "nearest");

    const headers = captured[0].init.headers;
    assert.equal(headers.Authorization, undefined);
    assert.equal(headers.authorization, undefined);

    // Also verifies normalization from backend price_cents / stock_quantity / stores
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].sale_price_cents, 20000);
    assert.equal(res.items[0].quantity_available, 4);
    assert.equal(res.items[0].discount_percent, 60);
    assert.equal(res.items[0].store?.name, "Tiệm Bánh MIO");
  });

  it("calls getProduct, listStores, getStore, listVouchers, getOrderPolicy without Authorization header", async () => {
    const product = await getProduct("p1");
    const stores = await listStores({ lat: 10.77, lng: 106.7, radius_km: 10, search: "MIO" });
    const store = await getStore("s1");
    const vouchers = await listVouchers("s1");
    const policy = await getOrderPolicy();

    assert.equal(product.id, "p1");
    assert.equal(stores.items.length, 1);
    assert.equal(store.id, "s1");
    assert.equal(vouchers.length, 1);
    assert.equal(vouchers[0].discount_type, "percent");
    assert.equal(vouchers[0].discount_value, 20);
    assert.equal(policy.labels.red.pickup_minutes, 45);

    assert.equal(captured.length, 5);
    for (const call of captured) {
      assert.equal(call.init.headers.Authorization, undefined);
      assert.equal(call.init.headers.authorization, undefined);
    }

    const storesUrl = new URL(captured[1].url);
    assert.equal(storesUrl.searchParams.get("radius_km"), "10");
    assert.equal(storesUrl.searchParams.get("search"), "MIO");

    const vouchersUrl = new URL(captured[3].url);
    assert.equal(vouchersUrl.searchParams.get("store_id"), "s1");
  });

  it("computes discount percent and sorts deals by urgency (red -> yellow -> green, distance, discount)", () => {
    assert.equal(computeDiscountPercent(100000, 40000), 60);
    assert.equal(computeDiscountPercent(50000, 50000), 0);
    assert.equal(computeDiscountPercent(0, 10000), 0);
    assert.equal(computeDiscountPercent(50000, 0), 100);

    const input = [
      {
        id: "g1",
        store_id: "s1",
        name: "Green near",
        original_price_cents: 100000,
        sale_price_cents: 70000,
        quantity_available: 5,
        label: "green",
        distance_km: 0.4
      },
      {
        id: "y-far",
        store_id: "s2",
        name: "Yellow far",
        original_price_cents: 100000,
        sale_price_cents: 50000,
        quantity_available: 3,
        label: "yellow",
        distance_km: 3.0
      },
      {
        id: "y-near-low",
        store_id: "s3",
        name: "Yellow near low discount",
        original_price_cents: 100000,
        sale_price_cents: 60000,
        quantity_available: 3,
        label: "yellow",
        distance_km: 1.0
      },
      {
        id: "y-near-high",
        store_id: "s4",
        name: "Yellow near high discount",
        original_price_cents: 100000,
        sale_price_cents: 45000,
        quantity_available: 3,
        label: "yellow",
        distance_km: 1.0
      },
      {
        id: "r1",
        store_id: "s5",
        name: "Red urgent",
        original_price_cents: 100000,
        sale_price_cents: 30000,
        quantity_available: 2,
        label: "red",
        distance_km: 2.5
      }
    ];

    const sorted = sortDealsByUrgency(input);
    assert.deepEqual(
      sorted.map((item) => item.id),
      ["r1", "y-near-high", "y-near-low", "y-far", "g1"]
    );
    // Input array must remain unmutated
    assert.equal(input[0].id, "g1");
  });
});

describe("mapProvider (SLA-backed, zero OSM tiles)", () => {
  it("resolves valid OpenFreeMap (zero-key default), Goong, VietMap, and Mapbox style URLs", () => {
    const freeDefault = resolveMapProviderConfig();
    assert.equal(freeDefault.provider, "openfreemap");
    assert.equal(freeDefault.hasApiKey, true);
    assert.equal(freeDefault.styleUrl, "https://tiles.openfreemap.org/styles/liberty");

    const goong = resolveMapProviderConfig({ provider: "goong", apiKey: "goong-key-123" });
    assert.equal(goong.provider, "goong");
    assert.equal(goong.hasApiKey, true);
    assert.equal(
      goong.styleUrl,
      "https://tiles.goong.io/assets/goong_map_web.json?api_key=goong-key-123"
    );

    const vietmap = resolveMapProviderConfig({ provider: "vietmap", apiKey: "vm-key-456" });
    assert.equal(vietmap.provider, "vietmap");
    assert.equal(vietmap.hasApiKey, true);
    assert.equal(
      vietmap.styleUrl,
      "https://maps.vietmap.vn/api/maps/light/styles.json?apikey=vm-key-456"
    );

    const mapbox = resolveMapProviderConfig({ provider: "mapbox", apiKey: "pk.mb-789" });
    assert.equal(mapbox.provider, "mapbox");
    assert.equal(mapbox.hasApiKey, true);
    assert.equal(
      mapbox.styleUrl,
      "https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token=pk.mb-789"
    );

    const missingKey = resolveMapProviderConfig({ provider: "goong", apiKey: "" });
    assert.equal(missingKey.hasApiKey, false);
    assert.equal(missingKey.styleUrl, null);
  });

  it("rejects any direct OSM tile URL and unsupported OSM provider", () => {
    assert.throws(
      () => assertNoDirectOsmTiles("https://tile.openstreetmap.org/12/3260/1924.png"),
      /forbidden/i
    );
    assert.throws(
      () => assertNoDirectOsmTiles("https://a.tile.osm.org/12/3260/1924.png"),
      /forbidden/i
    );
    assert.throws(
      () => assertNoDirectOsmTiles("https://a.tile.opentopomap.org/12/3260/1924.png"),
      /forbidden/i
    );
    assert.throws(
      () => resolveMapProviderConfig({ provider: "osm", apiKey: "anything" }),
      /Unsupported map provider/i
    );

    assert.doesNotThrow(() =>
      assertNoDirectOsmTiles("https://tiles.goong.io/assets/goong_map_web.json?api_key=abc")
    );
  });

  it("computes accurate Haversine distances and formats meters/km", () => {
    // Bến Thành Market to Landmark 81 (Ho Chi Minh City) ≈ 3.6 km
    const benThanh = { latitude: 10.7725, longitude: 106.698 };
    const landmark81 = { latitude: 10.795, longitude: 106.7218 };
    const dist = haversineDistanceKm(benThanh, landmark81);
    assert.ok(dist > 3.2 && dist < 4.1, `Expected ~3.6 km, got ${dist}`);

    assert.equal(haversineDistanceKm(benThanh, benThanh), 0);
    assert.equal(formatDistanceKm(0.45), "450 m");
    assert.equal(formatDistanceKm(2.34), "2.3 km");
    assert.equal(formatDistanceKm(null), "");
  });

  it("builds iOS Apple Maps and Android Google Maps directions URLs", () => {
    const iosUrl = buildDirectionsUrl({ latitude: 10.7769, longitude: 106.7009 }, "ios");
    assert.equal(iosUrl, "maps://?daddr=10.7769,106.7009");

    const androidUrl = buildDirectionsUrl({ latitude: 10.7769, longitude: 106.7009 }, "android");
    assert.equal(
      androidUrl,
      "https://www.google.com/maps/dir/?api=1&destination=10.7769,106.7009"
    );
  });

  it("safely escapes XSS payloads in buildMapHtmlDocument (both SLA map and fallback mode) with zero OSM URLs", () => {
    const xssStores = [
      {
        id: 'store-1"><script>alert(1)</script>',
        name: '</script><script>alert("xss")</script>Bánh Mì <b>Ngon</b>',
        address: '123 Đường "A" <img src=x onerror=alert(2)>',
        latitude: 10.7769,
        longitude: 106.7009,
        is_open: true,
        rating: 4.8
      }
    ];
    const center = { latitude: 10.7769, longitude: 106.7009 };

    // 1) MapLibre GL SLA mode
    const goongCfg = resolveMapProviderConfig({ provider: "goong", apiKey: "live-key" });
    const mapHtml = buildMapHtmlDocument(goongCfg, center, xssStores);
    assert.ok(mapHtml.includes("https://tiles.goong.io/assets/goong_map_web.json?api_key=live-key"));
    assert.ok(!mapHtml.toLowerCase().includes("openstreetmap.org"));
    assert.ok(!mapHtml.toLowerCase().includes("tile.osm.org"));
    assert.ok(!mapHtml.toLowerCase().includes("opentopomap.org"));
    assert.ok(!mapHtml.includes("<script>alert("));
    assert.ok(!mapHtml.includes("<img src=x onerror="));
    assert.ok(mapHtml.includes("\\u003c/script\\u003e\\u003cscript\\u003ealert"));

    // 2) Fallback card list mode (missing API key)
    const fallbackCfg = resolveMapProviderConfig({ provider: "vietmap", apiKey: null });
    const fallbackHtml = buildMapHtmlDocument(fallbackCfg, center, xssStores);
    assert.ok(!fallbackHtml.toLowerCase().includes("openstreetmap.org"));
    assert.ok(!fallbackHtml.includes("<script>alert("));
    assert.ok(!fallbackHtml.includes("<img src=x onerror="));
    assert.ok(fallbackHtml.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
    assert.ok(fallbackHtml.includes("&lt;img src=x onerror=alert(2)&gt;"));

    // 3) Hard guard also triggers inside buildMapHtmlDocument if a forged config passes an OSM URL
    assert.throws(
      () =>
        buildMapHtmlDocument(
          {
            provider: "goong",
            styleUrl: "https://tile.openstreetmap.org/style.json",
            hasApiKey: true,
            attribution: "OSM"
          },
          center,
          xssStores
        ),
      /forbidden/i
    );
  });
});
