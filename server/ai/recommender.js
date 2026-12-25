import { getDb, safeJsonParse } from '../db.js';

function tokenize(...parts) {
  const out = new Set();
  for (const p of parts) {
    if (!p) continue;
    const arr = Array.isArray(p) ? p : [String(p)];
    for (const item of arr) {
      String(item)
        .toLowerCase()
        .split(/[^a-z0-9+]+/)
        .filter((t) => t.length >= 2)
        .forEach((t) => out.add(t));
    }
  }
  return out;
}

function buildFeatureVector(evt) {
  const weights = new Map();
  const add = (key, w) => weights.set(key, (weights.get(key) || 0) + w);

  add(`cat:${evt.category}`, 1.2);
  for (const g of evt.genres) add(`genre:${g.toLowerCase()}`, 1.8);
  add(`lang:${evt.language.toLowerCase()}`, 1.0);
  for (const f of evt.formats) add(`fmt:${f.toLowerCase()}`, 0.9);
  for (const tag of evt.tags) add(`tag:${tag.toLowerCase()}`, 0.7);
  for (const tok of tokenize(evt.director_or_artist)) add(`creator:${tok}`, 0.5);

  return weights;
}

function cosineSim(vecA, vecB) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of vecA.values()) normA += v * v;
  for (const v of vecB.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  for (const [k, va] of vecA.entries()) {
    const vb = vecB.get(k);
    if (vb) dot += va * vb;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function budgetRange(tier) {
  if (tier === 'budget') return [0, 550];
  if (tier === 'premium') return [450, 5000];
  return [200, 1800];
}

export function getPersonalizedRecommendations({ user = null, limit = 6, guestPrefs = null }) {
  const db = getDb();
  const eventsRaw = db.prepare('SELECT * FROM events').all();
  const showtimeCities = db
    .prepare(
      `SELECT DISTINCT s.event_id, v.city
       FROM showtimes s JOIN venues v ON v.id = s.venue_id`
    )
    .all();

  const citiesByEvent = new Map();
  for (const row of showtimeCities) {
    if (!citiesByEvent.has(row.event_id)) citiesByEvent.set(row.event_id, new Set());
    citiesByEvent.get(row.event_id).add(row.city);
  }

  const events = eventsRaw.map((e) => ({
    ...e,
    genres: safeJsonParse(e.genres, []),
    formats: safeJsonParse(e.formats, []),
    cast_list: safeJsonParse(e.cast_list, []),
    tags: safeJsonParse(e.tags, []),
    cities: Array.from(citiesByEvent.get(e.id) || []),
    vector: null,
  }));
  events.forEach((e) => {
    e.vector = buildFeatureVector(e);
  });
  const eventMap = new Map(events.map((e) => [e.id, e]));

  // Gather active preferences (explicit user or guest override)
  const prefGenres = (guestPrefs?.genres || user?.preferredGenres || []).map((x) => x.toLowerCase());
  const prefLangs = (guestPrefs?.languages || user?.preferredLanguages || []).map((x) => x.toLowerCase());
  const prefFormats = (guestPrefs?.formats || user?.preferredFormats || []).map((x) => x.toLowerCase());
  const prefCity = guestPrefs?.city || user?.city || null;
  const budgetTier = guestPrefs?.budgetTier || user?.budgetTier || 'mid';

  // User history (bookings, saved events, reviews)
  const userBookedIds = new Set();
  const userSavedIds = new Set();
  const profileVec = new Map();
  const addProfile = (k, w) => profileVec.set(k, (profileVec.get(k) || 0) + w);

  for (const g of prefGenres) addProfile(`genre:${g}`, 2.4);
  for (const l of prefLangs) addProfile(`lang:${l}`, 1.2);
  for (const f of prefFormats) addProfile(`fmt:${f}`, 1.1);

  if (user) {
    const booked = db
      .prepare(`SELECT DISTINCT event_id FROM bookings WHERE user_id = ? AND status != 'cancelled'`)
      .all(user.id);
    for (const b of booked) {
      userBookedIds.add(b.event_id);
      const evt = eventMap.get(b.event_id);
      if (evt) {
        for (const [k, v] of evt.vector.entries()) addProfile(k, v * 1.45);
      }
    }

    const saved = db.prepare(`SELECT event_id FROM user_saved_events WHERE user_id = ?`).all(user.id);
    for (const s of saved) {
      userSavedIds.add(s.event_id);
      const evt = eventMap.get(s.event_id);
      if (evt) {
        for (const [k, v] of evt.vector.entries()) addProfile(k, v * 1.1);
      }
    }

    const reviewed = db
      .prepare(`SELECT event_id, rating FROM reviews WHERE user_id = ?`)
      .all(user.id);
    for (const r of reviewed) {
      const evt = eventMap.get(r.event_id);
      if (!evt) continue;
      const mult = r.rating >= 4 ? 1.2 : r.rating <= 2 ? -0.8 : 0.1;
      for (const [k, v] of evt.vector.entries()) addProfile(k, v * mult);
    }
  }

  // Collaborative filtering: item-item co-booking affinity across ALL users
  const allBookings = db
    .prepare(`SELECT DISTINCT user_id, event_id FROM bookings WHERE status != 'cancelled'`)
    .all();
  const eventsByUser = new Map();
  for (const b of allBookings) {
    if (!eventsByUser.has(b.user_id)) eventsByUser.set(b.user_id, new Set());
    eventsByUser.get(b.user_id).add(b.event_id);
  }

  const collabScoreByEvent = new Map();
  const collabSeedIds = new Set([...userBookedIds, ...userSavedIds]);
  if (collabSeedIds.size > 0) {
    for (const evt of events) {
      let overlapSum = 0;
      let peers = 0;
      for (const seedId of collabSeedIds) {
        if (seedId === evt.id) continue;
        let both = 0;
        let either = 0;
        for (const [, set] of eventsByUser.entries()) {
          const hasSeed = set.has(seedId);
          const hasTarget = set.has(evt.id);
          if (hasSeed && hasTarget) both++;
          if (hasSeed || hasTarget) either++;
        }
        if (both > 0) {
          overlapSum += both / (either || 1);
          peers++;
        }
      }
      // Also derive soft genre-peer affinity for sparse local datasets
      if (peers === 0) {
        for (const seedId of collabSeedIds) {
          const seedEvt = eventMap.get(seedId);
          if (!seedEvt) continue;
          const sharedGenres = evt.genres.filter((g) => seedEvt.genres.includes(g)).length;
          if (sharedGenres > 0) overlapSum += sharedGenres * 0.18;
        }
      }
      collabScoreByEvent.set(evt.id, Math.min(1, overlapSum));
    }
  }

  const [bMin, bMax] = budgetRange(budgetTier);
  const hasProfile = profileVec.size > 0;

  const scored = events.map((evt) => {
    const contentSim = hasProfile ? cosineSim(profileVec, evt.vector) : 0.5;
    const collab = collabScoreByEvent.get(evt.id) || 0;
    const popNorm = evt.popularity_score / 100;
    const ratingNorm = evt.rating / 5;

    const cityMatch = prefCity && evt.cities.includes(prefCity) ? 1 : 0;
    const inBudget = evt.base_price <= bMax && evt.max_price >= bMin ? 1 : evt.base_price < bMin ? 0.75 : 0.35;

    // Slight down-weight if already booked so discovery highlights fresh picks
    const alreadyBookedPenalty = userBookedIds.has(evt.id) ? 0.14 : 0;

    let rawScore = hasProfile
      ? contentSim * 0.52 + collab * 0.14 + popNorm * 0.12 + ratingNorm * 0.1 + cityMatch * 0.06 + inBudget * 0.06
      : popNorm * 0.45 + ratingNorm * 0.35 + (evt.is_featured ? 0.12 : 0) + inBudget * 0.08;

    rawScore = Math.max(0.05, rawScore - alreadyBookedPenalty);
    const matchScore = Math.min(98, Math.max(58, Math.round(52 + rawScore * 52)));

    // Build honest, specific explanation chips
    const reasons = [];
    const matchedGenres = evt.genres.filter((g) => prefGenres.includes(g.toLowerCase()));
    if (matchedGenres.length > 0) {
      reasons.push(`Matches your ${matchedGenres.slice(0, 2).join(' & ')} taste`);
    }
    const matchedFormats = evt.formats.filter((f) => prefFormats.includes(f.toLowerCase()));
    if (matchedFormats.length > 0) {
      reasons.push(`Available in ${matchedFormats[0]}`);
    }
    if (prefLangs.includes(evt.language.toLowerCase())) {
      reasons.push(`${evt.language} pick`);
    }
    if (cityMatch && prefCity) {
      reasons.push(`Showing in ${prefCity}`);
    }
    if (collab >= 0.18 && !userBookedIds.has(evt.id)) {
      const seedRef = [...collabSeedIds].map((id) => eventMap.get(id)?.title).find(Boolean);
      if (seedRef) reasons.push(`Fans of ${seedRef} also booked this`);
    }
    if (userSavedIds.has(evt.id)) {
      reasons.push('On your watchlist');
    }
    if (reasons.length === 0) {
      if (evt.rating >= 4.7) reasons.push(`Critically acclaimed (${evt.rating}★)`);
      else if (evt.popularity_score >= 90) reasons.push('Trending this week');
      else reasons.push('Editor curated pick');
    }

    return {
      event: {
        id: evt.id,
        slug: evt.slug,
        title: evt.title,
        subtitle: evt.subtitle,
        category: evt.category,
        genres: evt.genres,
        language: evt.language,
        formats: evt.formats,
        durationMins: evt.duration_mins,
        certificate: evt.certificate,
        rating: evt.rating,
        voteCount: evt.vote_count,
        popularityScore: evt.popularity_score,
        basePrice: evt.base_price,
        maxPrice: evt.max_price,
        posterUrl: evt.poster_url,
        accentColor: evt.accent_color,
        directorOrArtist: evt.director_or_artist,
        tags: evt.tags,
        cities: evt.cities,
        isFeatured: Boolean(evt.is_featured),
      },
      matchScore,
      alreadyBooked: userBookedIds.has(evt.id),
      isSaved: userSavedIds.has(evt.id),
      reasons: reasons.slice(0, 3),
      breakdown: {
        contentAffinity: Math.round(contentSim * 100),
        collaborativeSignal: Math.round(collab * 100),
        cityMatch: Boolean(cityMatch),
        budgetFit: Math.round(inBudget * 100),
        popularity: Math.round(popNorm * 100),
      },
    };
  });

  // MMR-style diversity re-ranking so the recommendation row feels balanced
  const pool = [...scored].sort((a, b) => b.matchScore - a.matchScore);
  const selected = [];
  while (selected.length < Math.min(limit, pool.length)) {
    let bestIdx = 0;
    let bestMmr = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      const maxOverlap = selected.reduce((m, s) => {
        const sameCat = s.event.category === cand.event.category ? 0.15 : 0;
        const sharedG = cand.event.genres.filter((g) => s.event.genres.includes(g)).length * 0.12;
        return Math.max(m, sameCat + sharedG);
      }, 0);
      const mmr = cand.matchScore / 100 - 0.16 * maxOverlap;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    selected.push(pool.splice(bestIdx, 1)[0]);
  }

  return {
    mode: user ? 'personalized' : hasProfile ? 'custom_taste' : 'trending_cold_start',
    userSummary: user
      ? {
          name: user.name,
          personaLabel: user.personaLabel,
          city: prefCity,
          preferredGenres: user.preferredGenres,
          budgetTier,
          bookedCount: userBookedIds.size,
          savedCount: userSavedIds.size,
        }
      : null,
    recommendations: selected,
  };
}
