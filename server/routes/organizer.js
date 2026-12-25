import { Router } from 'express';
import { getDb } from '../db.js';
import { getAllDemandOverview } from '../ai/demandPredictor.js';
import { runConcurrencySimulation } from '../services/concurrencyLab.js';
import { getWsStats } from '../ws.js';

const router = Router();

router.get('/dashboard', (_req, res) => {
  const db = getDb();
  const now = Date.now();

  const kpiRevenue = db
    .prepare(
      `SELECT COALESCE(SUM(total_amount - refunded_amount), 0) as net_rev,
              COALESCE(SUM(total_amount), 0) as gross_rev,
              COALESCE(SUM(refunded_amount), 0) as total_refunds,
              COUNT(*) as booking_count
       FROM bookings`
    )
    .get();

  const ticketStats = db
    .prepare(
      `SELECT COUNT(*) as total_tickets,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_tickets,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_tickets,
              SUM(CASE WHEN checked_in_at IS NOT NULL THEN 1 ELSE 0 END) as checked_in_tickets
       FROM booking_tickets`
    )
    .get();

  const seatAgg = db
    .prepare(
      `SELECT COUNT(*) as total_seats,
              SUM(CASE WHEN status = 'booked' THEN 1 ELSE 0 END) as booked_seats,
              SUM(CASE WHEN status = 'locked' AND lock_expires_at > ? THEN 1 ELSE 0 END) as locked_seats
       FROM seats`
    )
    .get(now);

  const failedPayments = db
    .prepare(`SELECT COUNT(*) as cnt FROM payments WHERE status = 'failed'`)
    .get().cnt;

  const revenueByCategory = db
    .prepare(
      `SELECT e.category,
              COALESCE(SUM(b.total_amount - b.refunded_amount), 0) as revenue,
              COUNT(b.id) as bookings
       FROM events e
       LEFT JOIN bookings b ON b.event_id = e.id
       GROUP BY e.category
       ORDER BY revenue DESC`
    )
    .all();

  const recentBookings = db
    .prepare(
      `SELECT b.id, b.booking_ref, b.status, b.total_amount, b.refunded_amount, b.attendee_name, b.created_at,
              e.title as event_title, s.screen_name, v.city,
              p.masked_instrument, p.status as payment_status
       FROM bookings b
       JOIN events e ON e.id = b.event_id
       JOIN showtimes s ON s.id = b.showtime_id
       JOIN venues v ON v.id = s.venue_id
       LEFT JOIN payments p ON p.id = b.payment_id
       ORDER BY b.created_at DESC
       LIMIT 12`
    )
    .all();

  const recentRefunds = db
    .prepare(
      `SELECT r.*, b.booking_ref, e.title as event_title
       FROM refunds r
       JOIN bookings b ON b.id = r.booking_id
       JOIN events e ON e.id = b.event_id
       ORDER BY r.created_at DESC
       LIMIT 8`
    )
    .all();

  const demandForecasts = getAllDemandOverview();
  const wsStats = getWsStats();

  res.json({
    kpis: {
      netRevenue: kpiRevenue.net_rev,
      grossRevenue: kpiRevenue.gross_rev,
      totalRefunds: kpiRevenue.total_refunds,
      bookingCount: kpiRevenue.booking_count,
      totalTickets: ticketStats.total_tickets || 0,
      activeTickets: ticketStats.active_tickets || 0,
      cancelledTickets: ticketStats.cancelled_tickets || 0,
      checkedInTickets: ticketStats.checked_in_tickets || 0,
      totalSeats: seatAgg.total_seats || 0,
      bookedSeats: seatAgg.booked_seats || 0,
      activeLocks: seatAgg.locked_seats || 0,
      avgOccupancyPct: seatAgg.total_seats ? Math.round((seatAgg.booked_seats / seatAgg.total_seats) * 100) : 0,
      failedPayments,
      liveWsClients: wsStats.connectedClients,
    },
    revenueByCategory,
    recentBookings,
    recentRefunds,
    demandForecasts,
    wsStats,
  });
});

router.post('/concurrency-test', async (req, res) => {
  const { showtimeId = 'st_sol_2', seatId = null, contenders = 12, autoRelease = true } = req.body || {};
  const result = await runConcurrencySimulation({ showtimeId, seatId, contenders, autoRelease });
  if (!result.ok) return res.status(result.status || 400).json(result);
  res.json(result);
});

export default router;
