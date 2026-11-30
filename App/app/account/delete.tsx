import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { MobileApiError } from "../../src/services/apiClient";
import { checkAccountDeletion, deleteMyAccount } from "../../src/services/authClient";
import { COLORS, RADIUS, SPACING, formatVnd } from "../../src/theme/tokens";
import type { DeletionBlocker, DeletionCheckData } from "../../src/types/api";

const BLOCKER_TITLES: Record<string, string> = {
  OPEN_CUSTOMER_ORDERS: "Đơn mua hàng đang mở",
  OPEN_STORE_ORDERS: "Đơn cửa hàng đang xử lý",
  STORE_WALLET_NON_ZERO: "Số dư ví cửa hàng chưa bằng 0",
  OPEN_WITHDRAWALS: "Lệnh rút tiền đang chờ đối soát",
  OPEN_COMPLAINTS: "Khiếu nại đang giải quyết",
  OPEN_STORE_COMPLAINTS: "Khiếu nại cửa hàng đang giải quyết",
  ADMIN_SELF_DELETE_FORBIDDEN: "Giới hạn tài khoản quản trị viên"
};

function getBlockerTitle(code: string): string {
  return BLOCKER_TITLES[code] ?? "Điều kiện chưa đáp ứng";
}

function formatBlockerMetric(blocker: DeletionBlocker): string | null {
  if (typeof blocker.balance_cents === "number") {
    return formatVnd(blocker.balance_cents);
  }
  if (typeof blocker.count === "number") {
    return `${blocker.count} mục`;
  }
  return null;
}

export default function DeleteAccountScreen(): React.JSX.Element {
  const router = useRouter();
  const { user, clearLocalSession } = useAuth();

  const [checking, setChecking] = useState(true);
  const [checkData, setCheckData] = useState<DeletionCheckData | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadEligibility = useCallback(async (): Promise<void> => {
    setChecking(true);
    setCheckError(null);
    try {
      const data = await checkAccountDeletion();
      setCheckData(data);
    } catch (err) {
      if (err instanceof MobileApiError) {
        setCheckError(err.message);
      } else {
        setCheckError("Không thể kiểm tra điều kiện xóa tài khoản. Vui lòng thử lại.");
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadEligibility();
  }, [loadEligibility]);

  const canConfirmDelete =
    Boolean(checkData?.eligible) &&
    confirmation.trim() === "DELETE" &&
    !deleting;

  const handleDelete = async (): Promise<void> => {
    if (confirmation.trim() !== "DELETE") {
      setSubmitError("Vui lòng nhập chính xác DELETE để xác nhận.");
      return;
    }

    setSubmitError(null);
    setDeleting(true);
    try {
      await deleteMyAccount(reason.trim() || undefined);
      await clearLocalSession();
      router.replace("/(auth)/login");
    } catch (err) {
      if (err instanceof MobileApiError) {
        setSubmitError(err.message);
        const detailBlockers = (err.details as { blockers?: DeletionBlocker[] } | undefined)?.blockers;
        if (Array.isArray(detailBlockers) && detailBlockers.length > 0) {
          setCheckData({ eligible: false, blockers: detailBlockers });
        }
      } else {
        setSubmitError("Không thể xóa tài khoản lúc này. Vui lòng thử lại.");
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>← Quay lại</Text>
            </Pressable>
          </View>

          <View style={styles.header}>
            <View style={styles.dangerBadge}>
              <Text style={styles.dangerBadgeText}>XÓA TÀI KHOẢN VĨNH VIỄN</Text>
            </View>
            <Text style={styles.title}>Xóa tài khoản MIO</Text>
            <Text style={styles.subtitle}>
              {user?.email
                ? `Tài khoản hiện tại: ${user.email}`
                : "Thao tác này không thể hoàn tác sau khi thực hiện."}
            </Text>
          </View>

          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Điều gì sẽ xảy ra khi bạn xóa tài khoản?</Text>
            <Text style={styles.noticeItem}>
              • Toàn bộ thông tin cá nhân (họ tên, email, số điện thoại, ảnh đại diện, thiết bị đẩy)
              sẽ bị xóa hoặc ẩn danh hóa ngay lập tức.
            </Text>
            <Text style={styles.noticeItem}>
              • Giỏ hàng, danh sách yêu thích và phiên đăng nhập của bạn sẽ bị xóa hoàn toàn.
            </Text>
            <Text style={styles.noticeItem}>
              • Chứng từ đơn hàng & đối soát kế toán ẩn danh được lưu theo quy định pháp luật hiện hành.
            </Text>
          </View>

          {checking ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={COLORS.brand} />
              <Text style={styles.centerText}>Đang kiểm tra điều kiện xóa tài khoản...</Text>
            </View>
          ) : checkError ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{checkError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void loadEligibility()}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
              >
                <Text style={styles.secondaryButtonText}>Kiểm tra lại</Text>
              </Pressable>
            </View>
          ) : checkData && !checkData.eligible ? (
            <View style={styles.card}>
              <Text style={styles.blockerHeading}>
                Chưa thể xóa tài khoản ({checkData.blockers.length} mục cần xử lý)
              </Text>
              <Text style={styles.blockerIntro}>
                Vui lòng hoàn tất các mục sau trước khi tiếp tục xóa tài khoản:
              </Text>

              <View style={styles.blockerList}>
                {checkData.blockers.map((blocker, index) => {
                  const metric = formatBlockerMetric(blocker);
                  return (
                    <View key={`${blocker.code}-${index}`} style={styles.blockerCard}>
                      <View style={styles.blockerHeader}>
                        <Text style={styles.blockerTitle}>{getBlockerTitle(blocker.code)}</Text>
                        {metric ? (
                          <View style={styles.metricPill}>
                            <Text style={styles.metricPillText}>{metric}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.blockerMessage}>{blocker.message}</Text>
                    </View>
                  );
                })}
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => void loadEligibility()}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
              >
                <Text style={styles.secondaryButtonText}>Kiểm tra lại điều kiện</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.eligibleBadge}>
                <Text style={styles.eligibleBadgeText}>Tài khoản đủ điều kiện xóa</Text>
              </View>

              {submitError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{submitError}</Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>Lý do rời khỏi MIO (không bắt buộc)</Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Chia sẻ ngắn gọn để MIO cải thiện dịch vụ..."
                  placeholderTextColor={COLORS.textSubtle}
                  multiline
                  numberOfLines={3}
                  maxLength={500}
                  editable={!deleting}
                  style={[styles.input, styles.textArea]}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  Nhập chính xác <Text style={styles.codeInline}>DELETE</Text> để xác nhận
                </Text>
                <TextInput
                  value={confirmation}
                  onChangeText={setConfirmation}
                  placeholder="DELETE"
                  placeholderTextColor={COLORS.textSubtle}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!deleting}
                  style={styles.input}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                disabled={!canConfirmDelete}
                onPress={() => void handleDelete()}
                style={({ pressed }) => [
                  styles.dangerButton,
                  !canConfirmDelete && styles.buttonDisabled,
                  pressed && styles.buttonPressed
                ]}
              >
                {deleting ? (
                  <ActivityIndicator color={COLORS.surface} />
                ) : (
                  <Text style={styles.dangerButtonText}>Xác nhận xóa tài khoản vĩnh viễn</Text>
                )}
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  flex: {
    flex: 1
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl
  },
  topRow: {
    marginBottom: SPACING.md
  },
  backButton: {
    alignSelf: "flex-start",
    paddingVertical: SPACING.xs
  },
  backButtonText: {
    color: COLORS.brand,
    fontSize: 15,
    fontWeight: "600"
  },
  header: {
    marginBottom: SPACING.lg
  },
  dangerBadge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.dangerLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.sm
  },
  dangerBadgeText: {
    color: COLORS.danger,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: SPACING.xs
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  noticeCard: {
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    gap: SPACING.xs
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.labelYellowText,
    marginBottom: 4
  },
  noticeItem: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.labelYellowText
  },
  centerBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.md
  },
  centerText: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md
  },
  blockerHeading: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.danger
  },
  blockerIntro: {
    fontSize: 14,
    color: COLORS.textMuted,
    lineHeight: 20
  },
  blockerList: {
    gap: SPACING.sm
  },
  blockerCard: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 6
  },
  blockerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  blockerTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.labelRedText
  },
  metricPill: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#FCA5A5"
  },
  metricPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.danger
  },
  blockerMessage: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.text
  },
  eligibleBadge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs
  },
  eligibleBadgeText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.sm,
    padding: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
  },
  field: {
    gap: 6
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  codeInline: {
    fontWeight: "800",
    color: COLORS.danger
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.text
  },
  textArea: {
    minHeight: 84,
    textAlignVertical: "top"
  },
  dangerButton: {
    backgroundColor: COLORS.danger,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: SPACING.xs
  },
  dangerButtonText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "700"
  },
  secondaryButton: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryButtonText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600"
  },
  buttonDisabled: {
    opacity: 0.45
  },
  buttonPressed: {
    opacity: 0.85
  }
});
