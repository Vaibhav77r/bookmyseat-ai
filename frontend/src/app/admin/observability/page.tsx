'use client';
import React, { useEffect, useState } from 'react';
import { Activity, ShieldCheck, Play, RotateCcw, LogIn, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function ObservabilityPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [health, setHealth] = useState<any>(null);
  const [dash, setDash] = useState<any>(null);
  const [race, setRace] = useState<any>(null);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState('');

  const isAdmin = user && (user.role || '').toUpperCase() === 'ADMIN';

  const load = async () => {
    if (!isAdmin) return;
    try {
      const [h, d] = await Promise.all([api('/api/v1/system/health'), api('/api/v1/admin/dashboard')]);
      setHealth(h);
      setDash(d);
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  useEffect(() => { load(); }, [isAdmin]);

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <Activity className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Admin Observability Dashboard</h1>
        <p className="text-sm text-[#aaaaba]">Sign in as an administrator to inspect health, live vs sample revenue, outbox queues, and audit logs.</p>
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

  const fireRace = async () => {
    setRunning(true);
    setMsg('');
    try {
      const res = await api('/api/v1/admin/concurrency-test', {
        method: 'POST',
        body: JSON.stringify({ showtimeId: 'st_sol_2', contenders: 20 }),
      });
      setRace(res);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setRunning(false);
    }
  };

  const replayOutbox = async (id: string) => {
    try {
      await api(`/api/v1/admin/outbox/${id}/replay`, { method: 'POST' });
      setMsg(`Outbox event ${id} queued for replay.`);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="emerald"><Activity className="h-3 w-3" /> Actuator + Micrometer + Resilience4j</Badge>
          <h1 className="font-display text-3xl font-bold text-[#faf9fc]">Observability &amp; Operations</h1>
          <p className="text-sm text-[#aaaaba]">Live runtime modes, separated LIVE vs non-live revenue KPIs, audit trails, outbox replay, and disposable concurrency check.</p>
        </div>
        <Button variant="secondary" onClick={load}><RotateCcw className="h-4 w-4" /> Refresh</Button>
      </div>

      {msg && <div className="rounded-xl border border-[#2b2b37] bg-[#15151e] p-3 text-xs text-[#faf9fc]">{msg}</div>}

      {health && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4"><div className="text-[11px] text-[#aaaaba]">Database</div><div className="font-display font-bold text-[#faf9fc] mt-1">{health.modes.database}</div></Card>
          <Card className="p-4"><div className="text-[11px] text-[#aaaaba]">Lock &amp; Queue Store</div><div className="font-display font-bold text-[#ff9da6] mt-1 text-xs">{health.modes.distributedStore}</div></Card>
          <Card className="p-4"><div className="text-[11px] text-[#aaaaba]">Event Bus</div><div className="font-display font-bold text-sky-300 mt-1 text-xs">{health.modes.eventBus}</div></Card>
          <Card className="p-4"><div className="text-[11px] text-[#aaaaba]">Payments / ML</div><div className="font-display font-bold text-emerald-300 mt-1 text-xs">{health.modes.paymentGateway} · {health.aiService.mode}</div></Card>
        </div>
      )}

      {dash?.kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            ['Live Revenue', formatINR(dash.kpis.liveRevenue)],
            ['Sample / Non-Live', formatINR(dash.kpis.sampleOrNonLiveRevenue)],
            ['Confirmed', dash.kpis.confirmedBookings],
            ['Compensated Fails', dash.kpis.failedBookings],
            ['Outbox DLQ', dash.kpis.outboxDeadLetter],
          ].map(([lbl, val]) => (
            <Card key={String(lbl)} className="p-4">
              <div className="text-[10px] uppercase text-[#aaaaba]">{lbl}</div>
              <div className="font-display text-2xl font-bold text-[#faf9fc] mt-1">{val}</div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#faf9fc] flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" /> Disposable 20-Thread Lock Check
            </h2>
            <p className="text-xs text-[#aaaaba]">Disabled in production. Fires 20 simultaneous contenders against one seat and immediately releases the hold.</p>
          </div>
          <Button onClick={fireRace} disabled={running}><Play className="h-4 w-4" /> {running ? 'Running...' : 'Run Check'}</Button>
        </CardHeader>
        {race && (
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3"><div className="text-[10px] text-[#aaaaba]">Seat</div><div className="font-display font-bold text-lg text-[#faf9fc]">{race.seatLabel}</div></div>
            <div className="rounded-xl bg-emerald-500/15 p-3"><div className="text-[10px] text-emerald-300">Winners (200)</div><div className="font-display font-bold text-lg text-emerald-300">{race.winnersCount}</div></div>
            <div className="rounded-xl bg-amber-500/15 p-3"><div className="text-[10px] text-amber-300">Conflicts (409)</div><div className="font-display font-bold text-lg text-amber-300">{race.conflictsCount}</div></div>
            <div className="rounded-xl bg-[#0b0b10] border border-[#2b2b37] p-3"><div className="text-[10px] text-[#aaaaba]">Duration</div><div className="font-display font-bold text-lg text-sky-300">{race.totalDurationMs}ms</div></div>
          </CardContent>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Recent Saga Audit Logs</h3></CardHeader>
          <CardContent className="space-y-2 text-xs max-h-72 overflow-y-auto">
            {(dash?.recentAuditLogs || []).map((a: any) => (
              <div key={a.id} className="rounded-lg bg-[#0b0b10] border border-[#2b2b37] px-3 py-2 flex justify-between gap-2">
                <div><strong className="text-[#ff9da6]">{a.stepName}</strong> · <span className="text-[#aaaaba]">{a.details}</span></div>
                <Badge variant={a.status === 'OK' ? 'emerald' : 'amber'}>{a.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><h3 className="font-display font-bold text-[#faf9fc]">Transactional Outbox Stream</h3></CardHeader>
          <CardContent className="space-y-2 text-xs max-h-72 overflow-y-auto">
            {(dash?.recentOutbox || []).map((ev: any) => (
              <div key={ev.id} className="rounded-lg bg-[#0b0b10] border border-[#2b2b37] px-3 py-2 flex items-center justify-between gap-2">
                <div><strong className="text-sky-300">{ev.eventType}</strong> <span className="font-mono text-[#aaaaba]">({ev.topic})</span></div>
                <div className="flex items-center gap-2">
                  <Badge variant={ev.status === 'PUBLISHED' ? 'emerald' : ev.status === 'DEAD_LETTER' ? 'rose' : 'amber'}>{ev.status}</Badge>
                  {ev.status === 'DEAD_LETTER' && (
                    <Button size="sm" variant="secondary" onClick={() => replayOutbox(ev.id)}>Replay</Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
