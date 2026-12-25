import { Sparkles, ThumbsUp, ThumbsDown, Quote, Award } from 'lucide-react';
import type { ReviewSummary } from '../types';

export function ReviewSummaryPanel({ summary }: { summary: ReviewSummary }) {
  const { sentimentBreakdown } = summary;
  return (
    <div className="rounded-2xl bg-gradient-to-br from-surface-900 to-[#14111a] border border-violet-500/25 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-500/35 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-violet-300" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-white">AI Review Consensus</h3>
            <p className="text-xs text-zinc-400">
              Aspect-based sentiment across {summary.totalReviews} audience reviews
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-500/20 text-violet-200 border border-violet-400/30">
          {summary.sentimentLabel} · {summary.averageRating}★
        </span>
      </div>

      {/* Stacked Sentiment Bar */}
      {summary.totalReviews > 0 && (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-zinc-800">
            <div className="bg-emerald-400 transition-all" style={{ width: `${sentimentBreakdown.positivePct}%` }} />
            <div className="bg-amber-400 transition-all" style={{ width: `${sentimentBreakdown.mixedPct}%` }} />
            <div className="bg-rose-400 transition-all" style={{ width: `${sentimentBreakdown.negativePct}%` }} />
          </div>
          <div className="flex justify-between text-[11px] text-zinc-400">
            <span className="text-emerald-300">{sentimentBreakdown.positivePct}% Positive</span>
            <span className="text-amber-300">{sentimentBreakdown.mixedPct}% Mixed</span>
            <span className="text-rose-300">{sentimentBreakdown.negativePct}% Critical</span>
          </div>
        </div>
      )}

      <p className="text-sm text-zinc-200 leading-relaxed">{summary.summaryParagraph}</p>

      {/* Aspect Bars */}
      {summary.aspects.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {summary.aspects.map((asp) => (
            <div key={asp.name} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-300 font-medium">{asp.name}</span>
                <span className={asp.tone === 'praise' ? 'text-emerald-300 font-semibold' : asp.tone === 'mixed' ? 'text-amber-300 font-semibold' : 'text-rose-300 font-semibold'}>
                  {asp.score}% <span className="text-zinc-500 font-normal">({asp.mentions})</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    asp.tone === 'praise' ? 'bg-emerald-400' : asp.tone === 'mixed' ? 'bg-amber-400' : 'bg-rose-400'
                  }`}
                  style={{ width: `${asp.score}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pros & Cons */}
      {(summary.pros.length > 0 || summary.cons.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/[0.08]">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <ThumbsUp className="w-3.5 h-3.5" /> What Audiences Loved
            </div>
            <ul className="space-y-1.5">
              {summary.pros.map((p, i) => (
                <li key={i} className="text-xs text-zinc-300 leading-relaxed pl-3 border-l-2 border-emerald-500/40">
                  {p.point} <span className="text-zinc-500">— {p.source}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <ThumbsDown className="w-3.5 h-3.5" /> Minor Caveats
            </div>
            {summary.cons.length > 0 ? (
              <ul className="space-y-1.5">
                {summary.cons.map((c, i) => (
                  <li key={i} className="text-xs text-zinc-300 leading-relaxed pl-3 border-l-2 border-amber-500/40">
                    {c.point} <span className="text-zinc-500">— {c.source}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-zinc-500 italic">No recurring complaints detected.</p>
            )}
          </div>
        </div>
      )}

      {/* Best For & Quotes */}
      <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-3">
        <div className="inline-flex items-center gap-2 text-xs text-zinc-300 bg-white/5 border border-white/10 rounded-xl px-3 py-2 w-fit">
          <Award className="w-4 h-4 text-amber-400 shrink-0" />
          <span><strong className="text-white">Best for:</strong> {summary.bestFor}</span>
        </div>

        {summary.highlights.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {summary.highlights.map((h, i) => (
              <div key={i} className="p-3 rounded-xl bg-black/25 border border-white/[0.06] text-xs text-zinc-300 space-y-1.5">
                <Quote className="w-3.5 h-3.5 text-violet-400" />
                <p className="italic leading-relaxed">“{h.text}”</p>
                <p className="text-[11px] text-zinc-500">
                  {h.author} · {h.rating}★ {h.verified ? '· Verified Ticket' : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
