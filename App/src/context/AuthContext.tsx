import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MobileApiError, configureApiClient } from "../services/apiClient";
import {
  type AppleNativeSignInInput,
  type AppleSignInResult,
  type GoogleOAuthStartData,
  type PhoneOtpSentData,
  type RegisterCustomerInput,
  clearStoredSession,
  completeOAuthCallbackSession,
  fetchMyProfile,
  getStoredSession,
  loginWithEmail as loginWithEmailRequest,
  logout as logoutRequest,
  registerCustomer as registerCustomerRequest,
  requestPhoneOtp as requestPhoneOtpRequest,
  signInWithAppleNative as signInWithAppleNativeRequest,
  startGoogleOAuth as startGoogleOAuthRequest,
  verifyPhoneOtp as verifyPhoneOtpRequest
} from "../services/authClient";
import type { AuthSessionTokens, AuthUserProfile } from "../types/api";

export interface AuthContextValue {
  user: AuthUserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<AuthSessionTokens>;
  registerCustomer: (input: RegisterCustomerInput) => Promise<AuthSessionTokens>;
  requestPhoneOtp: (phone: string) => Promise<PhoneOtpSentData>;
  verifyPhoneOtp: (phone: string, token: string) => Promise<AuthSessionTokens>;
  startGoogleOAuth: (redirectTo?: string) => Promise<GoogleOAuthStartData>;
  completeOAuthCallback: (tokens: {
    access_token: string;
    refresh_token: string;
    expires_at?: number | null;
  }) => Promise<AuthUserProfile>;
  signInWithAppleNative: (input: AppleNativeSignInInput) => Promise<AppleSignInResult>;
  refreshProfile: () => Promise<AuthUserProfile | null>;
  logout: () => Promise<void>;
  clearLocalSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearLocalSession = useCallback(async (): Promise<void> => {
    await clearStoredSession();
    setUser(null);
  }, []);

  useEffect(() => {
    configureApiClient({
      onUnauthorized: () => {
        void clearLocalSession();
      }
    });
  }, [clearLocalSession]);

  useEffect(() => {
    let active = true;

    const bootstrap = async (): Promise<void> => {
      try {
        const stored = await getStoredSession();
        if (!active) return;

        if (!stored.accessToken) {
          setUser(null);
          return;
        }

        if (stored.user) {
          setUser(stored.user);
        }

        try {
          const freshProfile = await fetchMyProfile();
          if (active) setUser(freshProfile);
        } catch (err) {
          if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
            await clearStoredSession();
            if (active) setUser(null);
          }
          // Giữ lại hồ sơ đã lưu khi ngoại tuyến để người dùng vẫn xem được QR đơn hàng đã lưu
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<AuthSessionTokens> => {
    const session = await loginWithEmailRequest(email, password);
    setUser(session.user);
    return session;
  }, []);

  const registerCustomer = useCallback(async (input: RegisterCustomerInput): Promise<AuthSessionTokens> => {
    const session = await registerCustomerRequest(input);
    setUser(session.user);
    return session;
  }, []);

  const requestPhoneOtp = useCallback(async (phone: string): Promise<PhoneOtpSentData> => {
    return requestPhoneOtpRequest(phone);
  }, []);

  const verifyPhoneOtp = useCallback(async (phone: string, token: string): Promise<AuthSessionTokens> => {
    const session = await verifyPhoneOtpRequest(phone, token);
    setUser(session.user);
    return session;
  }, []);

  const startGoogleOAuth = useCallback(async (redirectTo?: string): Promise<GoogleOAuthStartData> => {
    return startGoogleOAuthRequest(redirectTo);
  }, []);

  const completeOAuthCallback = useCallback(
    async (tokens: {
      access_token: string;
      refresh_token: string;
      expires_at?: number | null;
    }): Promise<AuthUserProfile> => {
      const profile = await completeOAuthCallbackSession(tokens);
      setUser(profile);
      return profile;
    },
    []
  );

  const signInWithAppleNative = useCallback(async (input: AppleNativeSignInInput): Promise<AppleSignInResult> => {
    const result = await signInWithAppleNativeRequest(input);
    setUser(result.user);
    return result;
  }, []);

  const refreshProfile = useCallback(async (): Promise<AuthUserProfile | null> => {
    try {
      const profile = await fetchMyProfile();
      setUser(profile);
      return profile;
    } catch (err) {
      if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
        await clearLocalSession();
      }
      return null;
    }
  }, [clearLocalSession]);

  const logout = useCallback(async (): Promise<void> => {
    await logoutRequest();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      loginWithEmail,
      registerCustomer,
      requestPhoneOtp,
      verifyPhoneOtp,
      startGoogleOAuth,
      completeOAuthCallback,
      signInWithAppleNative,
      refreshProfile,
      logout,
      clearLocalSession
    }),
    [
      user,
      isLoading,
      loginWithEmail,
      registerCustomer,
      requestPhoneOtp,
      verifyPhoneOtp,
      startGoogleOAuth,
      completeOAuthCallback,
      signInWithAppleNative,
      refreshProfile,
      logout,
      clearLocalSession
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth phải được dùng bên trong AuthProvider");
  }
  return ctx;
}
