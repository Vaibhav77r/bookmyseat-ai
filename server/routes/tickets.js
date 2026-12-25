import { Router } from 'express';
import { getDb } from '../db.js';
import { verifyQrTokenSignature, generateQrDataUrl } from '../qr.js';

const router = Router();

router.post('/verify', async (req, res) => {
  const { tokenOrCode, checkIn = false } = req.body || {};
  const input = String(tokenOrCode || '').trim();
  if (!input) {
    return res.status(400).json({ valid: false, status: 'invalid', error: 'Provide a QR token or ticket/booking code.' });
  }

  const db = getDb();
  let ticket = null;
  let signatureVerified = false;

  if (input.startsWith('BMS1.')) {
    const check = verifyQrTokenSignature(input);
    if (!check.valid) {
      return res.json({
        valid: false,
        status: 'forged_or_corrupt',
        signatureVerified: false,
        error: check.error,
      });
    }
    signatureVerified = true;
    ticket = db.prepare('SELECT * FROM booking_tickets WHERE qr_token = ?').get(input);
  } else {
    ticket = db
      .prepare('SELECT * FROM booking_tickets WHERE UPPER(ticket_code) = ?')
      .get(input.toUpperCase());
    if (!ticket) {
      const booking = db
        .prepare('SELECT id FROM bookings WHERE UPPER(booking_ref) = ?')
        .get(input.toUpperCase());
      if (booking) {
        ticket = db
          .prepare(`SELECT * FROM booking_tickets WHERE booking_id = ? ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END, seat_label ASC LIMIT 1`)
          .get(booking.id);
      }
    }
    if (ticket) signatureVerified = verifyQrTokenSignature(ticket.qr_token).valid;
  }

  if (!ticket) {
    return res.json({
      valid: false,
      status: 'not_found',
      signatureVerified,
      error: 'No ticket record matched this QR payload or reference code.',
    });
  }

  const details = db
    .prepare(
      `SELECT b.booking_ref, b.attendee_name, b.attendee_email, b.status as booking_status,
              e.title as event_title, e.category, e.poster_url,
              s.start_time, s.screen_name, s.format,
              v.name as venue_name, v.city
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       JOIN showtimes s ON s.id = b.showtime_id
       JOIN venues v ON v.id = s.venue_id
       WHERE b.id = ?`
    )
    .get(ticket.booking_id);

  if (ticket.status === 'cancelled') {
    return res.json({
      valid: false,
      status: 'cancelled',
      signatureVerified,
      error: 'This ticket was cancelled and refunded — entry denied.',
      ticket: {
        ticketCode: ticket.ticket_code,
        seatLabel: ticket.seat_label,
        zone: ticket.zone,
        cancelledAt: ticket.cancelled_at,
        refundAmount: ticket.refund_amount,
        ...details,
      },
    });
  }

  let justCheckedIn = false;
  if (ticket.checked_in_at) {
    return res.json({
      valid: false,
      status: 'already_checked_in',
      signatureVerified,
      error: 'Ticket was already scanned and admitted.',
      ticket: {
        ticketCode: ticket.ticket_code,
        seatLabel: ticket.seat_label,
        zone: ticket.zone,
        checkedInAt: ticket.checked_in_at,
        qrDataUrl: await generateQrDataUrl(ticket.qr_token),
        ...details,
      },
    });
  }

  if (checkIn) {
    const now = Date.now();
    db.prepare('UPDATE booking_tickets SET checked_in_at = ? WHERE id = ?').run(now, ticket.id);
    ticket.checked_in_at = now;
    justCheckedIn = true;
  }

  res.json({
    valid: true,
    status: justCheckedIn ? 'checked_in' : 'valid',
    signatureVerified,
    message: justCheckedIn
      ? `Guest admitted! Seat ${ticket.seat_label} marked checked-in.`
      : `Authentic active ticket for ${details.event_title} · Seat ${ticket.seat_label}.`,
    ticket: {
      ticketCode: ticket.ticket_code,
      qrToken: ticket.qr_token,
      qrDataUrl: await generateQrDataUrl(ticket.qr_token),
      seatLabel: ticket.seat_label,
      zone: ticket.zone,
      checkedInAt: ticket.checked_in_at,
      ...details,
    },
  });
});

export default router;
