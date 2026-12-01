import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useCart } from "../../src/context/CartContext";
import { MobileApiError } from "../../src/services/apiClient";
import { checkoutWithMomo } from "../../src/services/cartOrderClient";
import { saveOrderQrOffline } from "../../src/services/offlineQrCache";
import { COLORS, FRESHNESS_META, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import type { CartItemRow } from "../../src/types/api";

const ESTIMATED_PLATFORM_FEE_CENTS = 2000;

interface PaymentMethodOption {
  id: "momo";
  label: string;
  subtitle: string;
  badge: string;
}

// Chỉ hiển thị duy nhất phương thức thanh toán đã triển khai thật (MoMo).
const IMPLEMENTED_PAYMENT_METHODS: readonly PaymentMethodOption[] = [
  {
    id: "momo",
    label: "Ví MoMo",
    subtitle: "Thanh toán nhanh qua ứng dụng MoMo · Hoàn tiền tự động nếu hủy đúng hạn",
    badge: "Đang hỗ trợ"
  }
] as const;

export default function BuyerCartScreen(): React.JSX.Element {
  const router = useRouter();
  const { items, itemCount, subtotalCents, loading, mutating, error, refreshCart, updateItem, removeItem, clear } =
    useCart();

  const [voucherCode, setVoucherCode] = useState<string>("");
  const [customerNote, setCustomerNote] = useState<string>("");
  const [selectedMethod] = useState<"momo">("momo");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [retryableNotice, setRetryableNotice] = useState<boolean>(false);

  const estimatedTotalCents = useMemo(
    () => (items.length > 0 ? subtotalCents + ESTIMATED_PLATFORM_FEE_CENTS : 0),
    [items.length, subtotalCents]
  );

  const handleStepQuantity = async (row: CartItemRow, delta: number): Promise<void> => {
    const targetId = row.product_id || row.id;
    const nextQty = row.quantity + delta;
    const maxQty = row.product?.quantity_available ?? 99;
    if (nextQty > maxQty) {
      Alert.alert("Vượt số lượng tồn kho", `Sản phẩm này hiện chỉ còn ${maxQty} suất.`);
      return;
    }
    try {
      if (nextQty <= 0) {
        await removeItem(targetId);
      } else {
        await updateItem(targetId, nextQty);
      }
    } catch (err) {
      Alert.alert(
        "Không thể cập nhật",
        err instanceof Error ? err.message : "Vui lòng thử lại sau."
      );
    }
  };

  const handleConfirmClear = (): void => {
    if (items.length === 0) return;
    Alert.alert("Xóa toàn bộ giỏ hàng?", "Các món đã chọn sẽ bị gỡ khỏi giỏ hàng của bạn.", [
      { text: "Giữ lại", style: "cancel" },
      {
        text: "Xóa hết",
        style: "destructive",
        onPress: () => {
          void clear().catch((err) => {
            Alert.alert("Lỗi", err instanceof Error ? err.message : "Không thể xóa giỏ hàng.");
          });
        }
      }
    ]);
  };

  const openMomoPayment = async (deeplink?: string | null, payUrl?: string | null): Promise<void> => {
    if (deeplink) {
      try {
        const canOpen = await Linking.canOpenURL(deeplink);
        if (canOpen) {
          await Linking.openURL(deeplink);
          return;
        }
      } catch {
        // Chuyển sang pay_url dự phòng
      }
    }
    if (payUrl) {
      try {
        await Linking.openURL(payUrl);
      } catch {
        // Người dùng vẫn có thể thanh toán lại ngay trên màn hình chi tiết đơn
      }
    }
  };

  const handleCheckoutMomo = async (): Promise<void> => {
    if (items.length === 0 || submitting) return;

    setSubmitting(true);
    setCheckoutError(null);
    setRetryableNotice(false);

    try {
      const payloadItems = items.map((row) => ({
        product_id: row.product_id,
        quantity: row.quantity
      }));

      const result = await checkoutWithMomo({
        items: payloadItems,
        payment_method: selectedMethod,
        voucher_code: voucherCode.trim() ? voucherCode.trim().toUpperCase() : undefined,
        customer_note: customerNote.trim() ? customerNote.trim() : undefined
      });

      if (result.order.status !== "awaiting_payment") {
        await saveOrderQrOffline(result.order);
      }

      void refreshCart();

      await openMomoPayment(result.payment.deeplink, result.payment.pay_url);

      router.push({
        pathname: "/order/[id]",
        params: {
          id: result.order.id,
          fromCheckout: "1"
        }
      });
    } catch (err) {
      const isRetryable =
        err instanceof MobileApiError &&
        (err.status === 0 || err.status === 408 || err.status === 429 || err.status >= 500);
      setRetryableNotice(isRetryable);
      setCheckoutError(
        err instanceof Error
          ? err.message
          : "Không thể khởi tạo thanh toán MoMo. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Giỏ hàng</Text>
          <Text style={styles.headerSubtitle}>
            {itemCount > 0 ? `${itemCount} suất thực phẩm đang chờ cứu` : "Chưa có sản phẩm nào"}
          </Text>
        </View>
        {items.length > 0 ? (
          <Pressable
            onPress={handleConfirmClear}
            disabled={mutating || submitting}
            style={styles.clearBtn}
          >
            <Text style={styles.clearBtnText}>Xóa hết</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              void refreshCart();
            }}
            tintColor={COLORS.brand}
          />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {items.length === 0 && !loading ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Giỏ hàng của bạn đang trống</Text>
            <Text style={styles.emptySubtitle}>
              Khám phá các suất thực phẩm tươi ngon giảm giá gần bạn để cùng MIO giảm lãng phí thực
              phẩm.
            </Text>
            <Pressable
              style={styles.browseBtn}
              onPress={() => {
                router.push("/(buyer)" as never);
              }}
            >
              <Text style={styles.browseBtnText}>Khám phá ưu đãi gần bạn</Text>
            </Pressable>
          </View>
        ) : null}

        {items.map((row) => {
          const product = row.product;
          const labelMeta = product ? FRESHNESS_META[product.label] : FRESHNESS_META.green;
          const unitSale = product?.sale_price_cents ?? 0;
          const unitOriginal = product?.original_price_cents ?? unitSale;
          const lineTotal = unitSale * row.quantity;

          return (
            <View key={row.id || row.product_id} style={styles.itemCard}>
              <View style={styles.itemHeaderRow}>
                <View style={[styles.labelBadge, { backgroundColor: labelMeta.bg }]}>
                  <Text style={[styles.labelBadgeText, { color: labelMeta.text }]}>
                    {labelMeta.label}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    void handleStepQuantity(row, -row.quantity);
                  }}
                  disabled={mutating || submitting}
                >
                  <Text style={styles.removeLink}>Xóa</Text>
                </Pressable>
              </View>

              <Text style={styles.itemName} numberOfLines={2}>
                {product?.name ?? "Sản phẩm cứu thực phẩm"}
              </Text>

              {product?.store?.name ? (
                <Text style={styles.storeNameText} numberOfLines={1}>
                  {product.store.name}
                </Text>
              ) : null}

              <View style={styles.priceAndStepperRow}>
                <View>
                  <Text style={styles.salePrice}>{formatVnd(lineTotal)}</Text>
                  <View style={styles.unitPriceRow}>
                    <Text style={styles.unitSaleText}>{formatVnd(unitSale)} / suất</Text>
                    {unitOriginal > unitSale ? (
                      <Text style={styles.originalPrice}>{formatVnd(unitOriginal)}</Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.stepper}>
                  <Pressable
                    style={styles.stepperBtn}
                    onPress={() => {
                      void handleStepQuantity(row, -1);
                    }}
                    disabled={mutating || submitting}
                  >
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepperValue}>{row.quantity}</Text>
                  <Pressable
                    style={styles.stepperBtn}
                    onPress={() => {
                      void handleStepQuantity(row, 1);
                    }}
                    disabled={mutating || submitting}
                  >
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}

        {items.length > 0 ? (
          <>
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Mã giảm giá (Voucher)</Text>
              <View style={styles.voucherRow}>
                <TextInput
                  style={styles.input}
                  value={voucherCode}
                  onChangeText={setVoucherCode}
                  placeholder="Nhập mã ưu đãi (ví dụ: SAVE20)"
                  placeholderTextColor={COLORS.textSubtle}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!submitting}
                />
                {voucherCode.length > 0 ? (
                  <Pressable
                    style={styles.voucherClearBtn}
                    onPress={() => setVoucherCode("")}
                    disabled={submitting}
                  >
                    <Text style={styles.voucherClearText}>Xóa</Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={[styles.sectionTitle, styles.noteLabel]}>Ghi chú cho cửa hàng</Text>
              <TextInput
                style={[styles.input, styles.noteInput]}
                value={customerNote}
                onChangeText={setCustomerNote}
                placeholder="Ví dụ: Không lấy túi nilon, đến lấy trong 20 phút..."
                placeholderTextColor={COLORS.textSubtle}
                multiline
                maxLength={500}
                editable={!submitting}
              />
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Phương thức thanh toán</Text>
              {IMPLEMENTED_PAYMENT_METHODS.map((method) => {
                const active = selectedMethod === method.id;
                return (
                  <View
                    key={method.id}
                    style={[styles.paymentCard, active && styles.paymentCardActive]}
                  >
                    <View style={styles.radioOuter}>
                      {active ? <View style={styles.radioInner} /> : null}
                    </View>
                    <View style={styles.paymentInfo}>
                      <View style={styles.paymentTitleRow}>
                        <Text style={styles.paymentLabel}>{method.label}</Text>
                        <View style={styles.paymentBadge}>
                          <Text style={styles.paymentBadgeText}>{method.badge}</Text>
                        </View>
                      </View>
                      <Text style={styles.paymentSubtitle}>{method.subtitle}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Tóm tắt đơn hàng</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tạm tính ({itemCount} suất)</Text>
                <Text style={styles.summaryValue}>{formatVnd(subtotalCents)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Phí nền tảng dự kiến</Text>
                <Text style={styles.summaryValue}>{formatVnd(ESTIMATED_PLATFORM_FEE_CENTS)}</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryRow}>
                <Text style={styles.summaryTotalLabel}>Tổng thanh toán dự kiến</Text>
                <Text style={styles.summaryTotalValue}>{formatVnd(estimatedTotalCents)}</Text>
              </View>
              <Text style={styles.summaryHint}>
                Ưu đãi từ voucher (nếu hợp lệ) sẽ được hệ thống áp dụng chính xác khi khởi tạo giao
                dịch MoMo.
              </Text>
            </View>

            {checkoutError ? (
              <View style={styles.checkoutErrorBox}>
                <Text style={styles.checkoutErrorTitle}>Không thể hoàn tất yêu cầu</Text>
                <Text style={styles.checkoutErrorText}>{checkoutError}</Text>
                {retryableNotice ? (
                  <Text style={styles.idempotencySafeHint}>
                    Kết nối gián đoạn — bạn có thể bấm thử lại an toàn, hệ thống giữ nguyên mã định
                    danh giao dịch để không tạo đơn trùng.
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {items.length > 0 ? (
        <View style={styles.footer}>
          <View style={styles.footerTotalCol}>
            <Text style={styles.footerTotalLabel}>Tổng cộng</Text>
            <Text style={styles.footerTotalValue}>{formatVnd(estimatedTotalCents)}</Text>
          </View>
          <Pressable
            style={[styles.momoBtn, (submitting || mutating) && styles.momoBtnDisabled]}
            onPress={() => {
              void handleCheckoutMomo();
            }}
            disabled={submitting || mutating}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.momoBtnText}>Thanh toán qua MoMo</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  clearBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.dangerLight
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.danger
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md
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
    fontSize: 13,
    fontWeight: "500"
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.lg
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: SPACING.xs
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: SPACING.lg
  },
  browseBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md
  },
  browseBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700"
  },
  itemCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs
  },
  itemHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  labelBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  labelBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  removeLink: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.danger
  },
  itemName: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 2
  },
  storeNameText: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  priceAndStepperRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: SPACING.sm
  },
  salePrice: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.brand
  },
  unitPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginTop: 2
  },
  unitSaleText: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  originalPrice: {
    fontSize: 12,
    color: COLORS.textSubtle,
    textDecorationLine: "line-through"
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bg
  },
  stepperBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center"
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text
  },
  stepperValue: {
    minWidth: 28,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: SPACING.sm
  },
  noteLabel: {
    marginTop: SPACING.md
  },
  voucherRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg
  },
  noteInput: {
    minHeight: 68,
    textAlignVertical: "top"
  },
  voucherClearBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  voucherClearText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  paymentCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg
  },
  paymentCardActive: {
    borderColor: "#A50064",
    backgroundColor: "#FDF2F8"
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#A50064",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#A50064"
  },
  paymentInfo: {
    flex: 1
  },
  paymentTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  paymentLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  paymentBadge: {
    backgroundColor: "#FCE7F3",
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.full
  },
  paymentBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#9D174D"
  },
  paymentSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
    lineHeight: 18
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm
  },
  summaryLabel: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  summaryDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: SPACING.sm
  },
  summaryTotalLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  summaryTotalValue: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.brand
  },
  summaryHint: {
    fontSize: 12,
    color: COLORS.textSubtle,
    marginTop: SPACING.xs,
    lineHeight: 17
  },
  checkoutErrorBox: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: "#FECACA",
    gap: 4
  },
  checkoutErrorTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.danger
  },
  checkoutErrorText: {
    fontSize: 13,
    color: COLORS.danger,
    lineHeight: 18
  },
  idempotencySafeHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
    lineHeight: 17
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.md
  },
  footerTotalCol: {
    flexShrink: 1
  },
  footerTotalLabel: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  footerTotalValue: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text
  },
  momoBtn: {
    backgroundColor: "#A50064",
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    minWidth: 190,
    alignItems: "center",
    justifyContent: "center"
  },
  momoBtnDisabled: {
    opacity: 0.6
  },
  momoBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700"
  }
});
