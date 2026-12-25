import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Ticket,
  BarChart3,
  QrCode,
  LogOut,
  ChevronDown,
  Sparkles,
  UserCircle2,
  Compass,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWs } from '../context/WsContext';

export function Navbar() {
  const { user, demoAccounts, demoLogin, logout, setAuthModalOpen } = useAuth();
  const { connected } = useWs();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const navLink = (to: string, label: string, Icon: React.ElementType) => {
    const active = location.pathname === to || (to !== '/' && location.pathname.startsWith(to));
    return (
      <Link
        to={to}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs lg:text-sm font-medium whitespace-nowrap shrink-0 transition ${
          active
            ? 'bg-white/10 text-white'
            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
        }`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">{label}</span>
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#09090b]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 lg:gap-6 min-w-0">
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-500/20 shrink-0">
              <Ticket className="w-5 h-5 text-white -rotate-12 group-hover:rotate-0 transition-transform" />
            </div>
            <div className="leading-none whitespace-nowrap">
              <div className="font-display font-bold text-base tracking-tight text-white flex items-center gap-1.5">
                BookMySeat
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  AI
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 tracking-wide mt-0.5">
                INTELLIGENT TICKETING
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 shrink-0">
            {navLink('/', 'Discover', Compass)}
            {navLink('/bookings', 'My Tickets', Ticket)}
            {navLink('/verify', 'Verify QR', QrCode)}
            {navLink('/organizer', 'Analytics & Lab', BarChart3)}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Live WebSocket Status */}
          <div
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
              connected
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
            }`}
            title={connected ? 'Real-time WebSocket stream active' : 'Reconnecting to live stream...'}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            {connected ? 'Live' : 'Syncing'}
          </div>

          {user ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full bg-surface-850 border border-white/10 hover:border-white/20 transition"
              >
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-xs font-semibold text-zinc-100">{user.name.split(' ')[0]}</div>
                  <div className="text-[10px] text-zinc-400 truncate max-w-[110px]">
                    {user.personaLabel || user.city}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl glass-panel border border-white/10 shadow-2xl p-2 z-50">
                    <div className="px-3 py-2 border-b border-white/10 mb-1">
                      <p className="text-sm font-semibold text-white">{user.name}</p>
                      <p className="text-xs text-zinc-400">{user.email}</p>
                      <p className="text-[11px] text-rose-300 mt-1 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> {user.personaLabel || 'Member'} · {user.city}
                      </p>
                    </div>

                    <Link
                      to="/bookings"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-zinc-200 hover:bg-white/5"
                    >
                      <Ticket className="w-4 h-4 text-zinc-400" /> My Bookings & QR Passes
                    </Link>
                    <Link
                      to="/verify"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-zinc-200 hover:bg-white/5 md:hidden"
                    >
                      <QrCode className="w-4 h-4 text-zinc-400" /> Verify QR Ticket
                    </Link>
                    <Link
                      to="/organizer"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-zinc-200 hover:bg-white/5"
                    >
                      <BarChart3 className="w-4 h-4 text-zinc-400" /> Demand & Concurrency Lab
                    </Link>

                    <div className="border-t border-white/10 my-1.5 pt-1.5">
                      <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Switch AI Persona
                      </p>
                      {demoAccounts
                        .filter((a) => a.email !== user.email)
                        .map((acc) => (
                          <button
                            key={acc.id}
                            onClick={async () => {
                              await demoLogin(acc.email);
                              setMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-left hover:bg-white/5 transition"
                          >
                            <span
                              className="w-5 h-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                              style={{ backgroundColor: acc.avatarColor }}
                            >
                              {acc.name[0]}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-200 truncate">{acc.name}</div>
                              <div className="text-[10px] text-zinc-500 truncate">{acc.personaLabel}</div>
                            </div>
                          </button>
                        ))}
                    </div>

                    <button
                      onClick={() => {
                        logout();
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-rose-400 hover:bg-rose-500/10 border-t border-white/10 mt-1"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold transition shadow-lg shadow-rose-500/20"
            >
              <UserCircle2 className="w-4 h-4" />
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
