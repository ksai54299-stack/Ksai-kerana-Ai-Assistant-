import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, getInMemoryToken, setInMemoryToken } from '../lib/api';
import type {
  CashierPermissions,
  ShopkeeperExtendedProfile,
  ShopProfile,
  UserProfile,
} from '../types';

export interface RegisterShopkeeperPayload {
  fullName: string;
  shopName: string;
  mobile: string;
  email?: string;
  shopAddress: string;
  villageTownCity: string;
  shopCategory: string;
  openingDate: string;
  workingHours: string;
  availableCategories: string[];
  initialInventory: Array<{
    name: string;
    categoryName: string;
    unit: string;
    purchasePrice: number;
    sellingPrice: number;
    quantity: number;
    minStockLevel: number;
  }>;
  approxMonthlySales?: number;
  password: string;
}

interface AuthContextValue {
  loading: boolean;
  user: UserProfile | null;
  shop: ShopProfile | null;
  shopkeeperProfile: ShopkeeperExtendedProfile | null;
  permissions: CashierPermissions | null;
  unreadNotifications: number;
  registrationWelcome: string | null;
  clearRegistrationWelcome: () => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setThemeMode: (mode: 'light' | 'dark') => void;
  refreshProfile: () => Promise<void>;
  loginWithEmail: (identifier: string, password: string, rememberMe: boolean) => Promise<void>;
  registerShopkeeper: (payload: RegisterShopkeeperPayload) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  claimFounderAdmin: (payload: {
    fullName: string;
    email: string;
    password: string;
    passcode?: string;
  }) => Promise<void>;
  completeGoogleOnboarding: (payload: {
    fullName: string;
    shopName: string;
    shopLocation: string;
    phone: string;
  }) => Promise<void>;
  logout: (onAfterLogout?: () => void) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [shopkeeperProfile, setShopkeeperProfile] = useState<ShopkeeperExtendedProfile | null>(null);
  const [permissions, setPermissions] = useState<CashierPermissions | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [registrationWelcome, setRegistrationWelcome] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const applyThemeClass = useCallback((mode: 'light' | 'dark') => {
    setTheme(mode);
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const hasSession = Boolean(getInMemoryToken() || auth.currentUser);
      if (!hasSession) {
        setUser(null);
        setShop(null);
        setShopkeeperProfile(null);
        setPermissions(null);
        return;
      }
      const data = await apiRequest('/api/auth/me');
      setUser(data.user || null);
      setShop(data.shop || null);
      setShopkeeperProfile(data.shopkeeperProfile || null);
      setPermissions(data.permissions || null);
      setUnreadNotifications(Number(data.unreadNotifications || 0));
      if (data.user?.theme === 'dark' || data.user?.theme === 'light') {
        applyThemeClass(data.user.theme);
      }
    } catch {
      setUser(null);
      setShop(null);
      setShopkeeperProfile(null);
      setPermissions(null);
    }
  }, [applyThemeClass]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser || getInMemoryToken()) {
        await refreshProfile();
      } else {
        setUser(null);
        setShop(null);
        setShopkeeperProfile(null);
        setPermissions(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshProfile]);

  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyThemeClass(next);
    if (user) {
      apiRequest('/api/settings/profile', {
        method: 'PUT',
        body: JSON.stringify({
          preferredLanguage: user.preferredLanguage,
          preferredVoice: user.preferredVoice,
          theme: next,
        }),
      }).catch(() => {});
    }
  }, [theme, user, applyThemeClass]);

  const setThemeMode = useCallback(
    (mode: 'light' | 'dark') => {
      applyThemeClass(mode);
    },
    [applyThemeClass]
  );

  const loginWithEmail = async (identifier: string, password: string, rememberMe: boolean) => {
    const data = await apiRequest<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, email: identifier, password, rememberMe }),
    });
    setInMemoryToken(data.token);
    await refreshProfile();
  };

  const registerShopkeeper = async (payload: RegisterShopkeeperPayload) => {
    const data = await apiRequest<{
      token: string;
      shopCode?: string;
      welcomeMessage?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setInMemoryToken(data.token);
    if (data.welcomeMessage) {
      setRegistrationWelcome(data.welcomeMessage);
    }
    await refreshProfile();
  };

  const loginWithGoogle = async () => {
    setInMemoryToken(null);
    await signInWithPopup(auth, googleAuthProvider);
    await refreshProfile();
  };

  const claimFounderAdmin = async (payload: {
    fullName: string;
    email: string;
    password: string;
    passcode?: string;
  }) => {
    const data = await apiRequest<{ token: string }>('/api/auth/founder-claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setInMemoryToken(data.token);
    await refreshProfile();
  };

  const completeGoogleOnboarding = async (payload: {
    fullName: string;
    shopName: string;
    shopLocation: string;
    phone: string;
  }) => {
    await apiRequest('/api/auth/complete-google-onboarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshProfile();
  };

  const logout = async (onAfterLogout?: () => void) => {
    try {
      if (getInMemoryToken()) {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // Best-effort audit logging
    }
    setInMemoryToken(null);
    try {
      await fbSignOut(auth);
    } catch {
      // ignore if signed in via local session
    }
    setUser(null);
    setShop(null);
    setShopkeeperProfile(null);
    setPermissions(null);
    setRegistrationWelcome(null);
    onAfterLogout?.();
  };

  return (
    <AuthContext.Provider
      value={{
        loading,
        user,
        shop,
        shopkeeperProfile,
        permissions,
        unreadNotifications,
        registrationWelcome,
        clearRegistrationWelcome: () => setRegistrationWelcome(null),
        theme,
        toggleTheme,
        setThemeMode,
        refreshProfile,
        loginWithEmail,
        registerShopkeeper,
        loginWithGoogle,
        claimFounderAdmin,
        completeGoogleOnboarding,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
