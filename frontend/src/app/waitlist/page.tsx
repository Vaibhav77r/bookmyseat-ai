'use client';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, BellRing, Sparkles, LogIn, CheckCircle2 } from 'lucide-react';
import { api } from '@/lib/api';
import { freshToken, settleDemoCheckout } from '@/lib/checkout';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function WaitlistPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const router = useRouter();
  const [mine, setMine] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any>(null);
  const [seats, setSeats] = useState(2);
  const [pendingOrd, setPendingOrd] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const isStaff = user && ['ORGANIZER', 'ADMIN'].includes((user.role || '').toUpperCase());
  const isAdmin = user && (user.role || '').toUpperCase() === 'ADMIN';

  const load = async () => {
    if (!user) return;
    try {
      const m = await api('/api/v1/waitlist/me');
      setMine(m.entries || []);
      if (isStaff) {
        const s = await api('/api/v1/waitlist/showtime/st_iron_so');
        setStaffList(s);
      }
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  useEffect(() => {
    if (user) load();
  }, [user?.id, user?.role]);

  const join = async () => {
    if (!user) { setAuthModalOpen(true); return; }
    setBusy(true);
    try {
      const res = await api('/api/v1/waitlist/join', {
        method: 'POST',
        body: JSON.stringify({ eventId: 'evt_iron', showtimeId: 'st_iron_so', requestedSeats: seats }),
      });
      setMsg(`Joined waitlist at position #${res.position}.`);
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const claimOffer = async (showtimeId: string) => {
    setBusy(true);
    try {
      const ord = await api(`/api/v1/waitlist/${encodeURIComponent(showtimeId)}/claim`, {
        method: 'POST',
        headers: { 'Idempotency-Key': freshToken('wlclaim') },
        body: JSON.stringify({}),
      });
      setPendingOrd(ord);
      setMsg(`Offer locked! Complete checkout (${ord.mode}) for ref ${ord.bookingRef}.`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const promote = async () => {
    setBusy(true);
    try {
      const res = await api('/api/v1/waitlist/showtime/st_iron_so/promote', {
        method: 'POST',
        body: JSON.stringify({ seatIds: [] }),
      });
      setMsg(res.promoted ? `Promoted ${res.promoted.userId} for a 3-minute claim window.` : 'No eligible available seats or waiting guests.');
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="space-y-2">
        <Badge variant="amber"><Clock className="h-3 w-3" /> Sold-Out Showtime · Fair Queue</Badge>
        <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Intelligent Waitlist</h1>
        <p className="text-sm text-[#aaaaba]">
          Duplicate-safe Sorted-Set queue for <strong>Iron Horizon: Rock Fest (SOLD OUT)</strong>. Unclaimed 3-minute offers automatically advance.
        </p>
      </div>

      <Card>
        <CardHeader><h2 className="font-display font-bold text-[#faf9fc]">Join Waitlist</h2></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} aria-label="Requested seats" className="min-h-[44px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 text-xs text-[#faf9fc]">
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} seat(s)</option>)}
          </select>
          <Button disabled={busy} onClick={join}>
            {user ? <><BellRing className="h-4 w-4" /> Join Fair Waitlist</> : <><LogIn className="h-4 w-4" /> Sign in to Join</>}
          </Button>
          {isAdmin && (
            <Button variant="secondary" disabled={busy} onClick={promote}>
              <Sparkles className="h-4 w-4" /> Promote Next Available
            </Button>
          )}
        </CardContent>
      </Card>

      {msg && <div role="status" className="rounded-xl border border-[#2b2b37] bg-[#15151e] p-3 text-xs text-[#faf9fc]">{msg}</div>}

      {pendingOrd?.mode === 'DEMO' && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-amber-200 font-semibold">DEMO Offer Checkout — {pendingOrd.bookingRef}</span>
          <Button size="sm" onClick={async () => {
            await settleDemoCheckout(pendingOrd.bookingId, 'approve');
            setPendingOrd(null);
            router.push('/tickets');
          }}><CheckCircle2 className="h-3.5 w-3.5" /> Approve DEMO</Button>
        </Card>
      )}

      {user && (
        <Card>
          <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">My Waitlist Entries ({mine.length})</h3></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {mine.length === 0 ? (
              <p className="text-[#aaaaba]">You are not currently waiting on any sold-out show.</p>
            ) : (
              mine.map((item) => (
                <div key={item.entry.id} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#faf9fc]">{item.entry.showtimeId}</span>
                    <span className="text-[#aaaaba] ml-2">{item.entry.requestedSeats} seat(s){item.position > 0 ? ` · #${item.position}` : ''}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={item.entry.status === 'OFFERED' ? 'emerald' : 'amber'}>{item.entry.status}</Badge>
                    {item.entry.status === 'OFFERED' && (
                      <Button size="sm" disabled={busy} onClick={() => claimOffer(item.entry.showtimeId)}>Claim Offer</Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {isStaff && staffList && (
        <Card>
          <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Staff Queue Overview ({staffList.waitingCount} waiting)</h3></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {staffList.entries.length === 0 ? (
              <p className="text-[#aaaaba]">Queue is empty.</p>
            ) : (
              staffList.entries.map((e: any, i: number) => (
                <div key={e.id} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-4 py-3 flex items-center justify-between">
                  <span className="font-semibold text-[#faf9fc]">#{i + 1} · {e.userId}</span>
                  <span className="text-[#aaaaba]">{e.requestedSeats} seat(s)</span>
                  <Badge variant="amber">{e.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
