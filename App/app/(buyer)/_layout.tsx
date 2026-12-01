import { Tabs } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useCart } from "../../src/context/CartContext";
import { COLORS, RADIUS } from "../../src/theme/tokens";

function PillIconWrap({ focused, children }: { focused: boolean; children: React.ReactNode }): React.JSX.Element {
  return <View style={[styles.pillWrap, focused && styles.pillWrapActive]}>{children}</View>;
}

function LeafExploreIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9}>
      <Path d="M17 3C11 3 5 7 5 14c0 3 2 6 5 7 7 0 11-6 11-12 0-3-1.5-5-4-6z" strokeLinejoin="round" />
      <Path d="M5 21L14 12" strokeLinecap="round" />
    </Svg>
  );
}

function GatherBagIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9}>
      <Path d="M6 7h12l1 13H5L6 7z" strokeLinejoin="round" />
      <Path d="M9 7V5a3 3 0 016 0v2M9.5 13h5M12 10.5v5" strokeLinecap="round" />
    </Svg>
  );
}

function FavStoreIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9}>
      <Path d="M12 20.4s-6.8-4.2-6.8-9.8A4.2 4.2 0 0112 7.2a4.2 4.2 0 016.8 3.4c0 5.6-6.8 9.8-6.8 9.8z" strokeLinejoin="round" />
    </Svg>
  );
}

function AlertsBellIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9}>
      <Path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" strokeLinejoin="round" />
      <Path d="M13.7 21a2 2 0 01-3.4 0" strokeLinecap="round" />
    </Svg>
  );
}

function GreenPassportIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9}>
      <Circle cx={12} cy={8} r={3.8} />
      <Path d="M4.5 20c1.8-3.4 4.6-5 7.5-5s5.7 1.6 7.5 5" strokeLinecap="round" />
    </Svg>
  );
}

export default function BuyerTabsLayout(): React.JSX.Element {
  const { itemCount } = useCart();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: COLORS.brand,
        tabBarInactiveTintColor: COLORS.textSubtle,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "700"
        },
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          height: 62,
          paddingTop: 4,
          paddingBottom: 8
        },
        headerStyle: { backgroundColor: COLORS.surface },
        headerTintColor: COLORS.text,
        headerTitleStyle: { fontWeight: "800", fontSize: 16.5 }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Khám phá",
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <PillIconWrap focused={focused}>
              <LeafExploreIcon color={color} />
            </PillIconWrap>
          )
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Chuyến gom",
          headerTitle: "Chuyến gom của bạn",
          tabBarIcon: ({ color, focused }) => (
            <PillIconWrap focused={focused}>
              <GatherBagIcon color={color} />
            </PillIconWrap>
          )
        }}
      />
      <Tabs.Screen
        name="likes"
        options={{
          title: "Quán quen",
          headerTitle: "Quán quen đã lưu",
          tabBarIcon: ({ color, focused }) => (
            <PillIconWrap focused={focused}>
              <FavStoreIcon color={color} />
            </PillIconWrap>
          )
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Tin báo",
          headerTitle: "Tin báo & Tác động xanh",
          tabBarIcon: ({ color, focused }) => (
            <PillIconWrap focused={focused}>
              <AlertsBellIcon color={color} />
            </PillIconWrap>
          )
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Hồ sơ xanh",
          headerTitle: "Hộ chiếu xanh MIO",
          tabBarIcon: ({ color, focused }) => (
            <PillIconWrap focused={focused}>
              <GreenPassportIcon color={color} />
            </PillIconWrap>
          )
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          href: null,
          title: "Bản đồ xanh",
          headerTitle: "Bản đồ cửa hàng quanh bạn"
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          href: null,
          title: "Giỏ gom",
          headerTitle: `Lộ trình Chuyến gom (${itemCount})`
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pillWrap: {
    paddingHorizontal: 11,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center"
  },
  pillWrapActive: {
    backgroundColor: COLORS.brandLight
  }
});
