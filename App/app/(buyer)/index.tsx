import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import type { FreshnessLabel, ProductItem } from "../../src/types/api";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import { computeDiscountPercent, listProducts, sortDealsByUrgency } from "../../src/services/catalogClient";
import { MobileApiError } from "../../src/services/apiClient";
import type { GeoPoint } from "../../src/services/mapProvider";
import { ProductCard } from "../../src/components/ProductCard";
import { useCart } from "../../src/context/CartContext";

type SortTabKey = "route" | "urgent" | "discount";

const PEBBLE_SHORTCUTS: readonly {
  key: string;
  symbol: string;
  label: string;
  bg: string;
  fg: string;
}[] = [
  { key: "bag", symbol: "🎁", label: "Túi Bất Ngờ", bg: "#E9F5EC", fg: "#175D25" },
  { key: "gather", symbol: "🛣️", label: "Gom Chung 2K", bg: "#FFF5E6", fg: "#C96A00" },
  { key: "green", symbol: "🥬", label: "Siêu Thị Tươi", bg: "#EBF5FF", fg: "#1D4ED8" },
  { key: "red", symbol: "🍲", label: "Bữa Tối Nóng", bg: "#FDECEB", fg: "#B42318" },
  { key: "map", symbol: "🗺️", label: "Bản Đồ Xanh", bg: "#ECFDF3", fg: "#027A48" },
  { key: "vouchers", symbol: "🎟️", label: "Ưu Đãi Xanh", bg: "#FEF6EE", fg: "#B54708" },
  { key: "likes", symbol: "💚", label: "Quán Quen", bg: "#FDF2F8", fg: "#BE185D" },
  { key: "partner", symbol: "🏪", label: "Cổng Quầy", bg: "#F4F3FF", fg: "#5925DC" }
] as const;

function formatClosingClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hh = String(Math.floor(safe / 3600)).padStart(2, "0");
  const mm = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `Đóng quầy sau ${hh}:${mm}:${ss}`;
}

export default function BuyerDealsFeedScreen(): React.ReactElement {
  const router = useRouter();
  const { itemCount, subtotalCents } = useCart();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<FreshnessLabel | "all">("all");
  const [sortTab, setSortTab] = useState<SortTabKey>("route");
  const [nearbyEnabled, setNearbyEnabled] = useState(false);
  const [coords, setCoords] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [rescueSeconds, setRescueSeconds] = useState<number>(1 * 3600 + 42 * 60 + 18);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const tick = setInterval(() => {
      setRescueSeconds((prev) => (prev > 0 ? prev - 1 : 3600));
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  const fetchDeals = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);

      try {
        const result = await listProducts({
          page: 1,
          limit: 40,
          label: selectedLabel === "all" ? undefined : selectedLabel,
          search: debouncedSearch || undefined,
          lat: nearbyEnabled && coords ? coords.latitude : undefined,
          lng: nearbyEnabled && coords ? coords.longitude : undefined,
          radius_km: nearbyEnabled && coords ? 5 : undefined,
          sort: nearbyEnabled && coords ? "nearest" : "urgent"
        });
        const items = nearbyEnabled && coords ? result.items : sortDealsByUrgency(result.items);
        setProducts(items);
      } catch (err) {
        const message =
          err instanceof MobileApiError
            ? err.message
            : "Không thể tải danh sách ưu đãi. Vui lòng thử lại.";
        setErrorMessage(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedLabel, debouncedSearch, nearbyEnabled, coords]
  );

  useEffect(() => {
    void fetchDeals(false);
  }, [fetchDeals]);

  const acquireForegroundLocation = useCallback(async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) {
        Alert.alert(
          "Chưa cấp quyền vị trí",
          "Bạn vẫn xem được toàn bộ ưu đãi trên MIO. Bật vị trí để lọc các tiệm trên cung đường về trong bán kính 5 km."
        );
        setNearbyEnabled(false);
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      setCoords({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      });
      setNearbyEnabled(true);
    } catch {
      Alert.alert("Không lấy được vị trí", "Vui lòng bật GPS trên thiết bị và thử lại.");
      setNearbyEnabled(false);
    } finally {
      setLocating(false);
    }
  }, []);

  const handleToggleNearby = async (): Promise<void> => {
    if (nearbyEnabled) {
      setNearbyEnabled(false);
      return;
    }
    const existing = await Location.getForegroundPermissionsAsync();
    if (existing.status === Location.PermissionStatus.GRANTED) {
      await acquireForegroundLocation();
      return;
    }
    Alert.alert(
      "Cung đường cứu món quanh bạn",
      "MIO dùng vị trí khi mở ứng dụng để gợi ý siêu thị và bếp ăn tiện đường bạn về trong 5 km.",
      [
        { text: "Để sau", style: "cancel" },
        { text: "Cho phép vị trí", onPress: () => void acquireForegroundLocation() }
      ]
    );
  };

  const handleShortcutPress = (key: string): void => {
    if (key === "red" || key === "green") {
      setSelectedLabel(key);
      return;
    }
    if (key === "bag") {
      setSearchInput("Túi");
      return;
    }
    if (key === "gather") {
      router.push("/(buyer)/cart");
      return;
    }
    if (key === "map") {
      router.push("/(buyer)/map");
      return;
    }
    if (key === "vouchers") {
      router.push({ pathname: "/(buyer)/profile", params: { tab: "vouchers" } });
      return;
    }
    if (key === "likes") {
      router.push("/(buyer)/likes");
      return;
    }
    if (key === "partner") {
      router.push("/(partner)");
    }
  };

  const sortedProducts = useMemo(() => {
    const copy = [...products];
    if (sortTab === "urgent") {
      return copy.sort((a, b) => a.quantity_available - b.quantity_available);
    }
    if (sortTab === "discount") {
      return copy.sort(
        (a, b) =>
          computeDiscountPercent(b.original_price_cents, b.sale_price_cents) -
          computeDiscountPercent(a.original_price_cents, a.sale_price_cents)
      );
    }
    return copy;
  }, [products, sortTab]);

  const mysteryShowcase = useMemo(() => products.slice(0, 5), [products]);
  const urgentItems = useMemo(
    () => products.filter((p) => p.label === "red" || p.quantity_available <= 5).slice(0, 6),
    [products]
  );

  const renderMioDiscoveryHeader = (): React.ReactElement => (
    <View>
      {/* 1. Thanh 3 Nhãn Độ Tươi Độc Quyền của MIO */}
      <View style={styles.freshnessTrio}>
        {(
          [
            ["red", "⚡ Nhãn Đỏ", "Cứu gấp tối nay", COLORS.labelRedBg, COLORS.labelRedText],
            ["yellow", "⏳ Nhãn Vàng", "Còn 1–2 ngày", COLORS.labelYellowBg, COLORS.labelYellowText],
            ["green", "🌿 Nhãn Xanh", "Tươi ≥ 3 ngày", COLORS.labelGreenBg, COLORS.labelGreenText]
          ] as const
        ).map(([key, title, sub, activeBg, activeText]) => {
          const active = selectedLabel === key;
          return (
            <Pressable
              key={key}
              onPress={() => setSelectedLabel(active ? "all" : key)}
              style={[
                styles.freshCard,
                active && { backgroundColor: activeBg, borderColor: activeText }
              ]}
            >
              <Text style={[styles.freshCardTitle, { color: activeText }]}>{title}</Text>
              <Text style={styles.freshCardSub}>{sub}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* 2. Lối tắt Đá Cuội 2x4 (Bento Pebbles) */}
      <View style={styles.sectionBox}>
        <View style={styles.bentoGrid}>
          {PEBBLE_SHORTCUTS.map((sc) => (
            <Pressable
              key={sc.key}
              onPress={() => handleShortcutPress(sc.key)}
              style={styles.bentoCell}
              accessibilityRole="button"
              accessibilityLabel={sc.label}
            >
              <View style={[styles.pebbleBox, { backgroundColor: sc.bg }]}>
                <Text style={[styles.pebbleSymbol, { color: sc.fg }]}>{sc.symbol}</Text>
              </View>
              <Text style={styles.pebbleLabel} numberOfLines={1}>
                {sc.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 3. Đặc sản MIO: Túi Bất Ngờ Cuối Ngày */}
      {mysteryShowcase.length > 0 ? (
        <View style={styles.forestShowcase}>
          <View style={styles.showcaseHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.amberRibbon}>
                <Text style={styles.amberRibbonText}>ĐẶC SẢN MIO • TIẾT KIỆM TỚI 60%</Text>
              </View>
              <Text style={styles.showcaseTitle}>Túi Bất Ngờ Cuối Ngày</Text>
              <Text style={styles.showcaseSub}>Combo bánh, sữa và thực phẩm tươi đóng sẵn tại quầy</Text>
            </View>
            <Pressable onPress={() => setSelectedLabel("all")}>
              <Text style={styles.showcaseMore}>Tất cả ›</Text>
            </Pressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hGap}>
            {mysteryShowcase.map((item) => {
              const pct =
                item.discount_percent ??
                computeDiscountPercent(item.original_price_cents, item.sale_price_cents);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => router.push({ pathname: "/product/[id]", params: { id: item.id } })}
                  style={styles.bagMiniCard}
                >
                  <View style={styles.bagMiniCover}>
                    <Text style={styles.bagMiniLogo}>MIO</Text>
                    {pct > 0 ? (
                      <View style={styles.amberMiniBadge}>
                        <Text style={styles.amberMiniText}>-{pct}%</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.bagMiniBody}>
                    <Text style={styles.bagStoreName} numberOfLines={1}>
                      {item.store?.name ?? "Đối tác Xanh"}
                    </Text>
                    <Text style={styles.bagItemName} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={styles.bagSalePrice}>{formatVnd(item.sale_price_cents)}</Text>
                    <Text style={styles.bagOldPrice}>{formatVnd(item.original_price_cents)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* 4. Khung Giờ Cứu Gấp (Trước giờ đóng quầy) */}
      {urgentItems.length > 0 ? (
        <View style={styles.sectionBox}>
          <View style={styles.rescueHeader}>
            <View>
              <Text style={styles.rescueTitle}>Khung Giờ Cứu Gấp</Text>
              <Text style={styles.rescueSub}>Ưu đãi sâu trước giờ cửa hàng đóng quầy</Text>
            </View>
            <View style={styles.closingTimerPill}>
              <Text style={styles.closingTimerText}>{formatClosingClock(rescueSeconds)}</Text>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hGap}>
            {urgentItems.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => router.push({ pathname: "/product/[id]", params: { id: item.id } })}
                style={styles.rescueCard}
              >
                <View style={styles.rescueThumb}>
                  <Text style={styles.bagMiniLogo}>⚡</Text>
                </View>
                <Text style={styles.rescueItemName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.bagSalePrice}>{formatVnd(item.sale_price_cents)}</Text>
                <View style={styles.rescueMeterTrack}>
                  <View style={styles.rescueMeterFill} />
                </View>
                <Text style={styles.rescueMeterCaption}>
                  Còn {item.quantity_available} phần chờ cứu
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* 5. Thanh sắp xếp dạng viên thuốc (Tiện đường về | Sắp hết phần | Giảm sâu) */}
      <View style={styles.sortPillWrap}>
        <View style={styles.segmentedPills}>
          {(
            [
              ["route", "Tiện đường về"],
              ["urgent", "Sắp hết phần"],
              ["discount", "Giảm sâu"]
            ] as const
          ).map(([key, label]) => {
            const active = sortTab === key;
            return (
              <Pressable
                key={key}
                onPress={() => setSortTab(key)}
                style={[styles.segPillBtn, active && styles.segPillBtnActive]}
              >
                <Text style={[styles.segPillText, active && styles.segPillTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {selectedLabel !== "all" ? (
          <Pressable onPress={() => setSelectedLabel("all")}>
            <Text style={styles.resetFilterText}>Xóa lọc</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      {/* Header bo cong hữu cơ đặc trưng MIO */}
      <View style={styles.curvedForestHeader}>
        <View style={styles.headerTopRow}>
          <Pressable
            onPress={() => void handleToggleNearby()}
            disabled={locating}
            style={styles.corridorPillBtn}
            accessibilityRole="button"
          >
            <Text style={styles.corridorEyebrow}>🛣️ Cung đường về hôm nay</Text>
            <Text style={styles.corridorValue} numberOfLines={1}>
              {locating
                ? "Đang xác định cung đường..."
                : nearbyEnabled
                  ? "Quanh vị trí của bạn (Bán kính 5 km) ▾"
                  : "Chạm bật vị trí tìm tiệm tiện đường ▾"}
            </Text>
          </Pressable>

          <Pressable style={styles.ecoHeaderChip} onPress={() => router.push("/(buyer)/profile")}>
            <Text style={styles.ecoHeaderChipText}>🌱 Hộ chiếu</Text>
          </Pressable>
        </View>

        <View style={styles.pillSearchWrap}>
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Tìm túi bất ngờ, siêu thị, bữa tối nóng..."
            placeholderTextColor={COLORS.textSubtle}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {searchInput.length > 0 ? (
            <Pressable onPress={() => setSearchInput("")} style={styles.clearBtn}>
              <Text style={styles.clearBtnText}>Xóa</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.mapQuickPill} onPress={() => router.push("/(buyer)/map")}>
              <Text style={styles.mapQuickPillText}>🗺️ Bản đồ</Text>
            </Pressable>
          )}
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.brand} />
          <Text style={styles.centerText}>Đang tìm các phần ăn tươi ngon trên cung đường của bạn...</Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorTitle}>Không thể tải dữ liệu</Text>
          <Text style={styles.centerText}>{errorMessage}</Text>
          <Pressable onPress={() => void fetchDeals(false)} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={sortedProducts}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={renderMioDiscoveryHeader}
          renderItem={({ item }) => <ProductCard product={item} />}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchDeals(true)}
              tintColor={COLORS.brand}
              colors={[COLORS.brand]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Chưa có phần ăn phù hợp</Text>
              <Text style={styles.centerText}>
                Thử đổi Nhãn độ tươi, xóa từ khóa hoặc mở rộng bán kính tìm kiếm quanh bạn.
              </Text>
            </View>
          }
        />
      )}

      {/* Viên thuốc Lộ trình Chuyến gom nổi đặc trưng MIO */}
      {itemCount > 0 ? (
        <Pressable style={styles.floatingRouteCapsule} onPress={() => router.push("/(buyer)/cart")}>
          <View style={{ flex: 1 }}>
            <Text style={styles.routeCapsuleTitle}>{itemCount} phần • Chuyến gom cùng đường</Text>
            <Text style={styles.routeCapsuleSub}>Món nóng tự xếp lấy cuối • Chỉ 1 lần phí 2.000đ</Text>
          </View>
          <View style={styles.routeCapsuleCta}>
            <Text style={styles.routeCapsuleCtaText}>{formatVnd(subtotalCents)} • Đặt giữ ›</Text>
          </View>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.canvasCream
  },
  curvedForestHeader: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    gap: 10
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  corridorPillBtn: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  corridorEyebrow: {
    fontSize: 10.5,
    color: "rgba(255,255,255,0.85)"
  },
  corridorValue: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.surface,
    marginTop: 1
  },
  ecoHeaderChip: {
    backgroundColor: "rgba(255,152,24,0.22)",
    borderWidth: 1,
    borderColor: COLORS.amber,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.full
  },
  ecoHeaderChipText: {
    color: "#FFE4BF",
    fontSize: 11.5,
    fontWeight: "800"
  },
  pillSearchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.full,
    paddingLeft: 14,
    paddingRight: 6,
    height: 40
  },
  searchInput: {
    flex: 1,
    fontSize: 13.2,
    color: COLORS.text,
    paddingVertical: 0
  },
  clearBtn: {
    paddingHorizontal: 10
  },
  clearBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  mapQuickPill: {
    backgroundColor: COLORS.amberLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full
  },
  mapQuickPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.amberDeep
  },
  freshnessTrio: {
    flexDirection: "row",
    gap: 8,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md
  },
  freshCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 9
  },
  freshCardTitle: {
    fontSize: 12,
    fontWeight: "800"
  },
  freshCardSub: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginTop: 2
  },
  sectionBox: {
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md
  },
  bentoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 10
  },
  bentoCell: {
    width: "25%",
    alignItems: "center"
  },
  pebbleBox: {
    width: 46,
    height: 42,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center"
  },
  pebbleSymbol: {
    fontSize: 18
  },
  pebbleLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.text,
    marginTop: 4
  },
  forestShowcase: {
    backgroundColor: COLORS.brandDark,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
    borderRadius: 20,
    padding: SPACING.md
  },
  showcaseHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10
  },
  amberRibbon: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.amber,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    marginBottom: 4
  },
  amberRibbonText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#1F1300"
  },
  showcaseTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.surface
  },
  showcaseSub: {
    fontSize: 11.5,
    color: "rgba(255,255,255,0.85)",
    marginTop: 2
  },
  showcaseMore: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFE4BF"
  },
  hGap: {
    gap: 10
  },
  bagMiniCard: {
    width: 142,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    overflow: "hidden"
  },
  bagMiniCover: {
    height: 76,
    backgroundColor: COLORS.brandLight,
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  bagMiniLogo: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.brand
  },
  amberMiniBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    backgroundColor: COLORS.amber,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  amberMiniText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#1F1300"
  },
  bagMiniBody: {
    padding: 8
  },
  bagStoreName: {
    fontSize: 10.5,
    color: COLORS.textMuted
  },
  bagItemName: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.text,
    marginVertical: 2,
    height: 32
  },
  bagSalePrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: COLORS.brand
  },
  bagOldPrice: {
    fontSize: 10.5,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  rescueHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    gap: 8
  },
  rescueTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  rescueSub: {
    fontSize: 11.5,
    color: COLORS.textMuted
  },
  closingTimerPill: {
    backgroundColor: COLORS.amberLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  closingTimerText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: COLORS.amberDeep
  },
  rescueCard: {
    width: 132,
    backgroundColor: COLORS.canvasCream,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 8
  },
  rescueThumb: {
    height: 70,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.amberLight,
    alignItems: "center",
    justifyContent: "center"
  },
  rescueItemName: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 6
  },
  rescueMeterTrack: {
    height: 6,
    borderRadius: RADIUS.full,
    backgroundColor: "#DCE7DD",
    overflow: "hidden",
    marginTop: 6
  },
  rescueMeterFill: {
    width: "75%",
    height: "100%",
    backgroundColor: COLORS.brand
  },
  rescueMeterCaption: {
    fontSize: 10,
    fontWeight: "600",
    color: COLORS.textMuted,
    marginTop: 3
  },
  sortPillWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: SPACING.md,
    marginTop: 14,
    marginBottom: 10
  },
  segmentedPills: {
    flexDirection: "row",
    backgroundColor: "#E4ECE3",
    padding: 3,
    borderRadius: RADIUS.full,
    gap: 2
  },
  segPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full
  },
  segPillBtnActive: {
    backgroundColor: COLORS.brand
  },
  segPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  segPillTextActive: {
    color: COLORS.surface
  },
  resetFilterText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brand
  },
  listContent: {
    paddingBottom: 96
  },
  floatingRouteCapsule: {
    position: "absolute",
    left: SPACING.md,
    right: SPACING.md,
    bottom: 8,
    backgroundColor: COLORS.brandDark,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  routeCapsuleTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.surface
  },
  routeCapsuleSub: {
    fontSize: 10.8,
    color: "#CBE6D0",
    marginTop: 1
  },
  routeCapsuleCta: {
    backgroundColor: COLORS.amber,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm
  },
  routeCapsuleCtaText: {
    color: "#1F1300",
    fontSize: 12,
    fontWeight: "800"
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.sm
  },
  centerText: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 20
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.danger
  },
  retryBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md
  },
  retryBtnText: {
    color: COLORS.surface,
    fontWeight: "700",
    fontSize: 14
  },
  emptyBox: {
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.md,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
    alignItems: "center",
    gap: SPACING.sm
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  }
});
