import React, { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useAppConfig } from "../context/AppConfigContext";
import { COLORS, RADIUS, SPACING } from "../theme/tokens";

const IOS_STORE_URL =
  process.env.EXPO_PUBLIC_IOS_STORE_URL ?? "https://apps.apple.com/vn/search?term=MIO+FoodSave";
const ANDROID_STORE_URL =
  process.env.EXPO_PUBLIC_ANDROID_STORE_URL ??
  "https://play.google.com/store/apps/details?id=vn.mio.foodsave";

function getStoreUrl(): string {
  return Platform.OS === "ios" ? IOS_STORE_URL : ANDROID_STORE_URL;
}

export function ForceUpdateGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { config, loading, appVersion, platform, refreshConfig } = useAppConfig();
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const handleOpenStore = async (): Promise<void> => {
    const url = getStoreUrl();
    try {
      await Linking.openURL(url);
    } catch {
      // Bỏ qua nếu thiết bị giả lập không mở được cửa hàng ứng dụng
    }
  };

  const handleRetry = async (): Promise<void> => {
    setRetrying(true);
    try {
      await refreshConfig();
    } finally {
      setRetrying(false);
    }
  };

  if (config.maintenance_mode) {
    return (
      <SafeAreaView style={styles.blockedScreen}>
        <View style={styles.blockedCard}>
          <View style={[styles.badge, styles.badgeWarning]}>
            <Text style={styles.badgeWarningText}>BẢO TRÌ HỆ THỐNG</Text>
          </View>
          <Text style={styles.blockedTitle}>MIO đang nâng cấp hệ thống</Text>
          <Text style={styles.blockedDesc}>
            Hệ thống đang được bảo trì định kỳ để phục vụ bạn tốt hơn. Các đơn hàng đang mở vẫn được
            bảo toàn nguyên vẹn. Vui lòng quay lại sau ít phút.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={retrying || loading}
            onPress={() => void handleRetry()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
          >
            {retrying || loading ? (
              <ActivityIndicator color={COLORS.surface} />
            ) : (
              <Text style={styles.primaryButtonText}>Thử kết nối lại</Text>
            )}
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (config.update.required) {
    const minRequired = platform === "ios" ? config.min_version_ios : config.min_version_android;
    return (
      <SafeAreaView style={styles.blockedScreen}>
        <View style={styles.blockedCard}>
          <View style={[styles.badge, styles.badgeBrand]}>
            <Text style={styles.badgeBrandText}>CẬP NHẬT BẮT BUỘC</Text>
          </View>
          <Text style={styles.blockedTitle}>Cần cập nhật ứng dụng MIO</Text>
          <Text style={styles.blockedDesc}>
            Phiên bản hiện tại ({appVersion}) đã cũ và không còn tương thích. Vui lòng cập nhật lên
            phiên bản mới nhất ({config.latest_version}, tối thiểu {minRequired}) để tiếp tục đặt
            cứu thực phẩm an toàn.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleOpenStore()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.primaryButtonText}>
              {Platform.OS === "ios" ? "Cập nhật trên App Store" : "Cập nhật trên Google Play"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={retrying || loading}
            onPress={() => void handleRetry()}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.secondaryButtonText}>
              {retrying ? "Đang kiểm tra..." : "Kiểm tra lại"}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const showRecommendedBanner = config.update.recommended && !bannerDismissed;

  return (
    <View style={styles.wrapper}>
      {showRecommendedBanner ? (
        <SafeAreaView style={styles.bannerSafeArea}>
          <View style={styles.banner}>
            <View style={styles.bannerContent}>
              <Text style={styles.bannerTitle}>Đã có phiên bản MIO {config.latest_version}</Text>
              <Text style={styles.bannerSubtitle}>
                Cập nhật để trải nghiệm nhanh hơn và ổn định hơn.
              </Text>
            </View>
            <View style={styles.bannerActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleOpenStore()}
                style={({ pressed }) => [styles.bannerUpdateBtn, pressed && styles.buttonPressed]}
              >
                <Text style={styles.bannerUpdateText}>Cập nhật</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng thông báo cập nhật"
                onPress={() => setBannerDismissed(true)}
                style={({ pressed }) => [styles.bannerDismissBtn, pressed && styles.buttonPressed]}
              >
                <Text style={styles.bannerDismissText}>Để sau</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: COLORS.bg
  },
  content: {
    flex: 1
  },
  blockedScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.xl
  },
  blockedCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center"
  },
  badge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.lg
  },
  badgeBrand: {
    backgroundColor: COLORS.brandLight
  },
  badgeBrandText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6
  },
  badgeWarning: {
    backgroundColor: COLORS.warningLight
  },
  badgeWarningText: {
    color: COLORS.warning,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6
  },
  blockedTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center",
    marginBottom: SPACING.sm
  },
  blockedDesc: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textMuted,
    textAlign: "center",
    marginBottom: SPACING.xl
  },
  primaryButton: {
    width: "100%",
    backgroundColor: COLORS.brand,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryButtonText: {
    color: COLORS.surface,
    fontSize: 15,
    fontWeight: "700"
  },
  secondaryButton: {
    width: "100%",
    marginTop: SPACING.sm,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface
  },
  secondaryButtonText: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontWeight: "600"
  },
  buttonPressed: {
    opacity: 0.85
  },
  bannerSafeArea: {
    backgroundColor: COLORS.brandLight
  },
  banner: {
    backgroundColor: COLORS.brandLight,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md
  },
  bannerContent: {
    flex: 1
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.brandDark
  },
  bannerSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2
  },
  bannerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm
  },
  bannerUpdateBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.sm
  },
  bannerUpdateText: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: "700"
  },
  bannerDismissBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8
  },
  bannerDismissText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "600"
  }
});
