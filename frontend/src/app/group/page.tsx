'use client';
import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Users, Share2, CreditCard, LogIn } from 'lucide-react';
import { api } from '@/lib/api';
import { freshToken, settleDemoCheckout, loadRazorpayScript, verifyProviderCheckout } from '@/lib/checkout';
import { formatINR } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

function GroupBookingInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, setAuthModalOpen } = useAuthStore();
  const [inviteCode, setInviteCode] = useState(params.get('code') || 'BMS-RAGA');
  const [session, setSession] = useState<any>(null);
  const [pendingOrd, setPendingOrd] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (code = inviteCode) => {
    try {
      const res = await api(`/api/v1/group-bookings/invite/${encodeURIComponent(code.trim())}`);
      setSession(res);
      setMsg('');
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  useEffect(() => {
    load(inviteCode);
  }, []);

  const joinRoom = async () => {
    if (!user) { setAuthModalOpen(true); return; }
    setBusy(true);
    try {
      const res = await api(`/api/v1/group-bookings/${encodeURIComponent(inviteCode)}/invite`, { method: 'POST' });
      setSession(res);
      setMsg('Joined group session.');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const lockSuggested = async () => {
    if (!user) { setAuthModalOpen(true); return; }
    const sug = session?.adjacentSuggestions?.[0];
    if (!sug) { setMsg('No adjacent seats available.'); return; }
    setBusy(true);
    try {
      const res = await api(`/api/v1/group-bookings/${session.group.id}/seats`, {
        method: 'POST',
        body: JSON.stringify({ seatIds: [sug.seatIds[0]] }),
      });
      setSession(res);
      setMsg(`Held seat ${sug.seatLabels[0]} for your share.`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const payMyShare = async () => {
    if (!user) { setAuthModalOpen(true); return; }
    setBusy(true);
    try {
      const ord = await api(`/api/v1/group-bookings/${session.group.id}/pay`, {
        method: 'POST',
        headers: { 'Idempotency-Key': freshToken('grppay') },
        body: JSON.stringify({}),
      });
      setPendingOrd(ord);
      if (ord.mode === 'DEMO') {
        setMsg(`DEMO share order ready (${ord.bookingRef}) — approve or decline below.`);
      } else if (ord.mode === 'TEST' || ord.mode === 'LIVE') {
        await loadRazorpayScript();
        const rzp = new (window as any).Razorpay({
          key: ord.razorpayKeyId,
          amount: ord.amountPaise,
          currency: ord.currency,
          name: 'BookMySeat AI Group Share',
          order_id: ord.orderId,
          handler: async (resp: any) => {
            await verifyProviderCheckout(ord.bookingId, resp.razorpay_payment_id, resp.razorpay_signature);
            setPendingOrd(null);
            await load(session.group.inviteCode);
            setMsg('Your group share payment is verified!');
          },
        });
        rzp.open();
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const settleDemo = async (outcome: 'approve' | 'decline') => {
    if (!pendingOrd) return;
    setBusy(true);
    try {
      await settleDemoCheckout(pendingOrd.bookingId, outcome);
      setPendingOrd(null);
      await load(session.group.inviteCode);
      setMsg(outcome === 'approve' ? 'Split share paid (DEMO).' : 'DEMO payment declined — seats released.');
      if (outcome === 'approve') router.refresh();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="space-y-2">
        <Badge><Users className="h-3 w-3" /> Collaborative Group Booking</Badge>
        <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Split-Pay Sessions</h1>
        <p className="text-sm text-[#aaaaba]">
          Join with an invite code (try <span className="font-mono text-[#faf9fc]">BMS-RAGA</span>), pick your own seats, and pay separately with owner-scoped authorization.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
          aria-label="Group invite code"
          className="min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#15151e] px-4 text-sm font-mono text-[#faf9fc]"
        />
        <Button variant="secondary" onClick={() => load(inviteCode)}>Load Room</Button>
        <Button disabled={busy} onClick={joinRoom}>
          {user ? <><Share2 className="h-4 w-4" /> Join Session</> : <><LogIn className="h-4 w-4" /> Sign in to Join</>}
        </Button>
      </div>

      {msg && <div role="status" className="rounded-xl border border-[#2b2b37] bg-[#15151e] p-3 text-xs text-[#faf9fc]">{msg}</div>}

      {session && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-[#faf9fc]">{session.group.title}</h2>
                <p className="text-xs text-[#aaaaba] font-mono">Invite Code: {session.group.inviteCode}</p>
              </div>
              <Badge variant={session.group.status === 'CONFIRMED' ? 'emerald' : 'blue'}>
                {session.group.status} · {session.progressPct}% Paid
              </Badge>
            </div>
            <div className="h-2 w-full rounded-full bg-[#0b0b10] overflow-hidden mt-3 border border-[#2b2b37]">
              <div className="h-full bg-[#ff5665] transition-all" style={{ width: `${session.progressPct}%` }} />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {session.members.map((m: any) => (
                <div key={m.id} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#faf9fc]">{m.displayName} {m.isMe && <Badge variant="slate" className="ml-1">You</Badge>}</div>
                    <div className="text-[#aaaaba]">Seats: {m.selectedSeatLabels || 'Not picked yet'}</div>
                  </div>
                  <div className="text-right flex items-center gap-3">
                    <span className="font-bold text-[#faf9fc]">{formatINR(m.shareAmount)}</span>
                    <Badge variant={m.paymentStatus === 'PAID' ? 'emerald' : m.paymentStatus === 'FAILED' ? 'rose' : 'amber'}>
                      {m.paymentStatus}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>

            {pendingOrd?.mode === 'DEMO' ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-200 font-semibold">DEMO Simulation — {formatINR(pendingOrd.amountInr)} (No Real Charge)</span>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => settleDemo('approve')}>Approve Share</Button>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => settleDemo('decline')}>Decline</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" disabled={busy} onClick={lockSuggested}>Hold Recommended Seat</Button>
                <Button disabled={busy} onClick={payMyShare}><CreditCard className="h-4 w-4" /> Pay My Split Share</Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function GroupBookingPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-[#aaaaba]">Loading group booking...</div>}>
      <GroupBookingInner />
    </Suspense>
  );
}
