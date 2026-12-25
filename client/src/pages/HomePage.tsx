import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Sparkles,
  X,
  Film,
  Music2,
  Laugh,
  Theater,
  Gamepad2,
  SlidersHorizontal,
  ArrowRight,
  Zap,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { EventCard } from '../components/EventCard';
import type { EventItem, NlSearchResponse, RecommendationItem } from '../types';

const CATEGORIES = [
  { id: 'all', label: 'All Events', Icon: Sparkles },
  { id: 'movie', label: 'Movies', Icon: Film },
  { id: 'concert', label: 'Concerts', Icon: Music2 },
  { id: 'comedy', label: 'Comedy', Icon: Laugh },
  { id: 'theatre', label: 'Theatre', Icon: Theater },
  { id: 'sports', label: 'Esports', Icon: Gamepad2 },
];

const SAMPLE_QUERIES = [
  'sci-fi IMAX movie tonight under ₹500',
  'electronic or rock concert in Mumbai',
  'funny stand-up comedy this weekend',
  'highest rated anime thriller',
  'acoustic unplugged date night chill',
  'family friendly musical theatre',
];

export function HomePage() {
  const { user, demoAccounts, demoLogin, setAuthModalOpen } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [category, setCategory] = useState('all');
  const [city, setCity] = useState('all');
  const [sort, setSort] = useState('popular');
  const [loadingEvents, setLoadingEvents] = useState(true);

  const [recs, setRecs] = useState<RecommendationItem[]>([]);
  const [recMode, setRecMode] = useState<string>('trending_cold_start');

  const [nlQuery, setNlQuery] = useState('');
  const [nlResult, setNlResult] = useState<NlSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  // Load events catalog
  useEffect(() => {
    setLoadingEvents(true);
    const params = new URLSearchParams();
    if (category !== 'all') params.set('category', category);
    if (city !== 'all') params.set('city', city);
    params.set('sort', sort);
    apiFetch<{ events: EventItem[]; meta: { cities: string[] } }>(`/api/events?${params.toString()}`)
      .then((d) => {
        setEvents(d.events);
        setCities(d.meta.cities || []);
      })
      .catch(() => {})
      .finally(() => setLoadingEvents(false));
  }, [category, city, sort]);

  // Load AI Personalized Recommendations (re-runs on user/persona switch!)
  useEffect(() => {
    apiFetch<{ mode: string; recommendations: RecommendationItem[] }>('/api/ai/recommendations?limit=4')
      .then((d) => {
        setRecs(d.recommendations);
        setRecMode(d.mode);
      })
      .catch(() => {});
  }, [user?.id, user?.preferredGenres?.join(','), user?.city]);

  const executeNlSearch = async (queryText?: string) => {
    const q = (queryText ?? nlQuery).trim();
    if (!q) {
      setNlResult(null);
      return;
    }
    setNlQuery(q);
    setSearching(true);
    try {
      const res = await apiFetch<NlSearchResponse>('/api/ai/search', {
        method: 'POST',
        body: JSON.stringify({ query: q }),
      });
      setNlResult(res);
    } catch {
      setNlResult(null);
    } finally {
      setSearching(false);
    }
  };

  const featured = events.find((e) => e.isFeatured) || events[0];

  return (
    <div className="space-y-14 pb-10">
      {/* Hero + Natural Language AI Search */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        {featured && (
          <img
            src={featured.posterUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20 blur-2xl scale-110 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#09090b]/70 via-[#09090b]/85 to-[#09090b]" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-12 sm:pb-14">
          <div className="max-w-3xl space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-rose-400" />
              Real-Time Seat Locking · WebSocket Sync · 5 Built-In AI Engines
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.06]">
              Book the <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 via-amber-300 to-rose-400">best seat</span> in the house, effortlessly.
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 max-w-2xl leading-relaxed">
              Movies, stadium concerts, stand-up comedy, grand theatre, and live esports — powered by atomic concurrency protection, QR passes, and intelligent seat & demand AI.
            </p>

            {/* AI Natural Language Search Box */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeNlSearch();
              }}
              className="pt-2"
            >
              <div className="flex flex-col sm:flex-row gap-2 p-2 rounded-2xl glass-panel border border-white/15 shadow-2xl shadow-black/50 focus-within:border-rose-500/60 transition">
                <div className="flex-1 flex items-center gap-3 px-3">
                  <Search className="w-5 h-5 text-rose-400 shrink-0" />
                  <input
                    value={nlQuery}
                    onChange={(e) => setNlQuery(e.target.value)}
                    placeholder='Try: "sci-fi IMAX movie tonight under ₹500" or "rock concert in Mumbai"'
                    className="w-full py-2.5 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                  />
                  {nlQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setNlQuery('');
                        setNlResult(null);
                      }}
                      className="text-zinc-500 hover:text-white"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-display font-bold text-sm transition flex items-center justify-center gap-2 shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  {searching ? 'Parsing...' : 'AI Search'}
                </button>
              </div>
            </form>

            {/* Clickable Prompt Examples */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-zinc-500 mr-1">Try asking:</span>
              {SAMPLE_QUERIES.slice(0, 4).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => executeNlSearch(q)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-300 hover:text-white transition"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Trust Highlights */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 max-w-4xl">
            {[
              { icon: ShieldCheck, title: 'Zero Double-Bookings', desc: 'ACID transactional locks', col: 'text-emerald-400' },
              { icon: Zap, title: 'Live Seat Updates', desc: '5-min hold + WS broadcast', col: 'text-amber-400' },
              { icon: Sparkles, title: 'AI Seat Advisor', desc: 'Sightline & acoustic scoring', col: 'text-sky-400' },
              { icon: ArrowRight, title: 'Concurrency Lab', desc: 'Test 30 parallel lock racers', col: 'text-rose-400', link: '/organizer' },
            ].map((item) => {
              const Icon = item.icon;
              const inner = (
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:border-white/20 transition flex items-start gap-2.5 h-full">
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${item.col}`} />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">{item.title}</div>
                    <div className="text-[11px] text-zinc-500">{item.desc}</div>
                  </div>
                </div>
              );
              return item.link ? (
                <Link key={item.title} to={item.link}>{inner}</Link>
              ) : (
                <div key={item.title}>{inner}</div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-14">
        {/* Natural Language Search Results */}
        {nlResult && (
          <section className="rounded-3xl bg-gradient-to-br from-surface-900 to-[#15111a] border border-rose-500/25 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-rose-400" />
                  <h2 className="font-display text-lg font-bold text-white">
                    AI Search Results for “{nlResult.query}”
                  </h2>
                </div>
                <p className="text-xs text-zinc-400">{nlResult.summary}</p>
                {nlResult.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {nlResult.chips.map((c, i) => (
                      <span
                        key={i}
                        className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-500/30"
                      >
                        {c.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  setNlResult(null);
                  setNlQuery('');
                }}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Clear
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {nlResult.results.map((r) => (
                <EventCard
                  key={r.event.id}
                  event={r.event}
                  reasons={r.matchReasons}
                />
              ))}
            </div>
          </section>
        )}

        {/* AI Personalized Recommendations */}
        {!nlResult && recs.length > 0 && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-400 mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  {recMode === 'personalized'
                    ? `Personalized For ${user?.name.split(' ')[0]}`
                    : 'AI Curated Picks'}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {recMode === 'personalized'
                    ? `Recommended for your ${user?.personaLabel || 'taste'}`
                    : 'Top Matches Right Now'}
                </h2>
              </div>

              {/* Instant Persona Switcher to demo live personalization! */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-zinc-500">Preview persona:</span>
                {demoAccounts.slice(0, 3).map((acc) => {
                  const active = user?.email === acc.email;
                  return (
                    <button
                      key={acc.id}
                      onClick={() => demoLogin(acc.email)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition flex items-center gap-1.5 ${
                        active
                          ? 'bg-white/15 border-rose-400/50 text-white'
                          : 'bg-surface-900 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: acc.avatarColor }} />
                      {acc.personaLabel.split(' & ')[0]}
                    </button>
                  );
                })}
                {!user && (
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="text-[11px] text-rose-300 hover:text-rose-200 underline underline-offset-2 ml-1"
                  >
                    Sign in
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {recs.map((rec) => (
                <EventCard
                  key={rec.event.id}
                  event={rec.event}
                  matchScore={rec.matchScore}
                  reasons={rec.reasons}
                  compact
                />
              ))}
            </div>
          </section>
        )}

        {/* Full Catalog Browse & Filters */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-2xl font-bold text-white">
              Now Showing & Upcoming Live
            </h2>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-900 border border-white/10 text-xs text-zinc-300">
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" />
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="bg-transparent focus:outline-none text-zinc-200"
                >
                  <option value="all" className="bg-surface-900">All Cities</option>
                  {cities.map((c) => (
                    <option key={c} value={c} className="bg-surface-900">{c}</option>
                  ))}
                </select>
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-surface-900 border border-white/10 text-xs text-zinc-200 focus:outline-none"
              >
                <option value="popular">Most Popular</option>
                <option value="rating">Highest Rated</option>
                <option value="soonest">Starting Soonest</option>
                <option value="price_asc">Price: Low to High</option>
              </select>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setCategory(id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                  category === id
                    ? 'bg-rose-500 text-white border-rose-400 shadow-lg shadow-rose-500/20'
                    : 'bg-surface-900 text-zinc-400 border-white/10 hover:text-white hover:border-white/20'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {loadingEvents ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="aspect-[2/3] rounded-2xl bg-surface-900 animate-pulse border border-white/5" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-2xl bg-surface-900 border border-white/10 p-12 text-center text-sm text-zinc-400">
              No events found matching those filters. Try switching city or category.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {events.map((evt) => (
                <EventCard key={evt.id} event={evt} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
