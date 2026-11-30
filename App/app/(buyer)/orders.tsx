import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { MobileApiError } from "../../src/services/apiClient";
import { listOrders } from "../../src/services/cartOrderClient";
import {
  type OfflineOrderQrEntry,
  listOfflineOrderQrs,
  pruneExpiredOfflineQrs,
  saveOrderQrOffline
} from "../../src/services/offlineQrCache";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import type { OrderRecord, OrderStatus } from "../../src/types/api";

type OrderTabKey = "active" | "completed" | "cancelled";

const ORDER_TABS: readonly { key: OrderTabKey; label: string }[] = [
  { key: "active", label: "Đang xử lý" },
  { key: "completed", label: "Hoàn tất" },
  { key: "cancelled", label: "Đã hủy" }
] as const;

const ACTIVE_STATUSES = new Set<OrderStatus>(["awaiting_payment", "pending", "confirmed", "ready"]);
const CANCELLED_STATUSES = new Set<OrderStatus>(["cancelled", "no_show"]);

const STATUS_META: Record<OrderStatus, { label: string; bg: string; text: string }> = {
  awaiting_payment: { label: "Chờ thanh toán", bg: COLORS.warningLight, text: COLORS.warning },
  pending: { label: "Đã thanh toán", bg: COLORS.brandLight, text: COLORS.brandDark },
  confirmed: { label: "Cửa hàng đang chuẩn bị", bg: COLORS.brandLight, text: COLORS.brandDark },
  ready: { label: "Sẵn sàng nhận hàng", bg: "#DCFCE7", text: "#166534" },
  completed: { label: "Hoàn tất", bg: "#E2E8F0", text: "#334155" },
  cancelled: { label: "Đã hủy", bg: COLORS.dangerLight, text: COLORS.danger },
  no_show: { label: "Quá hạn nhận", bg: COLORS.dangerLight, text: COLORS.danger }
};

function formatDeadline(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  });
}

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof MobileApiError) {
    return err.status === 0 || err.status === 408 || err.code === "NETWORK_ERROR" || err.code === "TIMEOUT";
  }
  return true;
}

export default function BuyerOrdersScreen(): React.JSX.Element {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<OrderTabKey>("active");
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [offlineQrs, setOfflineQrs] = useState<OfflineOrderQrEntry[]>([]);
  const [offlineMode, setOfflineMode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async (isRefresh = false): Promise<void> => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const res = await listOrders({ page: 1, limit: 50 });
      setOrders(res.items);
      setOfflineMode(false);

      // Tự động lưu mã QR ngoại tuyến cho các đơn đang hoạt động và dọn đơn cũ
      for (const order of res.items) {
        await saveOrderQrOffline(order);
      }
      await pruneExpiredOfflineQrs();
      const cached = await listOfflineOrderQrs();
      setOfflineQrs(cached);
    } catch (err) {
      const cached = await listOfflineOrderQrs();
      setOfflineQrs(cached);
      if (isNetworkFailure(err)) {
        setOfflineMode(true);
      } else {
        setError(err instanceof Error ? err.message : "Không thể tải danh sách đơn hàng.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders(false);
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (activeTab === "active") return ACTIVE_STATUSES.has(order.status);
      if (activeTab === "completed") return order.status === "completed";
      return CANCELLED_STATUSES.has(order.status);
    });
  }, [orders, activeTab]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Đơn hàng của tôi</Text>
        <Text style={styles.headerSubtitle}>
          Theo dõi đơn hàng & mở nhanh mã QR nhận thực phẩm tại cửa hàng
        </Text>
      </View>

      <View style={styles.tabBar}>
        {ORDER_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={[styles.tabItem, isSelected && styles.tabItemActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabLabel, isSelected && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadOrders(true);
            }}
            tintColor={COLORS.brand}
          />
        }
      >
        {offlineMode ? (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineBannerTitle}>Không có kết nối mạng (Chế độ ngoại tuyến)</Text>
            <Text style={styles.offlineBannerBody}>
              {offlineQrs.length > 0
                ? "Bạn vẫn có thể mở mã QR nhận hàng đã lưu bên dưới tại quầy cửa hàng."
                : "Không tìm thấy mã QR nhận hàng nào được lưu sẵn trên thiết bị."}
            </Text>
            <Pressable
              style={styles.retryInlineBtn}
              onPress={() => {
                void loadOrders(true);
              }}
            >
              <Text style={styles.retryInlineBtnText}>Thử kết nối lại</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {loading && !refreshing ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={COLORS.brand} />
            <Text style={styles.loadingText}>Đang tải đơn hàng...</Text>
          </View>
        ) : null}

        {offlineMode && offlineQrs.length > 0 ? (
          <View style={styles.offlineListWrap}>
            <Text style={styles.offlineSectionTitle}>
              Mã QR nhận hàng đã lưu ngoại tuyến ({offlineQrs.length})
            </Text>
            {offlineQrs.map((entry) => {
              const deadline = formatDeadline(entry.pickup_deadline);
              return (
                <Pressable
                  key={entry.orderId}
                  style={styles.orderCard}
                  onPress={() => {
                    router.push({
                      pathname: "/order/[id]",
                      params: { id: entry.orderId }
                    });
                  }}
                >
                  <View style={styles.cardTopRow}>
                    <Text style={styles.orderNumber}>#{entry.order_number}</Text>
                    <View style={styles.offlineQrPill}>
                      <Text style={styles.offlineQrPillText}>QR ngoại tuyến</Text>
                    </View>
                  </View>
                  <Text style={styles.storeName}>{entry.store_name}</Text>
                  {entry.store_address ? (
                    <Text style={styles.storeAddress} numberOfLines={1}>
                      {entry.store_address}
                    </Text>
                  ) : null}
                  <View style={styles.cardBottomRow}>
                    <Text style={styles.pickupCodeHighlight}>Mã nhận: {entry.pickup_code}</Text>
                    {deadline ? <Text style={styles.deadlineText}>Trước {deadline}</Text> : null}
                  </View>
                  <View style={styles.openQrRow}>
                    <Text style={styles.openQrLink}>Mở mã QR nhận hàng →</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!loading && !offlineMode && filteredOrders.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Chưa có đơn hàng ở mục này</Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === "active"
                ? "Các đơn đang chờ thanh toán hoặc chờ lấy hàng sẽ xuất hiện tại đây."
                : activeTab === "completed"
                  ? "Các đơn bạn đã nhận thành công sẽ lưu tại đây để đánh giá cửa hàng."
                  : "Chưa có đơn hàng nào bị hủy."}
            </Text>
          </View>
        ) : null}

        {!offlineMode &&
          filteredOrders.map((order) => {
            const statusMeta = STATUS_META[order.status] ?? STATUS_META.pending;
            const deadline = formatDeadline(order.pickup_deadline);
            const canShowQr =
              order.status === "pending" ||
              order.status === "confirmed" ||
              order.status === "ready";

            return (
              <Pressable
                key={order.id}
                style={styles.orderCard}
                onPress={() => {
                  router.push({
                    pathname: "/order/[id]",
                    params: { id: order.id }
                  });
                }}
              >
                <View style={styles.cardTopRow}>
                  <Text style={styles.orderNumber}>#{order.order_number}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>
                      {statusMeta.label}
                    </Text>
                  </View>
                </View>

                <Text style={styles.storeName} numberOfLines={1}>
                  {order.store?.name ?? "Cửa hàng MIO"}
                </Text>

                {order.items && order.items.length > 0 ? (
                  <Text style={styles.itemsPreview} numberOfLines={1}>
                    {order.items
                      .map((item) => `${item.quantity}x ${item.product_name}`)
                      .join(", ")}
                  </Text>
                ) : null}

                <View style={styles.cardBottomRow}>
                  <Text style={styles.totalAmount}>{formatVnd(order.total_cents)}</Text>
                  {deadline && canShowQr ? (
                    <Text style={styles.deadlineText}>Lấy trước {deadline}</Text>
                  ) : null}
                </View>

                {canShowQr ? (
                  <View style={styles.openQrRow}>
                    <Text style={styles.openQrLink}>Mở mã QR nhận hàng (hỗ trợ ngoại tuyến) →</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.text
  },
  headerSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
    paddingTop: SPACING.xs,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  tabItem: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    alignItems: "center",
    backgroundColor: COLORS.bg
  },
  tabItemActive: {
    backgroundColor: COLORS.brand
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  tabLabelActive: {
    color: "#FFFFFF"
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md
  },
  offlineBanner: {
    backgroundColor: COLORS.warningLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: "#FCD34D",
    gap: SPACING.xs
  },
  offlineBannerTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#92400E"
  },
  offlineBannerBody: {
    fontSize: 13,
    color: "#92400E",
    lineHeight: 19
  },
  retryInlineBtn: {
    alignSelf: "flex-start",
    marginTop: SPACING.xs,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: "#F59E0B"
  },
  retryInlineBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#92400E"
  },
  offlineListWrap: {
    gap: SPACING.md
  },
  offlineSectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  offlineQrPill: {
    backgroundColor: COLORS.warningLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: "#FCD34D"
  },
  offlineQrPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#92400E"
  },
  errorBanner: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: "#FECACA"
  },
  errorBannerText: {
    color: COLORS.danger,
    fontSize: 13
  },
  loadingWrap: {
    paddingVertical: SPACING.xxl,
    alignItems: "center",
    gap: SPACING.sm
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.md
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: SPACING.xs
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 19
  },
  orderCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  orderNumber: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  storeName: {
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.text
  },
  storeAddress: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  itemsPreview: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  cardBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.brand
  },
  pickupCodeHighlight: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.brandDark,
    letterSpacing: 1
  },
  deadlineText: {
    fontSize: 12,
    color: COLORS.warning,
    fontWeight: "600"
  },
  openQrRow: {
    marginTop: SPACING.xs,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border
  },
  openQrLink: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brand
  }
});
