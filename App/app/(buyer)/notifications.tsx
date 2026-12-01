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
import { getMyEcoImpact, type EcoImpactSummaryResult } from "../../src/services/buyerEngagementClient";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  resolveDeepLinkRoute
} from "../../src/services/pushClient";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";
import type { NotificationRecord } from "../../src/types/api";

function buildDeepLink(item: NotificationRecord): string | null {
  if (item.type === "voucher-new") return resolveDeepLinkRoute("/FOODSAVE_APP.html#voucher");
  if (item.related_type === "order" && item.related_id) {
    const hash = item.type === "order-chat" ? `chat=${item.related_id}` : `order=${item.related_id}`;
    return resolveDeepLinkRoute(`/FOODSAVE_APP.html#${hash}`);
  }
  if (item.related_type === "complaint" && item.related_id) {
    return resolveDeepLinkRoute(`/FOODSAVE_APP.html#complaint=${item.related_id}`);
  }
  return null;
}

export default function BuyerNotificationsScreen(): React.JSX.Element {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [eco, setEco] = useState<EcoImpactSummaryResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        if (!isAuthenticated) {
          setItems([]);
          setEco(null);
          return;
        }
        const [notifRes, ecoRes] = await Promise.allSettled([
          listNotifications(1, false, 30),
          getMyEcoImpact()
        ]);
        if (notifRes.status === "fulfilled") setItems(notifRes.value.items ?? []);
        if (ecoRes.status === "fulfilled") setEco(ecoRes.value);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const unreadCount = items.filter((x) => !x.read_at).length;

  const handleTapItem = async (item: NotificationRecord): Promise<void> => {
    if (!item.read_at) {
      await markNotificationRead(item.id).catch(() => undefined);
    }
    const route = buildDeepLink(item);
    if (route) {
      router.push(route as never);
    }
    void loadData(true);
  };

  const handleMarkAll = async (): Promise<void> => {
    await markAllNotificationsRead().catch(() => undefined);
    void loadData(true);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} />}
    >
      {/* ShopeeFood Top Grouped Category Card (Tin tức + Đơn hàng) */}
      <View style={styles.groupedCard}>
        <Pressable style={styles.categoryRow} onPress={() => router.push("/(buyer)/profile")}>
          <View style={[styles.circleIcon, { backgroundColor: COLORS.promoLight }]}>
            <Text style={[styles.circleIconText, { color: COLORS.promo }]}>ESG</Text>
          </View>
          <View style={styles.categoryTextCol}>
            <Text style={styles.categoryTitle}>Tin tức & Tác động xanh</Text>
            <Text style={styles.categorySub} numberOfLines={1}>
              {eco
                ? `Bạn đã cứu ${eco.food_kg_saved.toFixed(1)} kg thực phẩm • Giảm ${eco.co2_kg_saved.toFixed(1)} kg CO₂`
                : "Theo dõi báo cáo tác động ESG và ưu đãi cộng đồng"}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Pressable style={[styles.categoryRow, styles.noBorder]} onPress={() => router.push("/(buyer)/orders")}>
          <View style={[styles.circleIcon, { backgroundColor: COLORS.warningLight }]}>
            <Text style={[styles.circleIconText, { color: COLORS.warning }]}>ĐƠN</Text>
          </View>
          <View style={styles.categoryTextCol}>
            <Text style={styles.categoryTitle}>Đơn hàng & Giữ chỗ</Text>
            <Text style={styles.categorySub} numberOfLines={1}>
              Kiểm tra mã QR lấy hàng và trạng thái cửa hàng đóng gói
            </Text>
          </View>
          {unreadCount > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
            </View>
          ) : null}
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </View>

      {/* Section Header: Tín hiệu mở túi quanh cung đường */}
      <View style={styles.promoSectionBar}>
        <Text style={styles.promoSectionTitle}>Tín hiệu mở túi quanh cung đường của bạn</Text>
        {unreadCount > 0 ? (
          <Pressable onPress={() => void handleMarkAll()}>
            <Text style={styles.markAllText}>Đọc tất cả</Text>
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={COLORS.promo} />
        </View>
      ) : items.length > 0 ? (
        <View style={styles.feedCard}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => void handleTapItem(item)}
              style={[styles.notifRow, !item.read_at && styles.notifRowUnread]}
            >
              <View style={styles.promoSquare}>
                <Text style={styles.promoSquareText}>DEAL</Text>
              </View>
              <View style={styles.notifBodyCol}>
                <Text style={styles.notifTitle}>{item.title}</Text>
                <Text style={styles.notifBody}>{item.body}</Text>
                <Text style={styles.notifTime}>
                  {new Date(item.created_at).toLocaleString("vi-VN")}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.feedCard}>
          <Pressable style={styles.notifRow} onPress={() => router.push("/(buyer)")}>
            <View style={styles.promoSquare}>
              <Text style={styles.promoSquareText}>-60%</Text>
            </View>
            <View style={styles.notifBodyCol}>
              <Text style={styles.notifTitle}>Giờ vàng cuối ngày đang mở quanh bạn</Text>
              <Text style={styles.notifBody}>
                Khám phá Túi Bất Ngờ và Nhãn Đỏ cứu gấp tại siêu thị gần bạn, gộp chuyến chỉ 2.000đ phí nền tảng.
              </Text>
            </View>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvasGray
  },
  content: {
    paddingBottom: SPACING.xxl
  },
  groupedCard: {
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
    borderRadius: RADIUS.md,
    overflow: "hidden"
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.md
  },
  noBorder: {
    borderBottomWidth: 0
  },
  circleIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center"
  },
  circleIconText: {
    fontSize: 11,
    fontWeight: "800"
  },
  categoryTextCol: {
    flex: 1
  },
  categoryTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: COLORS.text
  },
  categorySub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  countBadge: {
    backgroundColor: COLORS.promo,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  countBadgeText: {
    color: COLORS.surface,
    fontSize: 10.5,
    fontWeight: "700"
  },
  chevron: {
    fontSize: 18,
    color: COLORS.textSubtle
  },
  promoSectionBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm
  },
  promoSectionTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  markAllText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.promo
  },
  loadingWrap: {
    padding: SPACING.xl,
    alignItems: "center"
  },
  feedCard: {
    backgroundColor: COLORS.surface
  },
  notifRow: {
    flexDirection: "row",
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.md
  },
  notifRowUnread: {
    backgroundColor: "#FFF9F8"
  },
  promoSquare: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.promoLight,
    alignItems: "center",
    justifyContent: "center"
  },
  promoSquareText: {
    color: COLORS.promo,
    fontWeight: "800",
    fontSize: 11
  },
  notifBodyCol: {
    flex: 1
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  notifBody: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginTop: 3,
    lineHeight: 18
  },
  notifTime: {
    fontSize: 11,
    color: COLORS.textSubtle,
    marginTop: 4
  }
});
