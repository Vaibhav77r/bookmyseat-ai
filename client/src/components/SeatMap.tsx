import React, { useMemo } from 'react';
import { Accessibility, Lock, Sparkles } from 'lucide-react';
import type { Seat, ShowtimeDetail } from '../types';
import { formatINR } from '../utils/format';

interface SeatMapProps {
  showtime: ShowtimeDetail;
  seats: Seat[];
  highlightedSeatIds: Set<string>;
  onToggleSeat: (seat: Seat) => void;
  busySeatId?: string | null;
}

export function SeatMap({ showtime, seats, highlightedSeatIds, onToggleSeat, busySeatId }: SeatMapProps) {
  const aisleBreaks = useMemo(() => new Set(showtime.aisleAfterCols || []), [showtime.aisleAfterCols]);

  const rows = useMemo(() => {
    const map = new Map<number, Seat[]>();
    for (const s of seats) {
      if (!map.has(s.rowIndex)) map.set(s.rowIndex, []);
      map.get(s.rowIndex)!.push(s);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, list]) => list.sort((a, b) => a.colIndex - b.colIndex));
  }, [seats]);

  // Group consecutive rows by zone for clean pricing headers
  const zoneGroups = useMemo(() => {
    const groups: Array<{ zone: string; price: number; seatType: string; rows: Seat[][] }> = [];
    for (const rowSeats of rows) {
      const first = rowSeats[0];
      if (!first) continue;
      const last = groups[groups.length - 1];
      if (last && last.zone === first.zone) {
        last.rows.push(rowSeats);
      } else {
        groups.push({ zone: first.zone, price: first.price, seatType: first.seatType, rows: [rowSeats] });
      }
    }
    return groups;
  }, [rows]);

  const isArenaOrTheatre = showtime.venueType === 'arena' || showtime.venueType === 'theatre' || showtime.venueType === 'club';

  return (
    <div className="rounded-2xl bg-surface-900 border border-white/10 p-4 sm:p-6 space-y-6">
      {/* Stage / Curved Screen */}
      <div className="flex flex-col items-center pt-1 pb-2">
        <div className="relative w-full max-w-lg h-10 flex items-end justify-center">
          <svg viewBox="0 0 400 44" className="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="screenGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={isArenaOrTheatre ? '#d946ef' : '#f43f5e'} stopOpacity="0.1" />
                <stop offset="50%" stopColor={isArenaOrTheatre ? '#f43f5e' : '#38bdf8'} stopOpacity="0.95" />
                <stop offset="100%" stopColor={isArenaOrTheatre ? '#d946ef' : '#f43f5e'} stopOpacity="0.1" />
              </linearGradient>
              <linearGradient id="screenWash" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isArenaOrTheatre ? '#a855f7' : '#38bdf8'} stopOpacity="0.28" />
                <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M 18 14 Q 200 -4 382 14" fill="none" stroke="url(#screenGrad)" strokeWidth="5" strokeLinecap="round" />
            <path d="M 18 14 Q 200 -4 382 14 L 365 44 L 35 44 Z" fill="url(#screenWash)" />
          </svg>
        </div>
        <span className="text-[10px] font-semibold tracking-[0.28em] text-zinc-400 uppercase mt-1">
          {showtime.stageLabel || 'SCREEN THIS WAY'}
        </span>
      </div>

      {/* Scrollable Seat Grid */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[540px] flex flex-col items-center gap-5">
          {zoneGroups.map((group) => (
            <div key={group.zone} className="w-full flex flex-col items-center gap-2">
              <div className="w-full max-w-2xl flex items-center gap-3 px-2">
                <div className="h-px flex-1 bg-white/[0.07]" />
                <span className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                  {group.zone} · <span className="text-zinc-100">{formatINR(group.price)}</span>
                </span>
                <div className="h-px flex-1 bg-white/[0.07]" />
              </div>

              <div className="flex flex-col gap-2">
                {group.rows.map((rowSeats) => {
                  const rowLabel = rowSeats[0]?.rowLabel || '';
                  return (
                    <div key={rowLabel} className="flex items-center gap-2">
                      <span className="w-5 text-[11px] font-mono text-zinc-500 text-right shrink-0">
                        {rowLabel}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {rowSeats.map((seat) => {
                          const isMine = seat.status === 'locked' && seat.isLockedByMe;
                          const isOtherLock = seat.status === 'locked' && !seat.isLockedByMe;
                          const isBooked = seat.status === 'booked' || seat.status === 'blocked';
                          const isAi = highlightedSeatIds.has(seat.id) && !isBooked && !isOtherLock;
                          const isBusy = busySeatId === seat.id;
                          const addAisleGap = aisleBreaks.has(seat.colIndex);

                          let btnStyle =
                            'bg-surface-800 border-white/15 text-zinc-300 hover:bg-surface-750 hover:border-white/40 hover:scale-105';
                          if (seat.seatType === 'recliner') {
                            btnStyle = 'bg-amber-500/10 border-amber-400/35 text-amber-200 hover:bg-amber-500/20 hover:border-amber-300';
                          } else if (seat.seatType === 'vip') {
                            btnStyle = 'bg-fuchsia-500/10 border-fuchsia-400/35 text-fuchsia-200 hover:bg-fuchsia-500/20 hover:border-fuchsia-300';
                          } else if (seat.seatType === 'prime') {
                            btnStyle = 'bg-sky-500/10 border-sky-400/30 text-sky-200 hover:bg-sky-500/20 hover:border-sky-300';
                          }

                          if (isAi && !isMine) {
                            btnStyle =
                              'bg-emerald-500/20 border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/45 shadow-lg shadow-emerald-500/25 hover:bg-emerald-500/30 scale-105';
                          }
                          if (isMine) {
                            btnStyle =
                              'bg-rose-500 border-rose-300 text-white shadow-lg shadow-rose-500/35 ring-2 ring-rose-400/40 scale-105';
                          }
                          if (isOtherLock) {
                            btnStyle =
                              'bg-amber-500/20 border-amber-500/50 text-amber-300 cursor-not-allowed';
                          }
                          if (isBooked) {
                            btnStyle =
                              'bg-zinc-900/90 border-zinc-800 text-zinc-700 cursor-not-allowed';
                          }

                          const widthClass = seat.seatType === 'recliner' ? 'w-9 h-8 rounded-lg' : 'w-8 h-8 rounded-md';

                          const titleText = `${seat.seatLabel} · ${seat.zone} · ${formatINR(seat.price)}${
                            seat.isAccessible ? ' · Accessible' : ''
                          }${seat.isAisle ? ' · Aisle' : ''} — ${
                            isBooked
                              ? 'Booked'
                              : isOtherLock
                                ? 'Held by another viewer'
                                : isMine
                                  ? 'Selected & Locked by you'
                                  : isAi
                                    ? 'AI Recommended Seat'
                                    : 'Available'
                          }`;

                          return (
                            <React.Fragment key={seat.id}>
                              <button
                                type="button"
                                disabled={isBooked || isOtherLock || isBusy}
                                title={titleText}
                                onClick={() => onToggleSeat(seat)}
                                className={`relative ${widthClass} border text-[10px] font-semibold flex items-center justify-center transition-all duration-150 ${btnStyle} ${
                                  isBusy ? 'opacity-60 animate-pulse' : ''
                                }`}
                              >
                                {isOtherLock ? (
                                  <Lock className="w-3 h-3" />
                                ) : seat.isAccessible && !isBooked && !isMine ? (
                                  <Accessibility className="w-3.5 h-3.5" />
                                ) : (
                                  seat.colIndex
                                )}
                                {isAi && !isMine && (
                                  <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-400 text-black flex items-center justify-center shadow">
                                    <Sparkles className="w-2.5 h-2.5" />
                                  </span>
                                )}
                              </button>
                              {addAisleGap && <div className="w-5 sm:w-7 shrink-0" />}
                            </React.Fragment>
                          );
                        })}
                      </div>

                      <span className="w-5 text-[11px] font-mono text-zinc-500 text-left shrink-0">
                        {rowLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-surface-800 border border-white/20" /> Available
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-sky-500/15 border border-sky-400/40" /> Prime
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-500/15 border border-amber-400/45" /> Recliner / VIP
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-500/25 border border-emerald-400 ring-1 ring-emerald-400/40" /> AI Pick
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-rose-500 border border-rose-300" /> Your Lock
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-500/25 border border-amber-500/50 flex items-center justify-center">
            <Lock className="w-2.5 h-2.5 text-amber-300" />
          </span>{' '}
          Held by Other
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-zinc-900 border border-zinc-800" /> Sold
        </span>
      </div>
    </div>
  );
}
