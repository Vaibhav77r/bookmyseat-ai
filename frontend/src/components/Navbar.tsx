'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Ticket, Zap, ShieldAlert, TrendingUp, Users, Activity, QrCode, Compass, Clock, LogOut, LogIn, Plug,
} from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { createInventorySocket } from '@/lib/checkout';
import { cn } from '@/lib/utils';

const CUSTOMER_LINKS = [
  { href: '/', label: 'Discover', Icon: Compass },
  { href: '/flash-sale', label: 'Flash Sale', Icon: Zap },
  { href: '/group', label: 'Groups', Icon: Users },
  { href: '/waitlist', label: 'Waitlist', Icon: Clock },
  { href: '/tickets', label: 'My Tickets', Icon: Ticket },
];

const STAFF_LINKS = [
  { href: '/verify', label: 'Scanner', Icon: QrCode },
  { href: '/organizer/pricing', label: 'Pricing', Icon: TrendingUp },
];

const ADMIN_LINKS = [
  { href: '/admin/fraud', label: 'Fraud', Icon: ShieldAlert },
  { href: '/admin/observability', label: 'Observe', Icon: Activity },
  { href: '/integrations', label: 'Integrations', Icon: Plug },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, logout, setAuthModalOpen } = useAuthStore();
  const [wsLive, setWsLive] = useState(false);

  useEffect(() => {
    return createInventorySocket(() => {}, setWsLive);
  }, []);

  const role = (user?.role || '').toUpperCase();
  const isStaff = role === 'ORGANIZER' || role === 'ADMIN';
  const isAdmin = role === 'ADMIN';
  const staffLinks = [
    ...(isStaff ? STAFF_LINKS : []),
    ...(isAdmin ? ADMIN_LINKS : []),
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-[#2b2b37] bg-[#0b0b10]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ff5665] text-white">
            <Ticket className="h-5 w-5" />
          </div>
          <div className="leading-none whitespace-nowrap">
            <div className="font-display text-sm font-bold text-[#faf9fc]">BookMySeat AI</div>
            <div className="text-[10px] tracking-wider text-[#aaaaba] mt-0.5">CINEMA &amp; LIVE EVENTS</div>
          </div>
        </Link>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
          {CUSTOMER_LINKS.map(({ href, label, Icon }) => {
            const active = pathname === href || (href !== '/' && pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition border',
                  active
                    ? 'bg-[#ff5665]/15 text-[#faf9fc] border-[#ff5665]/40'
                    : 'border-transparent text-[#aaaaba] hover:bg-[#15151e] hover:text-[#faf9fc]'
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <span
            aria-label={wsLive ? 'Live inventory stream connected' : 'Live inventory polling fallback active'}
            className={cn(
              'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap',
              wsLive
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-[#2b2b37] bg-[#15151e] text-[#aaaaba]'
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', wsLive ? 'bg-emerald-400' : 'bg-amber-400')} />
            {wsLive ? 'Live' : 'Syncing'}
          </span>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/tickets"
                className="flex items-center gap-2 rounded-full border border-[#2b2b37] bg-[#15151e] px-2.5 py-1.5 text-xs hover:border-[#ff5665]/50 transition"
              >
                <span
                  className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                  style={{ background: user.avatarColor || '#ff5665' }}
                >
                  {user.name[0]}
                </span>
                <span className="hidden sm:inline font-medium text-[#faf9fc] whitespace-nowrap">{user.name.split(' ')[0]}</span>
                {isStaff && (
                  <span className="hidden sm:inline rounded bg-[#ff5665]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#ff8d97]">
                    {role}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2b2b37] text-[#aaaaba] hover:border-[#ff5665]/50 hover:text-[#ff5665]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#ff5665] px-4 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#ff6d7a] transition"
            >
              <LogIn className="h-3.5 w-3.5" /> Sign in
            </button>
          )}
        </div>
      </div>

      {/* Role-gated staff / admin sub-bar (cleanly prevents header crowding at all desktop & tablet widths) */}
      {staffLinks.length > 0 && (
        <div className="border-t border-[#2b2b37] bg-[#15151e]/80">
          <nav
            aria-label="Staff navigation"
            className="mx-auto flex max-w-[1240px] items-center gap-1.5 overflow-x-auto px-4 py-1.5 sm:px-6"
          >
            <span className="mr-1 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#aaaaba]">
              {isAdmin ? 'Admin' : 'Staff'} Console:
            </span>
            {staffLinks.map(({ href, label, Icon }) => {
              const active = pathname === href || pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium transition border',
                    active
                      ? 'bg-[#ff5665]/20 text-[#faf9fc] border-[#ff5665]/40'
                      : 'border-transparent text-[#aaaaba] hover:bg-[#0b0b10] hover:text-[#faf9fc]'
                  )}
                >
                  <Icon className="h-3 w-3" /> {label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {/* Compact mobile customer link strip */}
      <nav aria-label="Mobile navigation" className="flex lg:hidden items-center gap-1 overflow-x-auto px-4 pb-2 border-t border-[#2b2b37] pt-1.5">
        {CUSTOMER_LINKS.map(({ href, label, Icon }) => {
          const active = pathname === href || (href !== '/' && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium shrink-0',
                active ? 'bg-[#ff5665]/20 text-[#faf9fc]' : 'text-[#aaaaba] hover:text-[#faf9fc]'
              )}
            >
              <Icon className="h-3 w-3" /> {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
