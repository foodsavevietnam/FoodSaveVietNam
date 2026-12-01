import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { ForceUpdateGate } from "../src/components/ForceUpdateGate";
import { AppConfigProvider } from "../src/context/AppConfigContext";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import { CartProvider } from "../src/context/CartContext";
import { resolveDeepLinkRoute } from "../src/services/pushClient";
import { registerVolunteerBackgroundLocationTask } from "../src/services/volunteerBackgroundGps";
import { COLORS } from "../src/theme/tokens";

registerVolunteerBackgroundLocationTask();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true
  })
});

function DeepLinkBridge(): null {
  const router = useRouter();

  useEffect(() => {
    const navigateFromUrl = (rawUrl: string | null | undefined): void => {
      if (!rawUrl) return;
      const route = resolveDeepLinkRoute(rawUrl);
      if (route) {
        router.push(route as never);
      }
    };

    void Linking.getInitialURL().then((url) => navigateFromUrl(url));
    const linkSub = Linking.addEventListener("url", (event) => navigateFromUrl(event.url));

    const notifSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { url?: unknown; appUrl?: unknown } | undefined;
      const target =
        (typeof data?.appUrl === "string" && data.appUrl) ||
        (typeof data?.url === "string" && data.url) ||
        null;
      navigateFromUrl(target);
    });

    return () => {
      linkSub.remove();
      notifSub.remove();
    };
  }, [router]);

  return null;
}

function AuthenticatedCartBridge({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { isAuthenticated } = useAuth();
  return <CartProvider autoLoad={isAuthenticated}>{children}</CartProvider>;
}

export default function RootLayout(): React.JSX.Element {
  return (
    <AppConfigProvider>
      <AuthProvider>
        <AuthenticatedCartBridge>
          <ForceUpdateGate>
            <StatusBar style="dark" />
            <DeepLinkBridge />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: COLORS.surface },
                headerTintColor: COLORS.text,
                headerTitleStyle: { fontWeight: "700" },
                contentStyle: { backgroundColor: COLORS.bg }
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="(buyer)" options={{ headerShown: false }} />
              <Stack.Screen name="(volunteer)" options={{ headerShown: false }} />
              <Stack.Screen name="(partner)" options={{ headerShown: false }} />
              <Stack.Screen name="(auth)/login" options={{ title: "Đăng nhập MIO" }} />
              <Stack.Screen name="(auth)/register" options={{ title: "Tạo tài khoản MIO" }} />
              <Stack.Screen name="account/delete" options={{ title: "Xóa tài khoản" }} />
              <Stack.Screen name="product/[id]" options={{ title: "Chi tiết ưu đãi" }} />
              <Stack.Screen name="store/[id]" options={{ title: "Cửa hàng" }} />
              <Stack.Screen name="order/[id]" options={{ headerShown: false }} />
            </Stack>
          </ForceUpdateGate>
        </AuthenticatedCartBridge>
      </AuthProvider>
    </AppConfigProvider>
  );
}
