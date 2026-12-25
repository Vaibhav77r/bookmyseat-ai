import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { TrendingUp, Flame, Clock, Zap } from 'lucide-react';
import type { DemandForecast } from '../types';
import { demandToneClasses } from '../utils/format';

export function DemandChartPanel({ forecast, compact = false }: { forecast: DemandForecast; compact?: boolean }) {
  return (
    <div className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h3 className="font-display font-bold text-sm sm:text-base text-white">AI Booking Demand Forecast</h3>
            <p className="text-[11px] text-zinc-400">
              {forecast.venueName} · {forecast.velocityPerHour} seats/hr velocity
            </p>
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1 ${demandToneClasses(forecast.demandLevel)}`}>
          <Flame className="w-3.5 h-3.5" /> {forecast.demandLevel}
        </span>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-surface-850 border border-white/[0.07] p-3">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Sell-Out Prob.</div>
          <div className="font-display text-xl font-bold text-white mt-0.5">{forecast.sellOutProbability}%</div>
        </div>
        <div className="rounded-xl bg-surface-850 border border-white/[0.07] p-3">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Final Fill Est.</div>
          <div className="font-display text-xl font-bold text-sky-300 mt-0.5">{forecast.projectedFinalOccupancyPct}%</div>
        </div>
        <div className="rounded-xl bg-surface-850 border border-white/[0.07] p-3">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Est. Sell-Out</div>
          <div className="font-display text-base sm:text-lg font-bold text-amber-300 mt-0.5 flex items-center gap-1">
            {forecast.estimatedHoursToSellOut ? (
              <>
                <Clock className="w-3.5 h-3.5" /> {forecast.estimatedHoursToSellOut}h
              </>
            ) : (
              'Open'
            )}
          </div>
        </div>
      </div>

      {/* Recharts Trajectory */}
      <div className={compact ? 'h-48 w-full' : 'h-60 w-full'}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={forecast.hourlyCurve} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="p90Band" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#14151b',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '12px',
                fontSize: '12px',
                color: '#f4f4f5',
              }}
              formatter={(value: any, name: string) => [`${value}%`, name === 'actualPct' ? 'Actual Fill' : name === 'forecastPct' ? 'AI Forecast' : name === 'p90Pct' ? 'Upper (P90)' : 'Lower (P10)']}
            />
            <Area type="monotone" dataKey="p90Pct" stroke="none" fill="url(#p90Band)" connectNulls />
            <Line type="monotone" dataKey="actualPct" stroke="#f43f5e" strokeWidth={2.5} dot={{ r: 3, fill: '#f43f5e' }} connectNulls={false} />
            <Line type="monotone" dataKey="forecastPct" stroke="#fbbf24" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 3, fill: '#fbbf24' }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Pricing Advisory */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 flex items-start gap-2.5 text-xs">
        <Zap className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold text-amber-200">{forecast.pricingAdvisory.action}:</span>{' '}
          <span className="text-zinc-200">{forecast.pricingAdvisory.buyerNudge}</span>
          {!compact && (
            <p className="text-[11px] text-zinc-400 mt-1">
              Organizer Advisory: {forecast.pricingAdvisory.organizerNote}
            </p>
          )}
        </div>
      </div>

      {/* Drivers */}
      {!compact && (
        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Forecast Drivers
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {forecast.drivers.map((d) => (
              <div key={d.label} className="rounded-lg bg-surface-850 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-zinc-200">{d.label}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{d.detail}</div>
                </div>
                <span className={`font-mono font-bold text-xs shrink-0 ${d.impact >= 0 ? 'text-emerald-400' : 'text-zinc-400'}`}>
                  {d.impact >= 0 ? `+${d.impact}` : d.impact}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
