export const API_BASE = typeof window === 'undefined'
  ? (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8080')
  : '';

export const TOKEN_KEY = 'bms_v2_session_jwt';
export const CITY_KEY = 'bms_v2_city';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setSessionToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

export function getSavedCity(): string {
  if (typeof window === 'undefined') return 'All';
  return sessionStorage.getItem(CITY_KEY) || 'All';
}

export function saveCity(city: string) {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(CITY_KEY, city);
}

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers, cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined' && token && !path.startsWith('/api/v1/auth/login')) {
      setSessionToken(null);
      window.dispatchEvent(new CustomEvent('bms-session-expired'));
    }
    throw new ApiError(res.status, data.error || data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function downloadProtectedPdf(path: string, filename: string) {
  const token = getSessionToken();
  if (!token) throw new ApiError(401, 'Sign in required to download your ticket PDF.');
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.error || `PDF download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
