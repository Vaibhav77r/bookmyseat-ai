import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_PORT = 3941;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DB = path.join(ROOT, 'server', 'data', 'test_verify.db');

// Resolve ws installed inside server/node_modules
const req = createRequire(path.join(ROOT, 'server', 'package.json'));
const { WebSocket } = req('ws');

function cleanupDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = TEST_DB + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

async function waitForServer(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time.');
}

async function jfetch(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  cleanupDb();
  const proc = spawn(process.execPath, ['index.js'], {
    cwd: path.join(ROOT, 'server'),
    env: { ...process.env, PORT: String(TEST_PORT), BOOKMYSEAT_DB_PATH: TEST_DB },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  proc.stdout.on('data', (d) => (serverLogs += d.toString()));
  proc.stderr.on('data', (d) => (serverLogs += d.toString()));

  const passed = [];
  const check = (name, fn) => async () => {
    await fn();
    passed.push(name);
    console.log(`  PASS  ${name}`);
  };

  try {
    await waitForServer();
    console.log('Running BookMySeat AI verification suite...\n');

    await check('Health & auto-seed catalog (12 events)', async () => {
      const h = await jfetch('/api/health');
      assert.equal(h.status, 200);
      assert.equal(h.data.ok, true);
      const ev = await jfetch('/api/events');
      assert.equal(ev.data.events.length, 12);
    })();

    // Auth for two contrasting personas
    const aaravLogin = await jfetch('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email: 'aarav@bookmyseat.ai' }),
    });
    const priyaLogin = await jfetch('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email: 'priya@bookmyseat.ai' }),
    });
    assert.equal(aaravLogin.status, 200);
    assert.equal(priyaLogin.status, 200);
    const aaravToken = aaravLogin.data.token;
    const priyaToken = priyaLogin.data.token;

    await check('AI #1: Personalized recs differ by user persona', async () => {
      const rA = await jfetch('/api/ai/recommendations?limit=3', {
        headers: { Authorization: `Bearer ${aaravToken}` },
      });
      const rP = await jfetch('/api/ai/recommendations?limit=3', {
        headers: { Authorization: `Bearer ${priyaToken}` },
      });
      assert.equal(rA.data.mode, 'personalized');
      assert.equal(rP.data.mode, 'personalized');
      const topA = rA.data.recommendations.map((x) => x.event.id);
      const topP = rP.data.recommendations.map((x) => x.event.id);
      assert.notDeepEqual(topA, topP, 'Different personas should get distinct recommendations');
      assert.ok(rA.data.recommendations[0].reasons.length > 0);
    })();

    await check('AI #2: Intelligent seat recommendations return contiguous blocks', async () => {
      const sr = await jfetch('/api/ai/seat-recommendations', {
        method: 'POST',
        body: JSON.stringify({ showtimeId: 'st_sol_2', groupSize: 2, preference: 'best' }),
      });
      assert.equal(sr.status, 200);
      assert.ok(sr.data.recommendations.length >= 1);
      const best = sr.data.recommendations[0];
      assert.equal(best.seatIds.length, 2);
      assert.ok(best.score > 50);
    })();

    await check('AI #3: Natural-language event search parses complex intents', async () => {
      const s1 = await jfetch('/api/ai/search', {
        method: 'POST',
        body: JSON.stringify({ query: 'sci-fi IMAX movie under ₹500' }),
      });
      assert.equal(s1.status, 200);
      assert.ok(s1.data.chips.some((c) => c.label.includes('Sci-Fi')));
      assert.ok(s1.data.chips.some((c) => c.label.includes('500')));
      assert.ok(s1.data.results.some((r) => r.event.id === 'evt_solaris'));

      const s2 = await jfetch('/api/ai/search', {
        method: 'POST',
        body: JSON.stringify({ query: 'rock concert in Mumbai' }),
      });
      assert.ok(s2.data.results.some((r) => r.event.category === 'concert'));
    })();

    await check('AI #4: Review summarization + live recompute on new review', async () => {
      const before = await jfetch('/api/ai/review-summary/evt_solaris');
      const prevTotal = before.data.summary.totalReviews;
      assert.ok(prevTotal >= 4);
      assert.ok(before.data.summary.aspects.length >= 3);

      const post = await jfetch('/api/reviews/event/evt_solaris', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({
          rating: 5,
          title: 'Sublime IMAX soundscape',
          body: 'Incredible sound design and breathtaking visual spectacle with phenomenal acting performances throughout.',
        }),
      });
      assert.equal(post.status, 201);
      assert.equal(post.data.summary.totalReviews, prevTotal + 1);
    })();

    await check('AI #5: Booking demand prediction curve & drivers', async () => {
      const d = await jfetch('/api/ai/demand/showtime/st_aur_1');
      assert.equal(d.status, 200);
      assert.ok(d.data.forecast.sellOutProbability >= 50);
      assert.ok(d.data.forecast.hourlyCurve.length >= 5);
      assert.ok(d.data.forecast.drivers.length >= 4);
    })();

    // Grab an open seat pair from st_vel_2 for booking + WS + concurrency checks
    const stData = await jfetch('/api/showtimes/st_vel_2');
    const availSeats = stData.data.seats.filter((s) => s.status === 'available');
    assert.ok(availSeats.length >= 6);
    const raceSeat = availSeats[0];
    const bookPair = [availSeats[1], availSeats[2]];

    await check('WebSocket live room broadcast on seat lock', async () => {
      const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws`);
      const events = [];
      await new Promise((resolve, reject) => {
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'subscribe_showtime', showtimeId: 'st_vel_2' }));
          setTimeout(resolve, 120);
        });
        ws.on('error', reject);
      });
      ws.on('message', (raw) => events.push(JSON.parse(raw.toString())));

      const lock = await jfetch('/api/showtimes/st_vel_2/lock', {
        method: 'POST',
        body: JSON.stringify({ seatIds: [availSeats[4].id], sessionId: 'ws_test_session' }),
      });
      assert.equal(lock.status, 200);
      await new Promise((r) => setTimeout(r, 200));
      ws.close();
      assert.ok(events.some((e) => e.type === 'seats_locked'), 'Expected WebSocket seats_locked broadcast');

      await jfetch('/api/showtimes/st_vel_2/release', {
        method: 'POST',
        body: JSON.stringify({ seatIds: [availSeats[4].id], sessionId: 'ws_test_session' }),
      });
    })();

    await check('Concurrency control: 15 parallel lock requests yield exactly 1 winner', async () => {
      const attempts = Array.from({ length: 15 }, (_, i) =>
        jfetch('/api/showtimes/st_vel_2/lock', {
          method: 'POST',
          body: JSON.stringify({ seatIds: [raceSeat.id], sessionId: `race_sess_${i}` }),
        })
      );
      const results = await Promise.all(attempts);
      const winners = results.filter((r) => r.status === 200);
      const conflicts = results.filter((r) => r.status === 409);
      assert.equal(winners.length, 1, `Expected 1 winner, got ${winners.length}`);
      assert.equal(conflicts.length, 14, `Expected 14 conflicts, got ${conflicts.length}`);

      // Also verify built-in concurrency lab endpoint
      const lab = await jfetch('/api/organizer/concurrency-test', {
        method: 'POST',
        body: JSON.stringify({ showtimeId: 'st_sol_2', contenders: 12, autoRelease: true }),
      });
      assert.equal(lab.status, 200);
      assert.equal(lab.data.winnersCount, 1);
      assert.equal(lab.data.doubleBooked, false);
    })();

    await check('Lock + Payment Decline (402) + Promo + Idempotent Checkout + QR Verify + Partial Cancel/Refund', async () => {
      // Lock pair as Aarav
      const lockRes = await jfetch('/api/showtimes/st_vel_2/lock', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({ seatIds: bookPair.map((s) => s.id), sessionId: 'aarav_checkout' }),
      });
      assert.equal(lockRes.status, 200);

      // 1) Simulate payment decline -> HTTP 402, lock preserved!
      const decline = await jfetch('/api/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({
          showtimeId: 'st_vel_2',
          seatIds: bookPair.map((s) => s.id),
          sessionId: 'aarav_checkout',
          paymentMethod: 'card',
          paymentDetails: { simulate: 'decline' },
        }),
      });
      assert.equal(decline.status, 402);

      // 2) Succeed with FIRST100 promo & idempotency key
      const idemKey = 'test_idem_key_001';
      const success1 = await jfetch('/api/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({
          showtimeId: 'st_vel_2',
          seatIds: bookPair.map((s) => s.id),
          sessionId: 'aarav_checkout',
          promoCode: 'FIRST100',
          idempotencyKey: idemKey,
          paymentMethod: 'upi',
          paymentDetails: { upiId: 'aarav@okaxis' },
        }),
      });
      assert.equal(success1.status, 201);
      const bk = success1.data.booking;
      assert.equal(bk.tickets.length, 2);
      assert.ok(bk.tickets[0].qrDataUrl.startsWith('data:image/png;base64,'));
      assert.equal(bk.promoCode, 'FIRST100');

      // 3) Replay with same idempotency key -> no duplicate charge!
      const replay = await jfetch('/api/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({
          showtimeId: 'st_vel_2',
          seatIds: bookPair.map((s) => s.id),
          sessionId: 'aarav_checkout',
          idempotencyKey: idemKey,
          paymentMethod: 'upi',
          paymentDetails: { upiId: 'aarav@okaxis' },
        }),
      });
      assert.equal(replay.status, 200);
      assert.equal(replay.data.replayed, true);
      assert.equal(replay.data.booking.id, bk.id);

      // 4) QR verification: forged fails, authentic verifies & checks in, double check-in rejected
      const forged = await jfetch('/api/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: 'BMS1.eyJ2IjoxfQ.badbadbadbadbadbadbad1' }),
      });
      assert.equal(forged.data.valid, false);
      assert.equal(forged.data.signatureVerified, false);

      const tkt0 = bk.tickets[0];
      const tkt1 = bk.tickets[1];
      const verifyOk = await jfetch('/api/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: tkt0.qrToken, checkIn: true }),
      });
      assert.equal(verifyOk.data.valid, true);
      assert.equal(verifyOk.data.status, 'checked_in');

      const verifyAgain = await jfetch('/api/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: tkt0.qrToken, checkIn: true }),
      });
      assert.equal(verifyAgain.data.valid, false);
      assert.equal(verifyAgain.data.status, 'already_checked_in');

      // 5) Partial cancel of ticket #1 (unchecked-in) -> refunds & frees seat & invalidates QR!
      const preview = await jfetch(`/api/bookings/${bk.id}/cancel-preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({ ticketIds: [tkt1.id] }),
      });
      assert.equal(preview.status, 200);
      assert.equal(preview.data.policy.percent, 95); // st_vel_2 is 52h ahead

      const cancel = await jfetch(`/api/bookings/${bk.id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aaravToken}` },
        body: JSON.stringify({ ticketIds: [tkt1.id], reason: 'Friend cannot attend' }),
      });
      assert.equal(cancel.status, 200);
      assert.equal(cancel.data.booking.status, 'partially_cancelled');
      assert.ok(cancel.data.refund.refundAmount > 0);

      // Cancelled QR must be rejected
      const verifyCancelled = await jfetch('/api/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: tkt1.qrToken }),
      });
      assert.equal(verifyCancelled.data.valid, false);
      assert.equal(verifyCancelled.data.status, 'cancelled');

      // Freed seat must now be 'available' again!
      const afterSt = await jfetch('/api/showtimes/st_vel_2');
      const freedSeat = afterSt.data.seats.find((s) => s.id === tkt1.seatId);
      assert.equal(freedSeat.status, 'available');
    })();

    await check('Organizer dashboard KPIs & audit tables', async () => {
      const dash = await jfetch('/api/organizer/dashboard');
      assert.equal(dash.status, 200);
      assert.ok(dash.data.kpis.netRevenue > 0);
      assert.ok(dash.data.kpis.failedPayments >= 1);
      assert.ok(dash.data.recentRefunds.length >= 1);
    })();

    console.log(`\nALL ${passed.length} VERIFICATION SUITES PASSED!`);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    cleanupDb();
    if (passed.length === 0 && serverLogs) {
      console.error('Server logs:\n', serverLogs);
    }
  }
}

run().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
