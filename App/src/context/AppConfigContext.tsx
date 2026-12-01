import Constants from "expo-constants";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { configureApiClient } from "../services/apiClient";
import {
  DEFAULT_OFFLINE_APP_CONFIG,
  fetchAppConfig,
  getAvailablePaymentMethods
} from "../services/appConfigClient";
import type { AppConfigData, MobilePlatform, PaymentMethod } from "../types/api";

export interface AppConfigContextValue {
  config: AppConfigData;
  loading: boolean;
  appVersion: string;
  platform: MobilePlatform;
  availablePaymentMethods: PaymentMethod[];
  refreshConfig: () => Promise<AppConfigData>;
}

const AppConfigContext = createContext<AppConfigContextValue | null>(null);

function resolveAppVersion(): string {
  const version = Constants.expoConfig?.version;
  return typeof version === "string" && version.trim().length > 0 ? version.trim() : "1.0.0";
}

function resolvePlatform(): MobilePlatform {
  return Platform.OS === "android" ? "android" : "ios";
}

function resolveApiBaseUrl(): string | undefined {
  const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
  return typeof extra?.apiBaseUrl === "string" && extra.apiBaseUrl.trim().length > 0
    ? extra.apiBaseUrl.trim()
    : undefined;
}

export function AppConfigProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const appVersion = useMemo(resolveAppVersion, []);
  const platform = useMemo(resolvePlatform, []);
  const [config, setConfig] = useState<AppConfigData>(DEFAULT_OFFLINE_APP_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const baseUrl = resolveApiBaseUrl();
    configureApiClient({
      ...(baseUrl ? { baseUrl } : {}),
      appVersion,
      platform
    });
  }, [appVersion, platform]);

  const refreshConfig = useCallback(async (): Promise<AppConfigData> => {
    setLoading(true);
    try {
      const next = await fetchAppConfig();
      setConfig(next);
      return next;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const availablePaymentMethods = useMemo(
    () => getAvailablePaymentMethods(config),
    [config]
  );

  const value = useMemo<AppConfigContextValue>(
    () => ({
      config,
      loading,
      appVersion,
      platform,
      availablePaymentMethods,
      refreshConfig
    }),
    [config, loading, appVersion, platform, availablePaymentMethods, refreshConfig]
  );

  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
}

export function useAppConfig(): AppConfigContextValue {
  const ctx = useContext(AppConfigContext);
  if (!ctx) {
    throw new Error("useAppConfig phải được dùng bên trong AppConfigProvider");
  }
  return ctx;
}
