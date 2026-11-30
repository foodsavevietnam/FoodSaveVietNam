import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { Link, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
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
import {
  DEFAULT_OAUTH_REDIRECT_URI,
  parseOAuthCallbackUrl
} from "../../src/services/authClient";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";

WebBrowser.maybeCompleteAuthSession();

type LoginMode = "email" | "phone";

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof MobileApiError) return err.message;
  if (err instanceof Error && err.message.trim().length > 0) return err.message;
  return fallback;
}

export default function LoginScreen(): React.JSX.Element {
  const router = useRouter();
  const {
    loginWithEmail,
    requestPhoneOtp,
    verifyPhoneOtp,
    startGoogleOAuth,
    completeOAuthCallback,
    signInWithAppleNative
  } = useAuth();

  const [mode, setMode] = useState<LoginMode>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);

  const [appleAvailable, setAppleAvailable] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (Platform.OS === "ios") {
      AppleAuthentication.isAvailableAsync()
        .then((available) => {
          if (active) setAppleAvailable(available);
        })
        .catch(() => {
          if (active) setAppleAvailable(false);
        });
    }
    return () => {
      active = false;
    };
  }, []);

  const navigateHome = (): void => {
    router.replace("/");
  };

  const handleEmailLogin = async (): Promise<void> => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Vui lòng nhập đầy đủ email/số điện thoại và mật khẩu.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await loginWithEmail(trimmedEmail, password);
      navigateHome();
    } catch (err) {
      setError(getErrorMessage(err, "Đăng nhập không thành công. Vui lòng thử lại."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async (): Promise<void> => {
    const trimmedPhone = phone.trim();
    if (trimmedPhone.length < 8) {
      setError("Vui lòng nhập số điện thoại hợp lệ (tối thiểu 8 chữ số).");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await requestPhoneOtp(trimmedPhone);
      setOtpSent(true);
      setOtpHint(`Đã gửi mã OTP 6 số đến ${res.phone}. Mã có hiệu lực trong ${Math.round(res.expires_in_seconds / 60)} phút.`);
    } catch (err) {
      setError(getErrorMessage(err, "Không thể gửi mã OTP. Vui lòng kiểm tra lại số điện thoại."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (): Promise<void> => {
    const trimmedPhone = phone.trim();
    const trimmedOtp = otp.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setError("Mã OTP phải gồm đúng 6 chữ số.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await verifyPhoneOtp(trimmedPhone, trimmedOtp);
      navigateHome();
    } catch (err) {
      setError(getErrorMessage(err, "Mã OTP không đúng hoặc đã hết hạn."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async (): Promise<void> => {
    setError(null);
    setSocialLoading("google");
    try {
      const { auth_url, redirect_to } = await startGoogleOAuth(DEFAULT_OAUTH_REDIRECT_URI);
      const result = await WebBrowser.openAuthSessionAsync(auth_url, redirect_to || DEFAULT_OAUTH_REDIRECT_URI);

      if (result.type === "cancel" || result.type === "dismiss") {
        return;
      }

      if (result.type !== "success" || !result.url) {
        setError("Không thể hoàn tất đăng nhập Google. Vui lòng thử lại.");
        return;
      }

      const tokens = parseOAuthCallbackUrl(result.url);
      if (!tokens) {
        setError("Phản hồi đăng nhập Google thiếu mã phiên. Vui lòng thử lại.");
        return;
      }

      await completeOAuthCallback(tokens);
      navigateHome();
    } catch (err) {
      setError(getErrorMessage(err, "Đăng nhập bằng Google thất bại."));
    } finally {
      setSocialLoading(null);
    }
  };

  const handleAppleLogin = async (): Promise<void> => {
    setError(null);
    setSocialLoading("apple");
    try {
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce
      );

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL
        ],
        nonce: hashedNonce
      });

      if (!credential.identityToken) {
        setError("Apple không trả về mã xác thực. Vui lòng thử lại.");
        return;
      }

      const fullNameParts = [
        credential.fullName?.givenName,
        credential.fullName?.middleName,
        credential.fullName?.familyName
      ].filter((part): part is string => Boolean(part && part.trim().length > 0));
      const fullName = fullNameParts.length > 0 ? fullNameParts.join(" ") : undefined;

      await signInWithAppleNative({
        identity_token: credential.identityToken,
        nonce: rawNonce,
        ...(fullName ? { full_name: fullName } : {})
      });
      navigateHome();
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED") {
        return;
      }
      setError(getErrorMessage(err, "Đăng nhập bằng Apple thất bại."));
    } finally {
      setSocialLoading(null);
    }
  };

  const isBusy = submitting || socialLoading !== null;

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
              <Text style={styles.brandPillText}>MIO · FoodSave Việt Nam</Text>
            </View>
            <Text style={styles.title}>Chào mừng trở lại</Text>
            <Text style={styles.subtitle}>
              Đăng nhập để săn thực phẩm chất lượng giảm sâu và giảm lãng phí mỗi ngày.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.modeSwitch}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === "email" }}
                onPress={() => {
                  setMode("email");
                  setError(null);
                }}
                style={[styles.modeTab, mode === "email" && styles.modeTabActive]}
              >
                <Text style={[styles.modeTabText, mode === "email" && styles.modeTabTextActive]}>
                  Email / Mật khẩu
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === "phone" }}
                onPress={() => {
                  setMode("phone");
                  setError(null);
                }}
                style={[styles.modeTab, mode === "phone" && styles.modeTabActive]}
              >
                <Text style={[styles.modeTabText, mode === "phone" && styles.modeTabTextActive]}>
                  Số điện thoại (OTP)
                </Text>
              </Pressable>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {mode === "email" ? (
              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.label}>Email hoặc số điện thoại</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="ban@example.com hoặc 0901234567"
                    placeholderTextColor={COLORS.textSubtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    editable={!isBusy}
                    style={styles.input}
                  />
                </View>

                <View style={styles.field}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Mật khẩu</Text>
                    <Pressable onPress={() => setShowPassword((prev) => !prev)}>
                      <Text style={styles.linkSmall}>{showPassword ? "Ẩn" : "Hiện"}</Text>
                    </Pressable>
                  </View>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={COLORS.textSubtle}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isBusy}
                    style={styles.input}
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() => void handleEmailLogin()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    isBusy && styles.buttonDisabled,
                    pressed && styles.buttonPressed
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={COLORS.surface} />
                  ) : (
                    <Text style={styles.primaryButtonText}>Đăng nhập</Text>
                  )}
                </Pressable>
              </View>
            ) : (
              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.label}>Số điện thoại</Text>
                  <TextInput
                    value={phone}
                    onChangeText={(value) => {
                      setPhone(value);
                      if (otpSent) {
                        setOtpSent(false);
                        setOtp("");
                        setOtpHint(null);
                      }
                    }}
                    placeholder="0901234567"
                    placeholderTextColor={COLORS.textSubtle}
                    keyboardType="phone-pad"
                    editable={!isBusy}
                    style={styles.input}
                  />
                </View>

                {otpHint ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoText}>{otpHint}</Text>
                  </View>
                ) : null}

                {otpSent ? (
                  <>
                    <View style={styles.field}>
                      <Text style={styles.label}>Mã xác thực OTP (6 chữ số)</Text>
                      <TextInput
                        value={otp}
                        onChangeText={setOtp}
                        placeholder="Nhập 6 chữ số"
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
                        styles.primaryButton,
                        isBusy && styles.buttonDisabled,
                        pressed && styles.buttonPressed
                      ]}
                    >
                      {submitting ? (
                        <ActivityIndicator color={COLORS.surface} />
                      ) : (
                        <Text style={styles.primaryButtonText}>Xác thực & Đăng nhập</Text>
                      )}
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      disabled={isBusy}
                      onPress={() => void handleRequestOtp()}
                      style={styles.resendButton}
                    >
                      <Text style={styles.linkSmall}>Gửi lại mã OTP</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => void handleRequestOtp()}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      isBusy && styles.buttonDisabled,
                      pressed && styles.buttonPressed
                    ]}
                  >
                    {submitting ? (
                      <ActivityIndicator color={COLORS.surface} />
                    ) : (
                      <Text style={styles.primaryButtonText}>Gửi mã OTP</Text>
                    )}
                  </Pressable>
                )}
              </View>
            )}

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>hoặc tiếp tục với</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.socialGroup}>
              <Pressable
                accessibilityRole="button"
                disabled={isBusy}
                onPress={() => void handleGoogleLogin()}
                style={({ pressed }) => [
                  styles.googleButton,
                  isBusy && styles.buttonDisabled,
                  pressed && styles.buttonPressed
                ]}
              >
                {socialLoading === "google" ? (
                  <ActivityIndicator color={COLORS.text} />
                ) : (
                  <Text style={styles.googleButtonText}>Tiếp tục với Google</Text>
                )}
              </Pressable>

              {Platform.OS === "ios" && appleAvailable ? (
                <View style={styles.appleWrap}>
                  {socialLoading === "apple" ? (
                    <View style={styles.appleLoadingBox}>
                      <ActivityIndicator color={COLORS.surface} />
                    </View>
                  ) : (
                    <AppleAuthentication.AppleAuthenticationButton
                      buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                      cornerRadius={RADIUS.md}
                      style={styles.appleButton}
                      onPress={() => void handleAppleLogin()}
                    />
                  )}
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Chưa có tài khoản MIO? </Text>
            <Link href="/(auth)/register" asChild>
              <Pressable accessibilityRole="link">
                <Text style={styles.footerLink}>Đăng ký ngay</Text>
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
    padding: SPACING.lg,
    justifyContent: "center"
  },
  header: {
    marginBottom: SPACING.xl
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
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: SPACING.xs
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textMuted
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  modeSwitch: {
    flexDirection: "row",
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.lg
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    alignItems: "center"
  },
  modeTabActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textMuted
  },
  modeTabTextActive: {
    color: COLORS.brandDark,
    fontWeight: "700"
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
  infoBox: {
    backgroundColor: COLORS.brandLight,
    borderRadius: RADIUS.sm,
    padding: SPACING.md
  },
  infoText: {
    color: COLORS.brandDark,
    fontSize: 13,
    lineHeight: 18
  },
  form: {
    gap: SPACING.md
  },
  field: {
    gap: 6
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  linkSmall: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.brand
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
    letterSpacing: 6,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center"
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
  resendButton: {
    alignSelf: "center",
    paddingVertical: SPACING.xs
  },
  buttonDisabled: {
    opacity: 0.6
  },
  buttonPressed: {
    opacity: 0.85
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginVertical: SPACING.lg
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border
  },
  dividerText: {
    fontSize: 12,
    color: COLORS.textSubtle,
    fontWeight: "600"
  },
  socialGroup: {
    gap: SPACING.md
  },
  googleButton: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center"
  },
  googleButtonText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "600"
  },
  appleWrap: {
    width: "100%"
  },
  appleButton: {
    width: "100%",
    height: 48
  },
  appleLoadingBox: {
    width: "100%",
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center"
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: SPACING.xl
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
