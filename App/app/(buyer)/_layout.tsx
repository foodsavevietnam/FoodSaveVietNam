import { Tabs } from "expo-router";
import React from "react";
import { Text } from "react-native";
import { useCart } from "../../src/context/CartContext";
import { COLORS } from "../../src/theme/tokens";

function TabGlyph({ symbol, focused }: { symbol: string; focused: boolean }): React.JSX.Element {
  return <Text style={{ fontSize: 18, opacity: focused ? 1 : 0.6 }}>{symbol}</Text>;
}

export default function BuyerTabsLayout(): React.JSX.Element {
  const { itemCount } = useCart();

  return (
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
        headerTitleStyle: { fontWeight: "700" }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Khám phá",
          headerTitle: "MIO · Cứu thực phẩm",
          tabBarIcon: ({ focused }) => <TabGlyph symbol="🥗" focused={focused} />
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: "Bản đồ",
          headerTitle: "Cửa hàng gần bạn",
          tabBarIcon: ({ focused }) => <TabGlyph symbol="📍" focused={focused} />
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: "Giỏ hàng",
          headerTitle: "Giỏ hàng & Thanh toán",
          tabBarBadge: itemCount > 0 ? (itemCount > 99 ? "99+" : itemCount) : undefined,
          tabBarIcon: ({ focused }) => <TabGlyph symbol="🛒" focused={focused} />
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Đơn hàng",
          headerTitle: "Đơn hàng của tôi",
          tabBarIcon: ({ focused }) => <TabGlyph symbol="🧾" focused={focused} />
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Tài khoản",
          headerTitle: "Tài khoản & Tác động xanh",
          tabBarIcon: ({ focused }) => <TabGlyph symbol="👤" focused={focused} />
        }}
      />
    </Tabs>
  );
}
