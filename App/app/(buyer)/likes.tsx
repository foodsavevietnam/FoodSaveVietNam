import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import {
  listFavorites,
  removeFavoriteProduct,
  removeFavoriteStore,
  type CustomerFavoritesData
} from "../../src/services/buyerEngagementClient";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";

type LikeSubTab = "newest" | "nearest";

export default function BuyerLikesScreen(): React.JSX.Element {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [subTab, setSubTab] = useState<LikeSubTab>("newest");
  const [favorites, setFavorites] = useState<CustomerFavoritesData>({ products: [], stores: [] });
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadFavorites = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        if (!isAuthenticated) {
          setFavorites({ products: [], stores: [] });
          return;
        }
        const data = await listFavorites();
        setFavorites(data);
      } catch {
        setFavorites({ products: [], stores: [] });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    void loadFavorites(false);
  }, [loadFavorites]);

  const handleRemoveStore = async (storeId: string): Promise<void> => {
    await removeFavoriteStore(storeId).catch(() => undefined);
    void loadFavorites(true);
  };

  const handleRemoveProduct = async (productId: string): Promise<void> => {
    await removeFavoriteProduct(productId).catch(() => undefined);
    void loadFavorites(true);
  };

  const hasAny = favorites.stores.length > 0 || favorites.products.length > 0;

  return (
    <View style={styles.container}>
      {/* ShopeeFood 2-Tab Subheader (Mới nhất | Gần tôi) */}
      <View style={styles.subTabs}>
        {(
          [
            ["newest", "Mới nhất"],
            ["nearest", "Gần tôi"]
          ] as const
        ).map(([key, label]) => {
          const active = subTab === key;
          return (
            <Pressable
              key={key}
              onPress={() => setSubTab(key)}
              style={[styles.subTabBtn, active && styles.subTabBtnActive]}
            >
              <Text style={[styles.subTabText, active && styles.subTabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.serviceFilterRow}>
        <Text style={styles.serviceFilterText}>Nhận thông báo tự động khi quán quen mở Túi Bất Ngờ cuối ngày</Text>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.promo} />
        </View>
      ) : !isAuthenticated ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Đăng nhập để lưu quán quen</Text>
          <Text style={styles.emptySub}>
            Lưu siêu thị và tiệm bánh gần nhà để nhận báo Giờ vàng và đặt lại chỉ với 1 chạm.
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.push("/(auth)/login")}>
            <Text style={styles.primaryBtnText}>Đăng nhập ngay</Text>
          </Pressable>
        </View>
      ) : !hasAny ? (
        <ScrollView
          contentContainerStyle={styles.centerBox}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadFavorites(true)} />}
        >
          <Text style={styles.emptyTitle}>Chưa có quán hoặc món yêu thích</Text>
          <Text style={styles.emptySub}>
            Hãy thả tim quán quen để đặt lại nhanh trong mục Đặt Nhiều Nhất.
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.push("/(buyer)")}>
            <Text style={styles.primaryBtnText}>Khám phá quán gần tôi</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadFavorites(true)} />}
          contentContainerStyle={styles.scrollBody}
        >
          {favorites.products.length > 0 ? (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Món quen hay cứu</Text>
                <Text style={styles.sectionMore}>Đặt lại 1 chạm ›</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
                {favorites.products.map((entry) => {
                  const prod = entry.product ?? entry.products;
                  if (!prod) return null;
                  return (
                    <Pressable
                      key={entry.product_id}
                      style={styles.mostOrderedCard}
                      onPress={() => router.push({ pathname: "/product/[id]", params: { id: prod.id } })}
                    >
                      <View style={styles.mostThumb}>
                        <View style={styles.favBadge}>
                          <Text style={styles.favBadgeText}>Yêu thích</Text>
                        </View>
                        <Text style={styles.thumbBrand}>MIO</Text>
                      </View>
                      <Text style={styles.mostName} numberOfLines={2}>
                        {prod.name}
                      </Text>
                      <View style={styles.mostFooter}>
                        <Text style={styles.mostPrice}>{formatVnd(prod.sale_price_cents)}</Text>
                        <Pressable onPress={() => void handleRemoveProduct(entry.product_id)} hitSlop={8}>
                          <Text style={styles.heartIcon}>♥</Text>
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {favorites.stores.map((entry) => {
            const st = entry.store ?? entry.stores;
            if (!st) return null;
            return (
              <Pressable
                key={entry.store_id}
                style={styles.storeCard}
                onPress={() => router.push({ pathname: "/store/[id]", params: { id: st.id } })}
              >
                <View style={styles.storeAvatar}>
                  <View style={styles.favBadge}>
                    <Text style={styles.favBadgeText}>Yêu thích</Text>
                  </View>
                  <Text style={styles.thumbBrand}>QUÁN</Text>
                </View>
                <View style={styles.storeInfo}>
                  <Text style={styles.storeName} numberOfLines={1}>
                    ✓ {st.name}
                  </Text>
                  <Text style={styles.storeAddress} numberOfLines={1}>
                    ★ {st.rating ?? 4.8}  |  {st.address}
                  </Text>
                  <View style={styles.storeBottomRow}>
                    <View style={styles.outlineTag}>
                      <Text style={styles.outlineTagText}>Lấy tại quán</Text>
                    </View>
                    <Pressable onPress={() => void handleRemoveStore(entry.store_id)} hitSlop={8}>
                      <Text style={styles.heartIcon}>♥</Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvasGray
  },
  subTabs: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent"
  },
  subTabBtnActive: {
    borderBottomColor: COLORS.promo
  },
  subTabText: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    fontWeight: "500"
  },
  subTabTextActive: {
    color: COLORS.promo,
    fontWeight: "700"
  },
  serviceFilterRow: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm
  },
  serviceFilterText: {
    fontSize: 12.5,
    color: COLORS.textMuted
  },
  scrollBody: {
    paddingBottom: SPACING.xxl
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    marginBottom: SPACING.sm
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.promo
  },
  sectionMore: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  hRow: {
    gap: SPACING.sm
  },
  mostOrderedCard: {
    width: 124
  },
  mostThumb: {
    height: 92,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.brandLight,
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  favBadge: {
    position: "absolute",
    top: 4,
    left: 4,
    backgroundColor: COLORS.promo,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 2
  },
  favBadgeText: {
    color: COLORS.surface,
    fontSize: 9.5,
    fontWeight: "700"
  },
  thumbBrand: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.brand
  },
  mostName: {
    fontSize: 12.5,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 6
  },
  mostFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4
  },
  mostPrice: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.promo
  },
  storeCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    flexDirection: "row",
    gap: SPACING.md
  },
  storeAvatar: {
    width: 82,
    height: 82,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.brandLight,
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  storeInfo: {
    flex: 1,
    justifyContent: "space-between"
  },
  storeName: {
    fontSize: 14.5,
    fontWeight: "700",
    color: COLORS.text
  },
  storeAddress: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  storeBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  outlineTag: {
    borderWidth: 1,
    borderColor: COLORS.promo,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 2
  },
  outlineTagText: {
    fontSize: 10.5,
    color: COLORS.promo,
    fontWeight: "600"
  },
  heartIcon: {
    fontSize: 17,
    color: COLORS.promo
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.sm
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  emptySub: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 19
  },
  primaryBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.promo,
    paddingHorizontal: SPACING.xl,
    paddingVertical: 10,
    borderRadius: RADIUS.sm
  },
  primaryBtnText: {
    color: COLORS.surface,
    fontWeight: "700",
    fontSize: 13.5
  }
});
