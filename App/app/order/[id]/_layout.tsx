import { Stack } from "expo-router";
import React from "react";
import { COLORS } from "../../../src/theme/tokens";

export default function OrderDetailStackLayout(): React.JSX.Element {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.surface },
        headerTintColor: COLORS.text,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: COLORS.bg }
      }}
    >
      <Stack.Screen name="index" options={{ title: "Chi tiết đơn hàng" }} />
      <Stack.Screen name="chat" options={{ title: "Nhắn cửa hàng & ETA" }} />
      <Stack.Screen name="complaint" options={{ title: "Gửi khiếu nại" }} />
    </Stack>
  );
}
