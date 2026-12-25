'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Ticket, Send, ShieldCheck, Copy, RotateCcw, FileDown, Award, Heart, Bell, CreditCard, LogIn,
} from 'lucide-react';
import { api, downloadProtectedPdf } from '@/lib/api';
import { cancelBooking, settleDemoCheckout } from '@/lib/checkout';
import { formatDt, formatINR } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function TicketsPage() {
  const { user, hydrated, setAuthModalOpen } = useAuthStore();
  const [tab, setTab] = useState<'tickets' | 'bookings' | 'payments' | 'account'>('tickets');
  const [tickets, setTickets] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [dash, setDash] = useState<any>(null);
  const [transferEmail, setTransferEmail] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    if (!user) return;
    try {
      const [t, b, p, d] = await Promise.all([
        api('/api/v1/tickets/me'),
        api('/api/v1/bookings/me'),
        api('/api/v1/payments/me'),
        api('/api/v1/me/dashboard'),
      ]);
      setTickets(t.tickets || []);
      setBookings(b.bookings || []);
      setPayments(p.payments || []);
      setDash(d);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    }
  };

  useEffect(() => {
    if (user) loadAll();
  }, [user?.id]);

  if (!hydrated) {
    return <div className="py-16 text-center text-sm text-[#aaaaba]">Loading session...</div>;
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <Ticket className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Sign in to view your tickets &amp; account</h1>
        <p className="text-sm text-[#aaaaba]">Access signed QR/PDF passes, booking history, payments, saved events, referrals, and reward points.</p>
        <Button onClick={() => setAuthModalOpen(true)}><LogIn className="h-4 w-4" /> Sign in or Register</Button>
      </Card>
    );
  }

  const doTransfer = async (tktId: string) => {
    if (!transferEmail.trim()) return;
    setBusy(true);
    try {
      const res = await api(`/api/v1/tickets/${tktId}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ toEmail: transferEmail.trim() }),
      });
      setMsg({ ok: true, text: `Transferred to ${res.newOwnerEmail}. Old QR invalidated immediately.` });
      setTransferEmail('');
      await loadAll();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async (bookingId: string) => {
    setBusy(true);
    try {
      const res: any = await cancelBooking(bookingId);
      setMsg({ ok: true, text: `Cancelled ${res.booking.bookingRef}. Refund status: ${res.booking.refundStatus || 'UPDATED'}.` });
      await loadAll();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const resumeDemo = async (bookingId: string, outcome: 'approve' | 'decline') => {
    setBusy(true);
    try {
      await settleDemoCheckout(bookingId, outcome);
      setMsg({ ok: outcome === 'approve', text: outcome === 'approve' ? 'DEMO checkout completed!' : 'DEMO checkout declined — seats released.' });
      await loadAll();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const doPdf = async (t: any) => {
    try {
      await downloadProtectedPdf(`/api/v1/tickets/${t.id}/pdf`, `${t.ticketCode}.pdf`);
      setMsg({ ok: true, text: `Downloaded ${t.ticketCode}.pdf.` });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="emerald"><ShieldCheck className="h-3 w-3" /> Signed QR &amp; PDF Passes</Badge>
          <h1 className="font-display text-3xl font-bold text-[#faf9fc]">My Tickets &amp; Account</h1>
          <p className="text-xs text-[#aaaaba]">Signed in as {user.email} ({user.role})</p>
        </div>
        {dash?.rewards && (
          <Card className="px-4 py-3 flex items-center gap-4">
            <Award className="h-6 w-6 text-[#ff5665]" />
            <div className="text-xs">
              <div className="font-bold text-[#faf9fc]">{dash.rewards.tier} Tier · {dash.rewards.points} pts</div>
              <div className="text-[#aaaaba]">Referral: <span className="font-mono text-[#faf9fc]">{dash.user.referralCode}</span></div>
            </div>
          </Card>
        )}
      </div>

      {msg && (
        <div role="status" className={`rounded-xl border p-3 text-xs ${
          msg.ok ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' : 'border-[#ff5665]/45 bg-[#ff5665]/10 text-[#ffd5d9]'
        }`}>
          {msg.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#2b2b37] pb-3">
        {[
          { key: 'tickets', label: `Tickets (${tickets.length})` },
          { key: 'bookings', label: `Bookings (${bookings.length})` },
          { key: 'payments', label: `Payments (${payments.length})` },
          { key: 'account', label: 'Saved & Alerts' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as any)}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold border transition ${
              tab === item.key
                ? 'bg-[#ff5665] border-[#ff5665] text-white'
                : 'bg-[#15151e] border-[#2b2b37] text-[#aaaaba] hover:text-[#faf9fc]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'tickets' && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <Card className="p-10 text-center text-sm text-[#aaaaba]">
              No tickets issued yet. <Link href="/" className="text-[#ff8d97] underline">Browse events</Link>
            </Card>
          ) : (
            tickets.map((t) => (
              <Card key={t.id} className="p-5 flex flex-col sm:flex-row gap-5 items-center">
                <div className="rounded-xl bg-white p-2 shrink-0">
                  <img src={t.qrDataUrl} alt={`QR code for ${t.ticketCode}`} className="h-32 w-32" />
                </div>
                <div className="flex-1 min-w-0 space-y-2 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[#aaaaba]">{t.ticketCode}</span>
                    <Badge variant={t.status === 'ACTIVE' ? 'emerald' : t.status === 'USED' ? 'blue' : 'rose'}>{t.status}</Badge>
                    {t.providerMode && t.providerMode !== 'LIVE' && (
                      <Badge variant="amber">{t.providerMode} · No real charge</Badge>
                    )}
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#faf9fc]">{t.eventTitle}</h2>
                  <p className="text-xs text-[#aaaaba]">
                    Seat <strong className="text-[#faf9fc]">{t.seatLabel}</strong> ({t.zone}) · {formatINR(t.seatPrice)}
                    {t.venueName ? ` · ${t.venueName}, ${t.city}` : ''} · {formatDt(t.showtimeStart)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Button size="sm" variant="secondary" onClick={() => doPdf(t)}>
                      <FileDown className="h-3.5 w-3.5" /> PDF Pass
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => { navigator.clipboard.writeText(t.qrPayload); setMsg({ ok: true, text: 'Signed BMS2 QR payload copied.' }); }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy QR
                    </Button>
                    {t.status === 'ACTIVE' && (
                      <>
                        <input
                          value={transferEmail}
                          onChange={(e) => setTransferEmail(e.target.value)}
                          placeholder="Recipient email"
                          aria-label="Recipient email for ticket transfer"
                          className="min-h-[36px] rounded-lg border border-[#2b2b37] bg-[#0b0b10] px-2.5 text-xs text-[#faf9fc]"
                        />
                        <Button size="sm" disabled={busy} onClick={() => doTransfer(t.id)}>
                          <Send className="h-3.5 w-3.5" /> Transfer
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'bookings' && (
        <div className="space-y-3">
          {bookings.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#aaaaba]">No bookings yet.</Card>
          ) : (
            bookings.map((b) => (
              <Card key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#faf9fc]">{b.bookingRef}</span>
                    <Badge variant={b.status === 'CONFIRMED' ? 'emerald' : b.status === 'PENDING_PAYMENT' ? 'amber' : 'slate'}>{b.status}</Badge>
                    <Badge variant="slate">{b.providerMode}</Badge>
                    {b.refundStatus && <Badge variant="blue">Refund: {b.refundStatus}</Badge>}
                  </div>
                  <div className="text-sm font-semibold text-[#faf9fc]">{b.eventTitle}</div>
                  <div className="text-[#aaaaba]">Total {formatINR(b.totalAmount)} · {formatDt(b.createdAt)}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {b.status === 'PENDING_PAYMENT' && b.providerMode === 'DEMO' && (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => resumeDemo(b.id, 'approve')}>Complete DEMO</Button>
                      <Button size="sm" variant="destructive" disabled={busy} onClick={() => resumeDemo(b.id, 'decline')}>Decline</Button>
                    </>
                  )}
                  {b.status === 'CONFIRMED' && (
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => doCancel(b.id)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Cancel &amp; Refund
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'payments' && (
        <Card>
          <CardContent className="p-5 overflow-x-auto">
            {payments.length === 0 ? (
              <p className="text-xs text-[#aaaaba]">No payment transactions yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2b2b37] text-[10px] uppercase text-[#aaaaba]">
                  <tr>
                    <th className="py-2 pr-4">Order</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Mode</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Refund</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2b2b37]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono text-[#faf9fc]">{p.gatewayOrderId || p.id}</td>
                      <td className="py-2.5 pr-4 font-semibold text-[#faf9fc]">{formatINR(p.amount)}</td>
                      <td className="py-2.5 pr-4"><Badge variant="slate">{p.providerMode}</Badge></td>
                      <td className="py-2.5 pr-4 text-[#aaaaba]"><CreditCard className="inline h-3 w-3 mr-1" />{p.status}</td>
                      <td className="py-2.5 text-[#aaaaba]">{p.refundStatus || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'account' && dash && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <h3 className="font-display font-bold text-[#faf9fc] flex items-center gap-2">
                <Heart className="h-4 w-4 text-[#ff5665]" /> Saved events ({dash.savedEvents.length})
              </h3>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {dash.savedEvents.length === 0 ? (
                <p className="text-[#aaaaba]">Click the heart icon on any event to save it here.</p>
              ) : (
                dash.savedEvents.map((e: any) => (
                  <Link key={e.id} href={`/events/${e.slug}`} className="flex items-center justify-between rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 hover:border-[#ff5665]/60">
                    <span className="font-semibold text-[#faf9fc]">{e.title}</span>
                    <span className="text-[#aaaaba]">{formatINR(e.startingPrice ?? e.basePrice)}</span>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="font-display font-bold text-[#faf9fc] flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#ff5665]" /> Notifications ({dash.notifications.length})
              </h3>
            </CardHeader>
            <CardContent className="space-y-2 text-xs max-h-72 overflow-y-auto">
              {dash.notifications.length === 0 ? (
                <p className="text-[#aaaaba]">No notifications yet.</p>
              ) : (
                dash.notifications.map((n: any) => (
                  <div key={n.id} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 space-y-0.5">
                    <div className="font-semibold text-[#faf9fc]">{n.subject}</div>
                    <p className="text-[#aaaaba]">{n.body}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 p-5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-base font-bold text-[#faf9fc]">Rewards &amp; Referral Program</div>
              <Badge variant={dash.rewards.memberPromoEligible ? 'emerald' : 'slate'}>
                {dash.rewards.memberPromoEligible ? 'MEMBER promo unlocked' : 'Earn 100 pts to unlock MEMBER promo'}
              </Badge>
            </div>
            <p className="text-[#aaaaba]">
              1 point per full ₹10 confirmed eligible spend + 50 points per referred friend with a confirmed booking. Tiers: Member (0), Silver (100), Gold (500).
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 py-2 font-mono text-sm text-[#faf9fc]">
                {dash.user.referralCode}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => { navigator.clipboard.writeText(dash.user.referralCode); setMsg({ ok: true, text: 'Referral code copied!' }); }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy code
              </Button>
              <span className="text-[#aaaaba]">
                Qualified referrals: <strong className="text-[#faf9fc]">{dash.rewards.qualifiedReferrals}</strong> / {dash.rewards.totalReferrals}
              </span>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
