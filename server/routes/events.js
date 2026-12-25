import { Router } from 'express';
import { getDb, safeJsonParse } from '../db.js';
import { optionalAuth, requireAuth } from '../auth.js';
import { getShowtimeSeatStats } from '../services/bookingService.js';
import { summarizeEventReviews } from '../ai/reviewSummarizer.js';
import { predictEventDemandSummary } from '../ai/demandPredictor.js';

const router = Router();

function formatEvent(row, cities = [], nextShowtime = null, isSaved = false) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    category: row.category,
    genres: safeJsonParse(row.genres, []),
    language: row.language,
    formats: safeJsonParse(row.formats, []),
    durationMins: row.duration_mins,
    certificate: row.certificate,
    rating: row.rating,
    voteCount: row.vote_count,
    popularityScore: row.popularity_score,
    basePrice: row.base_price,
    maxPrice: row.max_price,
    posterUrl: row.poster_url,
    accentColor: row.accent_color,
    description: row.description,
    directorOrArtist: row.director_or_artist,
    castList: safeJsonParse(row.cast_list, []),
    tags: safeJsonParse(row.tags, []),
    releaseDate: row.release_date,
    isFeatured: Boolean(row.is_featured),
    cities,
    nextShowtime,
    isSaved,
  };
}

router.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const { category, city, language, q, sort = 'popular' } = req.query;

  const events = db.prepare('SELECT * FROM events').all();
  const showtimes = db
    .prepare(
      `SELECT s.*, v.name as venue_name, v.city as venue_city, v.area as venue_area
       FROM showtimes s
       JOIN venues v ON v.id = s.venue_id
       ORDER BY s.start_time ASC`
    )
    .all();

  const savedSet = new Set();
  if (req.user) {
    db.prepare('SELECT event_id FROM user_saved_events WHERE user_id = ?')
      .all(req.user.id)
      .forEach((r) => savedSet.add(r.event_id));
  }

  const stsByEvent = new Map();
  for (const st of showtimes) {
    if (!stsByEvent.has(st.event_id)) stsByEvent.set(st.event_id, []);
    stsByEvent.get(st.event_id).push(st);
  }

  let list = events.map((e) => {
    const sts = stsByEvent.get(e.id) || [];
    const cities = [...new Set(sts.map((s) => s.venue_city))];
    const filteredSt = city ? sts.filter((s) => s.venue_city === city) : sts;
    const next = filteredSt[0] || sts[0] || null;
    const nextStats = next ? getShowtimeSeatStats(db, next.id) : null;
    return formatEvent(
      e,
      cities,
      next
        ? {
            id: next.id,
            startTime: next.start_time,
            venueName: next.venue_name,
            city: next.venue_city,
            format: next.format,
            availableSeats: nextStats.available,
            occupancyPct: nextStats.occupancyPct,
          }
        : null,
      savedSet.has(e.id)
    );
  });

  if (category && category !== 'all') list = list.filter((e) => e.category === category);
  if (city && city !== 'all') list = list.filter((e) => e.cities.includes(city));
  if (language && language !== 'all') list = list.filter((e) => e.language === language);
  if (q && String(q).trim()) {
    const needle = String(q).trim().toLowerCase();
    list = list.filter((e) =>
      [e.title, e.subtitle, e.category, e.description, e.directorOrArtist, ...e.genres, ...e.tags]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }

  if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
  else if (sort === 'price_asc') list.sort((a, b) => a.basePrice - b.basePrice);
  else if (sort === 'soonest')
    list.sort((a, b) => (a.nextShowtime?.startTime || Infinity) - (b.nextShowtime?.startTime || Infinity));
  else list.sort((a, b) => b.popularityScore - a.popularityScore);

  const cities = [...new Set(showtimes.map((s) => s.venue_city))].sort();
  const languages = [...new Set(events.map((e) => e.language))].sort();

  res.json({ events: list, meta: { cities, languages, total: list.length } });
});

router.get('/:idOrSlug', optionalAuth, (req, res) => {
  const db = getDb();
  const key = req.params.idOrSlug;
  const row = db.prepare('SELECT * FROM events WHERE id = ? OR slug = ?').get(key, key);
  if (!row) return res.status(404).json({ error: 'Event not found.' });

  const showtimesRaw = db
    .prepare(
      `SELECT s.*, v.name as venue_name, v.city as venue_city, v.area as venue_area, v.address as venue_address, v.type as venue_type
       FROM showtimes s
       JOIN venues v ON v.id = s.venue_id
       WHERE s.event_id = ?
       ORDER BY s.start_time ASC`
    )
    .all(row.id);

  const showtimes = showtimesRaw.map((st) => {
    const stats = getShowtimeSeatStats(db, st.id);
    const minPriceRow = db
      .prepare('SELECT MIN(price) as min_p, MAX(price) as max_p FROM seats WHERE showtime_id = ?')
      .get(st.id);
    return {
      id: st.id,
      eventId: st.event_id,
      venueId: st.venue_id,
      venueName: st.venue_name,
      city: st.venue_city,
      area: st.venue_area,
      address: st.venue_address,
      venueType: st.venue_type,
      screenName: st.screen_name,
      format: st.format,
      language: st.language,
      startTime: st.start_time,
      endTime: st.end_time,
      status: st.status,
      minPrice: minPriceRow?.min_p || row.base_price,
      maxPrice: minPriceRow?.max_p || row.max_price,
      stats,
    };
  });

  const reviews = db
    .prepare('SELECT * FROM reviews WHERE event_id = ? ORDER BY created_at DESC')
    .all(row.id)
    .map((r) => ({
      id: r.id,
      eventId: r.event_id,
      authorName: r.author_name,
      rating: r.rating,
      title: r.title,
      body: r.body,
      verifiedBooking: Boolean(r.verified_booking),
      helpfulCount: r.helpful_count,
      createdAt: r.created_at,
    }));

  const isSaved = req.user
    ? Boolean(
        db
          .prepare('SELECT 1 FROM user_saved_events WHERE user_id = ? AND event_id = ?')
          .get(req.user.id, row.id)
      )
    : false;

  const cities = [...new Set(showtimes.map((s) => s.city))];
  const reviewSummary = summarizeEventReviews(row.id);
  const demandSummary = predictEventDemandSummary(row.id);

  res.json({
    event: formatEvent(row, cities, showtimes[0] || null, isSaved),
    showtimes,
    reviews,
    reviewSummary,
    demandSummary,
  });
});

router.post('/:id/save', requireAuth, (req, res) => {
  const db = getDb();
  const evt = db.prepare('SELECT id FROM events WHERE id = ?').get(req.params.id);
  if (!evt) return res.status(404).json({ error: 'Event not found.' });
  const existing = db
    .prepare('SELECT 1 FROM user_saved_events WHERE user_id = ? AND event_id = ?')
    .get(req.user.id, evt.id);

  if (existing) {
    db.prepare('DELETE FROM user_saved_events WHERE user_id = ? AND event_id = ?').run(req.user.id, evt.id);
    return res.json({ saved: false });
  }
  db.prepare('INSERT INTO user_saved_events (user_id, event_id, created_at) VALUES (?, ?, ?)').run(
    req.user.id,
    evt.id,
    Date.now()
  );
  res.json({ saved: true });
});

export default router;
