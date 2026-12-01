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
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import { apiRequest } from "../../src/services/apiClient";
import { listVouchers } from "../../src/services/catalogClient";
import {
  getMyEcoImpact,
  getMyTrust,
  listFavorites,
  removeFavoriteProduct,
  removeFavoriteStore,
  type CustomerFavoritesData,
  type CustomerTrustSummary,
  type EcoImpactSummaryResult
} from "../../src/services/buyerEngagementClient";
import {
  clearCustomerLocation,
  setLocationConsent
} from "../../src/services/customerLocationClient";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  registerPushDevice,
  resolveDeepLinkRoute,
  unregisterPushDevice
} from "../../src/services/pushClient";
import { secureStorage } from "../../src/services/secureStorage";
import { COLORS, formatVnd, RADIUS, SPACING } from "../../src/theme/tokens";
import type {
  AuthUserProfile,
  MobilePlatform,
  NotificationRecord,
  VoucherItem
} from "../../src/types/api";

type ProfileTab = "notifications" | "favorites" | "vouchers";

export interface BuyerProfileScreenProps {
  initialProfile?: AuthUserProfile | null;
}

const PUSH_TOKEN_STORAGE_KEY = "mio_push_device_token_v1";

function normalizeTab(raw: string | string[] | undefined): ProfileTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "favorites" || value === "vouchers" || value === "notifications") {
    return value;
  }
  return "notifications";
}

function buildNotificationDeepLink(item: NotificationRecord): string | null {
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

export default function BuyerProfileScreen(props?: BuyerProfileScreenProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const { user: authUser, isAuthenticated, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileTab>(() => normalizeTab(params.tab));
  const [profile, setProfile] = useState<AuthUserProfile | null>(props?.initialProfile ?? authUser ?? null);
  const [eco, setEco] = useState<EcoImpactSummaryResult | null>(null);
  const [trust, setTrust] = useState<CustomerTrustSummary | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [favorites, setFavorites] = useState<CustomerFavoritesData>({ products: [], stores: [] });
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [revokingLocation, setRevokingLocation] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    if (params.tab) {
      setActiveTab(normalizeTab(params.tab));
    }
  }, [params.tab]);

  const loadAll = useCallback(async () => {
    const [profileRes, ecoRes, trustRes, notifRes, favRes, voucherRes, savedTokenRes] =
      await Promise.allSettled([
        props?.initialProfile
          ? Promise.resolve(props.initialProfile)
          : isAuthenticated
            ? apiRequest<AuthUserProfile>("/profile/me", { method: "GET", auth: true })
            : Promise.resolve(null),
        isAuthenticated ? getMyEcoImpact() : Promise.resolve(null),
        isAuthenticated ? getMyTrust() : Promise.resolve(null),
        isAuthenticated ? listNotifications(1, false, 20) : Promise.resolve({ items: [] as NotificationRecord[] }),
        isAuthenticated ? listFavorites() : Promise.resolve({ products: [], stores: [] } as CustomerFavoritesData),
        listVouchers(),
        secureStorage.getItem(PUSH_TOKEN_STORAGE_KEY)
      ]);

    if (profileRes.status === "fulfilled") setProfile(profileRes.value ?? authUser ?? null);
    if (ecoRes.status === "fulfilled") setEco(ecoRes.value);
    if (trustRes.status === "fulfilled") setTrust(trustRes.value);
    if (notifRes.status === "fulfilled") setNotifications(notifRes.value.items ?? []);
    if (favRes.status === "fulfilled") setFavorites(favRes.value);
    if (voucherRes.status === "fulfilled") {
      setVouchers(voucherRes.value);
    }
    if (savedTokenRes.status === "fulfilled") {
      setPushEnabled(Boolean(savedTokenRes.value));
    }

    setLoading(false);
    setRefreshing(false);
  }, [props?.initialProfile, isAuthenticated, authUser]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleTogglePush = useCallback(
    async (enable: boolean) => {
      if (pushBusy) return;
      setPushBusy(true);
      try {
        if (!enable) {
          const existingToken = await secureStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
          if (existingToken) {
            await unregisterPushDevice(existingToken);
            await secureStorage.deleteItem(PUSH_TOKEN_STORAGE_KEY);
          }
          setPushEnabled(false);
          return;
        }

        const existingPerm = await Notifications.getPermissionsAsync();
        let status = existingPerm.status;
        if (status !== Notifications.PermissionStatus.GRANTED) {
          const req = await Notifications.requestPermissionsAsync();
          status = req.status;
        }
        if (status !== Notifications.PermissionStatus.GRANTED) {
          Alert.alert(
            "Chưa bật quyền thông báo",
            "Vui lòng cho phép thông báo trong cài đặt thiết bị để nhận cập nhật đơn hàng và ưu đãi."
          );
          setPushEnabled(false);
          return;
        }

        const nativeToken = await Notifications.getDevicePushTokenAsync();
        const rawToken = typeof nativeToken.data === "string" ? nativeToken.data : String(nativeToken.data ?? "");
        const platform: MobilePlatform = Platform.OS === "android" ? "android" : "ios";
        const appVersion = Constants.expoConfig?.version ?? "1.0.0";

        // Notifications.getDevicePushTokenAsync() trả token APNs gốc trên iOS và FCM trên Android.
        // Gắn đúng provider để tránh FCM HTTP v1 từ chối/xóa nhầm token APNs gốc.
        await registerPushDevice({
          token: rawToken,
          platform,
          provider: platform === "ios" ? "apns" : "fcm",
          app_version: appVersion,
          locale: "vi-VN"
        });
        await secureStorage.setItem(PUSH_TOKEN_STORAGE_KEY, rawToken);
        setPushEnabled(true);
      } catch (err) {
        Alert.alert(
          "Không thể cập nhật thông báo",
          err instanceof Error ? err.message : "Vui lòng thử lại trên thiết bị thật có FCM/APNs."
        );
      } finally {
        setPushBusy(false);
      }
    },
    [pushBusy]
  );

  const handleMarkAllRead = useCallback(async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? now })));
    } catch (err) {
      Alert.alert("Lỗi", err instanceof Error ? err.message : "Không thể đánh dấu đã đọc.");
    } finally {
      setMarkingAll(false);
    }
  }, [markingAll]);

  const handleOpenNotification = useCallback(
    async (item: NotificationRecord) => {
      if (!item.read_at) {
        void markNotificationRead(item.id).catch(() => undefined);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n))
        );
      }
      const route = buildNotificationDeepLink(item);
      if (route) {
        router.push(route as never);
      }
    },
    [router]
  );

  const handleRemoveFavoriteProduct = useCallback(async (productId: string) => {
    try {
      await removeFavoriteProduct(productId);
      setFavorites((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.product_id !== productId)
      }));
    } catch (err) {
      Alert.alert("Lỗi", err instanceof Error ? err.message : "Không thể bỏ yêu thích sản phẩm.");
    }
  }, []);

  const handleRemoveFavoriteStore = useCallback(async (storeId: string) => {
    try {
      await removeFavoriteStore(storeId);
      setFavorites((prev) => ({
        ...prev,
        stores: prev.stores.filter((s) => s.store_id !== storeId)
      }));
    } catch (err) {
      Alert.alert("Lỗi", err instanceof Error ? err.message : "Không thể bỏ yêu thích cửa hàng.");
    }
  }, []);

  const handleRevokeLocationConsent = useCallback(() => {
    Alert.alert(
      "Thu hồi quyền chia sẻ vị trí ETA",
      "MIO sẽ tắt trạng thái đồng ý chia sẻ vị trí và xóa ngay mọi tọa độ ETA gần đây khỏi máy chủ.",
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Thu hồi ngay",
          style: "destructive",
          onPress: () => {
            setRevokingLocation(true);
            void Promise.all([setLocationConsent(false), clearCustomerLocation()])
              .then(() => {
                Alert.alert("Đã thu hồi", "Quyền chia sẻ vị trí ETA đã được tắt và dữ liệu đã xóa.");
              })
              .catch((err) => {
                Alert.alert(
                  "Không thể thu hồi",
                  err instanceof Error ? err.message : "Vui lòng thử lại sau."
                );
              })
              .finally(() => setRevokingLocation(false));
          }
        }
      ]
    );
  }, []);

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadAll();
            }}
            tintColor={COLORS.brand}
          />
        }
      >
        {/* Header hồ sơ + Đăng nhập / Đăng xuất */}
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarLetter}>
              {(profile?.full_name || profile?.email || "M").slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>
              {isAuthenticated ? profile?.full_name || "Người mua MIO" : "Khách vãng lai"}
            </Text>
            <Text style={styles.profileSub}>
              {isAuthenticated
                ? profile?.email || profile?.phone || "Tài khoản MIO đã đăng nhập"
                : "Đăng nhập để đặt đơn, lưu QR, nhận thông báo & tích điểm xanh"}
            </Text>
            {isAuthenticated ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  Alert.alert("Đăng xuất", "Bạn muốn đăng xuất khỏi tài khoản MIO?", [
                    { text: "Hủy", style: "cancel" },
                    {
                      text: "Đăng xuất",
                      style: "destructive",
                      onPress: () => {
                        void logout().then(() => {
                          setProfile(null);
                          setEco(null);
                          setTrust(null);
                          setNotifications([]);
                          setFavorites({ products: [], stores: [] });
                        });
                      }
                    }
                  ]);
                }}
                style={{
                  marginTop: SPACING.sm,
                  alignSelf: "flex-start",
                  paddingHorizontal: SPACING.md,
                  paddingVertical: 6,
                  borderRadius: RADIUS.sm,
                  backgroundColor: COLORS.dangerLight
                }}
              >
                <Text style={{ color: COLORS.danger, fontWeight: "700", fontSize: 13 }}>
                  Đăng xuất
                </Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/(auth)/login")}
                style={{
                  marginTop: SPACING.sm,
                  alignSelf: "flex-start",
                  paddingHorizontal: SPACING.md,
                  paddingVertical: 8,
                  borderRadius: RADIUS.full,
                  backgroundColor: COLORS.surface
                }}
              >
                <Text style={{ color: COLORS.brandDark, fontWeight: "700", fontSize: 13 }}>
                  Đăng nhập / Đăng ký (Email, SĐT, Google, Apple)
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* 3 Cụm Menu Hộ Chiếu Xanh MIO (Độc bản MIO: Vườn cây Uy tín, Mua Tổ chức Trợ giá, Cổng MIO Partner) */}
        <View style={{ backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, overflow: "hidden", borderWidth: 1, borderColor: COLORS.border }}>
          <Pressable
            onPress={() => Alert.alert("Vườn Cây Uy Tín MIO", `Điểm uy tín hiện tại: ${trust?.points ?? 100} điểm. Nhận túi đúng giờ đã hẹn để tích giọt xanh mở khóa thêm ưu đãi.`)}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border }}
          >
            <Text style={{ fontSize: 14, fontWeight: "700", color: COLORS.text }}>🌳  Vườn Cây Uy Tín & Ví Hoàn Tiền</Text>
            <Text style={{ color: COLORS.brand, fontWeight: "800", fontSize: 12.5 }}>
              {formatVnd(trust?.wallet_balance_cents ?? 0)} ›
            </Text>
          </Pressable>
          <Pressable
            onPress={() => Alert.alert("Mua Tổ Chức & Từ Thiện Trợ Giá", "Bếp ăn xã hội và tổ chức từ thiện đặt gom từ 10 kg được áp dụng bậc giá trợ giá xã hội và miễn phí nền tảng 0đ.")}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: COLORS.text }}>🏛️  Đặt mua cho Tổ chức & Từ thiện trợ giá</Text>
            <Text style={{ color: COLORS.textSubtle, fontSize: 16 }}>›</Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab("vouchers")}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: COLORS.text }}>🎟️  Kho Ưu Đãi Xanh & Mời bạn bè</Text>
            <Text style={{ color: COLORS.textMuted, fontSize: 12.5 }}>{vouchers.length} mã ›</Text>
          </Pressable>
        </View>

        <View style={{ backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, overflow: "hidden", borderWidth: 1, borderColor: COLORS.border }}>
          <Pressable
            onPress={() => router.push("/(buyer)/map")}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: COLORS.text }}>🛣️  Cung đường về nhà & Bản đồ xanh</Text>
            <Text style={{ color: COLORS.textSubtle, fontSize: 16 }}>›</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(buyer)/cart")}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: COLORS.text }}>💳  Phương thức thanh toán (MoMo / Ví MIO)</Text>
            <Text style={{ color: COLORS.textSubtle, fontSize: 16 }}>›</Text>
          </Pressable>
        </View>

        <View style={{ backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, overflow: "hidden", borderWidth: 1, borderColor: COLORS.border }}>
          <Pressable
            onPress={() => router.push("/(partner)")}
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md }}
          >
            <Text style={{ fontSize: 14, fontWeight: "800", color: COLORS.brand }}>🏪  Chuyển sang Cổng Cửa Hàng (MIO Partner)</Text>
            <Text style={{ color: COLORS.amberDeep, fontWeight: "800", fontSize: 12.5 }}>Mở quầy ›</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={COLORS.brand} />
            <Text style={styles.mutedText}>Đang tải hồ sơ & tác động xanh...</Text>
          </View>
        ) : null}

        {/* Thẻ Eco-Impact */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tác động xanh của bạn</Text>
          <View style={styles.metricGrid}>
            <View style={styles.metricTile}>
              <Text style={styles.metricValue}>{eco?.meals_saved ?? 0}</Text>
              <Text style={styles.metricLabel}>Bữa ăn đã cứu</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricValue}>{(eco?.food_kg_saved ?? 0).toFixed(1)} kg</Text>
              <Text style={styles.metricLabel}>Thực phẩm cứu</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricValue}>{(eco?.co2_kg_saved ?? 0).toFixed(1)} kg</Text>
              <Text style={styles.metricLabel}>CO₂ giảm thải</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricValue}>{formatVnd(eco?.money_saved_cents ?? 0)}</Text>
              <Text style={styles.metricLabel}>Tiền tiết kiệm</Text>
            </View>
          </View>
        </View>

        {/* Thẻ Điểm uy tín & Ví hoàn tiền */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Điểm uy tín & Ví hoàn tiền</Text>
            <View style={styles.rankBadge}>
              <Text style={styles.rankBadgeText}>{trust?.rank ?? "Tin cậy"}</Text>
            </View>
          </View>
          <View style={styles.trustRow}>
            <View style={styles.trustCol}>
              <Text style={styles.trustLabel}>Điểm uy tín</Text>
              <Text style={styles.trustBigValue}>{trust?.points ?? 100}/100</Text>
              <Text style={styles.trustHint}>
                Vắng mặt: {trust?.no_show_count ?? 0}/{trust?.no_show_limit ?? 3} lần (
                {trust?.window_days ?? 60} ngày)
              </Text>
            </View>
            <View style={styles.trustDivider} />
            <View style={styles.trustCol}>
              <Text style={styles.trustLabel}>Ví hoàn tiền</Text>
              <Text style={styles.trustBigValue}>
                {formatVnd(trust?.wallet_balance_cents ?? 0)}
              </Text>
              <Text style={styles.trustHint}>Tự động áp dụng khi hoàn tiền đơn</Text>
            </View>
          </View>
          {trust?.red_banned && trust.red_ban_until ? (
            <View style={styles.warnBox}>
              <Text style={styles.warnText}>
                Tài khoản đang tạm khóa mua nhãn đỏ đến{" "}
                {new Date(trust.red_ban_until).toLocaleDateString("vi-VN")}.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Tabs: Thông báo / Yêu thích / Voucher */}
        <View style={styles.tabBar}>
          {(
            [
              { key: "notifications", label: `Thông báo${unreadCount > 0 ? ` (${unreadCount})` : ""}` },
              { key: "favorites", label: "Yêu thích" },
              { key: "vouchers", label: "Voucher" }
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setActiveTab(t.key)}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Nội dung theo Tab */}
        <View style={styles.card}>
          {activeTab === "notifications" ? (
            <View style={styles.sectionGap}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>Thông báo gần đây</Text>
                {unreadCount > 0 ? (
                  <Pressable onPress={() => void handleMarkAllRead()} disabled={markingAll}>
                    <Text style={styles.linkText}>
                      {markingAll ? "Đang xử lý..." : "Đọc tất cả"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {notifications.length === 0 ? (
                <Text style={styles.mutedText}>Bạn chưa có thông báo nào.</Text>
              ) : (
                notifications.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => void handleOpenNotification(item)}
                    style={[styles.notifItem, !item.read_at && styles.notifItemUnread]}
                  >
                    <View style={styles.notifHeader}>
                      <Text style={styles.notifTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {!item.read_at ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.notifBody}>{item.body}</Text>
                  </Pressable>
                ))
              )}
            </View>
          ) : null}

          {activeTab === "favorites" ? (
            <View style={styles.sectionGap}>
              <Text style={styles.cardTitle}>Sản phẩm yêu thích ({favorites.products.length})</Text>
              {favorites.products.length === 0 ? (
                <Text style={styles.mutedText}>Chưa có sản phẩm yêu thích nào.</Text>
              ) : (
                favorites.products.map((entry) => {
                  const product = entry.products ?? entry.product;
                  return (
                    <View key={entry.product_id} style={styles.favRow}>
                      <Pressable
                        style={styles.flex}
                        onPress={() => router.push(`/product/${entry.product_id}` as never)}
                      >
                        <Text style={styles.favTitle}>{product?.name ?? "Sản phẩm đã lưu"}</Text>
                        {product ? (
                          <Text style={styles.favSub}>
                            {formatVnd(product.sale_price_cents)}
                          </Text>
                        ) : null}
                      </Pressable>
                      <Pressable onPress={() => void handleRemoveFavoriteProduct(entry.product_id)}>
                        <Text style={styles.dangerLink}>Bỏ lưu</Text>
                      </Pressable>
                    </View>
                  );
                })
              )}

              <Text style={[styles.cardTitle, { marginTop: SPACING.md }]}>
                Cửa hàng yêu thích ({favorites.stores.length})
              </Text>
              {favorites.stores.length === 0 ? (
                <Text style={styles.mutedText}>Chưa có cửa hàng yêu thích nào.</Text>
              ) : (
                favorites.stores.map((entry) => {
                  const store = entry.stores ?? entry.store;
                  return (
                    <View key={entry.store_id} style={styles.favRow}>
                      <View style={styles.flex}>
                        <Text style={styles.favTitle}>{store?.name ?? "Cửa hàng đã lưu"}</Text>
                        {store?.address ? (
                          <Text style={styles.favSub} numberOfLines={1}>
                            {store.address}
                          </Text>
                        ) : null}
                      </View>
                      <Pressable onPress={() => void handleRemoveFavoriteStore(entry.store_id)}>
                        <Text style={styles.dangerLink}>Bỏ lưu</Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}

          {activeTab === "vouchers" ? (
            <View style={styles.sectionGap}>
              <Text style={styles.cardTitle}>Mã ưu đãi khả dụng ({vouchers.length})</Text>
              {vouchers.length === 0 ? (
                <Text style={styles.mutedText}>Hiện chưa có mã voucher nào đang mở.</Text>
              ) : (
                vouchers.map((v) => (
                  <View key={v.id} style={styles.voucherCard}>
                    <View style={styles.voucherCodePill}>
                      <Text style={styles.voucherCodeText}>{v.code}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.favTitle}>
                        {v.title ||
                          (v.discount_type === "percent"
                            ? `Giảm ${v.discount_value}%`
                            : `Giảm ${formatVnd(v.discount_value)}`)}
                      </Text>
                      {v.min_order_cents ? (
                        <Text style={styles.favSub}>
                          Đơn tối thiểu {formatVnd(v.min_order_cents)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}
        </View>

        {/* Cài đặt thông báo đẩy & Quyền riêng tư */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Thông báo & Quyền riêng tư</Text>
          <View style={styles.settingRow}>
            <View style={styles.flex}>
              <Text style={styles.settingTitle}>Nhận thông báo đẩy (Push)</Text>
              <Text style={styles.settingSub}>
                Cập nhật trạng thái đơn hàng, tin nhắn cửa hàng và mã giảm giá
              </Text>
            </View>
            {pushBusy ? (
              <ActivityIndicator size="small" color={COLORS.brand} />
            ) : (
              <Switch
                value={pushEnabled}
                onValueChange={(next) => void handleTogglePush(next)}
                trackColor={{ false: COLORS.border, true: COLORS.brandLight }}
                thumbColor={pushEnabled ? COLORS.brand : COLORS.textSubtle}
              />
            )}
          </View>

          <Pressable
            style={styles.secondaryBtn}
            onPress={handleRevokeLocationConsent}
            disabled={revokingLocation}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryBtnText}>
              {revokingLocation
                ? "Đang thu hồi quyền vị trí..."
                : "Thu hồi quyền chia sẻ vị trí ETA"}
            </Text>
          </Pressable>

          {isAuthenticated ? (
            <Pressable
              style={styles.dangerBtn}
              onPress={() => router.push("/account/delete" as never)}
              accessibilityRole="button"
            >
              <Text style={styles.dangerBtnText}>Xóa tài khoản</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Chuyển vai trò (sẵn sàng cho APP-5 Volunteer & APP-6 Partner) */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Chuyển vai trò trên MIO</Text>
          <Text style={styles.mutedText}>
            Chuyển nhanh sang không gian Tình nguyện viên hoặc Đối tác cửa hàng ngay trong ứng dụng.
          </Text>
          <View style={styles.roleRow}>
            <Pressable
              style={[styles.roleBtn, styles.roleBtnActive]}
              onPress={() => router.push("/(volunteer)")}
              accessibilityRole="button"
            >
              <Text style={styles.roleBtnTitle}>Chế độ Tình nguyện viên</Text>
              <Text style={styles.roleBtnTag}>Mở ngay →</Text>
            </Pressable>
            <Pressable
              style={[styles.roleBtn, styles.roleBtnActive]}
              onPress={() => router.push("/(partner)")}
              accessibilityRole="button"
            >
              <Text style={styles.roleBtnTitle}>Chế độ Cửa hàng (MIO Partner)</Text>
              <Text style={styles.roleBtnTag}>Mở ngay →</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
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
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.brand,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    gap: SPACING.md
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center"
  },
  avatarLetter: {
    color: COLORS.surface,
    fontSize: 22,
    fontWeight: "800"
  },
  profileInfo: {
    flex: 1,
    gap: 2
  },
  profileName: {
    color: COLORS.surface,
    fontSize: 18,
    fontWeight: "800"
  },
  profileSub: {
    color: COLORS.brandLight,
    fontSize: 13
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm
  },
  metricTile: {
    width: "48%",
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    gap: 2
  },
  metricValue: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  metricLabel: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  rankBadge: {
    backgroundColor: COLORS.labelGreenBg,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  rankBadgeText: {
    color: COLORS.labelGreenText,
    fontSize: 12,
    fontWeight: "700"
  },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md
  },
  trustCol: {
    flex: 1,
    gap: 2
  },
  trustDivider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: COLORS.border
  },
  trustLabel: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  trustBigValue: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text
  },
  trustHint: {
    fontSize: 11,
    color: COLORS.textSubtle
  },
  warnBox: {
    backgroundColor: COLORS.warningLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm
  },
  warnText: {
    fontSize: 12,
    color: COLORS.warning
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4
  },
  tabBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  tabBtnActive: {
    backgroundColor: COLORS.brand
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  tabTextActive: {
    color: COLORS.surface
  },
  sectionGap: {
    gap: SPACING.sm
  },
  linkText: {
    color: COLORS.brand,
    fontWeight: "700",
    fontSize: 13
  },
  mutedText: {
    color: COLORS.textMuted,
    fontSize: 13
  },
  notifItem: {
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4
  },
  notifItemUnread: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  notifHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
    flex: 1
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.brand
  },
  notifBody: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18
  },
  favRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.md
  },
  favTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  favSub: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  dangerLink: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "600"
  },
  voucherCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  voucherCodePill: {
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm
  },
  voucherCodeText: {
    color: COLORS.labelYellowText,
    fontWeight: "800",
    fontSize: 12
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  settingSub: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontWeight: "600",
    fontSize: 14
  },
  dangerBtn: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  dangerBtnText: {
    color: COLORS.danger,
    fontWeight: "700",
    fontSize: 14
  },
  roleRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  roleBtn: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 4
  },
  roleBtnActive: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  roleBtnTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  roleBtnTag: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.brand
  }
});
