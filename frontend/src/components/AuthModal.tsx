'use client';
import React, { useEffect, useState } from 'react';
import { X, LogIn, UserPlus, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore, AuthUser } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Delhi', 'Hyderabad', 'Chennai'];

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, login, register, demoLogin, sessionNotice, clearNotice } = useAuthStore();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Pune');
  const [interests, setInterests] = useState('Sci-Fi, Thriller');
  const [referralCode, setReferralCode] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<AuthUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!authModalOpen) return;
    setErr('');
    api<{ accounts: AuthUser[] }>('/api/v1/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts || []))
      .catch(() => setDemoAccounts([])); // Hidden automatically outside local profile
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await login(email.trim(), password);
    } catch (ex: any) {
      setErr(ex.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const submitRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        city,
        interests: interests.trim(),
        referralCode: referralCode.trim() || undefined,
      });
    } catch (ex: any) {
      setErr(ex.message || 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const pickDemo = async (demoEmail: string) => {
    setBusy(true);
    setErr('');
    try {
      await demoLogin(demoEmail);
    } catch (ex: any) {
      setErr(ex.message || 'Demo login unavailable.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'login' ? 'Sign in to BookMySeat AI' : 'Create BookMySeat AI account'}
        className="w-full max-w-md rounded-2xl border border-[#2b2b37] bg-[#15151e] p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-[#faf9fc]">
              {tab === 'login' ? 'Sign in' : 'Create account'}
            </h2>
            <p className="text-xs text-[#aaaaba] mt-0.5">Session tokens stay isolated to this browser tab.</p>
          </div>
          <button
            onClick={() => { clearNotice(); setAuthModalOpen(false); }}
            aria-label="Close sign-in dialog"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2b2b37] text-[#aaaaba] hover:text-[#faf9fc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-1">
          <button
            type="button"
            onClick={() => { setTab('login'); setErr(''); }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              tab === 'login' ? 'bg-[#ff5665] text-white' : 'text-[#aaaaba] hover:text-[#faf9fc]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" /> Sign in
          </button>
          <button
            type="button"
            onClick={() => { setTab('register'); setErr(''); }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              tab === 'register' ? 'bg-[#ff5665] text-white' : 'text-[#aaaaba] hover:text-[#faf9fc]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" /> Register
          </button>
        </div>

        {(err || sessionNotice) && (
          <div className="flex items-start gap-2 rounded-xl border border-[#ff5665]/45 bg-[#ff5665]/10 p-3 text-xs text-[#ffd5d9]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{err || sessionNotice}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form onSubmit={submitLogin} className="space-y-3">
            <div>
              <label htmlFor="auth-email" className="block text-xs text-[#aaaaba] mb-1">Email</label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-xs text-[#aaaaba] mb-1">Password</label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 10 characters"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full min-h-[44px]">
              {busy ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitRegister} className="space-y-3">
            <div>
              <label htmlFor="reg-name" className="block text-xs text-[#aaaaba] mb-1">Display name</label>
              <input
                id="reg-name"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-xs text-[#aaaaba] mb-1">Email</label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-xs text-[#aaaaba] mb-1">Password (min 10 chars, max 72 bytes)</label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Strong passphrase"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-city" className="block text-xs text-[#aaaaba] mb-1">Preferred city</label>
                <select
                  id="reg-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 text-sm text-[#faf9fc]"
                >
                  {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="reg-ref" className="block text-xs text-[#aaaaba] mb-1">Referral code (optional)</label>
                <input
                  id="reg-ref"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="PRIYA-DEMO2"
                  className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 text-sm font-mono text-[#faf9fc]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="reg-interests" className="block text-xs text-[#aaaaba] mb-1">Interests (comma-separated)</label>
              <input
                id="reg-interests"
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                placeholder="Sci-Fi, Indie, Comedy"
                className="w-full min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3.5 text-sm text-[#faf9fc]"
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full min-h-[44px]">
              {busy ? 'Creating account...' : 'Create account'}
            </Button>
          </form>
        )}

        {demoAccounts.length > 0 && (
          <div className="border-t border-[#2b2b37] pt-4 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#aaaaba]">
              Local Sandbox Accounts (explicit click only)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={busy}
                  onClick={() => pickDemo(acc.email)}
                  className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 py-2 text-left hover:border-[#ff5665]/60 transition"
                >
                  <div className="text-xs font-semibold text-[#faf9fc] truncate">{acc.name}</div>
                  <div className="text-[10px] text-[#aaaaba]">{acc.role} · {acc.city}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
