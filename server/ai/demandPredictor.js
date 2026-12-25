import { getDb } from '../db.js';
import { getShowtimeSeatStats } from '../services/bookingService.js';
import { getShowtimeViewerCount } from '../ws.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function predictShowtimeDemand(showtimeId) {
  const db = getDb();
  const st = db
    .prepare(
      `SELECT s.*, e.title as event_title, e.category, e.rating, e.popularity_score, e.base_price,
              v.name as venue_name, v.city
       FROM showtimes s
       JOIN events e ON e.id = s.event_id
       JOIN venues v ON v.id = s.venue_id
       WHERE s.id = ?`
    )
    .get(showtimeId);

  if (!st) return null;

  const stats = getShowtimeSeatStats(db, showtimeId);
  const now = Date.now();
  const hoursUntil = Math.max(0.2, (st.start_time - now) / (1000 * 60 * 60));
  const liveViewers = getShowtimeViewerCount(showtimeId);
  const totalSeats = stats.total || 1;
  const currentOcc = stats.booked / totalSeats;

  const snapshots = db
    .prepare(
      `SELECT hours_before_show, cumulative_booked, total_seats, recorded_at
       FROM booking_velocity_snapshots
       WHERE showtime_id = ?
       ORDER BY hours_before_show DESC`
    )
    .all(showtimeId);

  // Estimate recent hourly velocity (seats booked per hour)
  let velocityPerHour = 0.8;
  if (snapshots.length >= 2) {
    const recent = snapshots.slice(-3);
    const oldest = recent[0];
    const newest = recent[recent.length - 1];
    const dHours = Math.max(0.5, oldest.hours_before_show - newest.hours_before_show);
    const dBooked = Math.max(0, newest.cumulative_booked - oldest.cumulative_booked);
    velocityPerHour = Math.max(0.25, dBooked / dHours);
  }

  // Contextual multipliers
  const showDate = new Date(st.start_time);
  const dow = showDate.getDay();
  const hour = showDate.getHours();
  const isWeekend = dow === 0 || dow === 5 || dow === 6;
  const isPrimeHour = hour >= 18 && hour <= 22;

  const weekendMult = isWeekend ? 1.24 : 0.96;
  const primeMult = isPrimeHour ? 1.18 : 0.92;
  const hypeMult = 0.72 + (st.popularity_score / 100) * 0.48 + (st.rating / 5) * 0.14;
  const livePressureSeats = stats.locked * 0.65 + Math.min(8, liveViewers * 0.35);
  const urgencyMult = hoursUntil < 12 ? 1.45 : hoursUntil < 24 ? 1.28 : hoursUntil < 48 ? 1.12 : 1.0;

  // Projected velocity over remaining window
  const effectiveVelocity = velocityPerHour * weekendMult * primeMult * hypeMult * urgencyMult;
  const projectedRemainingAdds =
    effectiveVelocity * Math.min(hoursUntil, 72) * (1 - currentOcc * 0.25) + livePressureSeats;

  const projectedFinalBooked = clamp(stats.booked + Math.round(projectedRemainingAdds), stats.booked, totalSeats);
  const projectedFinalOccupancyPct = Math.round((projectedFinalBooked / totalSeats) * 100);

  // Logistic sell-out probability combining occupancy, pace, hype, and lead time
  const z =
    -2.65 +
    currentOcc * 3.8 +
    (projectedFinalBooked / totalSeats) * 2.1 +
    (st.popularity_score / 100) * 1.15 +
    (isWeekend ? 0.55 : 0) +
    (livePressureSeats / totalSeats) * 3.0;
  const sellOutProbability = Math.round(clamp((1 / (1 + Math.exp(-z))) * 100, 5, 99));

  const remainingSeats = Math.max(0, totalSeats - stats.booked);
  const rawHoursToFill = effectiveVelocity > 0.1 ? remainingSeats / effectiveVelocity : 999;
  const estimatedHoursToSellOut =
    rawHoursToFill < hoursUntil && sellOutProbability >= 52
      ? Number(Math.max(0.5, rawHoursToFill).toFixed(1))
      : null;

  const demandLevel =
    sellOutProbability >= 85 || stats.occupancyPct >= 82
      ? 'Near Sell-Out'
      : sellOutProbability >= 68
        ? 'Surge'
        : sellOutProbability >= 48
          ? 'High'
          : sellOutProbability >= 28
            ? 'Steady'
            : 'Calm';

  // Dynamic pricing advisory
  let pricingAdvisory;
  if (demandLevel === 'Near Sell-Out') {
    pricingAdvisory = {
      action: '+15% Peak Surge',
      multiplier: 1.15,
      color: 'rose',
      organizerNote: 'Strong sell-out trajectory. Consider releasing premium reserve seats or enabling peak pricing.',
      buyerNudge: `Book soon — ${sellOutProbability}% chance this show sells out before curtain!`,
    };
  } else if (demandLevel === 'Surge') {
    pricingAdvisory = {
      action: '+8% Dynamic Uplift',
      multiplier: 1.08,
      color: 'amber',
      organizerNote: 'Accelerating fill velocity. Modest tier uplift preserves conversion while capturing yield.',
      buyerNudge: `Filling fast — only ${remainingSeats} seats left with active demand.`,
    };
  } else if (demandLevel === 'High') {
    pricingAdvisory = {
      action: 'Hold Optimal Price',
      multiplier: 1.0,
      color: 'sky',
      organizerNote: 'Healthy pace on track for strong occupancy. Keep base price steady.',
      buyerNudge: `Good momentum — prime center rows are filling quickly.`,
    };
  } else {
    pricingAdvisory = {
      action: '-10% Early-Bird Promo',
      multiplier: 0.9,
      color: 'emerald',
      organizerNote: 'Available headroom remains. Promoting WEEKEND15 or group bundles can lift conversion.',
      buyerNudge: `Great availability right now — plenty of sweet-spot seats open.`,
    };
  }

  // Build Recharts time-series curve: historical actuals + projected P10/P50/P90
  const curve = [];
  for (const snap of snapshots) {
    const pct = Math.round((snap.cumulative_booked / totalSeats) * 100);
    curve.push({
      label: snap.hours_before_show >= 24 ? `-${Math.round(snap.hours_before_show / 24)}d` : `-${Math.round(snap.hours_before_show)}h`,
      hoursBeforeShow: Number(snap.hours_before_show.toFixed(1)),
      actualPct: pct,
      forecastPct: null,
      p10Pct: null,
      p90Pct: null,
    });
  }

  // Anchor transition point so actual & forecast lines meet cleanly
  if (curve.length > 0) {
    const last = curve[curve.length - 1];
    last.forecastPct = last.actualPct;
    last.p10Pct = last.actualPct;
    last.p90Pct = last.actualPct;
  }

  const steps = [0.75, 0.5, 0.25, 0];
  steps.forEach((frac) => {
    const hLeft = hoursUntil * frac;
    const elapsedFuture = hoursUntil - hLeft;
    const curveShape = Math.pow(elapsedFuture / (hoursUntil || 1), 1.15);
    const addMid = Math.round((projectedFinalBooked - stats.booked) * curveShape);
    const midPct = clamp(Math.round(((stats.booked + addMid) / totalSeats) * 100), stats.occupancyPct, 100);
    const spread = Math.round(6 + (1 - frac) * 9);
    curve.push({
      label: frac === 0 ? 'Show' : hLeft >= 24 ? `-${Math.round(hLeft / 24)}d` : `-${Math.max(1, Math.round(hLeft))}h`,
      hoursBeforeShow: Number(hLeft.toFixed(1)),
      actualPct: null,
      forecastPct: midPct,
      p10Pct: clamp(midPct - spread, stats.occupancyPct, 100),
      p90Pct: clamp(midPct + spread, midPct, 100),
    });
  });

  // Feature attribution drivers
  const drivers = [
    {
      label: 'Current Occupancy',
      impact: Math.round((currentOcc - 0.35) * 100),
      detail: `${stats.booked}/${totalSeats} seats booked (${stats.occupancyPct}%)`,
    },
    {
      label: 'Booking Velocity',
      impact: Math.round(clamp((velocityPerHour - 0.8) * 18, -15, 32)),
      detail: `${velocityPerHour.toFixed(1)} seats/hr recent pace`,
    },
    {
      label: 'Hype & Rating',
      impact: Math.round((st.popularity_score - 65) * 0.6),
      detail: `${st.rating}★ rating · ${st.popularity_score}/100 buzz index`,
    },
    {
      label: 'Schedule Window',
      impact: (isWeekend ? 14 : -3) + (isPrimeHour ? 9 : -2),
      detail: `${isWeekend ? 'Weekend' : 'Weekday'} · ${isPrimeHour ? 'Prime evening' : 'Off-peak'} slot`,
    },
    {
      label: 'Live Contention',
      impact: Math.round(clamp(stats.locked * 5 + liveViewers * 3, 0, 22)),
      detail: `${stats.locked} held seats · ${liveViewers} live viewer${liveViewers === 1 ? '' : 's'}`,
    },
  ];

  return {
    showtimeId,
    eventId: st.event_id,
    eventTitle: st.event_title,
    venueName: st.venue_name,
    city: st.city,
    startTime: st.start_time,
    hoursUntilShow: Number(hoursUntil.toFixed(1)),
    stats,
    liveViewers,
    sellOutProbability,
    demandLevel,
    estimatedHoursToSellOut,
    projectedFinalOccupancyPct,
    velocityPerHour: Number(velocityPerHour.toFixed(2)),
    pricingAdvisory,
    hourlyCurve: curve,
    drivers,
  };
}

export function predictEventDemandSummary(eventId) {
  const db = getDb();
  const showtimes = db
    .prepare('SELECT id FROM showtimes WHERE event_id = ? ORDER BY start_time ASC')
    .all(eventId);
  if (showtimes.length === 0) return null;

  const forecasts = showtimes.map((s) => predictShowtimeDemand(s.id)).filter(Boolean);
  const peak = [...forecasts].sort((a, b) => b.sellOutProbability - a.sellOutProbability)[0];
  const avgSellOut = Math.round(
    forecasts.reduce((sum, f) => sum + f.sellOutProbability, 0) / forecasts.length
  );

  return {
    eventId,
    avgSellOutProbability: avgSellOut,
    peakShowtime: peak,
    showtimeForecasts: forecasts,
  };
}

export function getAllDemandOverview() {
  const db = getDb();
  const showtimes = db
    .prepare('SELECT id FROM showtimes ORDER BY start_time ASC')
    .all();
  return showtimes
    .map((s) => predictShowtimeDemand(s.id))
    .filter(Boolean)
    .sort((a, b) => b.sellOutProbability - a.sellOutProbability);
}
