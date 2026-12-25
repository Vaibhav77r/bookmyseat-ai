import { Router } from 'express';
import { getDb, safeJsonParse } from '../db.js';
import { optionalAuth } from '../auth.js';
import {
  getShowtimeSeatStats,
  lockSeats,
  releaseSeats,
  serializeSeatRow,
  LOCK_TTL_MS,
} from '../services/bookingService.js';
import { getShowtimeViewerCount } from '../ws.js';
import { predictShowtimeDemand } from '../ai/demandPredictor.js';

const router = Router();

router.get('/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const st = db
    .prepare(
      `SELECT s.*,
              e.title as event_title, e.slug as event_slug, e.category as event_category,
              e.poster_url, e.duration_mins, e.certificate, e.rating, e.accent_color,
              v.name as venue_name, v.city as venue_city, v.area as venue_area, v.address as venue_address,
              v.type as venue_type, v.rows, v.cols, v.aisle_after_cols, v.layout_config
       FROM showtimes s
       JOIN events e ON e.id = s.event_id
       JOIN venues v ON v.id = s.venue_id
       WHERE s.id = ?`
    )
    .get(req.params.id);

  if (!st) return res.status(404).json({ error: 'Showtime not found.' });

  const sessionId = req.query.sessionId || req.headers['x-session-id'] || null;
  const userId = req.user?.id || null;

  const rawSeats = db
    .prepare('SELECT * FROM seats WHERE showtime_id = ? ORDER BY row_index ASC, col_index ASC')
    .all(st.id);

  const seats = rawSeats.map((s) => serializeSeatRow(s, userId, sessionId));
  const stats = getShowtimeSeatStats(db, st.id);
  const layoutConfig = safeJsonParse(st.layout_config, {});

  // Enrich zone price summary from actual seats
  const zonePrices = new Map();
  for (const s of seats) {
    if (!zonePrices.has(s.zone)) {
      const def = (layoutConfig.zones || []).find((z) => z.name === s.zone);
      zonePrices.set(s.zone, {
        name: s.zone,
        price: s.price,
        seatType: s.seatType,
        color: def?.color || '#64748b',
        available: 0,
      });
    }
    if (s.status === 'available' || s.isLockedByMe) {
      zonePrices.get(s.zone).available += 1;
    }
  }

  const demand = predictShowtimeDemand(st.id);

  res.json({
    showtime: {
      id: st.id,
      eventId: st.event_id,
      eventSlug: st.event_slug,
      eventTitle: st.event_title,
      eventCategory: st.event_category,
      posterUrl: st.poster_url,
      accentColor: st.accent_color,
      durationMins: st.duration_mins,
      certificate: st.certificate,
      rating: st.rating,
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
      rows: st.rows,
      cols: st.cols,
      aisleAfterCols: safeJsonParse(st.aisle_after_cols, []),
      stageLabel: layoutConfig.stageLabel || 'STAGE / SCREEN',
      zones: Array.from(zonePrices.values()),
      lockTtlSeconds: Math.round(LOCK_TTL_MS / 1000),
      liveViewers: getShowtimeViewerCount(st.id),
    },
    seats,
    stats,
    demand,
  });
});

router.post('/:id/lock', optionalAuth, (req, res) => {
  const { seatIds, sessionId } = req.body || {};
  const userId = req.user?.id || null;
  const effectiveSession = sessionId || req.headers['x-session-id'] || userId;
  const result = lockSeats({
    showtimeId: req.params.id,
    seatIds,
    userId,
    sessionId: effectiveSession,
  });
  return res.status(result.status || (result.ok ? 200 : 400)).json(result);
});

router.post('/:id/release', optionalAuth, (req, res) => {
  const { seatIds, sessionId } = req.body || {};
  const userId = req.user?.id || null;
  const effectiveSession = sessionId || req.headers['x-session-id'] || userId;
  const result = releaseSeats({
    showtimeId: req.params.id,
    seatIds,
    userId,
    sessionId: effectiveSession,
  });
  return res.json(result);
});

export default router;
