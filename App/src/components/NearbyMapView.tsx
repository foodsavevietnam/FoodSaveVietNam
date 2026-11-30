import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import type { StoreSummary } from "../types/api";
import { COLORS, RADIUS, SPACING } from "../theme/tokens";
import {
  buildMapHtmlDocument,
  formatDistanceKm,
  haversineDistanceKm,
  resolveMapProviderConfig,
  type GeoPoint,
  type MapProviderConfig
} from "../services/mapProvider";

export interface NearbyMapViewProps {
  stores: StoreSummary[];
  center: GeoPoint;
  selectedStoreId?: string | null;
  onSelectStore: (store: StoreSummary) => void;
  providerConfig?: MapProviderConfig;
  height?: number;
}

export function NearbyMapView({
  stores,
  center,
  selectedStoreId,
  onSelectStore,
  providerConfig,
  height = 380
}: NearbyMapViewProps): React.ReactElement {
  const resolvedConfig = useMemo<MapProviderConfig>(() => {
    if (providerConfig) return providerConfig;
    const extra = Constants.expoConfig?.extra as { mapProvider?: string } | undefined;
    return resolveMapProviderConfig({
      provider: extra?.mapProvider
    });
  }, [providerConfig]);

  const mapHtml = useMemo(
    () => buildMapHtmlDocument(resolvedConfig, center, stores),
    [resolvedConfig, center, stores]
  );

  const storeById = useMemo(() => {
    const map = new Map<string, StoreSummary>();
    for (const store of stores) {
      map.set(store.id, store);
    }
    return map;
  }, [stores]);

  const handleMessage = (event: WebViewMessageEvent): void => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        storeId?: string;
      };
      if (payload.type === "select_store" && payload.storeId) {
        const matched = storeById.get(payload.storeId);
        if (matched) {
          onSelectStore(matched);
        }
      }
    } catch {
      // Bỏ qua thông điệp WebView không đúng định dạng JSON
    }
  };

  if (!resolvedConfig.hasApiKey || !resolvedConfig.styleUrl) {
    return (
      <View style={[styles.fallbackContainer, { minHeight: height }]}>
        <View style={styles.fallbackBanner}>
          <Text style={styles.fallbackBannerTitle}>
            Chế độ danh sách cửa hàng gần bạn
          </Text>
          <Text style={styles.fallbackBannerSub}>
            Bản đồ SLA ({resolvedConfig.provider.toUpperCase()}) chưa có API key trong môi trường phát triển. Chạm cửa hàng bên dưới để chỉ đường hoặc xem ưu đãi.
          </Text>
        </View>
        <ScrollView
          style={styles.fallbackList}
          contentContainerStyle={styles.fallbackListContent}
          nestedScrollEnabled
        >
          {stores.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                Chưa tìm thấy cửa hàng nào trong bán kính đã chọn.
              </Text>
            </View>
          ) : (
            stores.map((store) => {
              const distanceKm =
                typeof store.distance_km === "number" && Number.isFinite(store.distance_km)
                  ? store.distance_km
                  : typeof store.latitude === "number" && typeof store.longitude === "number"
                    ? haversineDistanceKm(center, {
                        latitude: store.latitude,
                        longitude: store.longitude
                      })
                    : null;
              const distanceText = formatDistanceKm(distanceKm);
              const isSelected = selectedStoreId === store.id;

              return (
                <Pressable
                  key={store.id}
                  onPress={() => onSelectStore(store)}
                  style={[styles.storeRow, isSelected && styles.storeRowSelected]}
                >
                  <View style={styles.storeRowTop}>
                    <Text style={styles.storeName} numberOfLines={1}>
                      {store.name}
                    </Text>
                    {distanceText ? (
                      <View style={styles.distancePill}>
                        <Text style={styles.distancePillText}>{distanceText}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.storeAddress} numberOfLines={2}>
                    {store.address}
                  </Text>
                  <View style={styles.storeMetaRow}>
                    <Text
                      style={[
                        styles.statusText,
                        store.is_open === false ? styles.closedText : styles.openText
                      ]}
                    >
                      {store.is_open === false ? "Tạm đóng cửa" : "Đang mở cửa"}
                    </Text>
                    {typeof store.rating === "number" ? (
                      <Text style={styles.ratingText}>★ {store.rating.toFixed(1)}</Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.webViewWrap, { height }]}>
      <WebView
        source={{ html: mapHtml }}
        onMessage={handleMessage}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        style={styles.webView}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  webViewWrap: {
    width: "100%",
    borderRadius: RADIUS.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface
  },
  webView: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  fallbackContainer: {
    width: "100%",
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    overflow: "hidden"
  },
  fallbackBanner: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  fallbackBannerTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  fallbackBannerSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    lineHeight: 17
  },
  fallbackList: {
    maxHeight: 340
  },
  fallbackListContent: {
    padding: SPACING.md,
    gap: SPACING.sm
  },
  storeRow: {
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg
  },
  storeRowSelected: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandLight
  },
  storeRowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  storeName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  distancePill: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  distancePillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  storeAddress: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4
  },
  storeMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    marginTop: 6
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600"
  },
  openText: {
    color: COLORS.labelGreenText
  },
  closedText: {
    color: COLORS.danger
  },
  ratingText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.warning
  },
  emptyBox: {
    paddingVertical: SPACING.xl,
    alignItems: "center"
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center"
  }
});
