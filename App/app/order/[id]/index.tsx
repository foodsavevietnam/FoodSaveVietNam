import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Brightness from "expo-brightness";
import QRCode from "react-native-qrcode-svg";
import { MobileApiError } from "../../../src/services/apiClient";
import {
  type CancelPreviewResult,
  cancelOrder,
  getOrder,
  parseMomoReturnUrl,
  pollMomoPaymentStatus,
  previewCancelOrder,
  refreshMomoPayment,
  submitOrderReview
} from "../../../src/services/cartOrderClient";
import {
  type OfflineOrderQrEntry,
  createBrightnessBooster,
  derivePickupCode,
  getOfflineOrderQr,
  saveOrderQrOffline
} from "../../../src/services/offlineQrCache";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../../src/theme/tokens";
import type { OrderRecord, OrderStatus } from "../../../src/types/api";

const STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: "Chờ thanh toán MoMo",
  pending: "Đã thanh toán · Chờ xác nhận",
  confirmed: "Cửa hàng đang chuẩn bị",
  ready: "Sẵn sàng nhận hàng",
  completed: "Đã hoàn tất",
  cancelled: "Đã hủy",
  no_show: "Quá hạn nhận hàng"
};

const CANCELLABLE_STATUSES = new Set<OrderStatus>([
  "awaiting_payment",
  "pending",
  "confirmed",
  "ready"
]);

const QR_ACTIVE_STATUSES = new Set<OrderStatus>(["pending", "confirmed", "ready"]);

function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof MobileApiError) {
    return err.status === 0 || err.status === 408 || err.code === "NETWORK_ERROR" || err.code === "TIMEOUT";
  }
  return true;
}

export default function BuyerOrderDetailScreen(): React.JSX.Element {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; fromCheckout?: string; paymentReturn?: string }>();
  const orderId = typeof params.id === "string" ? params.id : "";

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [offlineEntry, setOfflineEntry] = useState<OfflineOrderQrEntry | null>(null);
  const [isOfflineFallback, setIsOfflineFallback] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Payment polling / refresh
  const [pollingPayment, setPollingPayment] = useState<boolean>(false);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);

  // QR full-screen modal & brightness boost
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [brightnessBoosted, setBrightnessBoosted] = useState<boolean>(false);
  const brightnessBoosterRef = useRef(
    createBrightnessBooster({
      getBrightnessAsync: () => Brightness.getBrightnessAsync(),
      setBrightnessAsync: (val: number) => Brightness.setBrightnessAsync(val)
    })
  );

  // Cancel-preview modal
  const [cancelLoading, setCancelLoading] = useState<boolean>(false);
  const [cancelPreview, setCancelPreview] = useState<CancelPreviewResult | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [cancelling, setCancelling] = useState<boolean>(false);

  // Completed order review form
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [reviewSubmitting, setReviewSubmitting] = useState<boolean>(false);
  const [reviewSubmitted, setReviewSubmitted] = useState<boolean>(false);

  const loadOrder = useCallback(
    async (isRefresh = false): Promise<OrderRecord | null> => {
      if (!orderId) return null;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const live = await getOrder(orderId);
        setOrder(live);
        setIsOfflineFallback(false);
        const saved = await saveOrderQrOffline(live);
        setOfflineEntry(saved);
        return live;
      } catch (err) {
        if (isNetworkFailure(err)) {
          const cached = await getOfflineOrderQr(orderId);
          if (cached) {
            setOfflineEntry(cached);
            setIsOfflineFallback(true);
            return null;
          }
        }
        setError(err instanceof Error ? err.message : "Không thể tải thông tin đơn hàng.");
        return null;
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderId]
  );

  const handlePollMomo = useCallback(async (): Promise<void> => {
    if (!orderId) return;
    setPollingPayment(true);
    setPaymentMessage(null);
    try {
      const result = await pollMomoPaymentStatus(orderId);
      setOrder(result.order);
      setIsOfflineFallback(false);
      const saved = await saveOrderQrOffline(result.order);
      setOfflineEntry(saved);

      if (result.order.payment_status === "paid" || result.order.status !== "awaiting_payment") {
        setPaymentMessage("Thanh toán MoMo đã được xác nhận thành công!");
      } else {
        setPaymentMessage("Giao dịch đang chờ xác nhận từ MoMo. Bạn có thể kiểm tra lại sau vài giây.");
      }
    } catch (err) {
      setPaymentMessage(
        err instanceof Error ? err.message : "Chưa thể kiểm tra trạng thái thanh toán MoMo."
      );
    } finally {
      setPollingPayment(false);
    }
  }, [orderId]);

  const handleRefreshMomoLink = async (): Promise<void> => {
    if (!orderId) return;
    setPollingPayment(true);
    setPaymentMessage(null);
    try {
      const refreshed = await refreshMomoPayment(orderId);
      setOrder(refreshed.order);
      const targetUrl = refreshed.payment.deeplink ?? refreshed.payment.pay_url;
      if (targetUrl) {
        await Linking.openURL(targetUrl);
      } else {
        setPaymentMessage("Đã làm mới phiên thanh toán MoMo.");
      }
    } catch (err) {
      Alert.alert(
        "Không thể mở lại MoMo",
        err instanceof Error ? err.message : "Vui lòng thử lại sau."
      );
    } finally {
      setPollingPayment(false);
    }
  };

  useEffect(() => {
    void loadOrder(false);
  }, [loadOrder]);

  useEffect(() => {
    if (orderId && params.paymentReturn === "1") {
      void handlePollMomo();
    }
  }, [orderId, params.paymentReturn, handlePollMomo]);

  // Lắng nghe deep-link quay lại từ ứng dụng MoMo (mio://payment/return hoặc Universal Link)
  useEffect(() => {
    if (!orderId) return;

    const handleReturnUrl = (url: string | null): void => {
      if (!url) return;
      const parsed = parseMomoReturnUrl(url);
      if (!parsed) return;
      if (parsed.orderId === orderId || (order?.order_number && parsed.orderId === order.order_number)) {
        void handlePollMomo();
      }
    };

    void Linking.getInitialURL().then(handleReturnUrl).catch(() => undefined);
    const sub = Linking.addEventListener("url", (event) => {
      handleReturnUrl(event.url);
    });

    return () => {
      sub.remove();
    };
  }, [orderId, order?.order_number, handlePollMomo]);

  // Khi ứng dụng quay trở lại foreground từ app MoMo và đơn vẫn chờ thanh toán -> tự kiểm tra trạng thái
  useEffect(() => {
    if (!orderId) return;
    const isAwaiting = order?.status === "awaiting_payment" || params.fromCheckout === "1";
    if (!isAwaiting) return;

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && order?.status === "awaiting_payment") {
        void handlePollMomo();
      }
    });

    return () => {
      sub.remove();
    };
  }, [orderId, order?.status, params.fromCheckout, handlePollMomo]);

  const effectiveStatus: OrderStatus = order?.status ?? offlineEntry?.status ?? "pending";
  const effectiveQrValue = order?.qr_code ?? offlineEntry?.qr_code ?? "";
  const effectivePickupCode = useMemo(() => {
    if (order) return derivePickupCode(order);
    if (offlineEntry) return derivePickupCode(offlineEntry);
    return "";
  }, [order, offlineEntry]);

  const effectiveOrderNumber = order?.order_number ?? offlineEntry?.order_number ?? orderId;
  const effectiveStoreName = order?.store?.name ?? offlineEntry?.store_name ?? "Cửa hàng MIO";
  const effectiveStoreAddress = order?.store?.address ?? offlineEntry?.store_address ?? "";
  const effectiveDeadline = formatDateTime(order?.pickup_deadline ?? offlineEntry?.pickup_deadline);
  const effectiveTotalCents = order?.total_cents ?? offlineEntry?.total_cents;

  const isQrCardVisible =
    Boolean(effectiveQrValue) && (QR_ACTIVE_STATUSES.has(effectiveStatus) || isOfflineFallback);
  const shouldBoostBrightness = isQrCardVisible || qrModalOpen;

  // Tự động tăng độ sáng màn hình lên 100% khi hiển thị mã QR và luôn khôi phục khi rời màn hình
  useEffect(() => {
    const booster = brightnessBoosterRef.current;
    let active = true;

    if (shouldBoostBrightness) {
      void booster.boost().then((res) => {
        if (active) setBrightnessBoosted(res.boosted);
      });
    } else {
      void booster.restore().then(() => {
        if (active) setBrightnessBoosted(false);
      });
    }

    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        void booster.restore().then(() => {
          if (active) setBrightnessBoosted(false);
        });
      } else if (shouldBoostBrightness) {
        void booster.boost().then((res) => {
          if (active) setBrightnessBoosted(res.boosted);
        });
      }
    });

    return () => {
      active = false;
      appStateSub.remove();
      void booster.restore();
    };
  }, [shouldBoostBrightness]);

  const handleOpenCancelPreview = async (): Promise<void> => {
    if (!orderId || cancelLoading) return;
    setCancelLoading(true);
    try {
      const preview = await previewCancelOrder(orderId);
      setCancelPreview(preview);
      setCancelReason("");
      setCancelModalOpen(true);
    } catch (err) {
      Alert.alert(
        "Không thể kiểm tra chính sách hủy",
        err instanceof Error ? err.message : "Vui lòng thử lại sau."
      );
    } finally {
      setCancelLoading(false);
    }
  };

  const handleConfirmCancel = async (): Promise<void> => {
    if (!orderId || cancelling) return;
    setCancelling(true);
    try {
      const result = await cancelOrder(orderId, cancelReason);
      setOrder(result.order);
      await saveOrderQrOffline(result.order);
      setOfflineEntry(null);
      setCancelModalOpen(false);
      Alert.alert(
        "Đã hủy đơn hàng",
        result.refunded && result.refund_cents
          ? `Đơn hàng đã được hủy và hoàn ${formatVnd(result.refund_cents)}.`
          : "Đơn hàng của bạn đã được hủy."
      );
    } catch (err) {
      Alert.alert(
        "Hủy đơn thất bại",
        err instanceof Error ? err.message : "Vui lòng thử lại sau."
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReview = async (): Promise<void> => {
    if (!orderId || reviewSubmitting) return;
    const trimmed = reviewComment.trim();
    if (trimmed.length > 0 && trimmed.length < 3) {
      Alert.alert("Nhận xét quá ngắn", "Vui lòng nhập ít nhất 3 ký tự hoặc để trống.");
      return;
    }

    setReviewSubmitting(true);
    try {
      await submitOrderReview({
        order_id: orderId,
        product_id: order?.items?.[0]?.product_id,
        rating: reviewRating,
        comment: trimmed.length >= 3 ? trimmed : undefined
      });
      setReviewSubmitted(true);
      Alert.alert("Cảm ơn đánh giá của bạn!", "Đánh giá đã được gửi tới cửa hàng.");
    } catch (err) {
      Alert.alert(
        "Không thể gửi đánh giá",
        err instanceof Error ? err.message : "Vui lòng thử lại sau."
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const canCancel = Boolean(order) && !isOfflineFallback && CANCELLABLE_STATUSES.has(effectiveStatus);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Quay lại</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Đơn #{effectiveOrderNumber}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadOrder(true);
            }}
            tintColor={COLORS.brand}
          />
        }
      >
        {isOfflineFallback ? (
          <View style={styles.offlineBadgeCard}>
            <View style={styles.offlineBadgePill}>
              <Text style={styles.offlineBadgeText}>Đang xem mã QR ngoại tuyến</Text>
            </View>
            <Text style={styles.offlineHintText}>
              Không có kết nối mạng. Bạn vẫn có thể đưa mã QR hoặc mã nhận 6 ký tự bên dưới cho nhân
              viên cửa hàng quét.
            </Text>
          </View>
        ) : null}

        {loading && !order && !offlineEntry ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={COLORS.brand} />
            <Text style={styles.loadingText}>Đang tải chi tiết đơn hàng...</Text>
          </View>
        ) : null}

        {error && !order && !offlineEntry ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Không tải được đơn hàng</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => {
                void loadOrder(false);
              }}
            >
              <Text style={styles.retryBtnText}>Thử lại</Text>
            </Pressable>
          </View>
        ) : null}

        {order || offlineEntry ? (
          <>
            <View style={styles.statusCard}>
              <Text style={styles.statusLabel}>{STATUS_LABELS[effectiveStatus]}</Text>
              <Text style={styles.storeTitle}>{effectiveStoreName}</Text>
              {effectiveStoreAddress ? (
                <Text style={styles.storeAddress}>{effectiveStoreAddress}</Text>
              ) : null}
              {effectiveDeadline ? (
                <Text style={styles.deadlineNote}>Hạn nhận hàng: {effectiveDeadline}</Text>
              ) : null}
            </View>

            {effectiveStatus === "awaiting_payment" && !isOfflineFallback ? (
              <View style={styles.momoPendingCard}>
                <Text style={styles.momoPendingTitle}>Chờ hoàn tất thanh toán MoMo</Text>
                <Text style={styles.momoPendingText}>
                  Nếu bạn vừa thanh toán xong trên ứng dụng MoMo, hãy bấm kiểm tra để hệ thống cập
                  nhật mã QR nhận hàng ngay lập tức.
                </Text>
                {paymentMessage ? (
                  <Text style={styles.paymentMsgText}>{paymentMessage}</Text>
                ) : null}
                <View style={styles.momoActionRow}>
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() => {
                      void handlePollMomo();
                    }}
                    disabled={pollingPayment}
                  >
                    {pollingPayment ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Kiểm tra thanh toán</Text>
                    )}
                  </Pressable>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => {
                      void handleRefreshMomoLink();
                    }}
                    disabled={pollingPayment}
                  >
                    <Text style={styles.secondaryBtnText}>Mở lại MoMo</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {isQrCardVisible ? (
              <View style={styles.qrCard}>
                <View style={styles.qrHeaderRow}>
                  <Text style={styles.qrCardTitle}>Mã QR nhận hàng tại quầy</Text>
                  {brightnessBoosted ? (
                    <View style={styles.brightnessPill}>
                      <Text style={styles.brightnessPillText}>Độ sáng 100%</Text>
                    </View>
                  ) : null}
                </View>

                <Pressable style={styles.qrBox} onPress={() => setQrModalOpen(true)}>
                  <QRCode
                    value={effectiveQrValue}
                    size={210}
                    color="#0F172A"
                    backgroundColor="#FFFFFF"
                  />
                </Pressable>

                <Text style={styles.pickupCodeCaption}>Mã nhận hàng (6 ký tự)</Text>
                <Text style={styles.pickupCodeValue}>{effectivePickupCode}</Text>

                <Pressable style={styles.expandQrBtn} onPress={() => setQrModalOpen(true)}>
                  <Text style={styles.expandQrBtnText}>Phóng to mã QR</Text>
                </Pressable>
              </View>
            ) : null}

            {order?.items && order.items.length > 0 ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Danh sách món đã đặt</Text>
                {order.items.map((item) => (
                  <View key={item.id || item.product_id} style={styles.lineItemRow}>
                    <Text style={styles.lineItemName} numberOfLines={2}>
                      {item.quantity}x {item.product_name}
                    </Text>
                    <Text style={styles.lineItemPrice}>
                      {formatVnd(item.unit_price_cents * item.quantity)}
                    </Text>
                  </View>
                ))}
                {typeof effectiveTotalCents === "number" ? (
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Tổng thanh toán</Text>
                    <Text style={styles.totalValue}>{formatVnd(effectiveTotalCents)}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.quickActionsRow}>
              <Pressable
                style={styles.quickActionBtn}
                onPress={() => {
                  router.push(`/order/${orderId}/chat` as never);
                }}
              >
                <Text style={styles.quickActionText}>Nhắn cửa hàng</Text>
              </Pressable>
              <Pressable
                style={[styles.quickActionBtn, styles.complaintBtn]}
                onPress={() => {
                  router.push(`/order/${orderId}/complaint` as never);
                }}
              >
                <Text style={styles.complaintBtnText}>Khiếu nại</Text>
              </Pressable>
            </View>

            {canCancel ? (
              <Pressable
                style={styles.cancelTriggerBtn}
                onPress={() => {
                  void handleOpenCancelPreview();
                }}
                disabled={cancelLoading}
              >
                {cancelLoading ? (
                  <ActivityIndicator color={COLORS.danger} size="small" />
                ) : (
                  <Text style={styles.cancelTriggerText}>Hủy đơn</Text>
                )}
              </Pressable>
            ) : null}

            {effectiveStatus === "completed" && !isOfflineFallback ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Đánh giá trải nghiệm đơn hàng</Text>
                {reviewSubmitted ? (
                  <View style={styles.reviewDoneBox}>
                    <Text style={styles.reviewDoneText}>
                      Bạn đã gửi đánh giá {reviewRating}/5 sao cho đơn hàng này. Cảm ơn bạn!
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.starRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Pressable
                          key={star}
                          style={[
                            styles.starBtn,
                            star <= reviewRating && styles.starBtnActive
                          ]}
                          onPress={() => setReviewRating(star)}
                        >
                          <Text
                            style={[
                              styles.starText,
                              star <= reviewRating && styles.starTextActive
                            ]}
                          >
                            ★ {star}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={styles.reviewInput}
                      value={reviewComment}
                      onChangeText={setReviewComment}
                      placeholder="Chia sẻ chất lượng món ăn và thái độ phục vụ (tùy chọn)..."
                      placeholderTextColor={COLORS.textSubtle}
                      multiline
                      maxLength={2000}
                    />
                    <Pressable
                      style={[styles.primaryBtn, reviewSubmitting && styles.btnDisabled]}
                      onPress={() => {
                        void handleSubmitReview();
                      }}
                      disabled={reviewSubmitting}
                    >
                      {reviewSubmitting ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={styles.primaryBtnText}>Gửi đánh giá</Text>
                      )}
                    </Pressable>
                  </>
                )}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {/* Full-screen QR modal */}
      <Modal
        visible={qrModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setQrModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.qrModalCard}>
            <Text style={styles.qrModalTitle}>Đưa mã này cho nhân viên quét</Text>
            {isOfflineFallback ? (
              <View style={styles.offlineBadgePill}>
                <Text style={styles.offlineBadgeText}>Đang xem mã QR ngoại tuyến</Text>
              </View>
            ) : null}
            <View style={styles.qrModalBox}>
              {effectiveQrValue ? (
                <QRCode
                  value={effectiveQrValue}
                  size={260}
                  color="#0F172A"
                  backgroundColor="#FFFFFF"
                />
              ) : null}
            </View>
            <Text style={styles.pickupCodeValue}>{effectivePickupCode}</Text>
            <Text style={styles.qrModalSubtitle}>#{effectiveOrderNumber} · {effectiveStoreName}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => setQrModalOpen(false)}>
              <Text style={styles.primaryBtnText}>Đóng mã QR</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Cancel preview confirmation modal */}
      <Modal
        visible={cancelModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCancelModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.cancelModalCard}>
            <Text style={styles.cancelModalTitle}>Xác nhận hủy đơn hàng</Text>

            {cancelPreview ? (
              <View style={styles.previewBox}>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Tỷ lệ hoàn tiền</Text>
                  <Text style={styles.previewValue}>{cancelPreview.refund_percent}%</Text>
                </View>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Số tiền được hoàn</Text>
                  <Text style={[styles.previewValue, styles.refundHighlight]}>
                    {formatVnd(cancelPreview.refund_cents)}
                  </Text>
                </View>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Phí phạt / khấu trừ</Text>
                  <Text style={[styles.previewValue, styles.penaltyHighlight]}>
                    {cancelPreview.penalty_cents > 0
                      ? formatVnd(cancelPreview.penalty_cents)
                      : cancelPreview.penalty_points && cancelPreview.penalty_points > 0
                        ? `-${cancelPreview.penalty_points} điểm uy tín`
                        : "0đ"}
                  </Text>
                </View>
                {cancelPreview.reason ? (
                  <Text style={styles.previewReasonText}>{cancelPreview.reason}</Text>
                ) : null}
              </View>
            ) : null}

            {cancelPreview?.can_cancel ? (
              <>
                <TextInput
                  style={styles.cancelReasonInput}
                  value={cancelReason}
                  onChangeText={setCancelReason}
                  placeholder="Lý do hủy đơn (tùy chọn)..."
                  placeholderTextColor={COLORS.textSubtle}
                  maxLength={300}
                />
                <View style={styles.modalBtnRow}>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => setCancelModalOpen(false)}
                    disabled={cancelling}
                  >
                    <Text style={styles.secondaryBtnText}>Giữ lại đơn</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.dangerBtn, cancelling && styles.btnDisabled]}
                    onPress={() => {
                      void handleConfirmCancel();
                    }}
                    disabled={cancelling}
                  >
                    {cancelling ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.dangerBtnText}>Xác nhận hủy</Text>
                    )}
                  </Pressable>
                </View>
              </>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={() => setCancelModalOpen(false)}>
                <Text style={styles.primaryBtnText}>Đã hiểu</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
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
  backBtn: {
    paddingVertical: 4,
    paddingRight: SPACING.sm
  },
  backBtnText: {
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.brand
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    flex: 1,
    textAlign: "center"
  },
  headerSpacer: {
    width: 64
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md
  },
  offlineBadgeCard: {
    backgroundColor: COLORS.warningLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: "#FCD34D",
    gap: SPACING.xs
  },
  offlineBadgePill: {
    alignSelf: "flex-start",
    backgroundColor: "#F59E0B",
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  offlineBadgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700"
  },
  offlineHintText: {
    fontSize: 13,
    color: "#92400E",
    lineHeight: 18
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
  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.danger
  },
  errorText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center"
  },
  retryBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontWeight: "700"
  },
  statusCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4
  },
  statusLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brand,
    textTransform: "uppercase"
  },
  storeTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text
  },
  storeAddress: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  deadlineNote: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.warning,
    marginTop: 4
  },
  momoPendingCard: {
    backgroundColor: "#FDF2F8",
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: "#FBCFE8",
    gap: SPACING.sm
  },
  momoPendingTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#9D174D"
  },
  momoPendingText: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19
  },
  paymentMsgText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#9D174D"
  },
  momoActionRow: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginTop: 4
  },
  qrCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    gap: SPACING.sm
  },
  qrHeaderRow: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  qrCardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  brightnessPill: {
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  brightnessPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  qrBox: {
    backgroundColor: "#FFFFFF",
    padding: SPACING.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginVertical: SPACING.xs
  },
  pickupCodeCaption: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  pickupCodeValue: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 6,
    color: COLORS.text
  },
  expandQrBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandLight
  },
  expandQrBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  lineItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: SPACING.md
  },
  lineItemName: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text
  },
  lineItemPrice: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    marginTop: SPACING.xs
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  totalValue: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.brand
  },
  quickActionsRow: {
    flexDirection: "row",
    gap: SPACING.md
  },
  quickActionBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  quickActionText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brand
  },
  complaintBtn: {
    borderColor: COLORS.warning
  },
  complaintBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.warning
  },
  cancelTriggerBtn: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center"
  },
  cancelTriggerText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.danger
  },
  starRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACING.xs
  },
  starBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    backgroundColor: COLORS.bg
  },
  starBtnActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.warningLight
  },
  starText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  starTextActive: {
    color: "#B45309"
  },
  reviewInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    minHeight: 80,
    textAlignVertical: "top",
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg
  },
  reviewDoneBox: {
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md
  },
  reviewDoneText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.brandDark
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.brand,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700"
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700"
  },
  dangerBtn: {
    flex: 1,
    backgroundColor: COLORS.danger,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center"
  },
  dangerBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700"
  },
  btnDisabled: {
    opacity: 0.6
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.7)",
    justifyContent: "center",
    padding: SPACING.lg
  },
  qrModalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.md
  },
  qrModalTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.text
  },
  qrModalBox: {
    padding: SPACING.md,
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  qrModalSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: "center"
  },
  cancelModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    gap: SPACING.md
  },
  cancelModalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text
  },
  previewBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs
  },
  previewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  previewLabel: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  previewValue: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  refundHighlight: {
    color: COLORS.brand
  },
  penaltyHighlight: {
    color: COLORS.danger
  },
  previewReasonText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: SPACING.xs,
    lineHeight: 18
  },
  cancelReasonInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg
  },
  modalBtnRow: {
    flexDirection: "row",
    gap: SPACING.sm
  }
});
