import { Tabs, useRouter } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";
import type { AuthUserProfile } from "../../src/types/api";

export function isPartnerRoleAllowed(user: AuthUserProfile | null | undefined): boolean {
  return Boolean(user && (user.role === "partner" || user.role === "admin"));
}

function TabGlyph({ symbol, focused }: { symbol: string; focused: boolean }): React.JSX.Element {
  return <Text style={{ fontSize: 18, opacity: focused ? 1 : 0.58 }}>{symbol}</Text>;
}

function BuyerModeSwitchButton(): React.JSX.Element {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quay lại chế độ MIO Người mua"
      onPress={() => router.replace("/(buyer)")}
      style={({ pressed }) => [styles.switchBtn, pressed && styles.btnPressed]}
    >
      <Text style={styles.switchBtnText}>Về Người mua</Text>
    </Pressable>
  );
}

export function PartnerRoleGate({
  children
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <ActivityIndicator size="large" color={COLORS.brand} />
        <Text style={styles.loadingText}>Đang kiểm tra quyền truy cập Cửa hàng...</Text>
      </SafeAreaView>
    );
  }

  if (!isAuthenticated || !isPartnerRoleAllowed(user)) {
    return (
      <SafeAreaView style={styles.gateContainer}>
        <View style={styles.gateCard}>
          <View style={styles.gateBadge}>
            <Text style={styles.gateBadgeText}>MIO PARTNER · VẬN HÀNH QUẦY</Text>
          </View>

          <Text style={styles.gateTitle}>Cần đăng nhập tài khoản Cửa hàng</Text>

          <Text style={styles.gateDesc}>
            Không gian vận hành tại quầy (nhận đơn tức thì, quét QR giao hàng & bàn giao TNV, cập
            nhật món nhanh, phản hồi khiếu nại và ví rút tiền bảo mật sinh trắc học) chỉ dành cho
            tài khoản Đối tác cửa hàng hoặc Quản trị viên.
          </Text>

          {isAuthenticated && user ? (
            <View style={styles.currentRoleBox}>
              <Text style={styles.currentRoleText}>
                Tài khoản hiện tại ({user.email || user.phone || user.full_name || "MIO"}) đang ở
                vai trò <Text style={styles.currentRoleBold}>{user.role}</Text>. Vui lòng đăng nhập
                bằng tài khoản Đối tác cửa hàng.
              </Text>
            </View>
          ) : null}

          <Text style={styles.webNoteText}>
            Lưu ý: Đăng ký mở cửa hàng mới, duyệt hồ sơ pháp lý / eKYC, Marketing Studio và Báo cáo
            phân tích chuyên sâu được thực hiện trên cổng Web MIO Partner.
          </Text>

          <View style={styles.gateActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/(auth)/login")}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.primaryBtnText}>Đăng nhập tài khoản Cửa hàng</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace("/(buyer)")}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.secondaryBtnText}>Quay lại MIO Người mua</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return <>{children}</>;
}

export default function PartnerTabsLayout(): React.JSX.Element {
  return (
    <PartnerRoleGate>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: COLORS.brand,
          tabBarInactiveTintColor: COLORS.textMuted,
          tabBarStyle: {
            backgroundColor: COLORS.surface,
            borderTopColor: COLORS.border
          },
          headerStyle: { backgroundColor: COLORS.surface },
          headerTintColor: COLORS.text,
          headerTitleStyle: { fontWeight: "700" },
          headerRightContainerStyle: { paddingRight: SPACING.md },
          headerRight: () => <BuyerModeSwitchButton />
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Đơn hàng",
            headerTitle: "Quầy Đơn hàng · MIO Partner",
            tabBarIcon: ({ focused }) => <TabGlyph symbol="🧾" focused={focused} />
          }}
        />
        <Tabs.Screen
          name="scan"
          options={{
            title: "Quét QR",
            headerTitle: "Quét QR Giao hàng & TNV",
            tabBarIcon: ({ focused }) => <TabGlyph symbol="📷" focused={focused} />
          }}
        />
        <Tabs.Screen
          name="products"
          options={{
            title: "Sản phẩm",
            headerTitle: "Sản phẩm tại quầy",
            tabBarIcon: ({ focused }) => <TabGlyph symbol="🍱" focused={focused} />
          }}
        />
        <Tabs.Screen
          name="complaints"
          options={{
            title: "Khiếu nại",
            headerTitle: "Phản hồi khiếu nại",
            tabBarIcon: ({ focused }) => <TabGlyph symbol="💬" focused={focused} />
          }}
        />
        <Tabs.Screen
          name="wallet"
          options={{
            title: "Ví tiền",
            headerTitle: "Ví đối tác & Rút tiền",
            tabBarIcon: ({ focused }) => <TabGlyph symbol="🔐" focused={focused} />
          }}
        />
      </Tabs>
    </PartnerRoleGate>
  );
}

const styles = StyleSheet.create({
  centerScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.md
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textMuted
  },
  gateContainer: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: "center",
    padding: SPACING.lg
  },
  gateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    gap: SPACING.md
  },
  gateBadge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.brandLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full
  },
  gateBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.brandDark,
    letterSpacing: 0.4
  },
  gateTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text
  },
  gateDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted
  },
  currentRoleBox: {
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: RADIUS.sm,
    padding: SPACING.md
  },
  currentRoleText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.labelYellowText
  },
  currentRoleBold: {
    fontWeight: "800"
  },
  webNoteText: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSubtle
  },
  gateActions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs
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
    fontWeight: "700"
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
  switchBtn: {
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADIUS.full
  },
  switchBtnText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  },
  btnPressed: {
    opacity: 0.82
  }
});
