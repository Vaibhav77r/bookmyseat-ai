import crypto from 'node:crypto';
import { getDb, runTransaction, safeJsonParse } from '../db.js';
import { signQrToken, generateQrDataUrl } from '../qr.js';
import {
  calculatePriceBreakdown,
  computeRefundPolicy,
  processPaymentCharge,
} from './paymentService.js';
import { broadcastGlobal, broadcastToShowtime, sendToUser } from '../ws.js';

export const LOCK_TTL_MS = 5 * 60 * 1000; // 5 minutes temporary seat lock
export const MAX_SEATS_PER_BOOKING = 10;

function randomRef(prefix, bytes = 4) {
  return `${prefix}-${crypto.randomBytes(bytes).toString('hex').toUpperCase()}`;
}

export function getShowtimeSeatStats(db, showtimeId) {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT status, lock_expires_at, COUNT(*) as cnt
       FROM seats
       WHERE showtime_id = ?
       GROUP BY status, CASE WHEN status = 'locked' AND lock_expires_at <= ? THEN 'expired' ELSE status END`
    )
    .all(showtimeId, now);

  let total = 0;
  let available = 0;
  let locked = 0;
  let booked = 0;
  let blocked = 0;

  for (const r of rows) {
    total += r.cnt;
    if (r.status === 'booked') booked += r.cnt;
    else if (r.status === 'blocked') blocked += r.cnt;
    else if (r.status === 'locked' && r.lock_expires_at > now) locked += r.cnt;
    else available += r.cnt;
  }

  return {
    total,
    available,
    locked,
    booked,
    blocked,
    occupancyPct: total > 0 ? Math.round(((booked + blocked) / total) * 100) : 0,
  };
}

export function serializeSeatRow(row, viewerUserId = null, viewerSessionId = null) {
  const now = Date.now();
  let effectiveStatus = row.status;
  let isLockedByMe = false;
  let lockExpiresAt = row.lock_expires_at;

  if (row.status === 'locked') {
    if (!row.lock_expires_at || row.lock_expires_at <= now) {
      effectiveStatus = 'available';
      lockExpiresAt = null;
    } else {
      isLockedByMe =
        (viewerUserId && row.locked_by === viewerUserId) ||
        (viewerSessionId && row.lock_session_id === viewerSessionId);
      if (viewerSessionId && row.lock_session_id && row.locked_by === viewerUserId) {
        isLockedByMe = row.lock_session_id === viewerSessionId || !viewerSessionId;
      }
    }
  }

  return {
    id: row.id,
    showtimeId: row.showtime_id,
    seatLabel: row.seat_label,
    rowLabel: row.row_label,
    rowIndex: row.row_index,
    colIndex: row.col_index,
    zone: row.zone,
    price: row.price,
    seatType: row.seat_type,
    isAisle: Boolean(row.is_aisle),
    isAccessible: Boolean(row.is_accessible),
    status: effectiveStatus,
    isLockedByMe,
    lockExpiresAt: effectiveStatus === 'locked' ? lockExpiresAt : null,
    version: row.version,
  };
}

export function lockSeats({ showtimeId, seatIds, userId, sessionId = null, ttlMs = LOCK_TTL_MS }) {
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    return { ok: false, status: 400, error: 'Select at least one seat to lock.' };
  }
  const uniqueIds = [...new Set(seatIds)];
  if (uniqueIds.length > MAX_SEATS_PER_BOOKING) {
    return {
      ok: false,
      status: 400,
      error: `Maximum ${MAX_SEATS_PER_BOOKING} seats can be locked at once.`,
    };
  }

  const now = Date.now();
  const expiresAt = now + ttlMs;
  const effectiveOwner = userId || sessionId;
  if (!effectiveOwner) {
    return { ok: false, status: 401, error: 'User or session identifier required to lock seats.' };
  }

  const result = runTransaction((db) => {
    const showtime = db.prepare('SELECT id, status, start_time FROM showtimes WHERE id = ?').get(showtimeId);
    if (!showtime) {
      return { ok: false, status: 404, error: 'Showtime not found.' };
    }
    if (showtime.status !== 'on_sale') {
      return { ok: false, status: 409, error: 'This showtime is no longer open for booking.' };
    }

    const placeholders = uniqueIds.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM seats WHERE showtime_id = ? AND id IN (${placeholders})`)
      .all(showtimeId, ...uniqueIds);

    if (rows.length !== uniqueIds.length) {
      return { ok: false, status: 404, error: 'One or more requested seats do not exist for this showtime.' };
    }

    const expiredIds = [];
    const conflicts = [];

    for (const seat of rows) {
      if (seat.status === 'booked') {
        conflicts.push({
          seatId: seat.id,
          seatLabel: seat.seat_label,
          reason: 'already_booked',
          message: `Seat ${seat.seat_label} was just booked by another guest.`,
        });
      } else if (seat.status === 'blocked') {
        conflicts.push({
          seatId: seat.id,
          seatLabel: seat.seat_label,
          reason: 'blocked',
          message: `Seat ${seat.seat_label} is unavailable.`,
        });
      } else if (seat.status === 'locked') {
        if (!seat.lock_expires_at || seat.lock_expires_at <= now) {
          expiredIds.push(seat.id);
        } else {
          const sameUser = userId && seat.locked_by === userId;
          const sameSession = sessionId && seat.lock_session_id === sessionId;
          // If locked by a different user, OR by the same user with a strictly different explicit session token in concurrency lab
          const ownedByRequester = sameSession || (sameUser && !seat.lock_session_id);
          if (!ownedByRequester) {
            conflicts.push({
              seatId: seat.id,
              seatLabel: seat.seat_label,
              reason: 'locked_by_other',
              lockedUntil: seat.lock_expires_at,
              message: `Seat ${seat.seat_label} is temporarily held by another viewer.`,
            });
          }
        }
      }
    }

    if (conflicts.length > 0) {
      return {
        ok: false,
        status: 409,
        error: conflicts[0].message,
        conflicts,
      };
    }

    // Atomically lock every requested seat (including refreshing already-held seats)
    const updateStmt = db.prepare(`
      UPDATE seats
      SET status = 'locked',
          locked_by = ?,
          lock_session_id = ?,
          lock_expires_at = ?,
          version = version + 1
      WHERE id = ? AND showtime_id = ?
    `);

    for (const id of uniqueIds) {
      updateStmt.run(userId || null, sessionId || userId, expiresAt, id, showtimeId);
    }

    const updated = db
      .prepare(`SELECT * FROM seats WHERE showtime_id = ? AND id IN (${placeholders})`)
      .all(showtimeId, ...uniqueIds);
    const stats = getShowtimeSeatStats(db, showtimeId);

    return {
      ok: true,
      status: 200,
      lockExpiresAt: expiresAt,
      ttlSeconds: Math.round(ttlMs / 1000),
      seats: updated,
      stats,
    };
  });

  if (result.ok) {
    const publicSeats = result.seats.map((s) => ({
      id: s.id,
      seatLabel: s.seat_label,
      status: 'locked',
      lockExpiresAt: result.lockExpiresAt,
      lockedBy: userId || null,
      lockSessionId: sessionId || userId || null,
      version: s.version,
    }));

    broadcastToShowtime(showtimeId, {
      type: 'seats_locked',
      seats: publicSeats,
      stats: result.stats,
      actorSessionId: sessionId || userId || null,
    });
    broadcastGlobal({
      type: 'occupancy_updated',
      showtimeId,
      stats: result.stats,
    });

    return {
      ok: true,
      status: 200,
      lockExpiresAt: result.lockExpiresAt,
      ttlSeconds: result.ttlSeconds,
      seats: result.seats.map((s) => serializeSeatRow(s, userId, sessionId)),
      stats: result.stats,
    };
  }

  return result;
}

export function releaseSeats({ showtimeId, seatIds, userId, sessionId = null, force = false }) {
  const result = runTransaction((db) => {
    let targets = [];
    if (Array.isArray(seatIds) && seatIds.length > 0) {
      const placeholders = seatIds.map(() => '?').join(',');
      targets = db
        .prepare(
          `SELECT * FROM seats WHERE showtime_id = ? AND status = 'locked' AND id IN (${placeholders})`
        )
        .all(showtimeId, ...seatIds);
    } else if (userId || sessionId) {
      targets = db
        .prepare(
          `SELECT * FROM seats WHERE showtime_id = ? AND status = 'locked' AND (locked_by = ? OR lock_session_id = ?)`
        )
        .all(showtimeId, userId || '__none__', sessionId || '__none__');
    }

    const released = [];
    const updateStmt = db.prepare(`
      UPDATE seats
      SET status = 'available',
          locked_by = NULL,
          lock_session_id = NULL,
          lock_expires_at = NULL,
          version = version + 1
      WHERE id = ?
    `);

    for (const s of targets) {
      const owns =
        force ||
        (userId && s.locked_by === userId) ||
        (sessionId && s.lock_session_id === sessionId);
      if (owns) {
        updateStmt.run(s.id);
        released.push({
          id: s.id,
          seatLabel: s.seat_label,
          status: 'available',
          version: s.version + 1,
        });
      }
    }

    const stats = getShowtimeSeatStats(db, showtimeId);
    return { released, stats };
  });

  if (result.released.length > 0) {
    broadcastToShowtime(showtimeId, {
      type: 'seats_released',
      seats: result.released,
      stats: result.stats,
    });
    broadcastGlobal({
      type: 'occupancy_updated',
      showtimeId,
      stats: result.stats,
    });
  }

  return { ok: true, released: result.released, stats: result.stats };
}

export function sweepExpiredLocks() {
  const now = Date.now();
  const expiredByShowtime = runTransaction((db) => {
    const expired = db
      .prepare(
        `SELECT id, showtime_id, seat_label, locked_by, version
         FROM seats
         WHERE status = 'locked' AND lock_expires_at IS NOT NULL AND lock_expires_at <= ?`
      )
      .all(now);

    if (expired.length === 0) return null;

    const updateStmt = db.prepare(`
      UPDATE seats
      SET status = 'available',
          locked_by = NULL,
          lock_session_id = NULL,
          lock_expires_at = NULL,
          version = version + 1
      WHERE id = ?
    `);

    const grouped = new Map();
    for (const s of expired) {
      updateStmt.run(s.id);
      if (!grouped.has(s.showtime_id)) grouped.set(s.showtime_id, []);
      grouped.get(s.showtime_id).push({
        id: s.id,
        seatLabel: s.seat_label,
        status: 'available',
        version: s.version + 1,
        previousOwner: s.locked_by,
      });
    }

    const out = [];
    for (const [showtimeId, seats] of grouped.entries()) {
      out.push({
        showtimeId,
        seats,
        stats: getShowtimeSeatStats(db, showtimeId),
      });
    }
    return out;
  });

  if (!expiredByShowtime) return 0;

  let total = 0;
  for (const group of expiredByShowtime) {
    total += group.seats.length;
    broadcastToShowtime(group.showtimeId, {
      type: 'seats_expired',
      seats: group.seats.map(({ previousOwner: _po, ...rest }) => rest),
      stats: group.stats,
    });
    broadcastGlobal({
      type: 'occupancy_updated',
      showtimeId: group.showtimeId,
      stats: group.stats,
    });
  }
  return total;
}

export async function confirmBooking({
  user,
  showtimeId,
  seatIds,
  sessionId = null,
  paymentMethod = 'card',
  paymentDetails = {},
  promoCode = null,
  idempotencyKey = null,
  attendee = {},
}) {
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    return { ok: false, status: 400, error: 'No seats specified for booking.' };
  }
  const uniqueIds = [...new Set(seatIds)];

  const txResult = runTransaction((db) => {
    const now = Date.now();

    // Idempotency protection against duplicate checkout retries
    if (idempotencyKey) {
      const existing = db
        .prepare('SELECT * FROM bookings WHERE idempotency_key = ? AND user_id = ?')
        .get(idempotencyKey, user.id);
      if (existing) {
        return { ok: true, status: 200, replayed: true, bookingId: existing.id };
      }
    }

    const showtime = db
      .prepare(
        `SELECT s.*, e.title as event_title, e.category as event_category, e.poster_url,
                v.name as venue_name, v.city as venue_city, v.area as venue_area
         FROM showtimes s
         JOIN events e ON e.id = s.event_id
         JOIN venues v ON v.id = s.venue_id
         WHERE s.id = ?`
      )
      .get(showtimeId);

    if (!showtime) {
      return { ok: false, status: 404, error: 'Showtime not found.' };
    }

    const placeholders = uniqueIds.map(() => '?').join(',');
    const seats = db
      .prepare(`SELECT * FROM seats WHERE showtime_id = ? AND id IN (${placeholders})`)
      .all(showtimeId, ...uniqueIds);

    if (seats.length !== uniqueIds.length) {
      return { ok: false, status: 404, error: 'One or more seats could not be found.' };
    }

    // Verify seats are locked by this user and lock has not expired
    const invalid = [];
    for (const s of seats) {
      if (s.status === 'booked') {
        invalid.push(`${s.seat_label} (already booked)`);
      } else if (s.status !== 'locked' || !s.lock_expires_at || s.lock_expires_at <= now) {
        invalid.push(`${s.seat_label} (seat hold expired — please reselect)`);
      } else {
        const ownsByUser = s.locked_by === user.id;
        const ownsBySession = sessionId && s.lock_session_id === sessionId;
        if (!ownsByUser && !ownsBySession) {
          invalid.push(`${s.seat_label} (held by another viewer)`);
        }
      }
    }

    if (invalid.length > 0) {
      return {
        ok: false,
        status: 409,
        error: `Cannot confirm booking: ${invalid.join(', ')}.`,
      };
    }

    const pricing = calculatePriceBreakdown(seats, promoCode, showtime.event_category);

    // Execute payment charge
    const charge = processPaymentCharge({
      method: paymentMethod,
      details: paymentDetails,
      amount: pricing.totalAmount,
    });

    const paymentId = `pay_${crypto.randomBytes(6).toString('hex')}`;

    if (!charge.ok) {
      // Persist failed payment attempt in audit ledger while preserving active seat lock so user can retry
      db.prepare(
        `INSERT INTO payments (
          id, booking_id, user_id, amount, subtotal, discount, fees, tax_gst,
          refunded_amount, currency, method, masked_instrument, status, failure_reason,
          gateway_ref, idempotency_key, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, 'INR', ?, ?, 'failed', ?, ?, ?, ?, ?)`
      ).run(
        paymentId,
        user.id,
        pricing.totalAmount,
        pricing.subtotal,
        pricing.discount,
        pricing.convenienceFee,
        pricing.gstAmount,
        paymentMethod,
        charge.maskedInstrument || paymentMethod.toUpperCase(),
        charge.error,
        charge.gatewayRef,
        idempotencyKey || null,
        now,
        now
      );

      return {
        ok: false,
        status: 402,
        error: charge.error,
        payment: {
          id: paymentId,
          status: 'failed',
          gatewayRef: charge.gatewayRef,
          reason: charge.error,
        },
        pricing,
      };
    }

    // Create booking atomically
    const bookingId = `bk_${crypto.randomBytes(6).toString('hex')}`;
    const bookingRef = randomRef('BMS', 4);
    const attendeeName = (attendee.name || user.name || 'Guest').trim();
    const attendeeEmail = (attendee.email || user.email || '').trim();
    const attendeePhone = (attendee.phone || '').trim();

    db.prepare(
      `INSERT INTO bookings (
        id, booking_ref, user_id, showtime_id, event_id, status,
        subtotal, discount, convenience_fee, gst_amount, total_amount, refunded_amount,
        promo_code, payment_id, idempotency_key,
        attendee_name, attendee_email, attendee_phone, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      bookingId,
      bookingRef,
      user.id,
      showtimeId,
      showtime.event_id,
      pricing.subtotal,
      pricing.discount,
      pricing.convenienceFee,
      pricing.gstAmount,
      pricing.totalAmount,
      pricing.promoCode,
      paymentId,
      idempotencyKey || null,
      attendeeName,
      attendeeEmail,
      attendeePhone,
      now,
      now
    );

    db.prepare(
      `INSERT INTO payments (
        id, booking_id, user_id, amount, subtotal, discount, fees, tax_gst,
        refunded_amount, currency, method, masked_instrument, status, failure_reason,
        gateway_ref, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'INR', ?, ?, 'succeeded', NULL, ?, ?, ?, ?)`
    ).run(
      paymentId,
      bookingId,
      user.id,
      pricing.totalAmount,
      pricing.subtotal,
      pricing.discount,
      pricing.convenienceFee,
      pricing.gstAmount,
      charge.method,
      charge.maskedInstrument,
      charge.gatewayRef,
      idempotencyKey || null,
      now,
      now
    );

    const markSeatStmt = db.prepare(`
      UPDATE seats
      SET status = 'booked',
          locked_by = NULL,
          lock_session_id = NULL,
          lock_expires_at = NULL,
          booking_id = ?,
          version = version + 1
      WHERE id = ? AND showtime_id = ?
    `);

    const insertTicketStmt = db.prepare(`
      INSERT INTO booking_tickets (
        id, booking_id, showtime_id, seat_id, seat_label, zone, seat_price,
        ticket_code, qr_token, status, checked_in_at, cancelled_at, refund_amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, NULL, 0)
    `);

    const bookedSeatUpdates = [];
    for (const s of seats) {
      markSeatStmt.run(bookingId, s.id, showtimeId);
      const ticketId = `tkt_${crypto.randomBytes(6).toString('hex')}`;
      const ticketCode = `${bookingRef}-${s.seat_label}`;
      const qrToken = signQrToken({
        bookingRef,
        ticketCode,
        showtimeId,
        seatLabel: s.seat_label,
        issuedAt: now,
      });
      insertTicketStmt.run(
        ticketId,
        bookingId,
        showtimeId,
        s.id,
        s.seat_label,
        s.zone,
        s.price,
        ticketCode,
        qrToken
      );
      bookedSeatUpdates.push({
        id: s.id,
        seatLabel: s.seat_label,
        status: 'booked',
        version: s.version + 1,
      });
    }

    // Record live demand velocity point
    const stats = getShowtimeSeatStats(db, showtimeId);
    const hoursBefore = Math.max(0, Number(((showtime.start_time - now) / (1000 * 60 * 60)).toFixed(2)));
    db.prepare(
      `INSERT INTO booking_velocity_snapshots (showtime_id, hours_before_show, cumulative_booked, total_seats, recorded_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(showtimeId, hoursBefore, stats.booked, stats.total, now);

    return {
      ok: true,
      status: 201,
      replayed: false,
      bookingId,
      bookedSeatUpdates,
      stats,
      eventId: showtime.event_id,
    };
  });

  if (!txResult.ok) {
    return txResult;
  }

  const booking = await getBookingById(txResult.bookingId, user.id, user.role === 'admin' || user.role === 'organizer');

  if (!txResult.replayed) {
    broadcastToShowtime(showtimeId, {
      type: 'seats_booked',
      seats: txResult.bookedSeatUpdates,
      stats: txResult.stats,
    });
    broadcastGlobal({
      type: 'occupancy_updated',
      showtimeId,
      eventId: txResult.eventId,
      stats: txResult.stats,
    });
    broadcastToShowtime(showtimeId, {
      type: 'demand_updated',
      stats: txResult.stats,
    });
    sendToUser(user.id, {
      type: 'booking_confirmed',
      bookingId: txResult.bookingId,
      bookingRef: booking.bookingRef,
    });
  }

  return {
    ok: true,
    status: txResult.replayed ? 200 : 201,
    replayed: txResult.replayed,
    booking,
  };
}

export async function getBookingById(bookingId, userId = null, isAdmin = false) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT b.*,
              e.title as event_title, e.category as event_category, e.poster_url, e.duration_mins, e.certificate, e.accent_color,
              s.start_time, s.end_time, s.screen_name, s.format, s.language,
              v.name as venue_name, v.city as venue_city, v.area as venue_area, v.address as venue_address,
              p.method as payment_method, p.masked_instrument, p.gateway_ref, p.status as payment_status, p.refunded_amount as payment_refunded
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       JOIN showtimes s ON s.id = b.showtime_id
       JOIN venues v ON v.id = s.venue_id
       LEFT JOIN payments p ON p.id = b.payment_id
       WHERE b.id = ?`
    )
    .get(bookingId);

  if (!row) return null;
  if (!isAdmin && userId && row.user_id !== userId) return null;

  const tickets = db
    .prepare('SELECT * FROM booking_tickets WHERE booking_id = ? ORDER BY seat_label ASC')
    .all(bookingId);

  const ticketsWithQr = await Promise.all(
    tickets.map(async (t) => ({
      id: t.id,
      bookingId: t.booking_id,
      seatId: t.seat_id,
      seatLabel: t.seat_label,
      zone: t.zone,
      seatPrice: t.seat_price,
      ticketCode: t.ticket_code,
      qrToken: t.qr_token,
      qrDataUrl: await generateQrDataUrl(t.qr_token),
      status: t.status,
      checkedInAt: t.checked_in_at,
      cancelledAt: t.cancelled_at,
      refundAmount: t.refund_amount,
    }))
  );

  const refunds = db
    .prepare('SELECT * FROM refunds WHERE booking_id = ? ORDER BY created_at DESC')
    .all(bookingId)
    .map((r) => ({
      id: r.id,
      ticketIds: safeJsonParse(r.ticket_ids, []),
      reason: r.reason,
      policyTier: r.policy_tier,
      refundPercent: r.refund_percent,
      grossAmount: r.gross_amount,
      refundAmount: r.refund_amount,
      cancellationFee: r.cancellation_fee,
      status: r.status,
      gatewayRefundRef: r.gateway_refund_ref,
      createdAt: r.created_at,
    }));

  const refundPolicy = computeRefundPolicy(row.start_time);

  return {
    id: row.id,
    bookingRef: row.booking_ref,
    userId: row.user_id,
    showtimeId: row.showtime_id,
    eventId: row.event_id,
    eventTitle: row.event_title,
    eventCategory: row.event_category,
    posterUrl: row.poster_url,
    accentColor: row.accent_color,
    durationMins: row.duration_mins,
    certificate: row.certificate,
    startTime: row.start_time,
    endTime: row.end_time,
    screenName: row.screen_name,
    format: row.format,
    language: row.language,
    venueName: row.venue_name,
    venueCity: row.venue_city,
    venueArea: row.venue_area,
    venueAddress: row.venue_address,
    status: row.status,
    subtotal: row.subtotal,
    discount: row.discount,
    convenienceFee: row.convenience_fee,
    gstAmount: row.gst_amount,
    totalAmount: row.total_amount,
    refundedAmount: row.refunded_amount,
    promoCode: row.promo_code,
    attendeeName: row.attendee_name,
    attendeeEmail: row.attendee_email,
    attendeePhone: row.attendee_phone,
    payment: {
      id: row.payment_id,
      method: row.payment_method,
      maskedInstrument: row.masked_instrument,
      gatewayRef: row.gateway_ref,
      status: row.payment_status,
      refundedAmount: row.payment_refunded || 0,
    },
    tickets: ticketsWithQr,
    refunds,
    refundPolicy,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function previewCancellation({ bookingId, ticketIds, user }) {
  const db = getDb();
  const booking = db
    .prepare(
      `SELECT b.*, s.start_time
       FROM bookings b
       JOIN showtimes s ON s.id = b.showtime_id
       WHERE b.id = ?`
    )
    .get(bookingId);

  if (!booking) return { ok: false, status: 404, error: 'Booking not found.' };
  if (booking.user_id !== user.id && user.role !== 'admin' && user.role !== 'organizer') {
    return { ok: false, status: 403, error: 'You cannot cancel another user’s booking.' };
  }

  const activeTickets = db
    .prepare(`SELECT * FROM booking_tickets WHERE booking_id = ? AND status = 'active'`)
    .all(bookingId);

  if (activeTickets.length === 0) {
    return { ok: false, status: 409, error: 'No active tickets remaining to cancel.' };
  }

  const selected =
    Array.isArray(ticketIds) && ticketIds.length > 0
      ? activeTickets.filter((t) => ticketIds.includes(t.id))
      : activeTickets;

  if (selected.length === 0) {
    return { ok: false, status: 400, error: 'Select valid active tickets to cancel.' };
  }

  if (selected.some((t) => t.checked_in_at)) {
    return { ok: false, status: 409, error: 'Checked-in tickets cannot be cancelled.' };
  }

  const policy = computeRefundPolicy(booking.start_time);
  // Effective paid ticket price proportionally accounts for promo discount applied at booking time
  const discountRatio = booking.subtotal > 0 ? booking.discount / booking.subtotal : 0;
  const grossTicketsPrice = selected.reduce((sum, t) => sum + t.seat_price, 0);
  const netPaidForSelected = Math.round(grossTicketsPrice * (1 - discountRatio));
  const refundAmount = Math.round((netPaidForSelected * policy.percent) / 100);
  const cancellationFee = Math.max(0, netPaidForSelected - refundAmount);

  return {
    ok: true,
    status: 200,
    policy,
    ticketCount: selected.length,
    ticketIds: selected.map((t) => t.id),
    seatLabels: selected.map((t) => t.seat_label),
    grossTicketsPrice,
    netPaidForSelected,
    refundAmount,
    cancellationFee,
    isFullCancellation: selected.length === activeTickets.length,
  };
}

export async function cancelBookingTickets({ bookingId, ticketIds, user, reason = 'Change of plans' }) {
  const txResult = runTransaction((db) => {
    const now = Date.now();
    const booking = db
      .prepare(
        `SELECT b.*, s.start_time
         FROM bookings b
         JOIN showtimes s ON s.id = b.showtime_id
         WHERE b.id = ?`
      )
      .get(bookingId);

    if (!booking) return { ok: false, status: 404, error: 'Booking not found.' };
    if (booking.user_id !== user.id && user.role !== 'admin' && user.role !== 'organizer') {
      return { ok: false, status: 403, error: 'Not authorized to cancel this booking.' };
    }

    const activeTickets = db
      .prepare(`SELECT * FROM booking_tickets WHERE booking_id = ? AND status = 'active'`)
      .all(bookingId);
    if (activeTickets.length === 0) {
      return { ok: false, status: 409, error: 'All tickets in this booking are already cancelled.' };
    }

    const targets =
      Array.isArray(ticketIds) && ticketIds.length > 0
        ? activeTickets.filter((t) => ticketIds.includes(t.id))
        : activeTickets;

    if (targets.length === 0) {
      return { ok: false, status: 400, error: 'No matching active tickets found.' };
    }
    if (targets.some((t) => t.checked_in_at)) {
      return { ok: false, status: 409, error: 'Cannot cancel tickets that have already been checked in.' };
    }

    const policy = computeRefundPolicy(booking.start_time);
    const discountRatio = booking.subtotal > 0 ? booking.discount / booking.subtotal : 0;
    const grossSum = targets.reduce((sum, t) => sum + t.seat_price, 0);
    const netPaid = Math.round(grossSum * (1 - discountRatio));
    const totalRefund = Math.round((netPaid * policy.percent) / 100);
    const cancellationFee = Math.max(0, netPaid - totalRefund);

    const cancelTicketStmt = db.prepare(`
      UPDATE booking_tickets
      SET status = 'cancelled', cancelled_at = ?, refund_amount = ?
      WHERE id = ?
    `);
    const freeSeatStmt = db.prepare(`
      UPDATE seats
      SET status = 'available',
          locked_by = NULL,
          lock_session_id = NULL,
          lock_expires_at = NULL,
          booking_id = NULL,
          version = version + 1
      WHERE id = ? AND booking_id = ?
    `);

    const freedSeats = [];
    let distributedRefund = 0;
    targets.forEach((t, idx) => {
      const seatNet = Math.round(t.seat_price * (1 - discountRatio));
      const seatRefund =
        idx === targets.length - 1
          ? Math.max(0, totalRefund - distributedRefund)
          : Math.round((seatNet * policy.percent) / 100);
      distributedRefund += seatRefund;
      cancelTicketStmt.run(now, seatRefund, t.id);
      freeSeatStmt.run(t.seat_id, bookingId);
      const seatRow = db.prepare('SELECT version FROM seats WHERE id = ?').get(t.seat_id);
      freedSeats.push({
        id: t.seat_id,
        seatLabel: t.seat_label,
        status: 'available',
        version: seatRow ? seatRow.version : 1,
      });
    });

    const isFull = targets.length === activeTickets.length;
    const newBookingStatus = isFull ? 'cancelled' : 'partially_cancelled';
    const newRefundedTotal = booking.refunded_amount + totalRefund;

    db.prepare(
      `UPDATE bookings SET status = ?, refunded_amount = ?, updated_at = ? WHERE id = ?`
    ).run(newBookingStatus, newRefundedTotal, now, bookingId);

    const refundId = `rfd_${crypto.randomBytes(6).toString('hex')}`;
    const gatewayRefundRef = `RFND_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    db.prepare(
      `INSERT INTO refunds (
        id, booking_id, payment_id, ticket_ids, reason, policy_tier,
        refund_percent, gross_amount, refund_amount, cancellation_fee,
        status, gateway_refund_ref, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      refundId,
      bookingId,
      booking.payment_id || 'manual',
      JSON.stringify(targets.map((t) => t.id)),
      reason,
      policy.tier,
      policy.percent,
      netPaid,
      totalRefund,
      cancellationFee,
      totalRefund > 0 ? 'processed' : 'no_refund_policy',
      gatewayRefundRef,
      now
    );

    if (booking.payment_id) {
      const pmt = db.prepare('SELECT amount, refunded_amount FROM payments WHERE id = ?').get(booking.payment_id);
      if (pmt) {
        const updatedPmtRefund = Math.min(pmt.amount, (pmt.refunded_amount || 0) + totalRefund);
        const pmtStatus = updatedPmtRefund >= pmt.amount ? 'refunded' : totalRefund > 0 ? 'partially_refunded' : 'succeeded';
        db.prepare(`UPDATE payments SET refunded_amount = ?, status = ?, updated_at = ? WHERE id = ?`).run(
          updatedPmtRefund,
          pmtStatus,
          now,
          booking.payment_id
        );
      }
    }

    const stats = getShowtimeSeatStats(db, booking.showtime_id);

    return {
      ok: true,
      showtimeId: booking.showtime_id,
      eventId: booking.event_id,
      freedSeats,
      stats,
      refund: {
        id: refundId,
        gatewayRefundRef,
        policyTier: policy.tier,
        refundPercent: policy.percent,
        refundAmount: totalRefund,
        cancellationFee,
        cancelledSeats: targets.map((t) => t.seat_label),
        isFullCancellation: isFull,
      },
    };
  });

  if (!txResult.ok) return txResult;

  broadcastToShowtime(txResult.showtimeId, {
    type: 'seats_released',
    seats: txResult.freedSeats,
    stats: txResult.stats,
  });
  broadcastGlobal({
    type: 'occupancy_updated',
    showtimeId: txResult.showtimeId,
    eventId: txResult.eventId,
    stats: txResult.stats,
  });

  const booking = await getBookingById(bookingId, user.id, user.role === 'admin' || user.role === 'organizer');
  return { ok: true, status: 200, refund: txResult.refund, booking };
}
