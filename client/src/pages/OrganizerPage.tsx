import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  BarChart3,
  Zap,
  ShieldCheck,
  TrendingUp,
  IndianRupee,
  Ticket,
  Lock,
  Radio,
  Play,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useToast } from '../context/ToastContext';
import { DemandChartPanel } from '../components/DemandChartPanel';
import type { DemandForecast } from '../types';
import { demandToneClasses, formatDateTime, formatINR } from '../utils/format';

export function OrganizerPage() {
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedForecast, setSelectedForecast] = useState<DemandForecast | null>(null);

  // Concurrency Lab state
  const [labShowtimeId, setLabShowtimeId] = useState('st_sol_2');
  const [contenders, setContenders] = useState(16);
  const [labRunning, setLabRunning] = useState(false);
  const [labResult, setLabResult] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/organizer/dashboard');
      setData(res);
      if (res.demandForecasts?.length > 0 && !selectedForecast) {
        setSelectedForecast(res.demandForecasts[0]);
        setLabShowtimeId(res.demandForecasts[0].showtimeId);
      }
    } catch (err: any) {
      toast.push('Could not load dashboard', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const runStressTest = async () => {
    setLabRunning(true);
    try {
      const res = await apiFetch('/api/organizer/concurrency-test', {
        method: 'POST',
        body: JSON.stringify({
          showtimeId: labShowtimeId,
          contenders,
          autoRelease: true,
        }),
      });
      setLabResult(res);
      toast.push(
        `Race Complete: ${res.winnersCount} Winner, ${res.conflictsCount} Blocked`,
        `Zero double-bookings on seat ${res.seatLabel} in ${res.totalDurationMs}ms!`,
        res.doubleBooked ? 'error' : 'success'
      );
    } catch (err: any) {
      toast.push('Simulation error', err.message, 'error');
    } finally {
      setLabRunning(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="h-96 rounded-3xl bg-surface-900 animate-pulse border border-white/5" />
      </div>
    );
  }

  const { kpis, revenueByCategory, demandForecasts, recentBookings, recentRefunds } = data;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5 mb-1">
            <BarChart3 className="w-4 h-4" /> Real-Time Operations & AI Demand Intelligence
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Analytics & Concurrency Lab</h1>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 rounded-xl bg-surface-900 border border-white/10 hover:border-white/25 text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Refresh Telemetry
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Net Revenue', value: formatINR(kpis.netRevenue), sub: `Refunds: ${formatINR(kpis.totalRefunds)}`, Icon: IndianRupee, col: 'text-emerald-400' },
          { label: 'Tickets Sold', value: `${kpis.activeTickets}`, sub: `${kpis.checkedInTickets} checked in · ${kpis.cancelledTickets} cancelled`, Icon: Ticket, col: 'text-rose-400' },
          { label: 'Avg Occupancy', value: `${kpis.avgOccupancyPct}%`, sub: `${kpis.bookedSeats} / ${kpis.totalSeats} seats`, Icon: TrendingUp, col: 'text-sky-400' },
          { label: 'Live Locks & WS', value: `${kpis.activeLocks} held`, sub: `${kpis.liveWsClients} live WS clients · ${kpis.failedPayments} failed tx`, Icon: Radio, col: 'text-amber-400' },
        ].map(({ label, value, sub, Icon, col }) => (
          <div key={label} className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-400 font-medium">{label}</span>
              <Icon className={`w-4 h-4 ${col}`} />
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white">{value}</div>
            <div className="text-[11px] text-zinc-500">{sub}</div>
          </div>
        ))}
      </div>

      {/* Concurrency Stress-Test Lab */}
      <section className="rounded-3xl bg-gradient-to-br from-surface-900 to-[#11151d] border border-emerald-500/25 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" /> Live Proof of Atomic Locking
            </div>
            <h2 className="font-display text-xl font-bold text-white">Concurrent Booking Race Simulator</h2>
            <p className="text-xs text-zinc-400 max-w-2xl">
              Fires N simultaneous lock requests against the exact same available seat through the production SQLite <code className="text-emerald-300">BEGIN IMMEDIATE</code> locking transaction. Exactly 1 contender must win (200 OK) and all others must receive 409 Conflict.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[220px]">
            <label className="text-xs text-zinc-400 block mb-1">Target Showtime</label>
            <select
              value={labShowtimeId}
              onChange={(e) => setLabShowtimeId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-surface-850 border border-white/10 text-xs text-white"
            >
              {demandForecasts.map((f: DemandForecast) => (
                <option key={f.showtimeId} value={f.showtimeId}>
                  {f.eventTitle} — {f.venueName} ({f.stats.available} open)
                </option>
              ))}
            </select>
          </div>

          <div className="w-40">
            <label className="text-xs text-zinc-400 block mb-1">Simultaneous Users: {contenders}</label>
            <input
              type="range"
              min={2}
              max={30}
              value={contenders}
              onChange={(e) => setContenders(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>

          <button
            onClick={runStressTest}
            disabled={labRunning}
            className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-display font-bold text-xs flex items-center gap-2 transition"
          >
            <Play className="w-4 h-4 fill-black" />
            {labRunning ? 'Simulating Race...' : `Fire ${contenders} Parallel Requests`}
          </button>
        </div>

        {labResult && (
          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-black/30 p-3 border border-white/10">
                <div className="text-[10px] text-zinc-500 uppercase">Target Seat</div>
                <div className="font-display font-bold text-lg text-white">{labResult.seatLabel}</div>
              </div>
              <div className="rounded-xl bg-emerald-500/10 p-3 border border-emerald-500/30">
                <div className="text-[10px] text-emerald-300 uppercase">Winner (200 OK)</div>
                <div className="font-display font-bold text-lg text-emerald-300">{labResult.winnersCount}</div>
              </div>
              <div className="rounded-xl bg-amber-500/10 p-3 border border-amber-500/30">
                <div className="text-[10px] text-amber-300 uppercase">Blocked (409 Conflict)</div>
                <div className="font-display font-bold text-lg text-amber-300">{labResult.conflictsCount}</div>
              </div>
              <div className="rounded-xl bg-black/30 p-3 border border-white/10">
                <div className="text-[10px] text-zinc-500 uppercase">Double-Booked?</div>
                <div className={`font-display font-bold text-lg ${labResult.doubleBooked ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {labResult.doubleBooked ? 'YES (FAIL)' : 'NO (SAFE)'}
                </div>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {labResult.outcomes.map((o: any, i: number) => (
                <div
                  key={i}
                  className={`px-3 py-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                    o.won
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                      : 'bg-surface-850 border-white/[0.06] text-zinc-400'
                  }`}
                >
                  <span className="font-semibold flex items-center gap-1.5">
                    {o.won ? <Zap className="w-3 h-3 text-emerald-400" /> : <Lock className="w-3 h-3 text-zinc-500" />}
                    {o.contender}
                  </span>
                  <span className="font-mono text-[10px]">
                    {o.httpStatus} · {o.latencyMs}ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Revenue by Category + Selected Demand Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-4">
          <h3 className="font-display font-bold text-base text-white">Net Revenue by Category</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueByCategory} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="category" tick={{ fill: '#a1a1aa', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `₹${v}`} tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#14151b', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, fontSize: 12 }}
                  formatter={(v: any) => [formatINR(Number(v)), 'Net Revenue']}
                />
                <Bar dataKey="revenue" fill="#f43f5e" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-3">
          {selectedForecast && <DemandChartPanel forecast={selectedForecast} />}
        </div>
      </div>

      {/* Demand Prediction Leaderboard */}
      <section className="rounded-2xl bg-surface-900 border border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08]">
          <h3 className="font-display font-bold text-base text-white">Showtime Demand Prediction Matrix</h3>
          <p className="text-xs text-zinc-400">Click any row to load its hourly fill forecast & pricing advisory above.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.02] text-zinc-400 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="px-5 py-3">Event & Venue</th>
                <th className="px-4 py-3">Showtime</th>
                <th className="px-4 py-3">Current Fill</th>
                <th className="px-4 py-3">Velocity</th>
                <th className="px-4 py-3">Sell-Out Prob.</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-5 py-3">AI Pricing Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {demandForecasts.slice(0, 12).map((f: DemandForecast) => (
                <tr
                  key={f.showtimeId}
                  onClick={() => setSelectedForecast(f)}
                  className={`cursor-pointer hover:bg-white/[0.04] transition ${
                    selectedForecast?.showtimeId === f.showtimeId ? 'bg-amber-500/[0.06]' : ''
                  }`}
                >
                  <td className="px-5 py-3">
                    <div className="font-semibold text-white">{f.eventTitle}</div>
                    <div className="text-[11px] text-zinc-500">{f.venueName} · {f.city}</div>
                  </td>
                  <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">{formatDateTime(f.startTime)}</td>
                  <td className="px-4 py-3 font-mono text-zinc-200">{f.stats.occupancyPct}% ({f.stats.booked}/{f.stats.total})</td>
                  <td className="px-4 py-3 font-mono text-zinc-300">{f.velocityPerHour}/hr</td>
                  <td className="px-4 py-3 font-display font-bold text-white">{f.sellOutProbability}%</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${demandToneClasses(f.demandLevel)}`}>
                      {f.demandLevel}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-amber-200 font-medium whitespace-nowrap">{f.pricingAdvisory.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Bookings & Refunds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-white">Recent Bookings Ledger</h3>
          <div className="space-y-2">
            {recentBookings.slice(0, 6).map((b: any) => (
              <div key={b.id} className="rounded-xl bg-surface-850 border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-100 truncate">{b.event_title} · <span className="font-mono text-zinc-400">{b.booking_ref}</span></div>
                  <div className="text-[11px] text-zinc-500">{b.attendee_name} · {b.masked_instrument}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-white">{formatINR(b.total_amount)}</div>
                  <div className="text-[10px] text-zinc-400 uppercase">{b.status.replace('_', ' ')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-white">Recent Refunds Audit</h3>
          {recentRefunds.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">No cancellations/refunds processed yet. Cancel a booking on My Tickets to see live audit rows here.</p>
          ) : (
            <div className="space-y-2">
              {recentRefunds.map((r: any) => (
                <div key={r.id} className="rounded-xl bg-surface-850 border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-100 truncate">{r.event_title} · <span className="font-mono text-zinc-400">{r.booking_ref}</span></div>
                    <div className="text-[11px] text-zinc-500">{r.policy_tier} · {r.gateway_refund_ref}</div>
                  </div>
                  <span className="font-bold text-emerald-400 shrink-0">-{formatINR(r.refund_amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
