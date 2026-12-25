'use client';
import { create } from 'zustand';
import { QueryClient } from '@tanstack/react-query';
import { api, getSessionToken, setSessionToken } from '@/lib/api';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ORGANIZER' | 'ADMIN' | string;
  city: string;
  avatarColor: string;
  personaLabel?: string;
  preferredGenres?: string | string[];
  referralCode?: string;
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  hydrated: boolean;
  sessionNotice: string | null;
  authModalOpen: boolean;
  queryClient: QueryClient | null;
  setQueryClient: (qc: QueryClient) => void;
  setAuthModalOpen: (open: boolean) => void;
  clearNotice: () => void;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    interests: string;
    referralCode?: string;
  }) => Promise<AuthUser>;
  demoLogin: (email: string) => Promise<AuthUser>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  hydrated: false,
  sessionNotice: null,
  authModalOpen: false,
  queryClient: null,
  setQueryClient: (qc) => set({ queryClient: qc }),
  setAuthModalOpen: (open) => set({ authModalOpen: open }),
  clearNotice: () => set({ sessionNotice: null }),
  hydrate: async () => {
    if (typeof window === 'undefined') return;
    const token = getSessionToken();
    if (!token) {
      set({ user: null, token: null, hydrated: true });
      return;
    }
    try {
      const res = await api<{ user: AuthUser }>('/api/v1/auth/me');
      set({ user: res.user, token, hydrated: true, sessionNotice: null });
    } catch {
      setSessionToken(null);
      get().queryClient?.clear();
      set({ user: null, token: null, hydrated: true, sessionNotice: 'Your session expired. Please sign in again.' });
    }
  },
  login: async (email, password) => {
    const res = await api<{ token: string; user: AuthUser }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    get().queryClient?.clear();
    setSessionToken(res.token);
    set({ user: res.user, token: res.token, hydrated: true, sessionNotice: null, authModalOpen: false });
    return res.user;
  },
  register: async (payload) => {
    const res = await api<{ token: string; user: AuthUser }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    get().queryClient?.clear();
    setSessionToken(res.token);
    set({ user: res.user, token: res.token, hydrated: true, sessionNotice: null, authModalOpen: false });
    return res.user;
  },
  demoLogin: async (email) => {
    const res = await api<{ token: string; user: AuthUser }>('/api/v1/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    get().queryClient?.clear();
    setSessionToken(res.token);
    set({ user: res.user, token: res.token, hydrated: true, sessionNotice: null, authModalOpen: false });
    return res.user;
  },
  logout: () => {
    api('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
    setSessionToken(null);
    get().queryClient?.clear();
    set({ user: null, token: null, sessionNotice: null });
  },
}));
