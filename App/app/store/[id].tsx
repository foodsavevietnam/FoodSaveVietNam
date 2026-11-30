import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ProductItem, StoreSummary, VoucherItem } from "../../src/types/api";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import {
  getStore,
  listProducts,
  listVouchers,
  sortDealsByUrgency
} from "../../src/services/catalogClient";
import { MobileApiError } from "../../src/services/apiClient";
import { buildDirectionsUrl, formatDistanceKm } from "../../src/services/mapProvider";
import { ProductCard } from "../../src/components/ProductCard";

export default function StoreDetailScreen(): React.ReactElement {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const storeId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [store, setStore] = useState<StoreSummary | null>(null);
  const [deals, setDeals] = useState<ProductItem[]>([]);
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStoreData = useCallback(
    async (isRefresh = false) => {
      if (!storeId) {
        setErrorMessage("Thiếu mã cửa hàng.");
        setLoading(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const [storeDetail, productsRes, storeVouchers] = await Promise.all([
          getStore(storeId),
          listProducts({ store_id: storeId, limit: 50, sort: "urgent" }),
          listVouchers(storeId).catch(() => [])
        ]);
        setStore(storeDetail);
        setDeals(sortDealsByUrgency(productsRes.items ?? []));
        setVouchers(storeVouchers);
      } catch (err) {
        setErrorMessage(
          err instanceof MobileApiError
            ? err.message
            : "Không thể tải thông tin cửa hàng."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [storeId]
  );

  useEffect(() => {
    void loadStoreData(false);
  }, [loadStoreData]);

  const handleDirections = async (): Promise<void> => {
    if (!store || typeof store.latitude !== "number" || typeof store.longitude !== "number") {
      Alert.alert("Thiếu tọa độ", "Cửa hàng này chưa có tọa độ chỉ đường.");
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
      Alert.alert("Không mở được bản đồ", "Thiết bị chưa có ứng dụng bản đồ phù hợp.");
    }
  };

  if (loading && !refreshing) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.brand} />
          <Text style={styles.mutedText}>Đang tải thông tin cửa hàng...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMessage || !store) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.errorTitle}>{errorMessage ?? "Không tìm thấy cửa hàng."}</Text>
          <View style={styles.errorActions}>
            <Pressable onPress={() => router.back()} style={styles.backOutlineBtn}>
              <Text style={styles.backOutlineText}>Quay lại</Text>
            </Pressable>
            <Pressable onPress={() => void loadStoreData(false)} style={styles.retryBtn}>
              <Text style={styles.retryText}>Thử lại</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const fullAddress = [store.address, store.district, store.city].filter(Boolean).join(", ");
  const distanceLabel = formatDistanceKm(store.distance_km);
  const hasCoords = typeof store.latitude === "number" && typeof store.longitude === "number";

  const renderHeader = (): React.ReactElement => (
    <View style={styles.headerContent}>
      <View style={styles.storeHero}>
        <View style={styles.logoWrap}>
          {store.logo_url ? (
            <Image source={{ uri: store.logo_url }} style={styles.logoImage} resizeMode="cover" />
          ) : (
            <View style={styles.logoFallback}>
              <Text style={styles.logoFallbackText}>
                {store.name.slice(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.storeHeroInfo}>
          <Text style={styles.storeName}>{store.name}</Text>
          <View style={styles.badgesRow}>
            <View
              style={[
                styles.statusPill,
                store.is_open === false ? styles.closedPill : styles.openPill
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  store.is_open === false ? styles.closedText : styles.openText
                ]}
              >
                {store.is_open === false ? "Tạm đóng cửa" : "Đang mở cửa"}
              </Text>
            </View>
            {typeof store.rating === "number" ? (
              <Text style={styles.ratingText}>★ {store.rating.toFixed(1)}</Text>
            ) : null}
            {distanceLabel ? <Text style={styles.distanceText}>{distanceLabel}</Text> : null}
          </View>
        </View>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.addressText}>{fullAddress}</Text>
        {store.opening_hours ? (
          <Text style={styles.hoursText}>Giờ mở cửa: {store.opening_hours}</Text>
        ) : null}
        <Pressable
          onPress={() => void handleDirections()}
          disabled={!hasCoords}
          style={[styles.directionsBtn, !hasCoords && styles.directionsBtnDisabled]}
        >
          <Text style={styles.directionsBtnText}>
            {hasCoords ? "Chỉ đường tới cửa hàng" : "Chưa có tọa độ bản đồ"}
          </Text>
        </Pressable>
      </View>

      {vouchers.length > 0 ? (
        <View style={styles.voucherSection}>
          <Text style={styles.sectionTitle}>Mã giảm giá áp dụng</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.voucherRow}
          >
            {vouchers.map((voucher) => (
              <View key={voucher.id} style={styles.voucherCard}>
                <Text style={styles.voucherCode}>{voucher.code}</Text>
                <Text style={styles.voucherValue}>
                  {voucher.discount_type === "percent"
                    ? `Giảm ${voucher.discount_value}%`
                    : `Giảm ${formatVnd(voucher.discount_value)}`}
                </Text>
                {voucher.min_order_cents ? (
                  <Text style={styles.voucherMin}>
                    Đơn từ {formatVnd(voucher.min_order_cents)}
                  </Text>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.dealsHeadingRow}>
        <Text style={styles.sectionTitle}>Ưu đãi đang mở bán ({deals.length})</Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Quay lại</Text>
        </Pressable>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {store.name}
        </Text>
        <View style={styles.topBarSpacer} />
      </View>

      <FlatList
        data={deals}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ProductCard product={{ ...item, store: item.store ?? store }} />
        )}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadStoreData(true)}
            tintColor={COLORS.brand}
            colors={[COLORS.brand]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.mutedText}>
              Cửa hàng hiện chưa có ưu đãi nào đang mở bán.
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  backBtn: {
    paddingVertical: 4,
    paddingRight: SPACING.sm
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brand
  },
  topBarTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  topBarSpacer: {
    width: 68
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl
  },
  headerContent: {
    gap: SPACING.md,
    marginBottom: SPACING.md
  },
  storeHero: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg
  },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    backgroundColor: COLORS.brandLight
  },
  logoImage: {
    width: "100%",
    height: "100%"
  },
  logoFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  logoFallbackText: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  storeHeroInfo: {
    flex: 1,
    gap: SPACING.xs + 2
  },
  storeName: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text
  },
  badgesRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  openPill: {
    backgroundColor: COLORS.labelGreenBg
  },
  closedPill: {
    backgroundColor: COLORS.labelRedBg
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700"
  },
  openText: {
    color: COLORS.labelGreenText
  },
  closedText: {
    color: COLORS.labelRedText
  },
  ratingText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.warning
  },
  distanceText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  infoBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm
  },
  addressText: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 20
  },
  hoursText: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  directionsBtn: {
    marginTop: SPACING.xs,
    backgroundColor: COLORS.brand,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    alignItems: "center"
  },
  directionsBtnDisabled: {
    backgroundColor: COLORS.textSubtle
  },
  directionsBtnText: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: "700"
  },
  voucherSection: {
    gap: SPACING.sm
  },
  voucherRow: {
    gap: SPACING.sm
  },
  voucherCard: {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.accent,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    minWidth: 140
  },
  voucherCode: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.labelYellowText
  },
  voucherValue: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 2
  },
  voucherMin: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2
  },
  dealsHeadingRow: {
    marginTop: SPACING.xs
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text
  },
  emptyBox: {
    paddingVertical: SPACING.xl,
    alignItems: "center"
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.md
  },
  mutedText: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center"
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.danger,
    textAlign: "center"
  },
  errorActions: {
    flexDirection: "row",
    gap: SPACING.md
  },
  backOutlineBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface
  },
  backOutlineText: {
    color: COLORS.text,
    fontWeight: "700"
  },
  retryBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brand
  },
  retryText: {
    color: COLORS.surface,
    fontWeight: "700"
  }
});
