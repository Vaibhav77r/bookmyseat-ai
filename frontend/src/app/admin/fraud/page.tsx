'use client';
import React, { useEffect, useState } from 'react';
import { ShieldAlert, Play, LogIn } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function FraudDashboardPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [alerts, setAlerts] = useState<any[]>([]);
  const [latest, setLatest] = useState<any>(null);
  const [rpm, setRpm] = useState(82);
  const [fails, setFails] = useState(4);
  const [bookings, setBookings] = useState(6);
  const [vpn, setVpn] = useState(true);
  const [err, setErr] = useState('');

  const isAdmin = user && (user.role || '').toUpperCase() === 'ADMIN';

  const load = async () => {
    if (!isAdmin) return;
    try {
      const res = await api('/api/v1/admin/fraud-alerts');
      setAlerts(res.alerts || []);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => { load(); }, [isAdmin]);

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <ShieldAlert className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Admin Fraud Console</h1>
        <p className="text-sm text-[#aaaaba]">Sign in as an administrator to review fraud history and run isolated risk simulations.</p>
        <Button onClick={() => setAuthModalOpen(true)}><LogIn className="h-4 w-4" /> Sign in</Button>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-2">
        <ShieldAlert className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-xl font-bold text-[#faf9fc]">Administrator access required</h1>
      </Card>
    );
  }

  const analyze = async () => {
    setErr('');
    try {
      const res = await api('/api/v1/fraud/analyze', {
        method: 'POST',
        body: JSON.stringify({
          eventId: 'evt_aurora',
          requestsPerMin: rpm,
          paymentFailuresLast1h: fails,
          bookingsLast10m: bookings,
          distinctIps24h: vpn ? 6 : 1,
          avgCheckoutMs: rpm > 40 ? 850 : 25000,
          ticketsRequested: Math.max(1, bookings),
          isVpnOrProxy: vpn,
        }),
      });
      setLatest(res);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const tone = (cat: string) =>
    cat === 'CRITICAL' ? 'rose' : cat === 'HIGH' ? 'amber' : cat === 'MEDIUM' ? 'blue' : 'emerald';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Badge variant="rose"><ShieldAlert className="h-3 w-3" /> Explainable Risk Indicators</Badge>
        <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Fraud &amp; Bot Monitoring</h1>
        <p className="text-sm text-[#aaaaba]">Synthetic-trained advisory model only — never automatically bans customers. Simulator results stay out of customer histories.</p>
      </div>

      {err && <div className="rounded-xl border border-[#ff5665]/40 bg-[#ff5665]/10 p-3 text-xs text-[#ffd5d9]">{err}</div>}

      <Card>
        <CardHeader><h2 className="font-display font-bold text-[#faf9fc]">Isolated Scenario Simulator (non-persistent)</h2></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
            <label className="space-y-1 text-[#aaaaba]">
              <span>Req/Min: {rpm}</span>
              <input type="range" min={2} max={150} value={rpm} onChange={(e) => setRpm(Number(e.target.value))} className="w-full accent-[#ff5665]" />
            </label>
            <label className="space-y-1 text-[#aaaaba]">
              <span>Payment Fails/1h: {fails}</span>
              <input type="range" min={0} max={10} value={fails} onChange={(e) => setFails(Number(e.target.value))} className="w-full accent-[#ff5665]" />
            </label>
            <label className="space-y-1 text-[#aaaaba]">
              <span>Bookings/10m: {bookings}</span>
              <input type="range" min={0} max={12} value={bookings} onChange={(e) => setBookings(Number(e.target.value))} className="w-full accent-amber-500" />
            </label>
            <label className="flex items-center gap-2 text-[#faf9fc] pt-4">
              <input type="checkbox" checked={vpn} onChange={(e) => setVpn(e.target.checked)} /> VPN / Proxy IP
            </label>
          </div>
          <Button onClick={analyze}><Play className="h-4 w-4" /> Simulate Risk Score</Button>

          {latest && (
            <div className="rounded-2xl border border-[#2b2b37] bg-[#0b0b10] p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-display text-3xl font-bold text-[#faf9fc]">{latest.riskScore}/100</span>
                <Badge variant={tone(latest.riskCategory) as any}>{latest.riskCategory}</Badge>
                <Badge variant="slate">{latest.recommendedAction}</Badge>
                <Badge variant="blue">Simulated only · not stored</Badge>
              </div>
              <p className="text-xs text-[#aaaaba]">{latest.explanation}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Stored Fraud Analysis History ({alerts.length})</h3></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase text-[#aaaaba] border-b border-[#2b2b37]">
              <tr>
                <th className="py-2 pr-4">User / Event</th>
                <th className="py-2 pr-4">Score</th>
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2b2b37]">
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-4 font-mono text-[#faf9fc]">{a.userId} · {a.eventId}</td>
                  <td className="py-2.5 pr-4 font-display font-bold text-[#faf9fc]">{a.riskScore}</td>
                  <td className="py-2.5 pr-4"><Badge variant={tone(a.riskCategory) as any}>{a.riskCategory}</Badge></td>
                  <td className="py-2.5 pr-4 text-[#aaaaba]">{a.recommendedAction}</td>
                  <td className="py-2.5 text-[#aaaaba] max-w-md">{a.explanation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
