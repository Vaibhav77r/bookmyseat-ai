import { Router } from 'express';
import { getDb } from '../db.js';
import {
  calculatePriceBreakdown,
  getActivePromoCodes,
} from '../services/paymentService.js';

const router = Router();

router.get('/promos', (_req, res) => {
  res.json({ promos: getActivePromoCodes() });
});

router.post('/quote', (req, res) => {
  const { showtimeId, seatIds, promoCode } = req.body || {};
  if (!showtimeId || !Array.isArray(seatIds) || seatIds.length === 0) {
    return res.status(400).json({ error: 'showtimeId and seatIds are required.' });
  }
  const db = getDb();
  const st = db
    .prepare(
      `SELECT s.id, e.category FROM showtimes s JOIN events e ON e.id = s.event_id WHERE s.id = ?`
    )
    .get(showtimeId);
  if (!st) return res.status(404).json({ error: 'Showtime not found.' });

  const placeholders = seatIds.map(() => '?').join(',');
  const seats = db
    .prepare(`SELECT id, seat_label, zone, price FROM seats WHERE showtime_id = ? AND id IN (${placeholders})`)
    .all(showtimeId, ...seatIds);

  const breakdown = calculatePriceBreakdown(seats, promoCode, st.category);
  res.json({ breakdown, seats });
});

export default router;
