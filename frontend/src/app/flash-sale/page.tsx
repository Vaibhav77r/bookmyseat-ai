'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Zap, Clock, Users, CheckCircle2, ArrowRight, LogIn } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function FlashSalePage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [sales, setSales] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/api/v1/flash-sales').then((d) => setSales(d.flashSales || [])).catch((e) => setErr(e.message));
  }, []);

  const saleId = sales[0]?.flashSale?.id;

  const refreshStatus = async () => {
    if (!user || !saleId) return;
    try {
      const s = await api(`/api/v1/waiting-room/status?flashSaleId=${encodeURIComponent(saleId)}`);
      setStatus(s);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    refreshStatus();
    if (!user || !saleId) return;
    const t = setInterval(refreshStatus, 4000);
    return () => clearInterval(t);
  }, [saleId, user?.id]);

  const joinQueue = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (!saleId) return;
    setErr('');
    try {
      const res = await api('/api/v1/waiting-room/join', {
        method: 'POST',
        body: JSON.stringify({ flashSaleId: saleId }),
      });
      setStatus(res);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="space-y-2">
        <Badge variant="amber"><Zap className="h-3 w-3" /> Virtual Waiting Room</Badge>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#faf9fc]">Flash-Sale Queue</h1>
        <p className="text-sm text-[#aaaaba]">
          Fair Sorted-Set admission waves calculated from configured batch throughput. One active sale per showtime.
        </p>
      </div>

      {err && <div className="rounded-xl border border-[#ff5665]/40 bg-[#ff5665]/10 p-3 text-xs text-[#ffd5d9]">{err}</div>}

      {sales.length === 0 ? (
        <Card className="p-10 text-center text-sm text-[#aaaaba]">No active flash sales right now.</Card>
      ) : (
        sales.map((item) => (
          <Card key={item.flashSale.id} className="overflow-hidden">
            <div className="flex flex-col sm:flex-row">
              <img src={item.posterUrl} alt={item.eventTitle} className="w-full sm:w-52 h-56 sm:h-auto object-cover" />
              <div className="flex-1 p-6 space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#faf9fc]">{item.eventTitle}</h2>
                  <p className="text-xs text-[#aaaaba] mt-1">
                    Inventory: {item.flashSale.totalInventory} seats · Max {item.flashSale.maxTicketsPerUser}/account · Window {item.flashSale.bookingTimeLimitSeconds}s
                  </p>
                </div>

                {status && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3">
                      <div className="text-[10px] text-[#aaaaba] uppercase">Status</div>
                      <div className="font-display font-bold text-sm text-[#faf9fc] mt-0.5">{status.status}</div>
                    </div>
                    <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3">
                      <div className="text-[10px] text-[#aaaaba] uppercase">Queue Pos</div>
                      <div className="font-display font-bold text-lg text-[#ff8d97]">{status.queuePosition || '—'}</div>
                    </div>
                    <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3">
                      <div className="text-[10px] text-[#aaaaba] uppercase">ETA</div>
                      <div className="font-display font-bold text-lg text-sky-300">{status.estimatedWaitSeconds ?? 0}s</div>
                    </div>
                    <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3">
                      <div className="text-[10px] text-[#aaaaba] uppercase">Throughput</div>
                      <div className="font-display font-bold text-sm text-emerald-300 mt-0.5">{status.throughputPerMinute}/min</div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {!user ? (
                    <Button onClick={() => setAuthModalOpen(true)}><LogIn className="h-4 w-4" /> Sign in to enter queue</Button>
                  ) : status?.status === 'ADMITTED' ? (
                    <Link href="/events/aurora-pulse-live">
                      <Button size="lg"><CheckCircle2 className="h-4 w-4" /> Admitted — Pick Seats <ArrowRight className="h-4 w-4" /></Button>
                    </Link>
                  ) : (
                    <Button onClick={joinQueue} size="lg">
                      <Users className="h-4 w-4" /> {status?.joined ? 'Refresh Position' : 'Join Waiting Room'}
                    </Button>
                  )}
                  <span className="text-[11px] text-[#aaaaba] flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {status?.storeMode || 'Sorted Set queue'}
                  </span>
                </div>
              </div>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
