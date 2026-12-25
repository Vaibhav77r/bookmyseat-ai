import React, { useState } from 'react';
import { X, Sparkles, Lock, Mail, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const GENRE_CHOICES = ['Sci-Fi', 'Thriller', 'Anime', 'Action', 'Comedy', 'Drama', 'Horror', 'Electronic', 'Indie', 'Rock', 'Theatre', 'Musical'];

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, demoAccounts, login, demoLogin, register } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Mumbai');
  const [genres, setGenres] = useState<string[]>(['Sci-Fi', 'Comedy']);
  const [budgetTier, setBudgetTier] = useState('mid');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!authModalOpen) return null;

  const toggleGenre = (g: string) => {
    setGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        toast.push('Welcome back!', 'Your AI recommendations are now personalized.', 'success');
      } else {
        await register({ name, email, password, city, preferredGenres: genres, budgetTier });
        toast.push('Account created!', 'Enjoy personalized seat & event intelligence.', 'success');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async (accEmail: string, label: string) => {
    setError('');
    setBusy(true);
    try {
      await demoLogin(accEmail);
      toast.push(`Signed in as ${label}`, 'AI taste profile switched instantly.', 'success');
    } catch (err: any) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-surface-900 border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              {mode === 'login' ? 'Sign in to BookMySeat AI' : 'Create your Account'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Unlock live seat locks, QR tickets & personalized AI picks
            </p>
          </div>
          <button
            onClick={() => setAuthModalOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-5">
          {/* Quick 1-click Demo Personas */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
              <Sparkles className="w-3.5 h-3.5" /> Quick Demo Personas (1-Click)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  disabled={busy}
                  onClick={() => handleDemo(acc.email, acc.name)}
                  className="text-left p-2.5 rounded-xl bg-surface-850 hover:bg-surface-800 border border-white/10 hover:border-rose-500/40 transition"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: acc.avatarColor }}
                    >
                      {acc.name[0]}
                    </span>
                    <span className="text-xs font-semibold text-white truncate">{acc.name.split(' ')[0]}</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 mt-1 truncate">{acc.personaLabel}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[11px] text-zinc-500 uppercase tracking-wider">or use email</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <div className="flex p-1 rounded-xl bg-surface-850 border border-white/5">
            <button
              onClick={() => setMode('login')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${mode === 'login' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Sign In
            </button>
            <button
              onClick={() => setMode('register')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${mode === 'register' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Maya Rao"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@bookmyseat.ai"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Demo pass: demo1234' : 'Min 4 characters'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                    >
                      <option>Mumbai</option>
                      <option>Bengaluru</option>
                      <option>Delhi</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 block mb-1">Budget Tier</label>
                    <select
                      value={budgetTier}
                      onChange={(e) => setBudgetTier(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                    >
                      <option value="budget">Value / Budget</option>
                      <option value="mid">Balanced</option>
                      <option value="premium">VIP / IMAX</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-zinc-400 block mb-1.5">Favorite Genres (for AI picks)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {GENRE_CHOICES.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGenre(g)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                          genres.includes(g)
                            ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                            : 'bg-surface-850 border-white/10 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 disabled:opacity-60 text-white text-sm font-semibold transition shadow-lg shadow-rose-500/20"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
