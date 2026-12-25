import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../api';
import type { DemoAccount, User } from '../types';

interface AuthContextValue {
  user: User | null;
  demoAccounts: DemoAccount[];
  loading: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (email: string) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; city: string; preferredGenres: string[]; budgetTier: string }) => Promise<void>;
  logout: () => void;
  updatePreferences: (payload: Partial<Pick<User, 'city' | 'preferredGenres' | 'preferredLanguages' | 'preferredFormats' | 'budgetTier'>>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
      .then((d) => setDemoAccounts(d.accounts))
      .catch(() => {});

    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ user: User }>('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
  }, []);

  const demoLogin = useCallback(async (email: string) => {
    const res = await apiFetch<{ token: string; user: User }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
  }, []);

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; city: string; preferredGenres: string[]; budgetTier: string }) => {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStoredToken(res.token);
      setUser(res.user);
      setAuthModalOpen(false);
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  const updatePreferences = useCallback(
    async (payload: Partial<Pick<User, 'city' | 'preferredGenres' | 'preferredLanguages' | 'preferredFormats' | 'budgetTier'>>) => {
      const res = await apiFetch<{ user: User }>('/api/auth/preferences', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        demoAccounts,
        loading,
        authModalOpen,
        setAuthModalOpen,
        login,
        demoLogin,
        register,
        logout,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
