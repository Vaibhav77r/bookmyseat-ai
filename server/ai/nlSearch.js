import { getDb, safeJsonParse } from '../db.js';
import { getShowtimeSeatStats } from '../services/bookingService.js';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'for', 'to', 'of', 'and', 'or', 'with', 'show', 'me',
  'find', 'want', 'looking', 'book', 'tickets', 'ticket', 'please', 'near', 'good', 'some',
  'any', 'something', 'events', 'event', 'watch', 'see', 'go', 'is', 'are', 'under', 'below',
  'less', 'than', 'max', 'budget', 'around', 'seats', 'seat', 'people', 'person', 'friends',
]);

const CATEGORY_SYNONYMS = {
  movie: ['movie', 'movies', 'film', 'films', 'cinema', 'flick'],
  concert: ['concert', 'concerts', 'gig', 'music', 'band', 'festival', 'tour', 'live music', 'edm', 'dj'],
  comedy: ['comedy', 'standup', 'stand-up', 'roast', 'improv', 'comic', 'funny', 'laugh'],
  theatre: ['theatre', 'theater', 'play', 'musical', 'broadway', 'stage', 'orchestra', 'drama live'],
  sports: ['esports', 'gaming', 'championship', 'finals', 'tournament', 'sports', 'match'],
};

const GENRE_SYNONYMS = {
  'Sci-Fi': ['sci-fi', 'scifi', 'sci fi', 'space', 'alien', 'future', 'futuristic', 'cosmic', 'planet'],
  Thriller: ['thriller', 'suspense', 'noir', 'neo-noir', 'detective', 'crime'],
  Horror: ['horror', 'scary', 'ghost', 'spooky', 'creepy', 'chilling'],
  Anime: ['anime', 'japanese animation', 'manga', 'cyberpunk'],
  Action: ['action', 'fight', 'adrenaline', 'explosive'],
  Comedy: ['comedy', 'funny', 'hilarious', 'laugh', 'lighthearted', 'fun', 'caper'],
  Drama: ['drama', 'emotional', 'moving', 'heartwarming'],
  Musical: ['musical', 'music', 'raga', 'sitar', 'orchestra', 'songs'],
  Electronic: ['electronic', 'edm', 'synth', 'synthpop', 'techno', 'laser'],
  Indie: ['indie', 'acoustic', 'unplugged', 'chill', 'soulful'],
  Rock: ['rock', 'guitar', 'alternative', 'loud', 'metal', 'band'],
  Adventure: ['adventure', 'heist', 'epic'],
  Mystery: ['mystery', 'whodunit', 'twist', 'mind-bending'],
};

const CITY_SYNONYMS = {
  Mumbai: ['mumbai', 'bombay', 'bandra', 'bkc', 'lower parel', 'nariman point'],
  Bengaluru: ['bengaluru', 'bangalore', 'indiranagar', 'koramangala'],
  Delhi: ['delhi', 'new delhi', 'ncr', 'vasant kunj'],
};

const FORMAT_SYNONYMS = {
  'IMAX 3D': ['imax', 'imax 3d', 'huge screen'],
  '4DX': ['4dx', 'motion'],
  'Dolby Atmos': ['dolby', 'atmos', 'surround'],
  'Live Arena': ['arena', 'stadium', 'fan pit'],
  Unplugged: ['unplugged', 'acoustic', 'intimate'],
  'Grand Stage': ['grand stage', 'vip', 'orchestra'],
};

const MOOD_KEYWORDS = {
  'date-night': ['date', 'date night', 'romantic', 'couple', 'two'],
  family: ['family', 'kids', 'parents', 'everyone', 'clean'],
  'late-night': ['late night', 'midnight', 'after hours', 'late'],
  'mind-bending': ['mind-bending', 'mind bending', 'smart', 'clever', 'twist', 'deep'],
  adrenaline: ['adrenaline', 'intense', 'epic', 'wild', 'hype', 'high energy'],
  chill: ['chill', 'relax', 'relaxing', 'calm', 'cozy', 'soothing'],
  affordable: ['cheap', 'affordable', 'budget', 'inexpensive', 'under'],
};

export function parseNaturalLanguageQuery(rawQuery) {
  const q = String(rawQuery || '').trim();
  const lower = q.toLowerCase();

  const intent = {
    rawQuery: q,
    categories: [],
    genres: [],
    languages: [],
    cities: [],
    formats: [],
    moods: [],
    maxPrice: null,
    minPrice: null,
    minRating: null,
    dateWindow: null, // today | tonight | tomorrow | weekend
    timeOfDay: null, // morning | afternoon | evening | night
    partySize: null,
    sortBy: 'relevance', // relevance | price_asc | rating_desc | popularity | soonest
    keywords: [],
  };

  // Price ceiling ("under 500", "below ₹1,200", "less than 800")
  const priceMatch = lower.match(/(?:under|below|less than|max|within|upto|up to)\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+)/i);
  if (priceMatch) {
    const val = Number(priceMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) {
      // Handle casual dollar queries gracefully (~84 INR heuristic note handled transparently)
      intent.maxPrice = priceMatch[0].includes('$') ? Math.round(val * 84) : val;
    }
  } else if (/\b(cheap|budget|affordable|low price)\b/.test(lower)) {
    intent.maxPrice = 600;
  }

  // Party size ("for 4 people", "4 tickets", "couple")
  const partyMatch = lower.match(/(?:for|group of)\s*(\d+)\s*(?:people|persons|friends|guests|seats|tickets)?/);
  if (partyMatch) {
    intent.partySize = Math.min(10, Math.max(1, Number(partyMatch[1])));
  } else if (/\b(couple|date night|for two|2 people)\b/.test(lower)) {
    intent.partySize = 2;
  }

  // Categories
  for (const [cat, words] of Object.entries(CATEGORY_SYNONYMS)) {
    if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower))) {
      intent.categories.push(cat);
    }
  }

  // Genres
  for (const [genre, words] of Object.entries(GENRE_SYNONYMS)) {
    if (words.some((w) => lower.includes(w))) {
      intent.genres.push(genre);
    }
  }

  // Languages
  if (/\bhindi\b|\bbollywood\b/.test(lower)) intent.languages.push('Hindi');
  if (/\benglish\b|\bhollywood\b/.test(lower)) intent.languages.push('English');
  if (/\bjapanese\b|\banime\b/.test(lower)) intent.languages.push('Japanese');

  // Cities
  for (const [city, words] of Object.entries(CITY_SYNONYMS)) {
    if (words.some((w) => lower.includes(w))) {
      intent.cities.push(city);
    }
  }

  // Formats
  for (const [fmt, words] of Object.entries(FORMAT_SYNONYMS)) {
    if (words.some((w) => lower.includes(w))) {
      intent.formats.push(fmt);
    }
  }

  // Moods
  for (const [mood, words] of Object.entries(MOOD_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) {
      intent.moods.push(mood);
    }
  }

  // Rating
  if (/\b(best rated|highest rated|top rated|critically acclaimed|must watch)\b/.test(lower)) {
    intent.minRating = 4.6;
    intent.sortBy = 'rating_desc';
  }
  const ratingMatch = lower.match(/(?:above|over|min|rating)\s*(\d(?:\.\d)?)\s*(?:stars?|★)?/);
  if (ratingMatch) {
    const r = Number(ratingMatch[1]);
    if (r >= 1 && r <= 5) intent.minRating = r;
  }

  // Date & Time windows
  if (/\btonight\b/.test(lower)) {
    intent.dateWindow = 'today';
    intent.timeOfDay = 'evening';
  } else if (/\btoday\b/.test(lower)) {
    intent.dateWindow = 'today';
  } else if (/\btomorrow\b/.test(lower)) {
    intent.dateWindow = 'tomorrow';
  } else if (/\b(this weekend|weekend|sat|saturday|sun|sunday)\b/.test(lower)) {
    intent.dateWindow = 'weekend';
  }

  if (/\bmorning\b/.test(lower)) intent.timeOfDay = 'morning';
  else if (/\bafternoon\b/.test(lower)) intent.timeOfDay = 'afternoon';
  else if (/\bevening\b/.test(lower)) intent.timeOfDay = 'evening';
  else if (/\b(late night|late|midnight|night)\b/.test(lower)) intent.timeOfDay = 'night';

  // Sort intent
  if (/\b(cheapest|lowest price|budget first)\b/.test(lower)) intent.sortBy = 'price_asc';
  else if (/\b(popular|trending|hottest|most booked)\b/.test(lower)) intent.sortBy = 'popularity';
  else if (/\b(soonest|earliest|starting soon)\b/.test(lower)) intent.sortBy = 'soonest';

  // Free keywords for BM25 text matching
  intent.keywords = lower
    .split(/[^a-z0-9-]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok));

  // UI chips for transparent intent display
  const chips = [];
  intent.categories.forEach((c) => chips.push({ type: 'category', label: `Category: ${c}` }));
  intent.genres.forEach((g) => chips.push({ type: 'genre', label: `Genre: ${g}` }));
  intent.languages.forEach((l) => chips.push({ type: 'language', label: `Language: ${l}` }));
  intent.cities.forEach((c) => chips.push({ type: 'city', label: `City: ${c}` }));
  intent.formats.forEach((f) => chips.push({ type: 'format', label: `Format: ${f}` }));
  if (intent.maxPrice) chips.push({ type: 'maxPrice', label: `Max ₹${intent.maxPrice}` });
  if (intent.minRating) chips.push({ type: 'minRating', label: `${intent.minRating}+ ★` });
  if (intent.dateWindow) chips.push({ type: 'dateWindow', label: `When: ${intent.dateWindow}` });
  if (intent.timeOfDay) chips.push({ type: 'timeOfDay', label: `Slot: ${intent.timeOfDay}` });
  if (intent.partySize) chips.push({ type: 'partySize', label: `${intent.partySize} seats` });
  intent.moods
    .filter((m) => m !== 'affordable')
    .forEach((m) => chips.push({ type: 'mood', label: `Vibe: ${m.replace('-', ' ')}` }));

  return { intent, chips };
}

function matchesDateWindow(startTimeMs, dateWindow) {
  if (!dateWindow) return true;
  const now = new Date();
  const target = new Date(startTimeMs);
  const diffHours = (startTimeMs - now.getTime()) / 3600000;
  if (dateWindow === 'today') return diffHours >= -1 && diffHours <= 24;
  if (dateWindow === 'tomorrow') return diffHours >= 18 && diffHours <= 48;
  if (dateWindow === 'weekend') {
    const day = target.getDay();
    return day === 5 || day === 6 || day === 0 || (diffHours >= 24 && diffHours <= 120);
  }
  return true;
}

function matchesTimeOfDay(startTimeMs, slot) {
  if (!slot) return true;
  const h = new Date(startTimeMs).getHours();
  if (slot === 'morning') return h >= 6 && h < 12;
  if (slot === 'afternoon') return h >= 12 && h < 17;
  if (slot === 'evening') return h >= 17 && h <= 23;
  if (slot === 'night') return h >= 20 || h < 3;
  return true;
}

export function runNaturalLanguageSearch(rawQuery) {
  const db = getDb();
  const { intent, chips } = parseNaturalLanguageQuery(rawQuery);

  const eventsRaw = db.prepare('SELECT * FROM events').all();
  const showtimesRaw = db
    .prepare(
      `SELECT s.*, v.name as venue_name, v.city as venue_city, v.area as venue_area
       FROM showtimes s
       JOIN venues v ON v.id = s.venue_id
       ORDER BY s.start_time ASC`
    )
    .all();

  const showtimesByEvent = new Map();
  for (const st of showtimesRaw) {
    const stats = getShowtimeSeatStats(db, st.id);
    if (!showtimesByEvent.has(st.event_id)) showtimesByEvent.set(st.event_id, []);
    showtimesByEvent.get(st.event_id).push({ ...st, stats });
  }

  const evaluated = eventsRaw.map((e) => {
    const genres = safeJsonParse(e.genres, []);
    const formats = safeJsonParse(e.formats, []);
    const tags = safeJsonParse(e.tags, []);
    const castList = safeJsonParse(e.cast_list, []);
    const sts = showtimesByEvent.get(e.id) || [];
    const cities = [...new Set(sts.map((s) => s.venue_city))];

    const haystack = [
      e.title,
      e.subtitle,
      e.category,
      e.language,
      e.director_or_artist,
      e.description,
      ...genres,
      ...formats,
      ...tags,
      ...castList,
      ...cities,
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    let strictPass = true;
    const matchReasons = [];

    if (intent.categories.length > 0) {
      if (intent.categories.includes(e.category)) {
        score += 3.2;
        matchReasons.push(`Matches ${e.category}`);
      } else {
        strictPass = false;
      }
    }

    if (intent.genres.length > 0) {
      const hits = intent.genres.filter((g) => genres.includes(g) || haystack.includes(g.toLowerCase()));
      if (hits.length > 0) {
        score += hits.length * 2.8;
        matchReasons.push(`${hits.join(', ')}`);
      } else {
        strictPass = false;
      }
    }

    if (intent.languages.length > 0) {
      if (intent.languages.includes(e.language)) {
        score += 1.9;
        matchReasons.push(`${e.language}`);
      } else {
        strictPass = false;
      }
    }

    if (intent.cities.length > 0) {
      const matchedCities = intent.cities.filter((c) => cities.includes(c));
      if (matchedCities.length > 0) {
        score += 2.2;
        matchReasons.push(`In ${matchedCities.join(', ')}`);
      } else {
        strictPass = false;
      }
    }

    if (intent.formats.length > 0) {
      const matchedFormats = intent.formats.filter((f) =>
        formats.some((ef) => ef.toLowerCase().includes(f.toLowerCase().split(' ')[0]))
      );
      if (matchedFormats.length > 0) {
        score += 2.1;
        matchReasons.push(matchedFormats[0]);
      } else {
        score -= 1.0;
      }
    }

    if (intent.maxPrice !== null) {
      if (e.base_price <= intent.maxPrice) {
        score += 1.8;
        matchReasons.push(`Starts at ₹${e.base_price}`);
      } else {
        strictPass = false;
      }
    }

    if (intent.minRating !== null) {
      if (e.rating >= intent.minRating) {
        score += 1.5;
        matchReasons.push(`Rated ${e.rating}★`);
      } else {
        strictPass = false;
      }
    }

    if (intent.moods.length > 0) {
      const moodHits = intent.moods.filter((m) => tags.includes(m) || haystack.includes(m.replace('-', ' ')));
      if (moodHits.length > 0) {
        score += moodHits.length * 1.4;
        matchReasons.push(`${moodHits[0].replace('-', ' ')} vibe`);
      }
    }

    // Showtime window & seat capacity filter
    const matchingShowtimes = sts.filter((st) => {
      const dateOk = matchesDateWindow(st.start_time, intent.dateWindow);
      const timeOk = matchesTimeOfDay(st.start_time, intent.timeOfDay);
      const cityOk = intent.cities.length === 0 || intent.cities.includes(st.venue_city);
      const seatsOk = !intent.partySize || st.stats.available >= intent.partySize;
      return dateOk && timeOk && cityOk && seatsOk;
    });

    if (matchingShowtimes.length > 0) {
      score += 1.5;
    } else if (intent.dateWindow || intent.timeOfDay) {
      score -= 0.4;
    }

    // Free lexical / fuzzy keyword overlap
    for (const kw of intent.keywords) {
      if (e.title.toLowerCase().includes(kw)) score += 3.0;
      else if (haystack.includes(kw)) score += 0.9;
    }

    // Light quality prior
    score += e.rating * 0.22 + (e.popularity_score / 100) * 0.35;

    const nextShow = matchingShowtimes[0] || sts[0] || null;

    return {
      event: {
        id: e.id,
        slug: e.slug,
        title: e.title,
        subtitle: e.subtitle,
        category: e.category,
        genres,
        language: e.language,
        formats,
        durationMins: e.duration_mins,
        certificate: e.certificate,
        rating: e.rating,
        voteCount: e.vote_count,
        popularityScore: e.popularity_score,
        basePrice: e.base_price,
        maxPrice: e.max_price,
        posterUrl: e.poster_url,
        accentColor: e.accent_color,
        directorOrArtist: e.director_or_artist,
        tags,
        cities,
        isFeatured: Boolean(e.is_featured),
        nextShowtime: nextShow
          ? {
              id: nextShow.id,
              startTime: nextShow.start_time,
              venueName: nextShow.venue_name,
              city: nextShow.venue_city,
              format: nextShow.format,
              availableSeats: nextShow.stats.available,
            }
          : null,
      },
      relevanceScore: Number(score.toFixed(2)),
      strictPass,
      matchReasons: [...new Set(matchReasons)].slice(0, 3),
    };
  });

  let results = evaluated.filter((x) => x.strictPass && x.relevanceScore > 1.3);
  let fallbackUsed = false;

  if (results.length === 0) {
    // Graceful semantic fallback when exact intersection is empty
    fallbackUsed = true;
    results = evaluated
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, 6);
  }

  // Apply explicit sort if requested
  if (intent.sortBy === 'price_asc') {
    results.sort((a, b) => a.event.basePrice - b.event.basePrice);
  } else if (intent.sortBy === 'rating_desc') {
    results.sort((a, b) => b.event.rating - a.event.rating);
  } else if (intent.sortBy === 'popularity') {
    results.sort((a, b) => b.event.popularityScore - a.event.popularityScore);
  } else if (intent.sortBy === 'soonest') {
    results.sort(
      (a, b) => (a.event.nextShowtime?.startTime || Infinity) - (b.event.nextShowtime?.startTime || Infinity)
    );
  } else {
    results.sort((a, b) => b.relevanceScore - a.relevanceScore);
  }

  return {
    query: rawQuery,
    parsedIntent: intent,
    chips,
    matchedCount: results.length,
    fallbackUsed,
    summary: fallbackUsed
      ? `No exact match satisfied every constraint — showing the ${results.length} closest semantic matches.`
      : chips.length > 0
        ? `Understood ${chips.length} search filter${chips.length > 1 ? 's' : ''} and ranked ${results.length} matching event${results.length > 1 ? 's' : ''}.`
        : `Found ${results.length} relevant event${results.length > 1 ? 's' : ''} for "${rawQuery}".`,
    results,
  };
}
