import { getDb, safeJsonParse } from '../db.js';

/**
 * Multi-factor acoustic, sightline, contiguity, anti-orphan, and value-for-money
 * seat recommendation engine over live SQLite seat inventory.
 */
export function recommendSeats({
  showtimeId,
  groupSize = 2,
  preference = 'best', // best | budget | vip | aisle | accessible | couple
  userId = null,
}) {
  const db = getDb();
  const size = Math.min(8, Math.max(1, Number(groupSize) || 2));
  const showtime = db
    .prepare(
      `SELECT s.*, v.rows, v.cols, v.aisle_after_cols, v.type as venue_type, v.layout_config,
              e.category as event_category, e.title as event_title
       FROM showtimes s
       JOIN venues v ON v.id = s.venue_id
       JOIN events e ON e.id = s.event_id
       WHERE s.id = ?`
    )
    .get(showtimeId);

  if (!showtime) {
    return { ok: false, status: 404, error: 'Showtime not found.' };
  }

  const now = Date.now();
  const rawSeats = db
    .prepare('SELECT * FROM seats WHERE showtime_id = ? ORDER BY row_index ASC, col_index ASC')
    .all(showtimeId);

  const aisleBreaks = new Set(safeJsonParse(showtime.aisle_after_cols, []));
  const rowsCount = showtime.rows;
  const colsCount = showtime.cols;
  const centerCol = (colsCount + 1) / 2;

  // Optimal depth depends on venue acoustics & viewing geometry
  const idealDepth =
    showtime.venue_type === 'arena'
      ? preference === 'vip'
        ? 0.2
        : 0.48
      : showtime.venue_type === 'theatre'
        ? 0.38
        : showtime.venue_type === 'club'
          ? 0.28
          : preference === 'vip'
            ? 0.85
            : 0.58; // Cinema THX/IMAX golden sweet spot

  // Group seats by row
  const byRow = new Map();
  let minPrice = Infinity;
  let maxPrice = 0;

  for (const s of rawSeats) {
    const isAvail =
      s.status === 'available' ||
      (s.status === 'locked' && (!s.lock_expires_at || s.lock_expires_at <= now)) ||
      (userId && s.status === 'locked' && s.locked_by === userId);
    const enriched = { ...s, isAvail };
    if (!byRow.has(s.row_index)) byRow.set(s.row_index, []);
    byRow.get(s.row_index).push(enriched);
    if (s.price < minPrice) minPrice = s.price;
    if (s.price > maxPrice) maxPrice = s.price;
  }

  const priceSpan = Math.max(1, maxPrice - minPrice);
  const candidates = [];

  for (const [rowIdx, rowSeats] of byRow.entries()) {
    const depth = rowsCount > 1 ? rowIdx / (rowsCount - 1) : 0.5;
    for (let i = 0; i <= rowSeats.length - size; i++) {
      const block = rowSeats.slice(i, i + size);
      if (!block.every((s) => s.isAvail)) continue;

      // Ensure seats are physically consecutive
      let contiguous = true;
      let crossesAisle = false;
      for (let k = 1; k < block.length; k++) {
        if (block[k].col_index !== block[k - 1].col_index + 1) {
          contiguous = false;
          break;
        }
        if (aisleBreaks.has(block[k - 1].col_index)) {
          crossesAisle = true;
        }
      }
      if (!contiguous) continue;

      const avgCol = block.reduce((sum, s) => sum + s.col_index, 0) / size;
      const horizNorm = 1 - Math.pow(Math.abs(avgCol - centerCol) / (colsCount / 2 || 1), 1.35);
      const sightline = Math.max(0.25, Math.min(1, 1 - Math.abs(depth - idealDepth) * 1.45) * 0.55 + Math.max(0, horizNorm) * 0.45);

      // Acoustic sweet spot sits dead-center slightly past mid-room
      const acousticDepth = showtime.venue_type === 'arena' ? 0.5 : 0.62;
      const acoustic = Math.max(
        0.3,
        Math.min(1, 1 - Math.abs(depth - acousticDepth) * 1.25 - Math.abs(avgCol - centerCol) / (colsCount * 1.1))
      );

      const avgPrice = block.reduce((sum, s) => sum + s.price, 0) / size;
      const totalPrice = block.reduce((sum, s) => sum + s.price, 0);
      const cheapness = 1 - (avgPrice - minPrice) / priceSpan;
      const valueScore = Math.max(0.2, Math.min(1, sightline * 0.55 + cheapness * 0.45));

      const hasAisle = block.some((s) => s.is_aisle);
      const hasAccessible = block.some((s) => s.is_accessible);
      const hasVip = block.some((s) => s.seat_type === 'recliner' || s.seat_type === 'vip');

      // Anti-orphan penalty: avoid leaving a solitary stranded seat between block and occupied/edge
      const leftNeighbor = i > 0 ? rowSeats[i - 1] : null;
      const leftLeft = i > 1 ? rowSeats[i - 2] : null;
      const rightNeighbor = i + size < rowSeats.length ? rowSeats[i + size] : null;
      const rightRight = i + size + 1 < rowSeats.length ? rowSeats[i + size + 1] : null;
      const createsLeftOrphan =
        leftNeighbor && leftNeighbor.isAvail && (!leftLeft || !leftLeft.isAvail || aisleBreaks.has(leftLeft.col_index));
      const createsRightOrphan =
        rightNeighbor && rightNeighbor.isAvail && (!rightRight || !rightRight.isAvail || aisleBreaks.has(rightNeighbor.col_index));
      const orphanPenalty = (createsLeftOrphan ? 0.06 : 0) + (createsRightOrphan ? 0.06 : 0);
      const aisleSplitPenalty = crossesAisle ? 0.14 : 0;

      // Mode-specific weighting
      let composite = 0;
      if (preference === 'budget') {
        composite = cheapness * 0.55 + sightline * 0.3 + acoustic * 0.15;
      } else if (preference === 'vip') {
        composite = (hasVip ? 0.35 : 0) + sightline * 0.38 + acoustic * 0.27;
      } else if (preference === 'aisle') {
        composite = (hasAisle ? 0.38 : 0) + sightline * 0.38 + acoustic * 0.24;
      } else if (preference === 'accessible') {
        composite = (hasAccessible ? 0.5 : 0) + (hasAisle ? 0.15 : 0) + sightline * 0.35;
      } else if (preference === 'couple') {
        // Couple mode loves slightly further back center & recliners without aisle split
        const coupleDepthBonus = depth >= 0.5 && depth <= 0.9 ? 0.12 : 0;
        composite = sightline * 0.48 + acoustic * 0.28 + (hasVip ? 0.12 : 0) + coupleDepthBonus;
      } else {
        composite = sightline * 0.52 + acoustic * 0.28 + valueScore * 0.2;
      }

      composite = Math.max(0.1, Math.min(0.99, composite - orphanPenalty - aisleSplitPenalty));

      // Build human-friendly AI explanations
      const reasons = [];
      if (Math.abs(avgCol - centerCol) <= 1.5) reasons.push('Dead-center viewing angle');
      else if (Math.abs(avgCol - centerCol) <= 3) reasons.push('Strong horizontal alignment');
      if (Math.abs(depth - idealDepth) <= 0.18) {
        reasons.push(
          showtime.venue_type === 'arena' ? 'Optimal stage sightline & energy' : 'Golden-zone row distance'
        );
      }
      if (acoustic >= 0.82) reasons.push('Peak acoustic focal zone');
      if (hasVip) reasons.push(`Premium ${block[0].zone} comfort`);
      if (hasAccessible && preference === 'accessible') reasons.push('Wheelchair-accessible row');
      if (hasAisle && (preference === 'aisle' || size >= 3)) reasons.push('Easy aisle exit access');
      if (!createsLeftOrphan && !createsRightOrphan) reasons.push('No stranded gap left');
      if (cheapness >= 0.72) reasons.push('Great price-to-view value');

      const tags = [];
      if (sightline >= 0.86) tags.push('Best View');
      if (acoustic >= 0.84) tags.push('Prime Audio');
      if (cheapness >= 0.75) tags.push('Best Value');
      if (hasVip) tags.push('VIP');
      if (hasAccessible) tags.push('Accessible');
      if (crossesAisle) tags.push('Split by Aisle');

      candidates.push({
        seatIds: block.map((s) => s.id),
        seatLabels: block.map((s) => s.seat_label),
        rowLabel: block[0].row_label,
        zone: block[0].zone,
        seatType: block[0].seat_type,
        totalPrice,
        avgPrice: Math.round(avgPrice),
        score: Math.round(composite * 100),
        sightlineScore: Math.round(sightline * 100),
        acousticScore: Math.round(acoustic * 100),
        valueScore: Math.round(valueScore * 100),
        crossesAisle,
        reasons: reasons.slice(0, 3),
        tags: tags.slice(0, 3),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  // Pick top 3 diverse recommendations (avoid returning 3 overlapping clusters in the exact same spot)
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= 3) break;
    const overlapsExisting = picked.some(
      (p) =>
        p.rowLabel === c.rowLabel &&
        p.seatIds.some((id) => c.seatIds.includes(id))
    );
    if (!overlapsExisting || picked.length === 0) {
      picked.push(c);
    }
  }

  // Fallback label assignment
  const labels = ['AI Top Pick', 'Runner-Up', 'Smart Alternative'];
  const recommendations = picked.map((rec, idx) => ({
    rank: idx + 1,
    badge: labels[idx] || `Option #${idx + 1}`,
    ...rec,
  }));

  return {
    ok: true,
    showtimeId,
    groupSize: size,
    preference,
    availableBlocksEvaluated: candidates.length,
    recommendations,
    summary:
      recommendations.length > 0
        ? `Analyzed ${candidates.length} contiguous ${size}-seat blocks across sightline geometry, acoustics, aisle splits, and anti-orphan spacing.`
        : `No contiguous block of ${size} adjacent seats is currently available. Try reducing group size or checking another showtime.`,
  };
}
