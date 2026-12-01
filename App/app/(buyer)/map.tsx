import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import type { ProductItem, StoreSummary } from "../../src/types/api";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import { listProducts, listStores, sortDealsByUrgency } from "../../src/services/catalogClient";
import { MobileApiError } from "../../src/services/apiClient";
import {
  buildDirectionsUrl,
  formatDistanceKm,
  haversineDistanceKm,
  type GeoPoint
} from "../../src/services/mapProvider";
import { NearbyMapView } from "../../src/components/NearbyMapView";
import { FreshnessBadge } from "../../src/components/FreshnessBadge";

const DEFAULT_CENTER: GeoPoint = {
  latitude: 10.7769,
  longitude: 106.7009
};

const RADIUS_OPTIONS = [2, 5, 10] as const;

export default function BuyerMapScreen(): React.ReactElement {
  const router = useRouter();
  const [center, setCenter] = useState<GeoPoint>(DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState<(typeof RADIUS_OPTIONS)[number]>(5);
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [selectedStore, setSelectedStore] = useState<StoreSummary | null>(null);
  const [storeDeals, setStoreDeals] = useState<ProductItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(false);

  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const locateUser = useCallback(async (promptIfNeeded: boolean) => {
    setLocating(true);
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      let granted = existing.status === Location.PermissionStatus.GRANTED;
      if (!granted && promptIfNeeded) {
        const res = await Location.requestForegroundPermissionsAsync();
        granted = res.status === Location.PermissionStatus.GRANTED;
      }
      if (!granted) {
        if (promptIfNeeded) {
          Alert.alert(
            "Chưa có quyền vị trí",
            "Bản đồ đang hiển thị khu vực trung tâm TP.HCM. Bạn có thể cấp quyền vị trí để định vị chính xác hơn."
          );
        }
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      setCenter({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude
      });
    } catch {
      if (promptIfNeeded) {
        Alert.alert("Không thể định vị", "Vui lòng bật GPS trên thiết bị và thử lại.");
      }
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    void locateUser(false);
  }, [locateUser]);

  const loadNearbyStores = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await listStores({
        page: 1,
        limit: 50,
        lat: center.latitude,
        lng: center.longitude,
        radius_km: radiusKm
      });

      const enriched = (res.items ?? []).map((store) => {
        if (
          typeof store.distance_km === "number" &&
          Number.isFinite(store.distance_km)
        ) {
          return store;
        }
        if (typeof store.latitude === "number" && typeof store.longitude === "number") {
          return {
            ...store,
            distance_km: haversineDistanceKm(center, {
              latitude: store.latitude,
              longitude: store.longitude
            })
          };
        }
        return store;
      });

      setStores(enriched);
      setSelectedStore((prev) => {
        if (!prev) return enriched[0] ?? null;
        return enriched.find((s) => s.id === prev.id) ?? enriched[0] ?? null;
      });
    } catch (err) {
      setErrorMessage(
        err instanceof MobileApiError
          ? err.message
          : "Không thể tải danh sách cửa hàng gần đây."
      );
    } finally {
      setLoading(false);
    }
  }, [center, radiusKm]);

  useEffect(() => {
    void loadNearbyStores();
  }, [loadNearbyStores]);

  useEffect(() => {
    if (!selectedStore) {
      setStoreDeals([]);
      return;
    }
    let cancelled = false;
    setLoadingDeals(true);
    void listProducts({ store_id: selectedStore.id, limit: 3, sort: "urgent" })
      .then((res) => {
        if (!cancelled) {
          setStoreDeals(sortDealsByUrgency(res.items ?? []).slice(0, 3));
        }
      })
      .catch(() => {
        if (!cancelled) setStoreDeals([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingDeals(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStore]);

  const handleOpenDirections = async (store: StoreSummary): Promise<void> => {
    if (typeof store.latitude !== "number" || typeof store.longitude !== "number") {
      Alert.alert("Thiếu tọa độ", "Cửa hàng này chưa cập nhật vị trí chính xác trên bản đồ.");
      return;
    }
    const platform = Platform.OS === "ios" ? "ios" : "android";
    const url = buildDirectionsUrl(
      { latitude: store.latitude, longitude: store.longitude, label: store.name },
      platform
    );
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Không mở được bản đồ", "Thiết bị chưa có ứng dụng chỉ đường phù hợp.");
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.heading}>Bản đồ cửa hàng gần bạn</Text>
            <Text style={styles.subheading}>
              Tìm thấy {stores.length} cửa hàng trong bán kính {radiusKm} km
            </Text>
          </View>
          <Pressable
            onPress={() => void locateUser(true)}
            disabled={locating}
            style={styles.locateBtn}
          >
            {locating ? (
              <ActivityIndicator size="small" color={COLORS.brand} />
            ) : (
              <Text style={styles.locateBtnText}>Định vị</Text>
            )}
          </Pressable>
        </View>

        <View style={styles.radiusRow}>
          {RADIUS_OPTIONS.map((km) => {
            const active = radiusKm === km;
            return (
              <Pressable
                key={km}
                onPress={() => setRadiusKm(km)}
                style={[styles.radiusChip, active && styles.radiusChipActive]}
              >
                <Text style={[styles.radiusText, active && styles.radiusTextActive]}>
                  {km}km
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={COLORS.brand} />
            <Text style={styles.loadingText}>Đang tải cửa hàng gần bạn...</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <Pressable onPress={() => void loadNearbyStores()} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Tải lại</Text>
            </Pressable>
          </View>
        ) : (
          <NearbyMapView
            stores={stores}
            center={center}
            selectedStoreId={selectedStore?.id ?? null}
            onSelectStore={setSelectedStore}
          />
        )}

        {selectedStore ? (
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetTopRow}>
              <View style={styles.sheetTitleWrap}>
                <Text style={styles.sheetStoreName} numberOfLines={2}>
                  {selectedStore.name}
                </Text>
                <Text style={styles.sheetAddress} numberOfLines={2}>
                  {selectedStore.address}
                </Text>
              </View>
              {formatDistanceKm(selectedStore.distance_km) ? (
                <View style={styles.distancePill}>
                  <Text style={styles.distancePillText}>
                    {formatDistanceKm(selectedStore.distance_km)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.sheetMetaRow}>
              <Text
                style={[
                  styles.statusBadge,
                  selectedStore.is_open === false ? styles.closedBadge : styles.openBadge
                ]}
              >
                {selectedStore.is_open === false ? "Tạm đóng cửa" : "Đang mở cửa"}
              </Text>
              {typeof selectedStore.rating === "number" ? (
                <Text style={styles.ratingText}>★ {selectedStore.rating.toFixed(1)}</Text>
              ) : null}
              {selectedStore.opening_hours ? (
                <Text style={styles.hoursText} numberOfLines={1}>
                  {selectedStore.opening_hours}
                </Text>
              ) : null}
            </View>

            {loadingDeals ? (
              <ActivityIndicator size="small" color={COLORS.brand} style={styles.dealsLoader} />
            ) : storeDeals.length > 0 ? (
              <View style={styles.dealsPreview}>
                <Text style={styles.dealsPreviewTitle}>Ưu đãi đang mở bán</Text>
                {storeDeals.map((deal) => (
                  <Pressable
                    key={deal.id}
                    onPress={() =>
                      router.push({ pathname: "/product/[id]", params: { id: deal.id } })
                    }
                    style={styles.dealPreviewRow}
                  >
                    <FreshnessBadge label={deal.label} compact />
                    <Text style={styles.dealPreviewName} numberOfLines={1}>
                      {deal.name}
                    </Text>
                    <Text style={styles.dealPreviewPrice}>
                      {formatVnd(deal.sale_price_cents)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => void handleOpenDirections(selectedStore)}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Chỉ đường</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/store/[id]", params: { id: selectedStore.id } })
                }
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Xem cửa hàng</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  heading: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text
  },
  subheading: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2
  },
  locateBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    minWidth: 74,
    alignItems: "center"
  },
  locateBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  radiusRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  radiusChip: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm - 1,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface
  },
  radiusChipActive: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brandDark
  },
  radiusText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  radiusTextActive: {
    color: COLORS.surface,
    fontWeight: "700"
  },
  loadingCard: {
    height: 300,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  errorCard: {
    padding: SPACING.xl,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    gap: SPACING.md
  },
  errorText: {
    fontSize: 14,
    color: COLORS.danger,
    textAlign: "center"
  },
  retryBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md
  },
  retryBtnText: {
    color: COLORS.surface,
    fontWeight: "700"
  },
  bottomSheet: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md
  },
  sheetHandle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border
  },
  sheetTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  sheetTitleWrap: {
    flex: 1
  },
  sheetStoreName: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.text
  },
  sheetAddress: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    lineHeight: 18
  },
  distancePill: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  distancePillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  sheetMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.md
  },
  statusBadge: {
    fontSize: 12,
    fontWeight: "700"
  },
  openBadge: {
    color: COLORS.labelGreenText
  },
  closedBadge: {
    color: COLORS.danger
  },
  ratingText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.warning
  },
  hoursText: {
    fontSize: 12,
    color: COLORS.textMuted,
    flexShrink: 1
  },
  dealsLoader: {
    alignSelf: "flex-start"
  },
  dealsPreview: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.sm
  },
  dealsPreviewTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted,
    textTransform: "uppercase"
  },
  dealPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  dealPreviewName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.text
  },
  dealPreviewPrice: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.brand
  },
  sheetActions: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandLight,
    alignItems: "center"
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brand,
    alignItems: "center"
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.surface
  }
});
