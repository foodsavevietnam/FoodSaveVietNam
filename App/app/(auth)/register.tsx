import Constants from "expo-constants";
import { Link, useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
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
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";

const DEFAULT_TERMS_URL = "https://makeitorganized.netlify.app/dieu-khoan.html";
const DEFAULT_PRIVACY_URL = "https://makeitorganized.netlify.app/chinh-sach.html";

function validatePassword(pw: string): string | null {
  if (pw.length < 8) return "Mật khẩu cần ít nhất 8 ký tự.";
  if (!/[A-Z]/.test(pw)) return "Mật khẩu cần ít nhất 1 chữ cái viết hoa.";
  if (!/[a-z]/.test(pw)) return "Mật khẩu cần ít nhất 1 chữ cái viết thường.";
  if (!/[0-9]/.test(pw)) return "Mật khẩu cần ít nhất 1 chữ số.";
  return null;
}

export default function RegisterScreen(): React.JSX.Element {
  const router = useRouter();
  const { registerCustomer } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const extra = Constants.expoConfig?.extra as
    | { termsUrl?: string; privacyPolicyUrl?: string }
    | undefined;
  const termsUrl = extra?.termsUrl ?? DEFAULT_TERMS_URL;
  const privacyUrl = extra?.privacyPolicyUrl ?? DEFAULT_PRIVACY_URL;

  const openExternal = async (url: string): Promise<void> => {
    try {
      await Linking.openURL(url);
    } catch {
      // Bỏ qua nếu thiết bị không mở được trình duyệt
    }
  };

  const handleSubmit = async (): Promise<void> => {
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2) {
      setError("Vui lòng nhập họ và tên đầy đủ.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Địa chỉ email không hợp lệ.");
      return;
    }
    if (trimmedPhone.replace(/\D/g, "").length < 8) {
      setError("Số điện thoại không hợp lệ (tối thiểu 8 chữ số).");
      return;
    }
    const pwError = validatePassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    if (!termsAccepted) {
      setError("Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật để đăng ký.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await registerCustomer({
        full_name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
        marketing_opt_in: marketingOptIn,
        terms_accepted: true
      });
      router.replace("/");
    } catch (err) {
      if (err instanceof MobileApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message) {
        setError(err.message);
      } else {
        setError("Không thể tạo tài khoản lúc này. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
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
          <View style={styles.header}>
            <View style={styles.brandPill}>
              <Text style={styles.brandPillText}>Tài khoản Người mua MIO</Text>
            </View>
            <Text style={styles.title}>Tạo tài khoản mới</Text>
            <Text style={styles.subtitle}>
              Tiết kiệm đến 70% mỗi ngày khi giải cứu thực phẩm tươi ngon từ cửa hàng gần bạn.
            </Text>
          </View>

          <View style={styles.card}>
            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <View style={styles.field}>
                <Text style={styles.label}>Họ và tên</Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Nguyễn Văn An"
                  placeholderTextColor={COLORS.textSubtle}
                  editable={!submitting}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="an.nguyen@example.com"
                  placeholderTextColor={COLORS.textSubtle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  editable={!submitting}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Số điện thoại</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="0901234567"
                  placeholderTextColor={COLORS.textSubtle}
                  keyboardType="phone-pad"
                  editable={!submitting}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Mật khẩu</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Ít nhất 8 ký tự (gồm chữ hoa, chữ thường, số)"
                  placeholderTextColor={COLORS.textSubtle}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Xác nhận mật khẩu</Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Nhập lại mật khẩu"
                  placeholderTextColor={COLORS.textSubtle}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  style={styles.input}
                />
              </View>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: termsAccepted }}
                onPress={() => setTermsAccepted((prev) => !prev)}
                style={styles.checkboxRow}
              >
                <View style={[styles.checkboxBox, termsAccepted && styles.checkboxBoxChecked]}>
                  {termsAccepted ? <Text style={styles.checkboxTick}>✓</Text> : null}
                </View>
                <Text style={styles.checkboxLabel}>
                  Tôi đồng ý với{" "}
                  <Text style={styles.inlineLink} onPress={() => void openExternal(termsUrl)}>
                    Điều khoản sử dụng
                  </Text>{" "}
                  và{" "}
                  <Text style={styles.inlineLink} onPress={() => void openExternal(privacyUrl)}>
                    Chính sách bảo mật
                  </Text>{" "}
                  của MIO.
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: marketingOptIn }}
                onPress={() => setMarketingOptIn((prev) => !prev)}
                style={styles.checkboxRow}
              >
                <View style={[styles.checkboxBox, marketingOptIn && styles.checkboxBoxChecked]}>
                  {marketingOptIn ? <Text style={styles.checkboxTick}>✓</Text> : null}
                </View>
                <Text style={styles.checkboxLabel}>
                  Nhận thông báo ưu đãi Nhãn Đỏ và mã giảm giá mới (không bắt buộc).
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void handleSubmit()}
                style={({ pressed }) => [
                  styles.primaryButton,
                  submitting && styles.buttonDisabled,
                  pressed && styles.buttonPressed
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.surface} />
                ) : (
                  <Text style={styles.primaryButtonText}>Đăng ký tài khoản</Text>
                )}
              </Pressable>
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Đã có tài khoản MIO? </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable accessibilityRole="link">
                <Text style={styles.footerLink}>Đăng nhập</Text>
              </Pressable>
            </Link>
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
    padding: SPACING.lg
  },
  header: {
    marginBottom: SPACING.lg
  },
  brandPill: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.md
  },
  brandPillText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: SPACING.xs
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
    borderColor: COLORS.border
  },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    marginBottom: SPACING.md
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 18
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
  checkboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1
  },
  checkboxBoxChecked: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brand
  },
  checkboxTick: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "800"
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMuted
  },
  inlineLink: {
    color: COLORS.brand,
    fontWeight: "600",
    textDecorationLine: "underline"
  },
  primaryButton: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: SPACING.xs
  },
  primaryButtonText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "700"
  },
  buttonDisabled: {
    opacity: 0.6
  },
  buttonPressed: {
    opacity: 0.85
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: SPACING.xl,
    marginBottom: SPACING.lg
  },
  footerText: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  footerLink: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brand
  }
});
