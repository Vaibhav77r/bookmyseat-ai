'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles, Zap, Star, MapPin, Search, Heart, TrendingUp, Calendar, Clock, ArrowRight,
} from 'lucide-react';
import { api, getSavedCity, saveCity } from '@/lib/api';
import { formatINR, parseJsonList } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

const CITIES = ['All', 'Pune', 'Mumbai', 'Bengaluru', 'Delhi'];
const CATEGORIES = ['all', 'movie', 'concert', 'comedy', 'theatre', 'sports'];
const LANGUAGES = ['All', 'Hindi', 'English', 'Japanese'];
const BUDGETS = [
  { label: 'Any budget', value: '' },
  { label: 'Under ₹300', value: '300' },
  { label: 'Under ₹500', value: '500' },
  { label: 'Under ₹1,000', value: '1000' },
];

export default function HomePage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const qc = useQueryClient();

  const [city, setCity] = useState('All');
  const [category, setCategory] = useState('all');
  const [language, setLanguage] = useState('All');
  const [maxPrice, setMaxPrice] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const saved = getSavedCity();
    if (saved) setCity(saved);
  }, []);

  const changeCity = (next: string) => {
    setCity(next);
    saveCity(next);
  };

  const buildUrl = () => {
    const params = new URLSearchParams();
    if (activeQuery.trim()) {
      params.set('q', activeQuery.trim());
    }
    if (category !== 'all') params.set('category', category);
    if (city !== 'All') params.set('city', city);
    if (language !== 'All') params.set('language', language);
    if (maxPrice) params.set('maxPrice', maxPrice);
    params.set('size', '24');
    return `${activeQuery.trim() ? '/api/v1/ai/search' : '/api/v1/events'}?${params.toString()}`;
  };

  const eventsQ = useQuery({
    queryKey: ['events', category, city, language, maxPrice, activeQuery, user?.id],
    queryFn: () => api(buildUrl()),
  });

  const recQ = useQuery({
    queryKey: ['recs', user?.id, city],
    queryFn: () => {
      const genres = parseJsonList(user?.preferredGenres).join(',');
      const c = city !== 'All' ? city : (user?.city || '');
      return api(`/api/v1/ai/recommendations?limit=4&city=${encodeURIComponent(c)}&genres=${encodeURIComponent(genres)}`);
    },
  });

  const events: any[] = eventsQ.data?.events || [];
  const parsed = eventsQ.data?.parsedFilters;
  const recs: any[] = recQ.data?.recommendations || [];
  const trending: any[] = recQ.data?.trending || [];
  const featured = events.find((e) => e.featured) || events[0];

  const toggleSave = async (e: React.MouseEvent, ev: any) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    try {
      await api(`/api/v1/me/saved/${ev.id}`, { method: ev.saved ? 'DELETE' : 'PUT' });
      setToast(ev.saved ? `Removed ${ev.title} from saved events.` : `Saved ${ev.title} to your account.`);
      qc.invalidateQueries({ queryKey: ['events'] });
      setTimeout(() => setToast(''), 2500);
    } catch (ex: any) {
      setToast(ex.message);
    }
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setActiveQuery('');
    setCategory('all');
    setLanguage('All');
    setMaxPrice('');
    changeCity('All');
  };

  return (
    <div className="space-y-10">
      {/* Featured Cinema Hero */}
      {featured && !activeQuery && (
        <section className="relative overflow-hidden rounded-3xl border border-[#2b2b37] bg-[#15151e]">
          <div className="absolute inset-0">
            <img
              src={featured.posterUrl}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover opacity-20 blur-sm scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0b0b10] via-[#0b0b10]/90 to-[#0b0b10]/60" />
          </div>
          <div className="relative grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 p-6 sm:p-10 items-center">
            <div className="space-y-4 max-w-xl">
              <div className="flex flex-wrap gap-2">
                <Badge className="capitalize">{featured.category}</Badge>
                <Badge variant="slate">{featured.language}</Badge>
                {featured.flashSale && <Badge variant="amber"><Zap className="h-3 w-3" /> Flash Sale</Badge>}
                {featured.reviewCount > 0 ? (
                  <Badge variant="emerald"><Star className="h-3 w-3 fill-emerald-300" /> {featured.rating} ({featured.reviewCount})</Badge>
                ) : (
                  <Badge variant="blue">New</Badge>
                )}
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#faf9fc]">
                {featured.title}
              </h1>
              <p className="text-sm sm:text-base text-[#aaaaba] leading-relaxed">
                {featured.description}
              </p>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#aaaaba]">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {featured.durationMins} mins</span>
                <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {(featured.showCities || parseJsonList(featured.cities)).join(', ') || 'Multiple cities'}</span>
                <span className="font-semibold text-[#faf9fc]">
                  {featured.soldOut ? 'Sold out · Waitlist open' : `From ${formatINR(featured.startingPrice ?? featured.basePrice)}`}
                </span>
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link href={`/events/${featured.slug}${city !== 'All' ? `?city=${encodeURIComponent(city)}` : ''}`}>
                  <Button size="lg">
                    {featured.soldOut ? 'Join Waitlist' : 'Select Seats'} <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/flash-sale">
                  <Button size="lg" variant="secondary"><Zap className="h-4 w-4 text-[#ff5665]" /> Flash-Sale Room</Button>
                </Link>
              </div>
            </div>
            <img
              src={featured.posterUrl}
              alt={featured.title}
              className="hidden md:block w-52 aspect-[2/3] rounded-2xl object-cover border border-[#2b2b37] shadow-2xl"
            />
          </div>
        </section>
      )}

      {/* Search & Filters */}
      <section className="space-y-4">
        <form onSubmit={submitSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#aaaaba] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search movies, concerts, cities, or natural-language phrases"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder='Try: "Hindi films in Pune under ₹500" or "today"'
              className="w-full min-h-[46px] rounded-xl border border-[#2b2b37] bg-[#15151e] pl-10 pr-4 text-sm text-[#faf9fc] placeholder:text-[#aaaaba]/70"
            />
          </div>
          <Button type="submit" size="default">Search</Button>
          {(activeQuery || city !== 'All' || language !== 'All' || maxPrice || category !== 'all') && (
            <Button type="button" variant="secondary" onClick={clearFilters}>Reset</Button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => changeCity(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[#2b2b37] bg-[#15151e] px-3 text-xs text-[#faf9fc]"
          >
            {CITIES.map((c) => <option key={c} value={c}>{c === 'All' ? 'All cities' : c}</option>)}
          </select>
          <select
            aria-label="Filter by language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[#2b2b37] bg-[#15151e] px-3 text-xs text-[#faf9fc]"
          >
            {LANGUAGES.map((l) => <option key={l} value={l}>{l === 'All' ? 'All languages' : l}</option>)}
          </select>
          <select
            aria-label="Filter by budget"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[#2b2b37] bg-[#15151e] px-3 text-xs text-[#faf9fc]"
          >
            {BUDGETS.map((b) => <option key={b.label} value={b.value}>{b.label}</option>)}
          </select>

          <div className="flex flex-wrap gap-1.5 ml-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold capitalize border transition ${
                  category === cat
                    ? 'bg-[#ff5665] border-[#ff5665] text-white'
                    : 'bg-[#15151e] border-[#2b2b37] text-[#aaaaba] hover:text-[#faf9fc]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {activeQuery && parsed && (
          <div className="text-xs text-[#aaaaba] flex flex-wrap gap-2 items-center">
            <span>Interpreted filters for <strong className="text-[#faf9fc]">&ldquo;{activeQuery}&rdquo;</strong>:</span>
            {parsed.category && <Badge variant="slate">{parsed.category}</Badge>}
            {parsed.city && <Badge variant="slate">{parsed.city}</Badge>}
            {parsed.language && <Badge variant="slate">{parsed.language}</Badge>}
            {parsed.maxPrice > 0 && <Badge variant="slate">≤ {formatINR(parsed.maxPrice)}</Badge>}
          </div>
        )}
      </section>

      {toast && (
        <div role="status" className="rounded-xl border border-[#2b2b37] bg-[#15151e] px-4 py-2.5 text-xs text-[#faf9fc]">
          {toast}
        </div>
      )}

      {/* Catalog Grid */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#faf9fc]">
              {activeQuery ? `Search results (${eventsQ.data?.count ?? 0})` : 'Now showing & upcoming'}
            </h2>
            <p className="text-xs text-[#aaaaba] mt-0.5">
              Availability and starting prices are computed live from future showtimes.
            </p>
          </div>
        </div>

        {eventsQ.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-96 animate-pulse rounded-2xl border border-[#2b2b37] bg-[#15151e]" />
            ))}
          </div>
        ) : eventsQ.isError ? (
          <Card className="p-8 text-center text-sm text-[#ff9da6]">
            Unable to load events right now. Please retry shortly.
          </Card>
        ) : events.length === 0 ? (
          <Card className="p-10 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-[#faf9fc]">No matching upcoming shows</p>
            <p className="text-xs text-[#aaaaba]">Try clearing a filter or broadening your price ceiling.</p>
            <Button variant="secondary" onClick={clearFilters}>Show all events</Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {events.map((ev) => (
              <Link
                key={ev.id}
                href={`/events/${ev.slug}${city !== 'All' ? `?city=${encodeURIComponent(city)}` : ''}`}
                className="block h-full"
              >
                <Card className="group overflow-hidden hover:border-[#ff5665]/60 transition h-full flex flex-col">
                  <div className="relative aspect-[2/3] overflow-hidden bg-[#0b0b10]">
                    <img
                      src={ev.posterUrl}
                      alt={ev.title}
                      className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b10] via-transparent to-transparent" />
                    <button
                      type="button"
                      onClick={(e) => toggleSave(e, ev)}
                      aria-label={ev.saved ? `Remove ${ev.title} from saved` : `Save ${ev.title}`}
                      className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border border-[#2b2b37] bg-[#0b0b10]/80 text-[#faf9fc] hover:border-[#ff5665]"
                    >
                      <Heart className={`h-4 w-4 ${ev.saved ? 'fill-[#ff5665] text-[#ff5665]' : ''}`} />
                    </button>
                    <div className="absolute top-3 left-3 flex gap-1.5">
                      <Badge variant="slate" className="capitalize bg-[#0b0b10]/80">{ev.category}</Badge>
                      {ev.flashSale && <Badge variant="amber"><Zap className="h-3 w-3" /> Flash</Badge>}
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs">
                      {ev.reviewCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#0b0b10]/85 px-2 py-0.5 text-emerald-300 font-semibold">
                          <Star className="h-3 w-3 fill-emerald-300" /> {ev.rating}
                        </span>
                      ) : (
                        <span className="rounded-md bg-[#0b0b10]/85 px-2 py-0.5 text-sky-300 font-semibold">New</span>
                      )}
                      <span className="rounded-md bg-[#0b0b10]/85 px-2 py-0.5 text-[#faf9fc]">{ev.language}</span>
                    </div>
                  </div>
                  <div className="p-4 flex flex-col gap-2 flex-1">
                    <h3 className="font-display font-bold text-[#faf9fc] truncate">{ev.title}</h3>
                    <p className="text-xs text-[#aaaaba] truncate">{parseJsonList(ev.genres).join(' · ')}</p>
                    <div className="mt-auto pt-2 border-t border-[#2b2b37] flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-[#aaaaba] truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {(ev.showCities || []).join(', ') || 'Upcoming'}
                      </span>
                      {ev.soldOut ? (
                        <span className="font-semibold text-amber-300">Waitlist</span>
                      ) : (
                        <span className="font-semibold text-[#faf9fc]">{formatINR(ev.startingPrice ?? ev.basePrice)}</span>
                      )}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Personalized Recommendations */}
      {recs.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#ff5665] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                {recQ.data?.coldStart ? 'Cold-start suggestions' : 'Personalized for you'}
              </div>
              <h2 className="font-display text-2xl font-bold text-[#faf9fc] mt-0.5">
                {user ? `Picked for ${user.name}` : 'Recommended picks'}
              </h2>
            </div>
            {!user && (
              <Button variant="secondary" size="sm" onClick={() => setAuthModalOpen(true)}>
                Sign in to personalize
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {recs.map((r) => {
              const ev = r.event;
              return (
                <Link key={ev.id} href={`/events/${ev.slug}`}>
                  <Card className="p-4 flex gap-3 hover:border-[#ff5665]/60 transition h-full">
                    <img src={ev.posterUrl} alt={ev.title} className="w-16 h-24 rounded-lg object-cover shrink-0 border border-[#2b2b37]" />
                    <div className="min-w-0 flex flex-col gap-1">
                      <h3 className="font-display text-sm font-bold text-[#faf9fc] truncate">{ev.title}</h3>
                      <p className="text-[11px] text-[#aaaaba] line-clamp-2">{(r.reasons || []).slice(0, 2).join(' · ')}</p>
                      <span className="mt-auto text-xs font-semibold text-[#ff8d97]">{r.matchScore}% match</span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Trending (24h confirmed bookings) */}
      {trending.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-[#faf9fc] flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#ff5665]" /> Trending now
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {trending.slice(0, 4).map((ev, i) => (
              <Link key={ev.id} href={`/events/${ev.slug}`}>
                <Card className="p-3.5 flex items-center gap-3 hover:border-[#ff5665]/50 transition">
                  <span className="font-display text-xl font-bold text-[#ff5665] w-6 text-center">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-[#faf9fc] truncate">{ev.title}</div>
                    <div className="text-[11px] text-[#aaaaba] flex items-center gap-1.5">
                      <Calendar className="h-3 w-3" /> {ev.futureShowCount} future show(s)
                      {ev.confirmedLast24h > 0 && ` · ${ev.confirmedLast24h} booked (24h)`}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
