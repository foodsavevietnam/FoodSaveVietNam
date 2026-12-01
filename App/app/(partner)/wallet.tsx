import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { MobileApiError } from "../../src/services/apiClient";
import { requireBiometricAuth } from "../../src/services/biometricGate";
import {
  createPartnerWithdrawal,
  getPartnerWallet,
  listPartnerWithdrawals,
  MAX_WITHDRAWAL_CENTS,
  MIN_WITHDRAWAL_CENTS
} from "../../src/services/partnerClient";
import { COLORS, formatVnd, RADIUS, SPACING } from "../../src/theme/tokens";
import type {
  PartnerLedgerEntry,
  PartnerPayoutAccountSummary,
  PartnerWalletData,
  PartnerWithdrawalRecord
} from "../../src/types/partner";
import { isPartnerRoleAllowed, PartnerRoleGate } from "./_layout";

const QUICK_AMOUNTS = [50_000, 100_000, 200_000, 500_000] as const;

function formatPayoutAccountMask(account: PartnerPayoutAccountSummary): string {
  if (account.masked_account_number && account.masked_account_number.trim()) {
    return account.masked_account_number;
  }
  if (account.account_last4 && account.account_last4.trim()) {
    return `****${account.account_last4.trim()}`;
  }
  return "****";
}

function formatPayoutVerifyBadge(status: string): {
  label: string;
  bg: string;
  text: string;
} {
  switch (status) {
    case "verified":
      return {
        label: "Đã xác minh",
        bg: COLORS.labelGreenBg,
        text: COLORS.labelGreenText
      };
    case "rejected":
      return {
        label: "Từ chối xác minh",
        bg: COLORS.dangerLight,
        text: COLORS.danger
      };
    default:
      return {
        label: "Chờ xác minh",
        bg: COLORS.warningLight,
        text: COLORS.warning
      };
  }
}

function formatWithdrawalStatus(status: string): {
  label: string;
  bg: string;
  text: string;
} {
  switch (status) {
    case "paid":
      return { label: "Đã chuyển khoản", bg: COLORS.labelGreenBg, text: COLORS.labelGreenText };
    case "approved":
    case "processing":
      return { label: "Đang xử lý", bg: COLORS.brandLight, text: COLORS.brandDark };
    case "rejected":
    case "cancelled":
      return { label: "Đã hủy / Từ chối", bg: COLORS.dangerLight, text: COLORS.danger };
    default:
      return { label: "Đã gửi yêu cầu", bg: COLORS.warningLight, text: COLORS.warning };
  }
}

function formatLedgerTypeLabel(entryType: string): string {
  switch (entryType.toLowerCase()) {
    case "release":
    case "credit":
    case "order_release":
      return "Giải ngân đơn hoàn tất";
    case "hold":
      return "Tạm giữ đối soát";
    case "withdrawal":
    case "debit":
      return "Rút tiền về ngân hàng";
    case "refund":
      return "Hoàn tiền khiếu nại";
    default:
      return entryType;
  }
}

function formatDateVi(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  });
}

function mergeWithdrawals(
  primary: PartnerWithdrawalRecord[],
  secondary: PartnerWithdrawalRecord[]
): PartnerWithdrawalRecord[] {
  const seen = new Set<string>();
  const out: PartnerWithdrawalRecord[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export default function PartnerBiometricWalletScreen(): React.JSX.Element {
  const { user, isAuthenticated } = useAuth();
  const authorized = isAuthenticated && isPartnerRoleAllowed(user);

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const autoPromptedRef = useRef(false);

  const [wallet, setWallet] = useState<PartnerWalletData | null>(null);
  const [withdrawals, setWithdrawals] = useState<PartnerWithdrawalRecord[]>([]);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [amountInput, setAmountInput] = useState("");
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);
  const [withdrawFeedback, setWithdrawFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const loadWalletDetails = useCallback(async () => {
    setLoadingWallet(true);
    try {
      const [walletData, withdrawalList] = await Promise.all([
        getPartnerWallet(),
        listPartnerWithdrawals().catch(() => [] as PartnerWithdrawalRecord[])
      ]);
      setWallet(walletData);
      setWithdrawals(mergeWithdrawals(withdrawalList, walletData.withdrawals));
    } catch (err) {
      setWithdrawFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải dữ liệu ví đối tác. Vui lòng thử lại."
      });
    } finally {
      setLoadingWallet(false);
      setRefreshing(false);
    }
  }, []);

  const handleUnlockWallet = useCallback(async () => {
    if (unlocking) return;
    setUnlocking(true);
    setGateError(null);
    try {
      const bio = await requireBiometricAuth({
        promptMessage: "Xác thực sinh trắc học để xem ví và rút tiền MIO Partner",
        allowDevicePasscode: true
      });
      if (!bio.authenticated) {
        setIsUnlocked(false);
        setGateError(bio.message);
        return;
      }
      setIsUnlocked(true);
      await loadWalletDetails();
    } finally {
      setUnlocking(false);
    }
  }, [loadWalletDetails, unlocking]);

  useEffect(() => {
    if (!authorized || isUnlocked || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    void handleUnlockWallet();
  }, [authorized, handleUnlockWallet, isUnlocked]);

  const handleLockWallet = useCallback(() => {
    setIsUnlocked(false);
    setWallet(null);
    setWithdrawals([]);
    setAmountInput("");
    setWithdrawFeedback(null);
    setGateError(null);
  }, []);

  const handleSubmitWithdrawal = useCallback(async () => {
    if (submittingWithdraw || !isUnlocked) return;
    setWithdrawFeedback(null);

    const amountCents = Number.parseInt(amountInput.replace(/[^\d]/g, ""), 10);
    if (!Number.isInteger(amountCents) || amountCents < MIN_WITHDRAWAL_CENTS) {
      setWithdrawFeedback({
        ok: false,
        text: `Số tiền rút tối thiểu là ${formatVnd(MIN_WITHDRAWAL_CENTS)}.`
      });
      return;
    }
    if (amountCents > MAX_WITHDRAWAL_CENTS) {
      setWithdrawFeedback({
        ok: false,
        text: `Số tiền rút tối đa mỗi lần là ${formatVnd(MAX_WITHDRAWAL_CENTS)}.`
      });
      return;
    }
    if (wallet && amountCents > wallet.balance_cents) {
      setWithdrawFeedback({
        ok: false,
        text: `Số tiền rút vượt quá số dư khả dụng (${formatVnd(wallet.balance_cents)}).`
      });
      return;
    }

    // Bắt buộc xác thực sinh trắc học mới ngay trước khi gọi lệnh rút tiền
    const bioConfirm = await requireBiometricAuth({
      promptMessage: `Xác nhận sinh trắc học để tạo lệnh rút ${formatVnd(amountCents)}`,
      allowDevicePasscode: true
    });
    if (!bioConfirm.authenticated) {
      setWithdrawFeedback({
        ok: false,
        text: bioConfirm.message
      });
      return;
    }

    setSubmittingWithdraw(true);
    try {
      const created = await createPartnerWithdrawal(amountCents);
      setAmountInput("");
      setWithdrawFeedback({
        ok: true,
        text: `✓ Đã tạo lệnh rút ${formatVnd(created.amount_cents)} thành công (Mã #${created.id.slice(0, 8)}).`
      });
      await loadWalletDetails();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 408) {
        setWithdrawFeedback({
          ok: false,
          text: `${err.message} Khóa chống tạo trùng (Idempotency-Key) đã được bảo lưu an toàn — bạn có thể bấm gửi lại cùng số tiền mà không lo rút đúp.`
        });
      } else {
        setWithdrawFeedback({
          ok: false,
          text:
            err instanceof Error
              ? err.message
              : "Không thể gửi yêu cầu rút tiền. Vui lòng thử lại."
        });
      }
    } finally {
      setSubmittingWithdraw(false);
    }
  }, [amountInput, isUnlocked, loadWalletDetails, submittingWithdraw, wallet]);

  return (
    <PartnerRoleGate>
      <SafeAreaView style={styles.container}>
        {!isUnlocked ? (
          <View style={styles.lockedWrapper}>
            <View style={styles.lockCard}>
              <View style={styles.lockIconCircle}>
                <Text style={styles.lockIconEmoji}>🔐</Text>
              </View>
              <Text style={styles.lockTitle}>Ví MIO Partner đang khóa bảo mật</Text>
              <Text style={styles.lockDesc}>
                Để bảo vệ doanh thu cửa hàng tại quầy, số dư khả dụng, tài khoản ngân hàng thụ hưởng
                và thao tác rút tiền yêu cầu xác thực Face ID, Touch ID hoặc Vân tay.
              </Text>

              {gateError ? (
                <View style={styles.errorCard}>
                  <Text style={styles.errorText}>{gateError}</Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                disabled={unlocking}
                onPress={() => void handleUnlockWallet()}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  unlocking && styles.btnDisabled,
                  pressed && styles.btnPressed
                ]}
              >
                {unlocking ? (
                  <ActivityIndicator size="small" color={COLORS.surface} />
                ) : (
                  <Text style={styles.primaryBtnText}>Mở khóa ví bằng Sinh trắc học</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => {
                    setRefreshing(true);
                    void loadWalletDetails();
                  }}
                  tintColor={COLORS.brand}
                />
              }
            >
              {/* Thẻ số dư & nút Khóa ví tức thì */}
              <View style={styles.balanceHero}>
                <View style={styles.heroHeaderRow}>
                  <Text style={styles.heroLabel}>Số dư khả dụng</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleLockWallet}
                    style={({ pressed }) => [styles.lockNowBtn, pressed && styles.btnPressed]}
                  >
                    <Text style={styles.lockNowBtnText}>🔒 Khóa ví</Text>
                  </Pressable>
                </View>

                {loadingWallet && !wallet ? (
                  <ActivityIndicator color={COLORS.surface} style={{ alignSelf: "flex-start" }} />
                ) : (
                  <Text style={styles.heroBalanceText}>
                    {formatVnd(wallet?.balance_cents ?? 0)}
                  </Text>
                )}

                <View style={styles.pendingStrip}>
                  <Text style={styles.pendingStripText}>
                    Đang chờ xử lý / tạm giữ đối soát:{" "}
                    <Text style={styles.pendingStripBold}>
                      {formatVnd(wallet?.pending_cents ?? 0)}
                    </Text>
                  </Text>
                </View>
              </View>

              {/* Tài khoản ngân hàng thụ hưởng đã che số */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Tài khoản ngân hàng nhận tiền</Text>
                {wallet?.payout_account ? (
                  <View style={styles.payoutBox}>
                    <View style={styles.payoutTopRow}>
                      <Text style={styles.bankNameText}>{wallet.payout_account.bank_name}</Text>
                      <View
                        style={[
                          styles.verifyBadge,
                          {
                            backgroundColor: formatPayoutVerifyBadge(wallet.payout_account.status).bg
                          }
                        ]}
                      >
                        <Text
                          style={[
                            styles.verifyBadgeText,
                            { color: formatPayoutVerifyBadge(wallet.payout_account.status).text }
                          ]}
                        >
                          {formatPayoutVerifyBadge(wallet.payout_account.status).label}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.holderNameText}>
                      {wallet.payout_account.account_holder_name}
                    </Text>
                    <Text style={styles.maskedNumberText}>
                      Số TK: {formatPayoutAccountMask(wallet.payout_account)}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.mutedText}>
                    Chưa có tài khoản ngân hàng đã xác minh. Vui lòng cập nhật hồ sơ thụ hưởng & eKYC
                    trên cổng Web MIO Partner.
                  </Text>
                )}
              </View>

              {/* Biểu mẫu tạo lệnh rút tiền (>= 50,000đ + Idempotency-Key + Fresh Biometric) */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Tạo lệnh rút tiền (tối thiểu 50.000đ)</Text>
                <Text style={styles.mutedText}>
                  Mỗi lệnh rút yêu cầu xác thực sinh trắc học trực tiếp và tự gắn khóa chống tạo
                  trùng khi mạng 4G chập chờn.
                </Text>

                <TextInput
                  value={amountInput}
                  onChangeText={(v) => setAmountInput(v.replace(/[^\d]/g, ""))}
                  placeholder="Nhập số tiền rút (VD: 150000)"
                  placeholderTextColor={COLORS.textSubtle}
                  keyboardType="number-pad"
                  style={styles.amountInput}
                />

                <View style={styles.quickRow}>
                  {QUICK_AMOUNTS.map((amt) => (
                    <Pressable
                      key={amt}
                      accessibilityRole="button"
                      onPress={() => setAmountInput(String(amt))}
                      style={styles.quickChip}
                    >
                      <Text style={styles.quickChipText}>{formatVnd(amt)}</Text>
                    </Pressable>
                  ))}
                  {wallet && wallet.balance_cents >= MIN_WITHDRAWAL_CENTS ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setAmountInput(String(wallet.balance_cents))}
                      style={[styles.quickChip, styles.quickChipBrand]}
                    >
                      <Text style={styles.quickChipBrandText}>Rút tối đa</Text>
                    </Pressable>
                  ) : null}
                </View>

                {withdrawFeedback ? (
                  <View style={withdrawFeedback.ok ? styles.successCard : styles.errorCard}>
                    <Text style={withdrawFeedback.ok ? styles.successText : styles.errorText}>
                      {withdrawFeedback.text}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  disabled={submittingWithdraw}
                  onPress={() => void handleSubmitWithdrawal()}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    submittingWithdraw && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {submittingWithdraw ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryBtnText}>🔐 Xác thực & Gửi lệnh rút tiền</Text>
                  )}
                </Pressable>
              </View>

              {/* Lịch sử rút tiền */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Lịch sử lệnh rút tiền</Text>
                {withdrawals.length === 0 ? (
                  <Text style={styles.mutedText}>Chưa có lệnh rút tiền nào gần đây.</Text>
                ) : (
                  withdrawals.slice(0, 10).map((wd) => {
                    const st = formatWithdrawalStatus(wd.status);
                    return (
                      <View key={wd.id} style={styles.historyRow}>
                        <View style={styles.flex}>
                          <Text style={styles.historyAmount}>{formatVnd(wd.amount_cents)}</Text>
                          <Text style={styles.historySub}>{formatDateVi(wd.created_at)}</Text>
                          {wd.note ? <Text style={styles.historyNote}>{wd.note}</Text> : null}
                        </View>
                        <View style={[styles.verifyBadge, { backgroundColor: st.bg }]}>
                          <Text style={[styles.verifyBadgeText, { color: st.text }]}>
                            {st.label}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              {/* Biến động sổ cái gần đây */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Biến động sổ cái gần đây</Text>
                {!wallet || wallet.entries.length === 0 ? (
                  <Text style={styles.mutedText}>Chưa có bút toán sổ cái nào.</Text>
                ) : (
                  wallet.entries.slice(0, 15).map((entry: PartnerLedgerEntry) => {
                    const isNegative =
                      entry.amount_cents < 0 ||
                      entry.entry_type.toLowerCase() === "withdrawal" ||
                      entry.entry_type.toLowerCase() === "refund";
                    return (
                      <View key={entry.id} style={styles.historyRow}>
                        <View style={styles.flex}>
                          <Text style={styles.ledgerTitle}>
                            {formatLedgerTypeLabel(entry.entry_type)}
                          </Text>
                          <Text style={styles.historySub}>
                            {formatDateVi(entry.created_at)}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.ledgerAmount,
                            isNegative ? styles.ledgerNegative : styles.ledgerPositive
                          ]}
                        >
                          {isNegative ? "−" : "+"}
                          {formatVnd(Math.abs(entry.amount_cents))}
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        )}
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
  lockedWrapper: {
    flex: 1,
    justifyContent: "center",
    padding: SPACING.lg
  },
  lockCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.md
  },
  lockIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.brandLight,
    alignItems: "center",
    justifyContent: "center"
  },
  lockIconEmoji: {
    fontSize: 30
  },
  lockTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center"
  },
  lockDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMuted,
    textAlign: "center"
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl
  },
  balanceHero: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm
  },
  heroHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  heroLabel: {
    color: COLORS.brandLight,
    fontSize: 13,
    fontWeight: "700"
  },
  lockNowBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full
  },
  lockNowBtnText: {
    color: COLORS.surface,
    fontSize: 12,
    fontWeight: "800"
  },
  heroBalanceText: {
    color: COLORS.surface,
    fontSize: 28,
    fontWeight: "800"
  },
  pendingStrip: {
    backgroundColor: "rgba(19, 93, 54, 0.55)",
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6
  },
  pendingStripText: {
    color: COLORS.brandLight,
    fontSize: 12
  },
  pendingStripBold: {
    color: COLORS.surface,
    fontWeight: "800"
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
  payoutBox: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 4
  },
  payoutTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm
  },
  bankNameText: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  holderNameText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  maskedNumberText: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1,
    color: COLORS.brandDark
  },
  verifyBadge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  verifyBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  amountInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md - 2,
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text
  },
  quickRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6
  },
  quickChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.text
  },
  quickChipBrand: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  quickChipBrandText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.brandDark
  },
  primaryBtn: {
    alignSelf: "stretch",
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
  successCard: {
    backgroundColor: COLORS.labelGreenBg,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.brand,
    padding: SPACING.md
  },
  successText: {
    color: COLORS.labelGreenText,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18
  },
  errorCard: {
    alignSelf: "stretch",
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
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.sm
  },
  historyAmount: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text
  },
  historySub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  historyNote: {
    fontSize: 12,
    color: COLORS.textSubtle,
    marginTop: 2
  },
  ledgerTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text
  },
  ledgerAmount: {
    fontSize: 14,
    fontWeight: "800"
  },
  ledgerPositive: {
    color: COLORS.labelGreenText
  },
  ledgerNegative: {
    color: COLORS.danger
  },
  btnDisabled: {
    opacity: 0.55
  },
  btnPressed: {
    opacity: 0.82
  }
});
