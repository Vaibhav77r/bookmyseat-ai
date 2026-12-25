import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Star,
  Clock,
  MapPin,
  Bookmark,
  ArrowLeft,
  Calendar,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ReviewSummaryPanel } from '../components/ReviewSummaryPanel';
import { DemandChartPanel } from '../components/DemandChartPanel';
import type { DemandForecast, EventItem, ReviewItem, ReviewSummary, ShowtimeDetail } from '../types';
import { categoryLabel, formatDuration, formatINR, formatShowDate, formatShowTime } from '../utils/format';

export function EventDetailPage() {
  const { idOrSlug } = useParams();
  const { user, setAuthModalOpen } = useAuth();
  const toast = useToast();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [showtimes, setShowtimes] = useState<ShowtimeDetail[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(null);
  const [demandPeak, setDemandPeak] = useState<DemandForecast | null>(null);
  const [cityFilter, setCityFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revAuthor, setRevAuthor] = useState('');
  const [submittingRev, setSubmittingRev] = useState(false);

  const load = async () => {
    if (!idOrSlug) return;
    setLoading(true);
    try {
      const d = await apiFetch(`/api/events/${idOrSlug}`);
      setEvent(d.event);
      setShowtimes(d.showtimes);
      setReviews(d.reviews);
      setReviewSummary(d.reviewSummary);
      setDemandPeak(d.demandSummary?.peakShowtime || null);
    } catch (err: any) {
      toast.push('Event unavailable', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [idOrSlug, user?.id]);

  const toggleSave = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (!event) return;
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/events/${event.id}/save`, { method: 'POST' });
      setEvent({ ...event, isSaved: res.saved });
      toast.push(res.saved ? 'Saved to Watchlist' : 'Removed from Watchlist', 'AI recommendations updated.', 'success');
    } catch (err: any) {
      toast.push('Error', err.message, 'error');
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setSubmittingRev(true);
    try {
      const res = await apiFetch<{ review: ReviewItem; summary: ReviewSummary }>(`/api/reviews/event/${event.id}`, {
        method: 'POST',
        body: JSON.stringify({
          rating: revRating,
          title: revTitle,
          body: revBody,
          authorName: user?.name || revAuthor || 'Movie Lover',
        }),
      });
      setReviews((prev) => [res.review, ...prev]);
      setReviewSummary(res.summary);
      setRevTitle('');
      setRevBody('');
      toast.push('Review submitted!', 'AI consensus summary recomputed live.', 'success');
    } catch (err: any) {
      toast.push('Could not submit review', err.message, 'error');
    } finally {
      setSubmittingRev(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="h-96 rounded-3xl bg-surface-900 animate-pulse border border-white/5" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Event not found</h2>
        <Link to="/" className="text-rose-400 hover:underline text-sm">Return to Discover</Link>
      </div>
    );
  }

  const cities = [...new Set(showtimes.map((s) => s.city))];
  const visibleShowtimes = cityFilter === 'all' ? showtimes : showtimes.filter((s) => s.city === cityFilter);

  return (
    <div className="pb-16 space-y-12">
      {/* Cinematic Hero Backdrop */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <img
          src={event.posterUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/80 to-[#09090b]/60" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-12">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white mb-6 transition">
            <ArrowLeft className="w-4 h-4" /> Back to Discover
          </Link>

          <div className="flex flex-col md:flex-row gap-8 items-start">
            <img
              src={event.posterUrl}
              alt={event.title}
              className="w-52 sm:w-64 aspect-[2/3] rounded-2xl object-cover shadow-2xl border border-white/15 shrink-0"
            />

            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-200 border border-rose-500/35">
                  {categoryLabel(event.category)}
                </span>
                <span className="px-2.5 py-1 rounded-full text-xs bg-white/10 text-zinc-200 border border-white/10">
                  {event.certificate}
                </span>
                <span className="px-2.5 py-1 rounded-full text-xs bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {event.rating.toFixed(1)} ({event.voteCount.toLocaleString()} votes)
                </span>
              </div>

              <div>
                <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight">
                  {event.title}
                </h1>
                <p className="text-base text-rose-200/90 mt-1">{event.subtitle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-300">
                <span className="flex items-center gap-1.5"><Clock className="w-4 h-4 text-zinc-500" /> {formatDuration(event.durationMins)}</span>
                <span>{event.language}</span>
                <span>{event.genres.join(' · ')}</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {event.formats.map((f) => (
                  <span key={f} className="px-2.5 py-1 rounded-lg bg-surface-850 border border-white/15 text-xs font-medium text-zinc-100">
                    {f}
                  </span>
                ))}
              </div>

              <p className="text-sm text-zinc-300 leading-relaxed max-w-2xl">
                {event.description}
              </p>

              <div className="text-xs text-zinc-400 space-y-1 pt-1">
                <p><strong className="text-zinc-200">Creator / Artist:</strong> {event.directorOrArtist}</p>
                {event.castList && event.castList.length > 0 && (
                  <p><strong className="text-zinc-200">Featuring:</strong> {event.castList.join(', ')}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {showtimes[0] && (
                  <Link
                    to={`/book/${showtimes[0].id}`}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-display font-bold text-sm shadow-lg shadow-rose-500/25 transition"
                  >
                    Book Seats · from {formatINR(event.basePrice)}
                  </Link>
                )}
                <button
                  onClick={toggleSave}
                  className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center gap-2 transition ${
                    event.isSaved
                      ? 'bg-white/15 border-rose-400/50 text-rose-200'
                      : 'bg-surface-850 border-white/10 text-zinc-200 hover:border-white/25'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${event.isSaved ? 'fill-rose-400 text-rose-400' : ''}`} />
                  {event.isSaved ? 'Saved' : 'Watchlist'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Showtimes Selector */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-rose-400" /> Select Showtime & Venue
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">Live seat inventory updates instantaneously over WebSockets.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setCityFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-medium border ${cityFilter === 'all' ? 'bg-white/15 border-white/30 text-white' : 'bg-surface-900 border-white/10 text-zinc-400'}`}
              >
                All Cities
              </button>
              {cities.map((c) => (
                <button
                  key={c}
                  onClick={() => setCityFilter(c)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border ${cityFilter === c ? 'bg-white/15 border-white/30 text-white' : 'bg-surface-900 border-white/10 text-zinc-400'}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleShowtimes.map((st) => {
              const occ = st.stats?.occupancyPct ?? 0;
              const statusColor =
                occ >= 80 ? 'text-rose-300 bg-rose-500/15 border-rose-500/30' : occ >= 55 ? 'text-amber-300 bg-amber-500/15 border-amber-500/30' : 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30';
              return (
                <Link
                  key={st.id}
                  to={`/book/${st.id}`}
                  className="rounded-2xl bg-surface-900 border border-white/10 hover:border-rose-500/45 p-5 flex flex-col justify-between gap-4 transition group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display font-bold text-base text-white group-hover:text-rose-300 transition">
                        {st.venueName}
                      </div>
                      <div className="text-xs text-zinc-400 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-zinc-500" /> {st.area}, {st.city} · {st.screenName}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${statusColor}`}>
                      {st.stats?.available ?? 0} open
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1.5 rounded-xl bg-surface-850 border border-white/10 font-display font-bold text-sm text-white">
                        {formatShowDate(st.startTime)} · {formatShowTime(st.startTime)}
                      </span>
                      <span className="text-[11px] px-2 py-1 rounded-lg bg-white/5 text-zinc-300 font-medium">
                        {st.format}
                      </span>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-zinc-200">
                        {formatINR(st.minPrice || event.basePrice)} – {formatINR(st.maxPrice || event.maxPrice)}
                      </div>
                      <div className="text-[10px] text-rose-400 font-medium">Choose Seats →</div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* AI Demand Forecast */}
        {demandPeak && (
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Sparkles className="w-3.5 h-3.5" /> Predictive Intelligence
            </div>
            <DemandChartPanel forecast={demandPeak} />
          </section>
        )}

        {/* AI Review Summarization */}
        <section className="space-y-6">
          {reviewSummary && <ReviewSummaryPanel summary={reviewSummary} />}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Review List */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-display font-bold text-lg text-white">
                Audience Reviews ({reviews.length})
              </h3>
              {reviews.map((r) => (
                <div key={r.id} className="rounded-2xl bg-surface-900 border border-white/[0.08] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-white">{r.authorName}</span>
                      {r.verifiedBooking && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> Verified
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {r.rating}/5
                    </span>
                  </div>
                  {r.title && <p className="text-sm font-semibold text-zinc-100">{r.title}</p>}
                  <p className="text-xs text-zinc-300 leading-relaxed">{r.body}</p>
                </div>
              ))}
            </div>

            {/* Add Review Form */}
            <form onSubmit={handleAddReview} className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-3.5 h-fit">
              <h3 className="font-display font-bold text-base text-white">Write a Review</h3>
              <p className="text-[11px] text-zinc-400">
                New reviews immediately recompute the AI Review Consensus & aspect scores above.
              </p>

              {!user && (
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Your Name</label>
                  <input
                    required
                    value={revAuthor}
                    onChange={(e) => setRevAuthor(e.target.value)}
                    placeholder="e.g. Aarav"
                    className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}

              <div>
                <label className="text-xs text-zinc-400 block mb-1">Rating</label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRevRating(n)}
                      className={`flex-1 py-1.5 rounded-lg border text-xs font-bold transition ${
                        revRating >= n ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-surface-850 border-white/10 text-zinc-500'
                      }`}
                    >
                      {n}★
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-zinc-400 block mb-1">Headline</label>
                <input
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="Sum it up in a few words"
                  className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400 block mb-1">Review</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={revBody}
                  onChange={(e) => setRevBody(e.target.value)}
                  placeholder="Mention visuals, sound, acting, pacing, crowd energy..."
                  className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={submittingRev}
                className="w-full py-2.5 rounded-xl bg-violet-500 hover:bg-violet-600 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingRev ? 'Analyzing & Posting...' : 'Post Review'}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
