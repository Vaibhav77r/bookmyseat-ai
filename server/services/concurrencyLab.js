import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { lockSeats, releaseSeats } from './bookingService.js';

/**
 * Executes N competing lock attempts against the exact same seat
 * through the real SQLite BEGIN IMMEDIATE locking engine to prove
 * atomic single-winner concurrency control.
 */
export async function runConcurrencySimulation({ showtimeId, seatId = null, contenders = 12, autoRelease = true }) {
  const count = Math.min(50, Math.max(2, Number(contenders) || 12));
  const db = getDb();

  let targetSeat;
  if (seatId) {
    targetSeat = db.prepare('SELECT * FROM seats WHERE id = ? AND showtime_id = ?').get(seatId, showtimeId);
  } else {
    targetSeat = db
      .prepare(
        `SELECT * FROM seats
         WHERE showtime_id = ? AND status = 'available'
         ORDER BY row_index DESC, ABS(col_index - 6) ASC
         LIMIT 1`
      )
      .get(showtimeId);
  }

  if (!targetSeat) {
    return { ok: false, status: 404, error: 'No available seat found for simulation.' };
  }
  if (targetSeat.status !== 'available') {
    return { ok: false, status: 409, error: `Seat ${targetSeat.seat_label} is currently ${targetSeat.status}. Pick an available seat.` };
  }

  const runId = crypto.randomBytes(3).toString('hex');
  const startWall = performance.now();

  const tasks = Array.from({ length: count }, (_, i) => {
    const simUserId = `sim_user_${runId}_${i + 1}`;
    const simSession = `sim_sess_${runId}_${i + 1}`;
    return new Promise((resolve) => {
      // Trigger all contenders in the same tick to maximize contention
      queueMicrotask(() => {
        const t0 = performance.now();
        const res = lockSeats({
          showtimeId,
          seatIds: [targetSeat.id],
          userId: simUserId,
          sessionId: simSession,
          ttlMs: 30000,
        });
        const elapsedMs = Number((performance.now() - t0).toFixed(2));
        resolve({
          contender: `Guest #${i + 1}`,
          sessionId: simSession,
          won: res.ok,
          httpStatus: res.status,
          latencyMs: elapsedMs,
          message: res.ok ? 'Seat locked atomically' : res.error,
        });
      });
    });
  });

  const outcomes = await Promise.all(tasks);
  const totalDurationMs = Number((performance.now() - startWall).toFixed(2));
  const winners = outcomes.filter((o) => o.won);
  const conflicts = outcomes.filter((o) => !o.won && o.httpStatus === 409);

  if (autoRelease && winners.length > 0) {
    releaseSeats({
      showtimeId,
      seatIds: [targetSeat.id],
      sessionId: winners[0].sessionId,
      force: true,
    });
  }

  return {
    ok: true,
    showtimeId,
    seatLabel: targetSeat.seat_label,
    seatId: targetSeat.id,
    contenders: count,
    winnersCount: winners.length,
    conflictsCount: conflicts.length,
    doubleBooked: winners.length > 1,
    totalDurationMs,
    autoReleased: autoRelease,
    outcomes,
  };
}
