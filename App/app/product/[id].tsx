import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ProductItem } from "../../src/types/api";
import { COLORS, FRESHNESS_META, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import {
  computeDiscountPercent,
  getOrderPolicy,
  getProduct,
  type OrderPolicyData
} from "../../src/services/catalogClient";
import { MobileApiError } from "../../src/services/apiClient";
import { useCart } from "../../src/context/CartContext";
import { formatDistanceKm } from "../../src/services/mapProvider";
import { FreshnessBadge } from "../../src/components/FreshnessBadge";

function formatExpiryDisplay(iso?: string | null): string {
  if (!iso) return "Theo khung giờ cửa hàng";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();

  const diffMinutes = Math.round((date.getTime() - Date.now()) / 60000);
  if (diffMinutes <= 0) {
    return `${hh}:${mm} · ${dd}/${mo}/${yyyy} (Sắp hết hạn)`;
  }
  if (diffMinutes < 60) {
    return `${hh}:${mm} · ${dd}/${mo}/${yyyy} (Còn ~${diffMinutes} phút)`;
  }
  const hours = Math.floor(diffMinutes / 60);
  return `${hh}:${mm} · ${dd}/${mo}/${yyyy} (Còn ~${hours} giờ)`;
}

export default function ProductDetailScreen(): React.ReactElement {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const productId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [product, setProduct] = useState<ProductItem | null>(null);
  const [policy, setPolicy] = useState<OrderPolicyData | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!productId) {
      setErrorMessage("Thiếu mã sản phẩm.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    try {
      const [item, policyResult] = await Promise.all([
        getProduct(productId),
        getOrderPolicy().catch(() => null)
      ]);
      setProduct(item);
      setPolicy(policyResult);
      setQuantity(1);
    } catch (err) {
      setErrorMessage(
        err instanceof MobileApiError
          ? err.message
          : "Không thể tải thông tin sản phẩm."
      );
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const maxQuantity = Math.max(1, Math.min(99, product?.quantity_available ?? 1));

  const { addItem } = useCart();

  const handleAddToCart = async (): Promise<void> => {
    if (!product || product.quantity_available <= 0) return;
    setAdding(true);
    try {
      await addItem(product.id, quantity);
      Alert.alert(
        "Đã thêm vào giỏ hàng",
        `Đã thêm ${quantity} × "${product.name}" vào giỏ hàng của bạn.`,
        [
          { text: "Tiếp tục mua" },
          { text: "Xem giỏ hàng", onPress: () => router.push("/(buyer)/cart") }
        ]
      );
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        Alert.alert(
          "Cần đăng nhập",
          "Vui lòng đăng nhập tài khoản khách hàng MIO để thêm sản phẩm vào giỏ hàng.",
          [
            { text: "Để sau", style: "cancel" },
            { text: "Đăng nhập ngay", onPress: () => router.push("/(auth)/login") }
          ]
        );
      } else {
        const message =
          err instanceof MobileApiError
            ? err.message
            : "Không thể thêm vào giỏ hàng lúc này. Vui lòng thử lại.";
        Alert.alert("Không thể thêm vào giỏ", message);
      }
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.brand} />
          <Text style={styles.mutedText}>Đang tải chi tiết ưu đãi...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMessage || !product) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.errorTitle}>{errorMessage ?? "Không tìm thấy sản phẩm."}</Text>
          <View style={styles.errorActions}>
            <Pressable onPress={() => router.back()} style={styles.backOutlineBtn}>
              <Text style={styles.backOutlineText}>Quay lại</Text>
            </Pressable>
            <Pressable onPress={() => void loadData()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Thử lại</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const discountPercent =
    typeof product.discount_percent === "number" && Number.isFinite(product.discount_percent)
      ? product.discount_percent
      : computeDiscountPercent(product.original_price_cents, product.sale_price_cents);
  const savings = Math.max(0, product.original_price_cents - product.sale_price_cents);
  const labelPolicy = policy?.labels?.[product.label];
  const distanceLabel = formatDistanceKm(product.distance_km ?? product.store?.distance_km);
  const freshnessInfo = FRESHNESS_META[product.label] ?? FRESHNESS_META.green;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Quay lại</Text>
        </Pressable>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          Chi tiết ưu đãi
        </Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.heroWrap}>
          {product.image_url ? (
            <Image source={{ uri: product.image_url }} style={styles.heroImage} resizeMode="cover" />
          ) : (
            <View style={styles.heroPlaceholder}>
              <Text style={styles.heroPlaceholderText}>MIO · FoodSave</Text>
            </View>
          )}
          {discountPercent > 0 ? (
            <View style={styles.heroDiscount}>
              <Text style={styles.heroDiscountText}>Tiết kiệm -{discountPercent}%</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.sectionCard}>
          <FreshnessBadge label={product.label} showDescription />
          <Text style={styles.productTitle}>{product.name}</Text>
          {product.category ? (
            <Text style={styles.categoryText}>Danh mục: {product.category}</Text>
          ) : null}

          <View style={styles.priceBox}>
            <View style={styles.priceRow}>
              <Text style={styles.salePrice}>{formatVnd(product.sale_price_cents)}</Text>
              {product.original_price_cents > product.sale_price_cents ? (
                <Text style={styles.originalPrice}>
                  {formatVnd(product.original_price_cents)}
                </Text>
              ) : null}
            </View>
            {savings > 0 ? (
              <Text style={styles.savingsText}>Tiết kiệm {formatVnd(savings)} mỗi phần</Text>
            ) : null}
          </View>

          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Hạn sử dụng</Text>
              <Text style={styles.metaValue}>{formatExpiryDisplay(product.expires_at)}</Text>
            </View>
            {product.pickup_window ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Khung giờ nhận</Text>
                <Text style={styles.metaValue}>{product.pickup_window}</Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Số lượng còn lại</Text>
              <Text
                style={[
                  styles.metaValue,
                  product.quantity_available <= 3 && { color: COLORS.danger }
                ]}
              >
                {product.quantity_available} phần
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          onPress={() =>
            router.push({ pathname: "/store/[id]", params: { id: product.store_id } })
          }
          style={styles.storeCard}
        >
          <View style={styles.storeCardBody}>
            <Text style={styles.storeLabel}>Cửa hàng bán ưu đãi</Text>
            <Text style={styles.storeName}>
              {product.store?.name ?? "Xem trang cửa hàng"}
            </Text>
            {product.store?.address ? (
              <Text style={styles.storeAddress} numberOfLines={2}>
                {product.store.address}
              </Text>
            ) : null}
            <View style={styles.storeMetaRow}>
              {typeof product.store?.rating === "number" ? (
                <Text style={styles.storeRating}>★ {product.store.rating.toFixed(1)}</Text>
              ) : null}
              {distanceLabel ? <Text style={styles.storeDistance}>{distanceLabel}</Text> : null}
            </View>
          </View>
          <Text style={styles.storeChevron}>Xem →</Text>
        </Pressable>

        {product.description ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Mô tả sản phẩm</Text>
            <Text style={styles.descriptionText}>{product.description}</Text>
          </View>
        ) : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Quy định {freshnessInfo.label}</Text>
          <Text style={styles.descriptionText}>{freshnessInfo.description}.</Text>
          {labelPolicy ? (
            <View style={styles.policyList}>
              <Text style={styles.policyItem}>
                • Thanh toán trong vòng {labelPolicy.pay_minutes} phút sau khi đặt.
              </Text>
              <Text style={styles.policyItem}>
                • Nhận hàng trong vòng {labelPolicy.pickup_minutes} phút tại cửa hàng.
              </Text>
              <Text style={styles.policyItem}>
                • Hủy miễn phí trước hạn nhận {labelPolicy.cancel_free_before_pickup_minutes} phút.
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footerBar}>
        <View style={styles.stepper}>
          <Pressable
            onPress={() => setQuantity((q) => Math.max(1, q - 1))}
            style={styles.stepBtn}
            disabled={quantity <= 1}
          >
            <Text style={styles.stepBtnText}>−</Text>
          </Pressable>
          <Text style={styles.stepQty}>{quantity}</Text>
          <Pressable
            onPress={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
            style={styles.stepBtn}
            disabled={quantity >= maxQuantity}
          >
            <Text style={styles.stepBtnText}>+</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => void handleAddToCart()}
          disabled={adding || product.quantity_available <= 0}
          style={[
            styles.addCartBtn,
            (adding || product.quantity_available <= 0) && styles.addCartBtnDisabled
          ]}
        >
          {adding ? (
            <ActivityIndicator size="small" color={COLORS.surface} />
          ) : (
            <Text style={styles.addCartBtnText}>
              {product.quantity_available <= 0
                ? "Hết hàng"
                : `Thêm vào giỏ · ${formatVnd(product.sale_price_cents * quantity)}`}
            </Text>
          )}
        </Pressable>
      </View>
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
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  topBarSpacer: {
    width: 68
  },
  scrollContent: {
    paddingBottom: SPACING.xxl,
    gap: SPACING.md
  },
  heroWrap: {
    width: "100%",
    height: 240,
    backgroundColor: COLORS.brandLight,
    position: "relative"
  },
  heroImage: {
    width: "100%",
    height: "100%"
  },
  heroPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  heroPlaceholderText: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  heroDiscount: {
    position: "absolute",
    right: SPACING.lg,
    bottom: SPACING.md,
    backgroundColor: COLORS.danger,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full
  },
  heroDiscountText: {
    color: COLORS.surface,
    fontWeight: "800",
    fontSize: 13
  },
  sectionCard: {
    marginHorizontal: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm
  },
  productTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text,
    lineHeight: 26
  },
  categoryText: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  priceBox: {
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 2
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: SPACING.sm
  },
  salePrice: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.brand
  },
  originalPrice: {
    fontSize: 15,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  savingsText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.brandDark
  },
  metaList: {
    gap: SPACING.sm,
    marginTop: SPACING.xs
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md
  },
  metaLabel: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  metaValue: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    flexShrink: 1,
    textAlign: "right"
  },
  storeCard: {
    marginHorizontal: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md
  },
  storeCardBody: {
    flex: 1,
    gap: 3
  },
  storeLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.brand,
    textTransform: "uppercase"
  },
  storeName: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text
  },
  storeAddress: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  storeMetaRow: {
    flexDirection: "row",
    gap: SPACING.md,
    marginTop: 2
  },
  storeRating: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.warning
  },
  storeDistance: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  storeChevron: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brand
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  descriptionText: {
    fontSize: 14,
    color: COLORS.textMuted,
    lineHeight: 20
  },
  policyList: {
    gap: 4,
    marginTop: 4
  },
  policyItem: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 19
  },
  footerBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg
  },
  stepBtn: {
    width: 36,
    height: 44,
    alignItems: "center",
    justifyContent: "center"
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text
  },
  stepQty: {
    minWidth: 28,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  addCartBtn: {
    flex: 1,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md
  },
  addCartBtnDisabled: {
    backgroundColor: COLORS.textSubtle
  },
  addCartBtnText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "800"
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
    color: COLORS.textMuted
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
