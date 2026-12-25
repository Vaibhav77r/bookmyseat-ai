'use client';
import React, { useEffect, useState } from 'react';
import { Plug, CheckCircle2, AlertCircle, RefreshCw, Database, Zap, CreditCard, Film, Radio, BrainCircuit, LogIn, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDt } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

const ICONS = [Database, Zap, Radio, CreditCard, Film];

export default function IntegrationsPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [data, setData] = useState<any>(null);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isAdmin = user && (user.role || '').toUpperCase() === 'ADMIN';

  const load = async () => {
    if (!isAdmin) return;
    try {
      const res = await api('/api/v1/integrations/status');
      setData(res);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    }
  };

  useEffect(() => { load(); }, [isAdmin]);

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <Plug className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Admin Integrations Status</h1>
        <p className="text-sm text-[#aaaaba]">Sign in as an administrator to check PostgreSQL, Redis, Kafka, Razorpay, TMDB, and ML service connectivity.</p>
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

  const syncTmdb = async () => {
    setSyncing(true);
    setMsg(null);
    try {
      const res = await api('/api/v1/integrations/tmdb/sync?limit=8', { method: 'POST' });
      setMsg({ ok: true, text: `Synced ${res.syncedMovies} movies, ${res.createdShowtimes} showtimes & ${res.createdReviews} reviews from TMDB.` });
      load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge><Plug className="h-3 w-3" /> Cloud &amp; Provider Readiness</Badge>
          <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Integrations</h1>
          <p className="text-sm text-[#aaaaba]">Honest runtime status for external databases, queues, Razorpay, TMDB, and FastAPI ML.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={load}><RefreshCw className="h-4 w-4" /> Refresh</Button>
          <Button onClick={syncTmdb} disabled={syncing}><Film className="h-4 w-4" /> {syncing ? 'Syncing...' : 'Sync TMDB'}</Button>
        </div>
      </div>

      {msg && (
        <div className={`rounded-xl border p-3.5 text-xs ${msg.ok ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/35 bg-amber-500/10 text-amber-200'}`}>
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(data?.integrations || []).map((item: any, idx: number) => {
          const Icon = ICONS[idx] || Plug;
          return (
            <Card key={item.name} className={item.connected ? 'border-emerald-500/30' : ''}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className={`p-2.5 rounded-xl border ${item.connected ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-[#0b0b10] border-[#2b2b37] text-[#aaaaba]'}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display font-bold text-[#faf9fc] text-sm">{item.name}</h2>
                    <p className="text-[11px] font-mono text-[#aaaaba] mt-0.5">{item.mode}</p>
                  </div>
                </div>
                <Badge variant={item.connected ? 'emerald' : 'amber'}>
                  {item.connected ? <><CheckCircle2 className="h-3 w-3" /> Connected</> : <><AlertCircle className="h-3 w-3" /> Local / Pending</>}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {item.details && <p className="text-[#aaaaba]">{item.details}</p>}
                <div className="flex flex-wrap gap-1">
                  {(item.envVars || []).map((v: string) => (
                    <span key={v} className="font-mono text-[10px] rounded bg-[#0b0b10] border border-[#2b2b37] px-2 py-0.5 text-[#aaaaba]">
                      {v}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}

        {data?.aiService && (
          <Card className={data.aiService.status === 'UP' ? 'border-emerald-500/30' : 'border-amber-500/30'}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-[#ff5665]/15 border border-[#ff5665]/30 text-[#ff9da6]">
                  <BrainCircuit className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-[#faf9fc] text-sm">Python FastAPI ML Service</h2>
                  <p className="text-[11px] font-mono text-[#aaaaba] mt-0.5">{data.aiService.url}</p>
                </div>
              </div>
              <Badge variant={data.aiService.status === 'UP' ? 'emerald' : 'amber'}>{data.aiService.mode}</Badge>
            </CardHeader>
          </Card>
        )}
      </div>

      {(data?.recentSyncLogs || []).length > 0 && (
        <Card>
          <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Recent External Sync Logs</h3></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {data.recentSyncLogs.map((l: any) => (
              <div key={l.id} className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3 flex justify-between gap-3">
                <span><strong className="text-sky-300">{l.source}</strong> — {l.details}</span>
                <span className="text-[#aaaaba] whitespace-nowrap">{formatDt(l.syncedAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
