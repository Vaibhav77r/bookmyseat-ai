import React from 'react';
import { Sparkles, Check, Users, Volume2, Eye, Wallet } from 'lucide-react';
import type { SeatRecommendation } from '../types';
import { formatINR } from '../utils/format';

interface SeatAdvisorPanelProps {
  groupSize: number;
  setGroupSize: (n: number) => void;
  preference: string;
  setPreference: (p: string) => void;
  recommendations: SeatRecommendation[];
  summary: string;
  loading: boolean;
  onHighlight: (seatIds: string[]) => void;
  onApply: (rec: SeatRecommendation) => void;
  activeHighlightKey: string;
}

const PREFS = [
  { id: 'best', label: 'Best View' },
  { id: 'budget', label: 'Best Value' },
  { id: 'vip', label: 'VIP Comfort' },
  { id: 'couple', label: 'Couple' },
  { id: 'aisle', label: 'Aisle' },
  { id: 'accessible', label: 'Accessible' },
];

export function SeatAdvisorPanel({
  groupSize,
  setGroupSize,
  preference,
  setPreference,
  recommendations,
  summary,
  loading,
  onHighlight,
  onApply,
  activeHighlightKey,
}: SeatAdvisorPanelProps) {
  return (
    <div className="rounded-2xl bg-surface-900 border border-emerald-500/20 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-white">AI Seat Advisor</h3>
            <p className="text-[11px] text-zinc-400">Sightline, acoustic & anti-orphan scoring</p>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Group Size
          </span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                onClick={() => setGroupSize(n)}
                className={`w-7 h-7 rounded-lg text-xs font-semibold transition border ${
                  groupSize === n
                    ? 'bg-emerald-500 text-black border-emerald-400'
                    : 'bg-surface-850 text-zinc-300 border-white/10 hover:border-white/25'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PREFS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreference(p.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                preference === p.id
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                  : 'bg-surface-850 text-zinc-400 border-white/10 hover:text-zinc-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {summary && <p className="text-[11px] text-zinc-400 leading-relaxed">{summary}</p>}

      {loading ? (
        <div className="py-6 text-center text-xs text-zinc-400 animate-pulse">
          Computing optimal contiguous seating blocks...
        </div>
      ) : recommendations.length === 0 ? (
        <div className="p-4 rounded-xl bg-surface-850 border border-white/5 text-xs text-zinc-400 text-center">
          No contiguous block of {groupSize} seats available. Try fewer seats.
        </div>
      ) : (
        <div className="space-y-2.5">
          {recommendations.map((rec) => {
            const key = rec.seatIds.join(',');
            const isActive = activeHighlightKey === key;
            return (
              <div
                key={key}
                onMouseEnter={() => onHighlight(rec.seatIds)}
                className={`rounded-xl p-3 border transition cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500/10 border-emerald-400/50'
                    : 'bg-surface-850 border-white/10 hover:border-emerald-500/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {rec.badge}
                      </span>
                      <span className="text-xs font-bold text-white">{rec.score}/100</span>
                    </div>
                    <p className="text-sm font-display font-bold text-white mt-1.5">
                      {rec.seatLabels.join(', ')}
                    </p>
                    <p className="text-[11px] text-zinc-400">{rec.zone}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-zinc-100">{formatINR(rec.totalPrice)}</p>
                    <p className="text-[10px] text-zinc-500">{formatINR(rec.avgPrice)}/seat</p>
                  </div>
                </div>

                {/* Mini Metric Scores */}
                <div className="grid grid-cols-3 gap-2 mt-2.5 text-[10px] text-zinc-400">
                  <div className="flex items-center gap-1">
                    <Eye className="w-3 h-3 text-sky-400" /> {rec.sightlineScore}%
                  </div>
                  <div className="flex items-center gap-1">
                    <Volume2 className="w-3 h-3 text-violet-400" /> {rec.acousticScore}%
                  </div>
                  <div className="flex items-center gap-1">
                    <Wallet className="w-3 h-3 text-amber-400" /> {rec.valueScore}%
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 mt-2">
                  {rec.reasons.map((reason, idx) => (
                    <span key={idx} className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-300">
                      {reason}
                    </span>
                  ))}
                </div>

                <button
                  onClick={() => onApply(rec)}
                  className="w-full mt-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" /> Lock {rec.seatLabels.length > 1 ? 'These Seats' : 'This Seat'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
