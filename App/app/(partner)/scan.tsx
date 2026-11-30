import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import {
  confirmDonationHandover,
  listPartnerOrders,
  parsePartnerHandoffQr,
  updatePartnerOrderStatus
} from "../../src/services/partnerClient";
import { COLORS, formatVnd, RADIUS, SPACING } from "../../src/theme/tokens";
import type { OrderRecord } from "../../src/types/api";
import type { PartnerHandoffQrPayload } from "../../src/types/partner";
import { derivePickupCode } from "../../src/services/offlineQrCache";
import { isPartnerRoleAllowed, PartnerRoleGate } from "./_layout";

function deduplicateOrders(lists: OrderRecord[][]): OrderRecord[] {
  const seen = new Set<string>();
  const merged: OrderRecord[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

function matchPartnerOrder(
  orders: OrderRecord[],
  payload: Extract<PartnerHandoffQrPayload, { kind: "order" }>
): OrderRecord | null {
  const targetId = payload.orderId?.trim().toLowerCase();
  const targetNumber = payload.orderNumber?.trim().toUpperCase();
  const targetCode = payload.pickupCode?.trim().toUpperCase();
  const targetQr = payload.qrCode?.trim().toUpperCase();

  for (const order of orders) {
    if (targetId && order.id.toLowerCase() === targetId) {
      return order;
    }
    if (targetQr && order.qr_code && order.qr_code.trim().toUpperCase() === targetQr) {
      return order;
    }
    if (targetNumber && order.order_number.trim().toUpperCase() === targetNumber) {
      return order;
    }
    if (targetCode) {
      const explicitCode = order.pickup_code?.trim().toUpperCase();
      const derivedCode = derivePickupCode(order).trim().toUpperCase();
      if (explicitCode === targetCode || derivedCode === targetCode) {
        return order;
      }
    }
  }
  return null;
}

export default function PartnerQrScannerScreen(): React.JSX.Element {
  const { user, isAuthenticated } = useAuth();
  const authorized = isAuthenticated && isPartnerRoleAllowed(user);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const scanLockRef = useRef(false);

  const [manualCode, setManualCode] = useState("");
  const [activeOrders, setActiveOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [parsedQr, setParsedQr] = useState<PartnerHandoffQrPayload | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<OrderRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshActiveOrders = useCallback(async (): Promise<OrderRecord[]> => {
    if (!authorized) return [];
    setLoadingOrders(true);
    try {
      const [readyRes, confirmedRes, pendingRes] = await Promise.allSettled([
        listPartnerOrders("ready"),
        listPartnerOrders("confirmed"),
        listPartnerOrders("pending")
      ]);
      const merged = deduplicateOrders([
        readyRes.status === "fulfilled" ? readyRes.value : [],
        confirmedRes.status === "fulfilled" ? confirmedRes.value : [],
        pendingRes.status === "fulfilled" ? pendingRes.value : []
      ]);
      setActiveOrders(merged);
      return merged;
    } finally {
      setLoadingOrders(false);
    }
  }, [authorized]);

  useEffect(() => {
    void refreshActiveOrders();
  }, [refreshActiveOrders]);

  const handleOpenCamera = useCallback(async () => {
    setFeedback(null);
    scanLockRef.current = false;

    if (!cameraPermission?.granted) {
      const perm = await requestCameraPermission();
      if (!perm.granted) {
        setFeedback({
          ok: false,
          text: "Chưa có quyền truy cập Camera. Vui lòng bật quyền Camera hoặc nhập mã 6 ký tự bên dưới."
        });
        return;
      }
    }
    setCameraActive(true);
  }, [cameraPermission?.granted, requestCameraPermission]);

  const resolveScannedInput = useCallback(
    async (rawInput: string) => {
      setFeedback(null);
      setMatchedOrder(null);

      const parsed = parsePartnerHandoffQr(rawInput);
      if (!parsed) {
        setParsedQr(null);
        setFeedback({
          ok: false,
          text: "Mã QR hoặc mã nhận 6 ký tự không hợp lệ. Vui lòng kiểm tra lại trên ứng dụng MIO của khách hoặc TNV."
        });
        return;
      }

      setParsedQr(parsed);

      if (parsed.kind === "donation") {
        return;
      }

      // Ưu tiên khớp trên danh sách đơn đang hoạt động tại quầy; nếu chưa thấy thì tải lại mới nhất
      let candidate = matchPartnerOrder(activeOrders, parsed);
      if (!candidate) {
        const freshOrders = await refreshActiveOrders();
        candidate = matchPartnerOrder(freshOrders, parsed);
      }

      if (!candidate) {
        setFeedback({
          ok: false,
          text: "Không tìm thấy đơn hàng đang chờ giao khớp với mã này tại cửa hàng của bạn."
        });
        return;
      }

      setMatchedOrder(candidate);
    },
    [activeOrders, refreshActiveOrders]
  );

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scanLockRef.current) return;
      scanLockRef.current = true;
      setCameraActive(false);
      void resolveScannedInput(result.data);
    },
    [resolveScannedInput]
  );

  const handleManualLookup = useCallback(() => {
    const cleaned = manualCode.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setFeedback({
        ok: false,
        text: "Vui lòng nhập đủ mã nhận hàng 6 ký tự chữ/số (ví dụ: AB12CD)."
      });
      return;
    }
    void resolveScannedInput(cleaned);
  }, [manualCode, resolveScannedInput]);

  const handleConfirmDonation = useCallback(async () => {
    if (!parsedQr || parsedQr.kind !== "donation" || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await confirmDonationHandover(parsedQr.donationId, parsedQr.pickupCode);
      setFeedback({
        ok: true,
        text: `✓ Đã xác nhận bàn giao lô quyên góp ${parsedQr.donationCode ? `#${parsedQr.donationCode}` : ""} cho Tình nguyện viên thành công!`
      });
      setParsedQr(null);
      setManualCode("");
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Không thể xác nhận bàn giao lô quyên góp. Vui lòng kiểm tra lại mã bàn giao."
      });
    } finally {
      setSubmitting(false);
    }
  }, [parsedQr, submitting]);

  const handleConfirmOrderHandover = useCallback(async () => {
    if (!matchedOrder || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      // Nếu đơn chưa chuyển sang ready thì nhân viên quầy vẫn gọi trực tiếp completed hoặc chuyển tuần tự nếu cần
      const updated = await updatePartnerOrderStatus(matchedOrder.id, "completed");
      setFeedback({
        ok: true,
        text: `✓ Đã xác nhận giao thành công đơn #${updated.order_number || matchedOrder.order_number || matchedOrder.id.slice(0, 8)}!`
      });
      setMatchedOrder(null);
      setParsedQr(null);
      setManualCode("");
      void refreshActiveOrders();
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Không thể hoàn tất giao đơn hàng. Hãy kiểm tra đơn đã được báo Sẵn sàng giao chưa."
      });
    } finally {
      setSubmitting(false);
    }
  }, [matchedOrder, refreshActiveOrders, submitting]);

  const handleResetScan = useCallback(() => {
    scanLockRef.current = false;
    setParsedQr(null);
    setMatchedOrder(null);
    setFeedback(null);
  }, []);

  return (
    <PartnerRoleGate>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Khung quét Camera QR */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>1. Quét mã QR nhận hàng / bàn giao TNV</Text>
              <Text style={styles.mutedText}>
                Hỗ trợ tự động nhận diện cả mã QR đơn khách mua (Online/Offline QR) lẫn mã QR bàn
                giao lô quyên góp của Tình nguyện viên.
              </Text>

              {cameraActive ? (
                <View style={styles.cameraWrapper}>
                  <CameraView
                    style={styles.cameraView}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                    onBarcodeScanned={handleBarcodeScanned}
                  />
                  <View style={styles.cameraHintOverlay}>
                    <Text style={styles.cameraHintText}>
                      Đưa mã QR của Khách mua hoặc TNV vào giữa khung hình
                    </Text>
                  </View>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  cameraActive ? setCameraActive(false) : void handleOpenCamera()
                }
                style={({ pressed }) => [
                  cameraActive ? styles.secondaryBtn : styles.primaryBtn,
                  pressed && styles.btnPressed
                ]}
              >
                <Text style={cameraActive ? styles.secondaryBtnText : styles.primaryBtnText}>
                  {cameraActive ? "Đóng máy ảnh quét QR" : "📷 Mở Camera quét mã QR"}
                </Text>
              </Pressable>
            </View>

            {/* Nhập tay mã nhận 6 ký tự dự phòng */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>2. Nhập mã nhận 6 ký tự (Dự phòng)</Text>
              <Text style={styles.mutedText}>
                Dùng khi màn hình điện thoại khách bị mờ, chói sáng hoặc camera quầy bận.
              </Text>

              <View style={styles.manualRow}>
                <TextInput
                  value={manualCode}
                  onChangeText={(val) =>
                    setManualCode(val.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))
                  }
                  placeholder="VD: AB12CD"
                  placeholderTextColor={COLORS.textSubtle}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={6}
                  style={styles.codeInput}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={loadingOrders || submitting}
                  onPress={handleManualLookup}
                  style={({ pressed }) => [
                    styles.lookupBtn,
                    (loadingOrders || submitting) && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {loadingOrders ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.lookupBtnText}>Đối chiếu</Text>
                  )}
                </Pressable>
              </View>
            </View>

            {/* Thông báo kết quả / lỗi */}
            {feedback ? (
              <View style={feedback.ok ? styles.successCard : styles.errorCard}>
                <Text style={feedback.ok ? styles.successText : styles.errorText}>
                  {feedback.text}
                </Text>
              </View>
            ) : null}

            {/* Thẻ xác nhận bàn giao lô quyên góp cho TNV */}
            {parsedQr && parsedQr.kind === "donation" ? (
              <View style={styles.confirmCard}>
                <View style={styles.kindBadgeDonation}>
                  <Text style={styles.kindBadgeDonationText}>
                    🤝 LÔ QUYÊN GÓP · TÌNH NGUYỆN VIÊN NHẬN HÀNG
                  </Text>
                </View>

                <Text style={styles.confirmTitle}>
                  Lô quyên góp #{parsedQr.donationCode || parsedQr.donationId.slice(0, 8)}
                </Text>

                <View style={styles.infoBox}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Mã lô quyên góp:</Text>
                    <Text style={styles.infoValue}>
                      {parsedQr.donationCode || parsedQr.donationId}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Mã bàn giao TNV:</Text>
                    <Text style={styles.pickupHighlight}>{parsedQr.pickupCode}</Text>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={() => void handleConfirmDonation()}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    submitting && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryBtnText}>✓ Xác nhận bàn giao cho TNV</Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={handleResetScan}
                  style={styles.cancelLinkBtn}
                >
                  <Text style={styles.cancelLinkText}>Hủy / Quét mã khác</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Thẻ xác nhận giao đơn hàng cho Người mua */}
            {parsedQr && parsedQr.kind === "order" && matchedOrder ? (
              <View style={styles.confirmCard}>
                <View style={styles.kindBadgeOrder}>
                  <Text style={styles.kindBadgeOrderText}>🛍️ ĐƠN KHÁCH MUA TẠI QUẦY</Text>
                </View>

                <Text style={styles.confirmTitle}>
                  Đơn #{matchedOrder.order_number || matchedOrder.id.slice(0, 8)}
                </Text>

                <View style={styles.infoBox}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Khách mua:</Text>
                    <Text style={styles.infoValue}>
                      Khách MIO #{matchedOrder.customer_id.slice(0, 8)}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Thanh toán:</Text>
                    <Text style={styles.infoValue}>
                      {formatVnd(matchedOrder.total_cents)} ({matchedOrder.payment_method.toUpperCase()})
                    </Text>
                  </View>
                  {matchedOrder.pickup_code ? (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Mã nhận hàng:</Text>
                      <Text style={styles.pickupHighlight}>{matchedOrder.pickup_code}</Text>
                    </View>
                  ) : null}
                </View>

                {matchedOrder.items && matchedOrder.items.length > 0 ? (
                  <View style={styles.itemsListBox}>
                    <Text style={styles.itemsHeading}>Sản phẩm cần giao:</Text>
                    {matchedOrder.items.map((item, idx) => (
                      <View key={item.id || `${matchedOrder.id}-${idx}`} style={styles.itemRow}>
                        <Text style={styles.itemQty}>{item.quantity}×</Text>
                        <Text style={styles.itemName}>{item.product_name}</Text>
                        <Text style={styles.itemPrice}>
                          {formatVnd(item.unit_price_cents * item.quantity)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  disabled={submitting || matchedOrder.status === "completed"}
                  onPress={() => void handleConfirmOrderHandover()}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    (submitting || matchedOrder.status === "completed") && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {matchedOrder.status === "completed"
                        ? "Đơn hàng đã giao"
                        : "✓ Xác nhận giao đơn"}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={handleResetScan}
                  style={styles.cancelLinkBtn}
                >
                  <Text style={styles.cancelLinkText}>Hủy / Quét mã khác</Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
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
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  mutedText: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18
  },
  cameraWrapper: {
    height: 260,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative"
  },
  cameraView: {
    flex: 1
  },
  cameraHintOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md
  },
  cameraHintText: {
    color: COLORS.surface,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center"
  },
  manualRow: {
    flexDirection: "row",
    gap: SPACING.sm
  },
  codeInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 3,
    color: COLORS.text
  },
  lookupBtn: {
    backgroundColor: COLORS.brandDark,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    alignItems: "center",
    justifyContent: "center"
  },
  lookupBtnText: {
    color: COLORS.surface,
    fontSize: 14,
    fontWeight: "800"
  },
  primaryBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryBtnText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "800"
  },
  secondaryBtn: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700"
  },
  successCard: {
    backgroundColor: COLORS.labelGreenBg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.brand,
    padding: SPACING.md
  },
  successText: {
    color: COLORS.labelGreenText,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19
  },
  confirmCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    borderColor: COLORS.brand,
    padding: SPACING.lg,
    gap: SPACING.md
  },
  kindBadgeDonation: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  kindBadgeDonationText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.labelYellowText
  },
  kindBadgeOrder: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  kindBadgeOrderText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text
  },
  infoBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.xs + 2
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  infoLabel: {
    fontSize: 13,
    color: COLORS.textMuted
  },
  infoValue: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text
  },
  pickupHighlight: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 2,
    color: COLORS.brandDark
  },
  itemsListBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: 6
  },
  itemsHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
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
  cancelLinkBtn: {
    alignItems: "center",
    paddingVertical: SPACING.xs
  },
  cancelLinkText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "600"
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.82
  }
});
