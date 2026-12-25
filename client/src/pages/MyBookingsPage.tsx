import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, RotateCcw, CreditCard, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { TicketPass } from '../components/TicketPass';
import { CancelModal } from '../components/CancelModal';
import type { Booking } from '../types';
import { formatDateTime, formatINR } from '../utils/format';

export function MyBookingsPage() {
  const { user, setAuthModalOpen } = useAuth();
  const toast = useToast();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const d = await apiFetch<{ bookings: Booking[] }>('/api/bookings/me');
      setBookings(d.bookings);
      if (d.bookings[0] && !expandedId) setExpandedId(d.bookings[0].id);
    } catch (err: any) {
      toast.push('Could not load bookings', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <Ticket className="w-12 h-12 text-rose-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">Your Tickets & Refunds</h1>
        <p className="text-sm text-zinc-400">
          Sign in (or pick a 1-click demo persona) to inspect your QR passes, booking receipts, and cancellation/refund options.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold transition"
        >
          Sign In / Switch Persona
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white flex items-center gap-2.5">
            <Ticket className="w-7 h-7 text-rose-400" /> My Bookings & QR Passes
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Signed in as <strong className="text-zinc-200">{user.name}</strong> ({user.email})
          </p>
        </div>
        <Link
          to="/"
          className="px-4 py-2 rounded-xl bg-surface-900 border border-white/10 hover:border-white/25 text-xs font-semibold text-zinc-200 transition"
        >
          + Book Another Event
        </Link>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-surface-900 animate-pulse border border-white/5" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl bg-surface-900 border border-white/10 p-12 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm text-zinc-300 font-medium">No bookings yet for this account.</p>
          <Link to="/" className="inline-block px-5 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold">
            Explore Movies & Concerts
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {bookings.map((bk) => {
            const expanded = expandedId === bk.id;
            const activeCount = bk.tickets.filter((t) => t.status === 'active' && !t.checkedInAt).length;
            const badgeStyle =
              bk.status === 'confirmed'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : bk.status === 'partially_cancelled'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-zinc-700/30 text-zinc-400 border-zinc-600/40';

            return (
              <div key={bk.id} className="rounded-2xl bg-surface-900 border border-white/10 overflow-hidden">
                <button
                  onClick={() => setExpandedId(expanded ? null : bk.id)}
                  className="w-full p-5 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <img
                      src={bk.posterUrl}
                      alt={bk.eventTitle}
                      className="w-12 h-16 rounded-lg object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-zinc-400">{bk.bookingRef}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${badgeStyle}`}>
                          {bk.status.replace('_', ' ')}
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-lg text-white truncate mt-0.5">
                        {bk.eventTitle}
                      </h3>
                      <p className="text-xs text-zinc-400 truncate">
                        {bk.venueName} · {formatDateTime(bk.startTime)} · {bk.tickets.length} seat{bk.tickets.length > 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="font-display font-bold text-base text-white">{formatINR(bk.totalAmount)}</div>
                      {bk.refundedAmount > 0 && (
                        <div className="text-[11px] text-emerald-400">Refunded {formatINR(bk.refundedAmount)}</div>
                      )}
                    </div>
                    {expanded ? <ChevronUp className="w-5 h-5 text-zinc-400" /> : <ChevronDown className="w-5 h-5 text-zinc-400" />}
                  </div>
                </button>

                {expanded && (
                  <div className="px-5 pb-5 pt-2 border-t border-white/[0.06] space-y-4">
                    {/* Printable QR Tickets */}
                    <div id="printable-ticket" className="space-y-3">
                      {bk.tickets.map((tkt) => (
                        <TicketPass key={tkt.id} booking={bk} ticket={tkt} />
                      ))}
                    </div>

                    {/* Payment & Refund Footer */}
                    <div className="rounded-xl bg-surface-850 border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1 text-zinc-400">
                        <div className="flex items-center gap-1.5 text-zinc-200 font-medium">
                          <CreditCard className="w-3.5 h-3.5 text-zinc-400" />
                          {bk.payment.maskedInstrument} · Ref <span className="font-mono text-zinc-400">{bk.payment.gatewayRef}</span>
                        </div>
                        <p>
                          Subtotal {formatINR(bk.subtotal)}
                          {bk.discount > 0 ? ` · Discount -${formatINR(bk.discount)} (${bk.promoCode})` : ''}
                          {' '}· Fee {formatINR(bk.convenienceFee)} · GST {formatINR(bk.gstAmount)}
                        </p>
                        <p className="text-[11px] text-amber-300/90">
                          Refund Eligibility: {bk.refundPolicy.tier} ({bk.refundPolicy.percent}%)
                        </p>
                      </div>

                      {activeCount > 0 && (
                        <button
                          onClick={() => setCancelTarget(bk)}
                          className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-semibold text-xs flex items-center gap-1.5 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Cancel / Refund Seats
                        </button>
                      )}
                    </div>

                    {bk.refunds.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          Refund History
                        </div>
                        {bk.refunds.map((r) => (
                          <div
                            key={r.id}
                            className="rounded-lg bg-emerald-500/5 border border-emerald-500/20 px-3 py-2 flex flex-wrap justify-between gap-2 text-xs text-zinc-300"
                          >
                            <span>
                              {r.policyTier} · {r.reason} (<span className="font-mono text-zinc-400">{r.gatewayRefundRef}</span>)
                            </span>
                            <span className="font-semibold text-emerald-300">
                              +{formatINR(r.refundAmount)} ({r.refundPercent}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <CancelModal
        booking={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={(updated, refund) => {
          setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
          setCancelTarget(null);
          toast.push(
            `Cancelled ${refund.cancelledSeats.join(', ')}`,
            `Refund of ${formatINR(refund.refundAmount)} processed & seats released live!`,
            'success'
          );
        }}
      />
    </div>
  );
}
