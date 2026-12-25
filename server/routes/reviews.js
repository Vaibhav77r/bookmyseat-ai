import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db.js';
import { optionalAuth } from '../auth.js';
import { summarizeEventReviews } from '../ai/reviewSummarizer.js';
import { broadcastGlobal } from '../ws.js';

const router = Router();

router.get('/event/:eventId', (req, res) => {
  const db = getDb();
  const reviews = db
    .prepare('SELECT * FROM reviews WHERE event_id = ? ORDER BY created_at DESC')
    .all(req.params.eventId)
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

  const summary = summarizeEventReviews(req.params.eventId);
  res.json({ reviews, summary });
});

router.post('/event/:eventId', optionalAuth, (req, res) => {
  const { rating, title = '', body, authorName } = req.body || {};
  const numRating = Number(rating);
  if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
  }
  if (!body || String(body).trim().length < 10) {
    return res.status(400).json({ error: 'Review text must be at least 10 characters.' });
  }

  const db = getDb();
  const event = db.prepare('SELECT id FROM events WHERE id = ?').get(req.params.eventId);
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  const name = (req.user?.name || authorName || 'Verified Guest').trim();
  const verified = req.user
    ? Boolean(
        db
          .prepare(`SELECT 1 FROM bookings WHERE user_id = ? AND event_id = ? AND status != 'cancelled'`)
          .get(req.user.id, event.id)
      )
    : false;

  const id = `rev_${crypto.randomBytes(5).toString('hex')}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO reviews (id, event_id, user_id, author_name, rating, title, body, verified_booking, helpful_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, event.id, req.user?.id || null, name, Math.round(numRating), String(title).trim(), String(body).trim(), verified ? 1 : 0, now);

  // Recompute aggregate event rating
  const agg = db.prepare('SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE event_id = ?').get(event.id);
  const newRating = Number((agg.avg_r || numRating).toFixed(1));
  db.prepare('UPDATE events SET rating = ?, vote_count = vote_count + 1 WHERE id = ?').run(newRating, event.id);

  const summary = summarizeEventReviews(event.id);
  broadcastGlobal({
    type: 'review_added',
    eventId: event.id,
    newRating,
    reviewCount: agg.cnt,
  });

  res.status(201).json({
    review: {
      id,
      eventId: event.id,
      authorName: name,
      rating: Math.round(numRating),
      title: String(title).trim(),
      body: String(body).trim(),
      verifiedBooking: verified,
      helpfulCount: 0,
      createdAt: now,
    },
    summary,
  });
});

export default router;
