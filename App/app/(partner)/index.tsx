import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View
} from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import {
  getPartnerDashboard,
  getPartnerOrderCustomerEta,
  listPartnerOrders,
  updatePartnerOrderStatus,
  type PartnerOrderTransitionStatus
} from "../../src/services/partnerClient";
import { registerPushDevice, unregisterPushDevice } from "../../src/services/pushClient";
import { secureStorage } from "../../src/services/secureStorage";
import { COLORS, formatVnd, RADIUS, SPACING } from "../../src/theme/tokens";
import type { MobilePlatform, OrderRecord, OrderStatus } from "../../src/types/api";
import type { PartnerCustomerEtaData, PartnerDashboardData } from "../../src/types/partner";
import { isPartnerRoleAllowed, PartnerRoleGate } from "./_layout";

const PARTNER_PUSH_TOKEN_STORAGE_KEY = "mio_partner_push_device_token_v1";

type CounterFilterKey = "pending" | "confirmed" | "ready" | "completed";

const FILTER_CHIPS: ReadonlyArray<{ key: CounterFilterKey; label: string }> = [
  { key: "pending", label: "Chờ nhận" },
  { key: "confirmed", label: "Đang làm" },
  { key: "ready", label: "Sẵn sàng" },
  { key: "completed", label: "Hoàn tất" }
];

function formatOrderStatusMeta(status: OrderStatus): {
  label: string;
  bg: string;
  text: string;
} {
  switch (status) {
    case "pending":
      return {
        label: "Chờ nhận đơn",
        bg: COLORS.warningLight,
        text: COLORS.warning
      };
    case "confirmed":
      return {
        label: "Đang chuẩn bị",
        bg: COLORS.brandLight,
        text: COLORS.brandDark
      };
    case "ready":
      return {
        label: "Sẵn sàng giao",
        bg: COLORS.labelGreenBg,
        text: COLORS.labelGreenText
      };
    case "completed":
      return {
        label: "Đã hoàn tất",
        bg: COLORS.bg,
        text: COLORS.textMuted
      };
    case "cancelled":
    case "no_show":
      return {
        label: status === "no_show" ? "Khách vắng mặt" : "Đã hủy",
        bg: COLORS.dangerLight,
        text: COLORS.danger
      };
    default:
      return {
        label: status,
        bg: COLORS.bg,
        text: COLORS.textMuted
      };
  }
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

export default function PartnerOrdersCounterScreen(): React.JSX.Element {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const highlightedOrderId = Array.isArray(params.orderId)
    ? (params.orderId[0] ?? "")
    : (params.orderId ?? "");

  const { user, isAuthenticated } = useAuth();
  const authorized = isAuthenticated && isPartnerRoleAllowed(user);

  const [selectedFilter, setSelectedFilter] = useState<CounterFilterKey>("pending");
  const [dashboard, setDashboard] = useState<PartnerDashboardData | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  const [etaLoadingId, setEtaLoadingId] = useState<string | null>(null);
  const [etaByOrderId, setEtaByOrderId] = useState<Record<string, PartnerCustomerEtaData>>({});

  const loadCounterData = useCallback(
    async (statusFilter: CounterFilterKey, silent = false) => {
      if (!authorized) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!silent) {
        setErrorText(null);
      }

      const [dashRes, ordersRes, savedPushRes] = await Promise.allSettled([
        getPartnerDashboard(),
        listPartnerOrders(statusFilter),
        secureStorage.getItem(PARTNER_PUSH_TOKEN_STORAGE_KEY)
      ]);

      if (dashRes.status === "fulfilled") {
        setDashboard(dashRes.value);
      }
      if (ordersRes.status === "fulfilled") {
        setOrders(ordersRes.value);
      } else if (!silent) {
        const reason = ordersRes.reason;
        setErrorText(
          reason instanceof Error ? reason.message : "Không thể tải danh sách đơn hàng tại quầy."
        );
      }
      if (savedPushRes.status === "fulfilled") {
        setPushEnabled(Boolean(savedPushRes.value));
      }

      setLoading(false);
      setRefreshing(false);
    },
    [authorized]
  );

  useEffect(() => {
    setLoading(true);
    void loadCounterData(selectedFilter, false);
  }, [loadCounterData, selectedFilter]);

  useEffect(() => {
    if (!authorized) return;
    const sub = Notifications.addNotificationReceivedListener(() => {
      void loadCounterData(selectedFilter, true);
    });
    return () => {
      sub.remove();
    };
  }, [authorized, loadCounterData, selectedFilter]);

  const handleToggleNewOrderPush = useCallback(
    async (enable: boolean) => {
      if (pushBusy) return;
      setPushBusy(true);
      try {
        if (!enable) {
          const savedToken = await secureStorage.getItem(PARTNER_PUSH_TOKEN_STORAGE_KEY);
          if (savedToken) {
            await unregisterPushDevice(savedToken);
            await secureStorage.deleteItem(PARTNER_PUSH_TOKEN_STORAGE_KEY);
          }
          setPushEnabled(false);
          return;
        }

        const existingPerm = await Notifications.getPermissionsAsync();
        let permStatus = existingPerm.status;
        if (permStatus !== Notifications.PermissionStatus.GRANTED) {
          const req = await Notifications.requestPermissionsAsync();
          permStatus = req.status;
        }
        if (permStatus !== Notifications.PermissionStatus.GRANTED) {
          Alert.alert(
            "Chưa cấp quyền thông báo",
            "Vui lòng cho phép quyền Thông báo trong Cài đặt thiết bị để nhận chuông báo khi có đơn hàng mới tại quầy."
          );
          setPushEnabled(false);
          return;
        }

        const nativeToken = await Notifications.getDevicePushTokenAsync();
        const rawToken =
          typeof nativeToken.data === "string"
            ? nativeToken.data
            : String(nativeToken.data ?? "");
        const platform: MobilePlatform = Platform.OS === "android" ? "android" : "ios";
        const appVersion = Constants.expoConfig?.version ?? "1.0.0";

        await registerPushDevice({
          token: rawToken,
          platform,
          provider: platform === "ios" ? "apns" : "fcm",
          app_version: appVersion,
          locale: "vi-VN"
        });
        await secureStorage.setItem(PARTNER_PUSH_TOKEN_STORAGE_KEY, rawToken);
        setPushEnabled(true);
      } catch (err) {
        Alert.alert(
          "Không thể bật chuông báo đơn mới",
          err instanceof Error
            ? err.message
            : "Vui lòng kiểm tra kết nối mạng và thử lại trên thiết bị thật có FCM/APNs."
        );
      } finally {
        setPushBusy(false);
      }
    },
    [pushBusy]
  );

  const handleTransitionOrder = useCallback(
    async (orderId: string, nextStatus: PartnerOrderTransitionStatus) => {
      if (transitioningId) return;
      setTransitioningId(orderId);
      setErrorText(null);
      try {
        await updatePartnerOrderStatus(orderId, nextStatus);
        await loadCounterData(selectedFilter, true);
      } catch (err) {
        setErrorText(
          err instanceof Error
            ? err.message
            : "Không thể cập nhật trạng thái đơn hàng. Vui lòng thử lại."
        );
      } finally {
        setTransitioningId(null);
      }
    },
    [loadCounterData, selectedFilter, transitioningId]
  );

  const handleCheckCustomerEta = useCallback(
    async (orderId: string) => {
      if (etaLoadingId) return;
      setEtaLoadingId(orderId);
      try {
        const eta = await getPartnerOrderCustomerEta(orderId);
        setEtaByOrderId((prev) => ({
          ...prev,
          [orderId]: eta
        }));
      } catch (err) {
        Alert.alert(
          "Không thể lấy ETA khách hàng",
          err instanceof Error ? err.message : "Vui lòng thử lại sau."
        );
      } finally {
        setEtaLoadingId(null);
      }
    },
    [etaLoadingId]
  );

  return (
    <PartnerRoleGate>
      <SafeAreaView style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadCounterData(selectedFilter, false);
              }}
              tintColor={COLORS.brand}
            />
          }
        >
          {/* Chuông báo đơn mới (Push FCM/APNs) */}
          <View style={styles.pushBanner}>
            <View style={styles.flex}>
              <Text style={styles.pushTitle}>🔔 Chuông báo đơn mới (Push)</Text>
              <Text style={styles.pushSub}>
                {dashboard?.store?.name
                  ? `${dashboard.store.name} · Báo chuông tức thì khi có khách đặt hoặc nhắn tin`
                  : "Nhận thông báo đẩy tức thì khi có đơn đặt mới, tin nhắn hoặc khiếu nại"}
              </Text>
            </View>
            {pushBusy ? (
              <ActivityIndicator size="small" color={COLORS.brand} />
            ) : (
              <Switch
                accessibilityLabel="Chuông báo đơn mới (Push)"
                value={pushEnabled}
                onValueChange={(next) => void handleToggleNewOrderPush(next)}
                trackColor={{ false: COLORS.border, true: COLORS.brandLight }}
                thumbColor={pushEnabled ? COLORS.brand : COLORS.textSubtle}
              />
            )}
          </View>

          {/* Thanh KPI tổng quan tại quầy */}
          <View style={styles.kpiStrip}>
            <View style={styles.kpiTile}>
              <Text style={[styles.kpiValue, { color: COLORS.warning }]}>
                {dashboard?.orders_pending ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Chờ nhận</Text>
            </View>
            <View style={styles.kpiTile}>
              <Text style={[styles.kpiValue, { color: COLORS.brand }]}>
                {dashboard?.orders_ready ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Sẵn sàng</Text>
            </View>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiValue}>{dashboard?.orders_completed_today ?? 0}</Text>
              <Text style={styles.kpiLabel}>Hoàn tất hôm nay</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/(partner)/complaints")}
              style={[
                styles.kpiTile,
                (dashboard?.open_complaints ?? 0) > 0 && styles.kpiTileAlert
              ]}
            >
              <Text
                style={[
                  styles.kpiValue,
                  (dashboard?.open_complaints ?? 0) > 0 && { color: COLORS.danger }
                ]}
              >
                {dashboard?.open_complaints ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Khiếu nại mở</Text>
            </Pressable>
          </View>

          {/* Bộ lọc trạng thái hàng đợi đơn */}
          <View style={styles.filterRow}>
            {FILTER_CHIPS.map((chip) => {
              const active = selectedFilter === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelectedFilter(chip.key)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {errorText ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={COLORS.brand} />
              <Text style={styles.mutedText}>Đang tải hàng đợi đơn tại quầy...</Text>
            </View>
          ) : orders.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Chưa có đơn ở mục này</Text>
              <Text style={styles.mutedText}>
                Kéo xuống để làm mới hoặc bật chuông Push để nhận đơn mới ngay khi khách thanh toán.
              </Text>
            </View>
          ) : (
            orders.map((order) => {
              const statusMeta = formatOrderStatusMeta(order.status);
              const isBusy = transitioningId === order.id;
              const isHighlighted = Boolean(highlightedOrderId && order.id === highlightedOrderId);
              const eta = etaByOrderId[order.id];
              const createdTime = formatShortTime(order.created_at);
              const deadlineTime = formatShortTime(order.pickup_deadline);

              return (
                <View
                  key={order.id}
                  style={[styles.orderCard, isHighlighted && styles.orderCardHighlighted]}
                >
                  <View style={styles.orderHeaderRow}>
                    <View style={styles.flex}>
                      <Text style={styles.orderNumber}>
                        Đơn #{order.order_number || order.id.slice(0, 8)}
                      </Text>
                      <Text style={styles.orderTimeText}>
                        Đặt lúc {createdTime || "hôm nay"}
                        {deadlineTime ? ` · Hẹn lấy trước ${deadlineTime}` : ""}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>
                        {statusMeta.label}
                      </Text>
                    </View>
                  </View>

                  {/* Chi tiết món trong đơn */}
                  {order.items && order.items.length > 0 ? (
                    <View style={styles.itemsBox}>
                      {order.items.map((item, idx) => (
                        <View key={item.id || `${order.id}-${idx}`} style={styles.itemRow}>
                          <Text style={styles.itemQty}>{item.quantity}×</Text>
                          <Text style={styles.itemName} numberOfLines={2}>
                            {item.product_name || "Sản phẩm ưu đãi"}
                          </Text>
                          <Text style={styles.itemPrice}>
                            {formatVnd(item.unit_price_cents * item.quantity)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <View style={styles.orderFooterMeta}>
                    <View>
                      <Text style={styles.totalLabel}>Tổng thanh toán</Text>
                      <Text style={styles.totalValue}>{formatVnd(order.total_cents)}</Text>
                    </View>
                    {order.pickup_code ? (
                      <View style={styles.pickupPill}>
                        <Text style={styles.pickupPillLabel}>Mã nhận</Text>
                        <Text style={styles.pickupPillCode}>{order.pickup_code}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Hiển thị khoảng cách & ETA khách (ẩn tuyệt đối tọa độ thô của khách) */}
                  {eta ? (
                    <View style={styles.etaBox}>
                      {eta.available ? (
                        <Text style={styles.etaText}>
                          🚶 Khách cách quầy{" "}
                          <Text style={styles.etaBold}>
                            {typeof eta.distance_km === "number"
                              ? `${eta.distance_km.toFixed(1)} km`
                              : "gần đây"}
                          </Text>
                          {typeof eta.eta_minutes === "number" ? (
                            <>
                              {" "}
                              · Dự kiến tới sau{" "}
                              <Text style={styles.etaBold}>~{Math.max(1, Math.round(eta.eta_minutes))} phút</Text>
                            </>
                          ) : null}
                          {eta.updated_at ? ` (cập nhật ${formatShortTime(eta.updated_at)})` : ""}
                        </Text>
                      ) : (
                        <Text style={styles.etaMutedText}>
                          Khách chưa bật chia sẻ vị trí ETA cho đơn hàng này.
                        </Text>
                      )}
                    </View>
                  ) : null}

                  {/* Nút thao tác 1 chạm cho nhân viên quầy */}
                  <View style={styles.primaryActionsRow}>
                    {order.status === "pending" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isBusy}
                        onPress={() => void handleTransitionOrder(order.id, "confirmed")}
                        style={({ pressed }) => [
                          styles.acceptOrderBtn,
                          isBusy && styles.btnDisabled,
                          pressed && styles.btnPressed
                        ]}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color={COLORS.surface} />
                        ) : (
                          <Text style={styles.primaryActionText}>✓ Nhận đơn</Text>
                        )}
                      </Pressable>
                    ) : null}

                    {order.status === "confirmed" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isBusy}
                        onPress={() => void handleTransitionOrder(order.id, "ready")}
                        style={({ pressed }) => [
                          styles.readyOrderBtn,
                          isBusy && styles.btnDisabled,
                          pressed && styles.btnPressed
                        ]}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color={COLORS.surface} />
                        ) : (
                          <Text style={styles.primaryActionText}>📦 Báo sẵn sàng</Text>
                        )}
                      </Pressable>
                    ) : null}

                    {order.status !== "completed" &&
                    order.status !== "cancelled" &&
                    order.status !== "no_show" ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => router.push("/(partner)/scan")}
                        style={({ pressed }) => [
                          styles.scanShortcutBtn,
                          pressed && styles.btnPressed
                        ]}
                      >
                        <Text style={styles.scanShortcutText}>📷 Quét QR giao</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <View style={styles.secondaryActionsRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={etaLoadingId === order.id}
                      onPress={() => void handleCheckCustomerEta(order.id)}
                      style={({ pressed }) => [styles.utilityBtn, pressed && styles.btnPressed]}
                    >
                      {etaLoadingId === order.id ? (
                        <ActivityIndicator size="small" color={COLORS.brand} />
                      ) : (
                        <Text style={styles.utilityBtnText}>📍 Xem ETA khách</Text>
                      )}
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push(`/order/${order.id}/chat`)}
                      style={({ pressed }) => [styles.utilityBtn, pressed && styles.btnPressed]}
                    >
                      <Text style={styles.utilityBtnText}>💬 Nhắn khách</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </PartnerRoleGate>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  flex: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  pushBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.brand,
    padding: SPACING.md,
    gap: SPACING.md
  },
  pushTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  pushSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    lineHeight: 17
  },
  kpiStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  kpiTile: {
    flexGrow: 1,
    minWidth: "22%",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.sm,
    alignItems: "center",
    gap: 2
  },
  kpiTileAlert: {
    borderColor: "#FECACA",
    backgroundColor: COLORS.dangerLight
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted,
    textAlign: "center"
  },
  filterRow: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4
  },
  filterChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  filterChipActive: {
    backgroundColor: COLORS.brand
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  filterChipTextActive: {
    color: COLORS.surface
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: "center",
    gap: SPACING.sm
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.xs
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 18
  },
  orderCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm + 2
  },
  orderCardHighlighted: {
    borderColor: COLORS.brand,
    borderWidth: 2
  },
  orderHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  orderNumber: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text
  },
  orderTimeText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: "700"
  },
  itemsBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm + 2,
    gap: 6
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs + 2
  },
  itemQty: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.brandDark,
    minWidth: 24
  },
  itemName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.text
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  orderFooterMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  totalLabel: {
    fontSize: 11,
    color: COLORS.textMuted
  },
  totalValue: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  pickupPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    gap: 6
  },
  pickupPillLabel: {
    fontSize: 11,
    color: COLORS.brandDark,
    fontWeight: "600"
  },
  pickupPillCode: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: COLORS.text
  },
  etaBox: {
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm
  },
  etaText: {
    fontSize: 13,
    color: COLORS.brandDark,
    lineHeight: 18
  },
  etaBold: {
    fontWeight: "800"
  },
  etaMutedText: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  primaryActionsRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  acceptOrderBtn: {
    flex: 1,
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md - 2,
    alignItems: "center",
    justifyContent: "center"
  },
  readyOrderBtn: {
    flex: 1,
    backgroundColor: COLORS.brandDark,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md - 2,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryActionText: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: "800"
  },
  scanShortcutBtn: {
    flex: 1,
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md - 2,
    alignItems: "center",
    justifyContent: "center"
  },
  scanShortcutText: {
    color: COLORS.brandDark,
    fontSize: 13,
    fontWeight: "800"
  },
  secondaryActionsRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  utilityBtn: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: SPACING.sm + 1,
    alignItems: "center",
    justifyContent: "center"
  },
  utilityBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.82
  }
});
