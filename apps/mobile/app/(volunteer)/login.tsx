import { useRouter } from "expo-router";
import React, { useState } from "react";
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
import { MobileApiError } from "../../src/services/apiClient";
import {
  requestVolunteerOtp,
  selectVolunteerCharity,
  verifyVolunteerOtp
} from "../../src/services/volunteerClient";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";
import type { VolunteerChoice } from "../../src/types/volunteer";

type LoginStep = "email" | "otp" | "select";

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof MobileApiError) return err.message;
  if (err instanceof Error && err.message.trim().length > 0) return err.message;
  return fallback;
}

export default function VolunteerLoginScreen(): React.JSX.Element {
  const router = useRouter();

  const [step, setStep] = useState<LoginStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [selectionToken, setSelectionToken] = useState<string>("");
  const [choices, setChoices] = useState<VolunteerChoice[]>([]);
  const [selectingId, setSelectingId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (): Promise<void> => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Vui lòng nhập địa chỉ email tình nguyện viên hợp lệ.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await requestVolunteerOtp(trimmedEmail);
      setEmail(trimmedEmail);
      setCode("");
      setInfoMessage(
        res.message || "Nếu email đã được tổ chức đăng ký, mã OTP 6 chữ số đã được gửi."
      );
      setStep("otp");
    } catch (err) {
      setError(getErrorMessage(err, "Không thể gửi mã OTP lúc này. Vui lòng thử lại."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (): Promise<void> => {
    const trimmedCode = code.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError("Mã xác minh OTP phải gồm đúng 6 chữ số.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await verifyVolunteerOtp(email, trimmedCode);
      if (res.needs_selection && res.volunteers && res.volunteers.length > 0) {
        if (!res.selection_token) {
          setError("Phản hồi thiếu mã chọn tổ chức. Vui lòng nhận lại mã OTP.");
          return;
        }
        setSelectionToken(res.selection_token);
        setChoices(res.volunteers);
        setStep("select");
        return;
      }

      if (res.token) {
        router.replace("/(volunteer)");
        return;
      }

      setError("Không thể khởi tạo phiên tình nguyện viên. Vui lòng thử lại.");
    } catch (err) {
      setError(getErrorMessage(err, "Mã OTP không đúng hoặc đã hết hạn."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectCharity = async (choice: VolunteerChoice): Promise<void> => {
    if (!selectionToken || selectingId) return;
    setError(null);
    setSelectingId(choice.id);
    try {
      const session = await selectVolunteerCharity(selectionToken, choice.id);
      if (session.token) {
        router.replace("/(volunteer)");
        return;
      }
      setError("Không nhận được mã phiên sau khi chọn tổ chức. Vui lòng đăng nhập lại.");
    } catch (err) {
      setError(
        getErrorMessage(err, "Phiên chọn tổ chức đã hết hạn. Vui lòng xác minh lại OTP.")
      );
    } finally {
      setSelectingId(null);
    }
  };

  const isBusy = submitting || selectingId !== null;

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
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>MIO · Chế độ Tình nguyện viên</Text>
            </View>
            <Text style={styles.title}>Đăng nhập bằng OTP Email</Text>
            <Text style={styles.subtitle}>
              Sử dụng địa chỉ email đã được tổ chức từ thiện đăng ký cho bạn. Phiên TNV tách biệt
              an toàn với tài khoản Người mua trên cùng thiết bị.
            </Text>
          </View>

          <View style={styles.card}>
            {/* Stepper nhỏ */}
            <View style={styles.stepRow}>
              <View style={[styles.stepPill, step === "email" && styles.stepPillActive]}>
                <Text style={[styles.stepPillText, step === "email" && styles.stepPillTextActive]}>
                  1. Email
                </Text>
              </View>
              <View style={[styles.stepPill, step === "otp" && styles.stepPillActive]}>
                <Text style={[styles.stepPillText, step === "otp" && styles.stepPillTextActive]}>
                  2. Mã OTP
                </Text>
              </View>
              {step === "select" || choices.length > 0 ? (
                <View style={[styles.stepPill, step === "select" && styles.stepPillActive]}>
                  <Text
                    style={[styles.stepPillText, step === "select" && styles.stepPillTextActive]}
                  >
                    3. Tổ chức
                  </Text>
                </View>
              ) : null}
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {step === "email" ? (
              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.label}>Email tình nguyện viên</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="tnv@tochuc.org"
                    placeholderTextColor={COLORS.textSubtle}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isBusy}
                    style={styles.input}
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() => void handleRequestOtp()}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    isBusy && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Gửi mã OTP 6 chữ số</Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            {step === "otp" ? (
              <View style={styles.form}>
                {infoMessage ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoText}>{infoMessage}</Text>
                    <Text style={styles.infoEmail}>Email: {email}</Text>
                  </View>
                ) : null}

                <View style={styles.field}>
                  <Text style={styles.label}>Mã xác minh OTP (6 chữ số)</Text>
                  <TextInput
                    value={code}
                    onChangeText={(val) => setCode(val.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    placeholderTextColor={COLORS.textSubtle}
                    keyboardType="number-pad"
                    maxLength={6}
                    editable={!isBusy}
                    style={[styles.input, styles.otpInput]}
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() => void handleVerifyOtp()}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    isBusy && styles.btnDisabled,
                    pressed && styles.btnPressed
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Xác minh & Tiếp tục</Text>
                  )}
                </Pressable>

                <View style={styles.inlineActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => void handleRequestOtp()}
                  >
                    <Text style={styles.linkText}>Gửi lại mã OTP</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => {
                      setStep("email");
                      setCode("");
                      setError(null);
                    }}
                  >
                    <Text style={styles.mutedLinkText}>Đổi email khác</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {step === "select" ? (
              <View style={styles.form}>
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>
                    Email {email} đang tham gia {choices.length} tổ chức từ thiện. Hãy chọn tổ chức
                    bạn muốn trực ca hôm nay:
                  </Text>
                </View>

                <View style={styles.choiceList}>
                  {choices.map((item) => {
                    const loadingThis = selectingId === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        disabled={isBusy}
                        onPress={() => void handleSelectCharity(item)}
                        style={({ pressed }) => [
                          styles.choiceCard,
                          isBusy && !loadingThis && styles.btnDisabled,
                          pressed && styles.btnPressed
                        ]}
                      >
                        <View style={styles.choiceInfo}>
                          <Text style={styles.choiceCharity}>
                            {item.charity_name || "Tổ chức cộng đồng MIO"}
                          </Text>
                          {item.full_name && item.full_name !== item.charity_name ? (
                            <Text style={styles.choiceSub}>Hồ sơ TNV: {item.full_name}</Text>
                          ) : null}
                        </View>
                        {loadingThis ? (
                          <ActivityIndicator size="small" color={COLORS.brand} />
                        ) : (
                          <Text style={styles.choiceArrow}>Chọn →</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() => {
                    setStep("email");
                    setChoices([]);
                    setSelectionToken("");
                    setCode("");
                    setError(null);
                  }}
                  style={styles.centerBtn}
                >
                  <Text style={styles.mutedLinkText}>Quay lại nhập email</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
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
    flexGrow: 1,
    padding: SPACING.lg,
    justifyContent: "center"
  },
  header: {
    marginBottom: SPACING.lg,
    gap: SPACING.xs
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.xs
  },
  badgeText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.text
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md
  },
  stepRow: {
    flexDirection: "row",
    gap: SPACING.xs
  },
  stepPill: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border
  },
  stepPillActive: {
    backgroundColor: COLORS.brandLight,
    borderColor: COLORS.brand
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  stepPillTextActive: {
    color: COLORS.brandDark,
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
  infoBox: {
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    gap: 4
  },
  infoText: {
    color: COLORS.brandDark,
    fontSize: 13,
    lineHeight: 18
  },
  infoEmail: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  },
  form: {
    gap: SPACING.md
  },
  field: {
    gap: 6
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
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
  otpInput: {
    letterSpacing: 8,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center"
  },
  primaryBtn: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryBtnText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "700"
  },
  btnDisabled: {
    opacity: 0.6
  },
  btnPressed: {
    opacity: 0.85
  },
  inlineActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: SPACING.xs
  },
  linkText: {
    color: COLORS.brand,
    fontSize: 13,
    fontWeight: "700"
  },
  mutedLinkText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "600"
  },
  choiceList: {
    gap: SPACING.sm
  },
  choiceCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.md
  },
  choiceInfo: {
    flex: 1,
    gap: 2
  },
  choiceCharity: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text
  },
  choiceSub: {
    fontSize: 12,
    color: COLORS.textMuted
  },
  choiceArrow: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.brand
  },
  centerBtn: {
    alignSelf: "center",
    paddingVertical: SPACING.xs
  }
});
