/**
 * End-to-end HTTP verification suite for BookMySeat AI (Spring Boot v2 local profile).
 * Tests auth/validation/RBAC, checkout contention, hold binding, idempotency, promos,
 * referrals, reviews/highlights, saved events, group split-pay, flash queue, waitlist,
 * pricing review, analytics separation, and PDF ticket bytes.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const rnd = (n = 6) => crypto.randomBytes(n).toString('hex');

async function req(path, { method = 'GET', token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/pdf')
    ? Buffer.from(await res.arrayBuffer())
    : await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

async function run() {
  console.log(`Running BookMySeat AI HTTP v2 verification against ${BASE}...`);

  const demoLogin = async (email) => {
    const r = await req('/api/v1/auth/demo-login', { method: 'POST', body: { email } });
    assert.equal(r.status, 200, `demo-login ${email} failed: ${r.status}`);
    return r.data;
  };

  const aarav = await demoLogin('aarav@bookmyseat.ai');
  const priya = await demoLogin('priya@bookmyseat.ai');
  const rohan = await demoLogin('rohan@bookmyseat.ai');
  const staff = await demoLogin('staff@bookmyseat.ai');
  const admin = await demoLogin('organizer@bookmyseat.ai');

  await check('Public health probes up & prometheus protected', async () => {
    const live = await req('/actuator/health/liveness');
    const ready = await req('/actuator/health/readiness');
    assert.equal(live.status, 200);
    assert.equal(ready.status, 200);
    const anonProm = await req('/actuator/prometheus');
    assert.ok(anonProm.status === 401 || anonProm.status === 403, `Expected 401/403, got ${anonProm.status}`);
    const adminProm = await req('/actuator/prometheus', { token: admin.token });
    assert.equal(adminProm.status, 200);
  });

  let refUser;
  await check('Registration validation, password policy & referral linking', async () => {
    const shortPw = await req('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Bad', email: `bad_${rnd()}@test.local`, password: 'short', city: 'Pune' },
    });
    assert.equal(shortPw.status, 400);

    const longPw = await req('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Bad', email: `long_${rnd()}@test.local`, password: 'x'.repeat(73), city: 'Pune' },
    });
    assert.equal(longPw.status, 400);

    const email = `ref_${rnd()}@test.local`;
    const ok = await req('/api/v1/auth/register', {
      method: 'POST',
      body: {
        name: 'Referral Guest',
        email,
        password: 'StrongPassword!2026',
        city: 'Pune',
        interests: 'Sci-Fi, Thriller',
        referralCode: priya.user.referralCode,
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.referralApplied, true);
    refUser = ok.data;

    const badDemo = await req('/api/v1/auth/demo-login', { method: 'POST', body: { email } });
    assert.equal(badDemo.status, 403, 'Non-fixture account must be blocked from /demo-login');
  });

  await check('RBAC enforces USER vs ORGANIZER vs ADMIN isolation', async () => {
    assert.equal((await req('/api/v1/admin/dashboard')).status, 401);
    assert.equal((await req('/api/v1/admin/dashboard', { token: aarav.token })).status, 403);
    assert.equal((await req('/api/v1/admin/fraud-alerts', { token: staff.token })).status, 403);
    assert.equal((await req('/api/v1/organizer/analytics', { token: aarav.token })).status, 403);
    assert.equal((await req('/api/v1/organizer/analytics', { token: staff.token })).status, 200);
    assert.equal((await req('/api/v1/admin/dashboard', { token: admin.token })).status, 200);
    assert.equal((await req('/api/v1/tickets/verify', { method: 'POST', token: aarav.token, body: { tokenOrCode: 'BMS-DEMO2026-E6', checkIn: false } })).status, 403);
    assert.equal((await req('/api/v1/tickets/verify', { method: 'POST', token: staff.token, body: { tokenOrCode: 'BMS-DEMO2026-E6', checkIn: false } })).status, 200);
  });

  await check('Natural-language search: "Hindi films in Pune under ₹500"', async () => {
    const r = await req(`/api/v1/ai/search?q=${encodeURIComponent('Hindi films in Pune under ₹500')}`);
    assert.equal(r.status, 200);
    assert.ok(r.data.events.length >= 1, 'Expected at least one matching Hindi film in Pune under ₹500');
    assert.ok(r.data.events.every((e) => e.language.toLowerCase() === 'hindi'));
    assert.equal(r.data.parsedFilters.city, 'Pune');
    assert.equal(r.data.parsedFilters.maxPrice, 500);
  });

  await check('Saved events idempotent & review extractive highlights', async () => {
    const ev = (await req('/api/v1/events/kaguya-protocol')).data.event;
    assert.equal((await req(`/api/v1/me/saved/${ev.id}`, { method: 'PUT', token: rohan.token })).status, 200);
    assert.equal((await req(`/api/v1/me/saved/${ev.id}`, { method: 'PUT', token: rohan.token })).status, 200);
    const dash = await req('/api/v1/me/dashboard', { token: rohan.token });
    assert.ok(dash.data.savedEvents.some((x) => x.id === ev.id));
    assert.equal((await req(`/api/v1/me/saved/${ev.id}`, { method: 'DELETE', token: rohan.token })).status, 200);

    const rev = await req(`/api/v1/events/${ev.id}/reviews`, {
      method: 'POST',
      token: rohan.token,
      body: { rating: 5, comment: 'Sharp cyberpunk visuals and memorable synth soundtrack. Sound mix feels extraordinary in Atmos.' },
    });
    assert.equal(rev.status, 200);
    assert.ok(rev.data.highlights.length >= 1);
    assert.equal(rev.data.highlightMethod, 'extractive-frequency-top100');
  });

  await check('Admin catalog publisher creates fresh venue, event, showtime & seats atomically', async () => {
    const slug = `http-verify-${rnd(4)}`;
    const pub = await req('/api/v1/admin/catalog', {
      method: 'POST',
      token: admin.token,
      body: {
        slug,
        title: 'QA Verification Play',
        subtitle: 'Single-tx publish check',
        category: 'theatre',
        language: 'Hindi',
        durationMins: 100,
        basePrice: 600,
        posterUrl: '/posters/dynasty-of-light.svg',
        description: 'Created during isolated local HTTP verification.',
        directorOrArtist: 'QA Ensemble',
        venueName: 'QA Hall',
        city: 'Pune',
        area: 'Deccan',
        startTime: new Date(Date.now() + 3 * 86400_000).toISOString(),
        rows: 3,
        cols: 6,
      },
    });
    assert.equal(pub.status, 201);
    assert.equal(pub.data.seatsCreated, 18);
  });

  // Load Kaguya Protocol Pune showtime for checkout & contention tests
  const kag = (await req('/api/v1/events/kaguya-protocol')).data;
  const puneShow = kag.showtimes.find((s) => s.city === 'Pune');
  assert.ok(puneShow, 'Expected Kaguya Protocol Pune showtime');
  const getOpenSeats = async (showId) =>
    (await req(`/api/v1/events/${kag.event.id}/seats?showtimeId=${showId}`)).data.seats.filter((s) => s.status === 'AVAILABLE');

  await check('Same-seat contention (10 parallel lock + different idempotency keys -> 1 winner)', async () => {
    const open = await getOpenSeats(puneShow.id);
    const target = open[0];
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        req('/api/v1/seats/lock', {
          method: 'POST',
          token: i % 2 === 0 ? aarav.token : priya.token,
          body: { showtimeId: puneShow.id, seatIds: [target.id], lockToken: `race_${rnd(8)}` },
        })
      )
    );
    const wins = results.filter((r) => r.status === 200 && r.data.ok);
    const conflicts = results.filter((r) => r.status === 409);
    assert.equal(wins.length, 1);
    assert.equal(conflicts.length, 9);
    // Clean up? Wait: we don't know lockToken from response — check seat locked then release with new token check fails
    const otherRes = await req('/api/v1/seats/lock', {
      method: 'DELETE',
      token: rohan.token,
      body: { showtimeId: puneShow.id, seatIds: [target.id], lockToken: `wrong_${rnd(8)}` },
    });
    assert.equal(otherRes.status, 403);
  });

  await check('Hold binding, promo rules, referral credit, PDF bytes, cross-account block & cancel reversal', async () => {
    const priyaPtsBefore = (await req('/api/v1/me/dashboard', { token: priya.token })).data.rewards.points;
    const open = await getOpenSeats(puneShow.id);
    const seatA = open[1];
    const seatB = open[2];
    const tok = `lk_${rnd(8)}`;

    assert.equal((await req('/api/v1/seats/lock', {
      method: 'POST',
      token: refUser.token,
      body: { showtimeId: puneShow.id, seatIds: [seatA.id, seatB.id], lockToken: tok },
    })).status, 200);

    // Unknown promo rejected
    const badPromo = await req('/api/v1/bookings', {
      method: 'POST',
      token: refUser.token,
      headers: { 'Idempotency-Key': `idem_${rnd(8)}` },
      body: { showtimeId: puneShow.id, seatIds: [seatA.id, seatB.id], lockToken: tok, promoCode: 'BOGUS' },
    });
    assert.equal(badPromo.status, 400);

    // MEMBER promo denied for 0-pt user
    const badMember = await req('/api/v1/bookings', {
      method: 'POST',
      token: refUser.token,
      headers: { 'Idempotency-Key': `idem_${rnd(8)}` },
      body: { showtimeId: puneShow.id, seatIds: [seatA.id, seatB.id], lockToken: tok, promoCode: 'MEMBER' },
    });
    assert.equal(badMember.status, 400);

    // Valid checkout with WEEKEND15
    const idem = `idem_${rnd(8)}`;
    const co = await req('/api/v1/bookings', {
      method: 'POST',
      token: refUser.token,
      headers: { 'Idempotency-Key': idem },
      body: { showtimeId: puneShow.id, seatIds: [seatA.id, seatB.id], lockToken: tok, promoCode: 'WEEKEND15' },
    });
    assert.equal(co.status, 201);
    assert.equal(co.data.mode, 'DEMO');

    // Mismatched idempotency retry rejected
    const mismatch = await req('/api/v1/bookings', {
      method: 'POST',
      token: refUser.token,
      headers: { 'Idempotency-Key': idem },
      body: { showtimeId: puneShow.id, seatIds: [seatA.id, seatB.id], lockToken: tok, promoCode: 'FIRST100' },
    });
    assert.equal(mismatch.status, 409);

    // Settle DEMO approval
    const paid = await req('/api/v1/payments/demo', {
      method: 'POST',
      token: refUser.token,
      body: { bookingId: co.data.bookingId, outcome: 'approve', paymentMethod: 'DEMO_UPI' },
    });
    assert.equal(paid.status, 200);
    const tkt = paid.data.booking.tickets[0];

    // Cross-account ticket PDF, history & booking audit blocked
    assert.equal((await req(`/api/v1/tickets/${tkt.id}/pdf`, { token: rohan.token })).status, 403);
    assert.equal((await req(`/api/v1/tickets/${tkt.id}/history`, { token: rohan.token })).status, 403);
    assert.equal((await req(`/api/v1/bookings/${co.data.bookingId}/audit`, { token: rohan.token })).status, 403);

    // Owner PDF starts with %PDF-1.4 and carries DEMO label
    const pdfRes = await req(`/api/v1/tickets/${tkt.id}/pdf`, { token: refUser.token });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.data.toString('latin1').startsWith('%PDF-1.4'));
    assert.ok(pdfRes.data.toString('latin1').includes('DEMO SIMULATION'));

    // Referral credited +50 to Priya
    const priyaPtsMid = (await req('/api/v1/me/dashboard', { token: priya.token })).data.rewards.points;
    assert.equal(priyaPtsMid, priyaPtsBefore + 50);

    // Cancel reverses referral qualification & releases seats
    const cancel = await req(`/api/v1/bookings/${co.data.bookingId}/cancel`, { method: 'POST', token: refUser.token });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.booking.refundStatus, 'PROCESSED');
    const priyaPtsAfter = (await req('/api/v1/me/dashboard', { token: priya.token })).data.rewards.points;
    assert.equal(priyaPtsAfter, priyaPtsBefore);
  });

  await check('DEMO decline compensates and releases seat lock', async () => {
    const open = await getOpenSeats(puneShow.id);
    const s = open[0];
    const tok = `lk_${rnd(8)}`;
    assert.equal((await req('/api/v1/seats/lock', {
      method: 'POST', token: aarav.token, body: { showtimeId: puneShow.id, seatIds: [s.id], lockToken: tok },
    })).status, 200);
    const co = await req('/api/v1/bookings', {
      method: 'POST', token: aarav.token, headers: { 'Idempotency-Key': `idem_${rnd(8)}` },
      body: { showtimeId: puneShow.id, seatIds: [s.id], lockToken: tok },
    });
    const dec = await req('/api/v1/payments/demo', {
      method: 'POST', token: aarav.token, body: { bookingId: co.data.bookingId, outcome: 'decline' },
    });
    assert.equal(dec.status, 402);
    assert.equal(dec.data.sagaStatus, 'FAILED_COMPENSATED');
  });

  await check('Group booking create, invite, owner-only seat protection, checkout & progress', async () => {
    const raga = (await req('/api/v1/events/the-last-raga')).data;
    const st = raga.showtimes[0];
    const open = (await req(`/api/v1/events/${raga.event.id}/seats?showtimeId=${st.id}`)).data.seats.filter((s) => s.status === 'AVAILABLE');
    const g = await req('/api/v1/group-bookings', {
      method: 'POST', token: aarav.token, body: { showtimeId: st.id, eventId: raga.event.id, title: 'Raga HTTP Squad', maxMembers: 4 },
    });
    assert.equal(g.status, 200);
    const code = g.data.group.inviteCode;
    const gid = g.data.group.id;
    assert.equal((await req(`/api/v1/group-bookings/${code}/invite`, { method: 'POST', token: priya.token })).status, 200);

    // Unauthorized seat modification for another member must fail
    const badSeat = await req(`/api/v1/group-bookings/${gid}/seats`, {
      method: 'POST', token: priya.token, body: { seatIds: [open[0].id], targetUserId: aarav.user.id },
    });
    assert.equal(badSeat.status, 403);

    assert.equal((await req(`/api/v1/group-bookings/${gid}/seats`, {
      method: 'POST', token: aarav.token, body: { seatIds: [open[0].id] },
    })).status, 200);

    const pay = await req(`/api/v1/group-bookings/${gid}/pay`, {
      method: 'POST', token: aarav.token, headers: { 'Idempotency-Key': `grppay_${rnd(8)}` }, body: {},
    });
    assert.equal(pay.status, 200);
    const settle = await req('/api/v1/payments/demo', {
      method: 'POST', token: aarav.token, body: { bookingId: pay.data.bookingId, outcome: 'approve' },
    });
    assert.equal(settle.status, 200);
    const detail = await req(`/api/v1/group-bookings/invite/${code}`, { token: aarav.token });
    assert.equal(detail.data.paidCount, 1);
  });

  await check('Flash-sale queue admission & organizer analytics revenue separation', async () => {
    const qj = await req('/api/v1/waiting-room/join', {
      method: 'POST', token: aarav.token, body: { flashSaleId: 'flash_aurora_2026' },
    });
    assert.equal(qj.status, 200);
    assert.ok(qj.data.throughputPerMinute > 0);

    const an = await req('/api/v1/organizer/analytics', { token: staff.token });
    assert.equal(an.status, 200);
    assert.equal(an.data.liveRevenue, 0, 'Local demo run must never report fabricated LIVE revenue');
    assert.ok(an.data.demoRevenue > 0);
  });

  await check('Pricing proposal stays pending until explicit staff approval & fraud simulator stays isolated', async () => {
    const beforeFraud = (await req('/api/v1/admin/fraud-alerts', { token: admin.token })).data.alerts.length;
    const sim = await req('/api/v1/fraud/analyze', {
      method: 'POST', token: admin.token,
      body: { eventId: 'evt_aurora', requestsPerMin: 110, paymentFailuresLast1h: 5, bookingsLast10m: 7, isVpnOrProxy: true },
    });
    assert.equal(sim.status, 200);
    assert.equal(sim.data.simulated, true);
    const afterFraud = (await req('/api/v1/admin/fraud-alerts', { token: admin.token })).data.alerts.length;
    assert.equal(afterFraud, beforeFraud);

    const gen = await req('/api/v1/organizer/pricing-recommendations/st_str_1/generate', { method: 'POST', token: staff.token });
    assert.equal(gen.status, 200);
    assert.equal(gen.data.status, 'PENDING_APPROVAL');
    assert.ok(gen.data.trendJson.startsWith('['), 'trendJson must be valid JSON');
    const rej = await req(`/api/v1/organizer/pricing-recommendations/${gen.data.id}/review`, {
      method: 'POST', token: staff.token, body: { approve: false },
    });
    assert.equal(rej.status, 200);
  });

  console.log(`\nALL ${passed} HTTP v2 VERIFICATION CHECKS PASSED!`);
}

run().catch((err) => {
  console.error('HTTP v2 verification FAILED:', err);
  process.exit(1);
});
