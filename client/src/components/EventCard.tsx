import React from 'react';
import { Link } from 'react-router-dom';
import { Star, Sparkles, MapPin } from 'lucide-react';
import type { EventItem } from '../types';
import { categoryLabel, formatINR } from '../utils/format';

interface EventCardProps {
  event: EventItem;
  matchScore?: number;
  reasons?: string[];
  compact?: boolean;
}

export function EventCard({ event, matchScore, reasons, compact }: EventCardProps) {
  return (
    <Link
      to={`/event/${event.slug}`}
      className="group flex flex-col rounded-2xl overflow-hidden bg-surface-900 border border-white/[0.07] hover:border-white/20 transition-all duration-300 hover:-translate-y-1 shadow-xl shadow-black/30"
    >
      <div className={`relative ${compact ? 'aspect-[3/4]' : 'aspect-[2/3]'} overflow-hidden bg-surface-850`}>
        <img
          src={event.posterUrl}
          alt={event.title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/25 to-transparent" />

        {/* Top Badges */}
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/65 backdrop-blur-md text-zinc-100 border border-white/15">
            {categoryLabel(event.category)}
          </span>
          {typeof matchScore === 'number' && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/90 backdrop-blur-md text-white shadow-lg shadow-rose-500/30 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> {matchScore}%
            </span>
          )}
        </div>

        {/* Bottom Overlay Meta */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-amber-300 font-semibold border border-amber-400/25">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {event.rating.toFixed(1)}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-zinc-200 border border-white/10 font-medium">
            {event.language}
          </span>
        </div>
      </div>

      <div className="p-4 flex flex-col flex-1 gap-2">
        <div>
          <h3 className="font-display font-bold text-base text-white group-hover:text-rose-300 transition line-clamp-1">
            {event.title}
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5 line-clamp-1">
            {event.genres.slice(0, 3).join(' · ')}
          </p>
        </div>

        {reasons && reasons.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-0.5">
            {reasons.slice(0, 2).map((r, i) => (
              <span
                key={i}
                className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-200 border border-rose-500/20"
              >
                {r}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-xs">
          <span className="text-zinc-400 flex items-center gap-1 truncate">
            <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
            {event.cities.slice(0, 2).join(', ')}
          </span>
          <span className="font-semibold text-zinc-100 shrink-0">
            from {formatINR(event.basePrice)}
          </span>
        </div>
      </div>
    </Link>
  );
}
