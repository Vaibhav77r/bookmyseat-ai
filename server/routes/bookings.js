import { Router } from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  cancelBookingTickets,
  confirmBooking,
  getBookingById,
  previewCancellation,
} from '../services/bookingService.js';

const router = Router();

router.get('/me', requireAuth, async (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM bookings WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  const bookings = [];
  for (const r of rows) {
    const full = await getBookingById(r.id, req.user.id, false);
    if (full) bookings.push(full);
  }
  res.json({ bookings });
});

router.get('/:id', requireAuth, async (req, res) => {
  const isAdmin = req.user.role === 'admin' || req.user.role === 'organizer';
  const booking = await getBookingById(req.params.id, req.user.id, isAdmin);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  res.json({ booking });
});

router.post('/', requireAuth, async (req, res) => {
  const {
    showtimeId,
    seatIds,
    sessionId,
    paymentMethod,
    paymentDetails,
    promoCode,
    idempotencyKey,
    attendee,
  } = req.body || {};

  const result = await confirmBooking({
    user: req.user,
    showtimeId,
    seatIds,
    sessionId: sessionId || req.headers['x-session-id'] || null,
    paymentMethod,
    paymentDetails,
    promoCode,
    idempotencyKey: idempotencyKey || req.headers['idempotency-key'] || null,
    attendee,
  });

  if (!result.ok) {
    return res.status(result.status || 400).json(result);
  }
  res.status(result.status || 201).json(result);
});

router.post('/:id/cancel-preview', requireAuth, (req, res) => {
  const { ticketIds } = req.body || {};
  const result = previewCancellation({
    bookingId: req.params.id,
    ticketIds,
    user: req.user,
  });
  res.status(result.status || 200).json(result);
});

router.post('/:id/cancel', requireAuth, async (req, res) => {
  const { ticketIds, reason } = req.body || {};
  const result = await cancelBookingTickets({
    bookingId: req.params.id,
    ticketIds,
    user: req.user,
    reason: reason || 'Change of plans',
  });
  res.status(result.status || 200).json(result);
});

export default router;
