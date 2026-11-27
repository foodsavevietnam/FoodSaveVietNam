import { Stack, useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { COLORS, RADIUS, SPACING } from "../../src/theme/tokens";

function BuyerModeSwitchButton(): React.JSX.Element {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Chuyển về chế độ Người mua"
      onPress={() => router.replace("/(buyer)")}
      style={({ pressed }) => [styles.switchBtn, pressed && styles.switchBtnPressed]}
    >
      <Text style={styles.switchBtnText}>Về Người mua</Text>
    </Pressable>
  );
}

export default function VolunteerLayout(): React.JSX.Element {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.surface },
        headerTintColor: COLORS.text,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: COLORS.bg },
        headerRight: () => <BuyerModeSwitchButton />
      }}
    >
      <Stack.Screen name="index" options={{ title: "Tình nguyện viên MIO" }} />
      <Stack.Screen name="login" options={{ title: "Đăng nhập TNV" }} />
      <Stack.Screen name="task/[id]" options={{ title: "Chi tiết nhiệm vụ" }} />
    </Stack>
  );
}

const styles = StyleSheet.create({
  switchBtn: {
    backgroundColor: COLORS.brandLight,
    borderWidth: 1,
    borderColor: COLORS.brand,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADIUS.full
  },
  switchBtnPressed: {
    opacity: 0.8
  },
  switchBtnText: {
    color: COLORS.brandDark,
    fontSize: 12,
    fontWeight: "700"
  }
});
