import React, { useCallback, useEffect, useState } from "react";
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
import type { FreshnessLabel, ProductItem } from "../../src/types/api";
import { COLORS, FRESHNESS_META, RADIUS, SPACING } from "../../src/theme/tokens";
import { listProducts, sortDealsByUrgency } from "../../src/services/catalogClient";
import { MobileApiError } from "../../src/services/apiClient";
import type { GeoPoint } from "../../src/services/mapProvider";
import { ProductCard } from "../../src/components/ProductCard";

type FilterOption = {
  key: FreshnessLabel | "all";
  label: string;
  activeBg: string;
  activeText: string;
};

const FILTER_CHIPS: FilterOption[] = [
  { key: "all", label: "Tất cả", activeBg: COLORS.brand, activeText: COLORS.surface },
  {
    key: "red",
    label: "Nhãn Đỏ",
    activeBg: FRESHNESS_META.red.bg,
    activeText: FRESHNESS_META.red.text
  },
  {
    key: "yellow",
    label: "Nhãn Vàng",
    activeBg: FRESHNESS_META.yellow.bg,
    activeText: FRESHNESS_META.yellow.text
  },
  {
    key: "green",
    label: "Nhãn Xanh",
    activeBg: FRESHNESS_META.green.bg,
    activeText: FRESHNESS_META.green.text
  }
];

export default function BuyerDealsFeedScreen(): React.ReactElement {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedLabel, setSelectedLabel] = useState<FreshnessLabel | "all">("all");
  const [nearbyEnabled, setNearbyEnabled] = useState(false);
  const [coords, setCoords] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);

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
          "Bạn vẫn có thể xem toàn bộ ưu đãi trên MIO. Hãy bật quyền vị trí trong Cài đặt nếu muốn lọc cửa hàng gần bạn."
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
      Alert.alert(
        "Không lấy được vị trí",
        "Vui lòng bật GPS trên thiết bị và thử lại."
      );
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
      "Tìm ưu đãi gần bạn",
      "MIO cần quyền truy cập vị trí khi đang dùng ứng dụng để tìm cửa hàng thực phẩm giảm giá trong bán kính 5 km quanh bạn.",
      [
        { text: "Để sau", style: "cancel" },
        {
          text: "Cho phép vị trí",
          onPress: () => {
            void acquireForegroundLocation();
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View>
            <Text style={styles.brandTag}>MIO · FoodSave Việt Nam</Text>
            <Text style={styles.heading}>Cứu đồ ăn ngon giá hời</Text>
          </View>
          <Pressable
            onPress={() => {
              void handleToggleNearby();
            }}
            disabled={locating}
            style={[styles.gpsPill, nearbyEnabled && styles.gpsPillActive]}
            accessibilityRole="switch"
            accessibilityState={{ checked: nearbyEnabled }}
          >
            {locating ? (
              <ActivityIndicator size="small" color={nearbyEnabled ? COLORS.surface : COLORS.brand} />
            ) : (
              <Text style={[styles.gpsPillText, nearbyEnabled && styles.gpsPillTextActive]}>
                {nearbyEnabled ? "Gần tôi · 5km" : "Gần tôi"}
              </Text>
            )}
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Tìm bánh mì, sushi, rau củ, sữa..."
            placeholderTextColor={COLORS.textSubtle}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {searchInput.length > 0 ? (
            <Pressable onPress={() => setSearchInput("")} style={styles.clearBtn}>
              <Text style={styles.clearBtnText}>Xóa</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {FILTER_CHIPS.map((chip) => {
            const active = selectedLabel === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setSelectedLabel(chip.key)}
                style={[
                  styles.chip,
                  active && { backgroundColor: chip.activeBg, borderColor: chip.activeText }
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    active && { color: chip.activeText, fontWeight: "700" }
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.brand} />
          <Text style={styles.centerText}>Đang tải các ưu đãi tươi ngon...</Text>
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
          data={products}
          keyExtractor={(item) => item.id}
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
              <Text style={styles.emptyTitle}>Chưa có ưu đãi phù hợp</Text>
              <Text style={styles.centerText}>
                Thử đổi bộ lọc nhãn tươi, từ khóa tìm kiếm hoặc tắt giới hạn 5 km để xem thêm sản phẩm.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  header: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.md
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  brandTag: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brand,
    textTransform: "uppercase",
    letterSpacing: 0.5
  },
  heading: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text,
    marginTop: 2
  },
  gpsPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandLight,
    minWidth: 86,
    alignItems: "center"
  },
  gpsPillActive: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brandDark
  },
  gpsPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  gpsPillTextActive: {
    color: COLORS.surface
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md
  },
  searchInput: {
    flex: 1,
    height: 42,
    fontSize: 14,
    color: COLORS.text
  },
  clearBtn: {
    paddingLeft: SPACING.sm,
    paddingVertical: SPACING.xs
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  chipsRow: {
    flexDirection: "row",
    gap: SPACING.sm,
    paddingRight: SPACING.sm
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm - 1,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl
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
