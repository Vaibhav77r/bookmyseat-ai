'use client';
import React, { useEffect, useState } from 'react';
import { TrendingUp, Check, X, Sparkles, LogIn, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function DynamicPricingPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [data, setData] = useState<any>({ recommendations: [], priceHistory: [] });
  const [analytics, setAnalytics] = useState<any>(null);
  const [msg, setMsg] = useState('');

  const isStaff = user && ['ORGANIZER', 'ADMIN'].includes((user.role || '').toUpperCase());

  const load = async () => {
    if (!isStaff) return;
    try {
      const [res, an] = await Promise.all([
        api('/api/v1/organizer/pricing-recommendations'),
        api('/api/v1/organizer/analytics'),
      ]);
      setData(res);
      setAnalytics(an);
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  useEffect(() => { load(); }, [isStaff]);

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <TrendingUp className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Organizer Pricing &amp; Analytics</h1>
        <p className="text-sm text-[#aaaaba]">Sign in as ORGANIZER or ADMIN to review dynamic pricing proposals and revenue breakdown.</p>
        <Button onClick={() => setAuthModalOpen(true)}><LogIn className="h-4 w-4" /> Sign in</Button>
      </Card>
    );
  }

  if (!isStaff) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-2">
        <ShieldAlert className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-xl font-bold text-[#faf9fc]">Staff permission required</h1>
      </Card>
    );
  }

  const generateNew = async () => {
    try {
      await api('/api/v1/organizer/pricing-recommendations/st_sol_2/generate', { method: 'POST' });
      setMsg('Generated fresh recommendation (Pending Approval).');
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const review = async (id: string, approve: boolean) => {
    try {
      await api(`/api/v1/organizer/pricing-recommendations/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      setMsg(approve ? 'Approved! Available seat prices updated & history recorded.' : 'Rejected; active prices unchanged.');
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge><TrendingUp className="h-3 w-3" /> Approval-Gated Elasticity Model</Badge>
          <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Dynamic Pricing &amp; Revenue</h1>
          <p className="text-sm text-[#aaaaba]">Live revenue is separated strictly from DEMO, TEST, and LEGACY records. AI never silently mutates prices.</p>
        </div>
        <Button onClick={generateNew}><Sparkles className="h-4 w-4" /> Generate Proposal</Button>
      </div>

      {msg && <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">{msg}</div>}

      {analytics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4"><div className="text-[10px] uppercase text-[#aaaaba]">Live Revenue</div><div className="font-display text-2xl font-bold text-emerald-300 mt-1">{formatINR(analytics.liveRevenue)}</div></Card>
          <Card className="p-4"><div className="text-[10px] uppercase text-[#aaaaba]">Test Sandbox</div><div className="font-display text-2xl font-bold text-sky-300 mt-1">{formatINR(analytics.testRevenue)}</div></Card>
          <Card className="p-4"><div className="text-[10px] uppercase text-[#aaaaba]">Demo Simulation</div><div className="font-display text-2xl font-bold text-amber-300 mt-1">{formatINR(analytics.demoRevenue)}</div></Card>
          <Card className="p-4"><div className="text-[10px] uppercase text-[#aaaaba]">Legacy / Sample</div><div className="font-display text-2xl font-bold text-[#aaaaba] mt-1">{formatINR(analytics.legacyOrSampleRevenue)}</div></Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {data.recommendations.map((pr: any) => (
          <Card key={pr.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-[#faf9fc]">{pr.showtimeId} · {pr.eventId}</h3>
                  <p className="text-[11px] font-mono text-[#aaaaba]">{pr.modelVersion}</p>
                </div>
                <Badge variant={pr.status === 'APPROVED' ? 'emerald' : pr.status === 'REJECTED' ? 'rose' : 'amber'}>{pr.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#0b0b10] p-3 border border-[#2b2b37]">
                  <div className="text-[10px] text-[#aaaaba]">Current</div>
                  <div className="font-display text-lg font-bold text-[#faf9fc]">{formatINR(pr.currentPrice)}</div>
                </div>
                <div className="rounded-xl bg-[#ff5665]/15 border border-[#ff5665]/35 p-3">
                  <div className="text-[10px] text-[#ff9da6]">Proposed</div>
                  <div className="font-display text-lg font-bold text-[#faf9fc]">{formatINR(pr.recommendedPrice)}</div>
                </div>
                <div className="rounded-xl bg-[#0b0b10] p-3 border border-[#2b2b37]">
                  <div className="text-[10px] text-[#aaaaba]">Demand</div>
                  <div className="font-display text-sm font-bold text-amber-300">{pr.demandClassification} ({pr.predictedDemandScore})</div>
                </div>
              </div>
              <p className="text-[#aaaaba]">{pr.rationale}</p>
              {pr.status === 'PENDING_APPROVAL' && (
                <div className="flex gap-2 pt-2">
                  <Button size="sm" onClick={() => review(pr.id, true)}><Check className="h-3.5 w-3.5" /> Approve &amp; Apply</Button>
                  <Button size="sm" variant="secondary" onClick={() => review(pr.id, false)}><X className="h-3.5 w-3.5" /> Reject</Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Approved Price History Audit</h3></CardHeader>
        <CardContent className="space-y-2 text-xs">
          {data.priceHistory.length === 0 ? (
            <p className="text-[#aaaaba]">No approved changes yet.</p>
          ) : (
            data.priceHistory.map((h: any) => (
              <div key={h.id} className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3 flex flex-wrap justify-between gap-2">
                <span>{h.showtimeId}: {formatINR(h.previousPrice)} → <strong className="text-emerald-300">{formatINR(h.newPrice)}</strong> ({h.reason})</span>
                <span className="font-mono text-[#aaaaba]">{h.approvedBy}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
