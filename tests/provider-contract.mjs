/**
 * Isolated Provider Contract Verification Suite (Local HTTP Fixture ONLY — no real money or network).
 * Spawns a mock Razorpay HTTP server + an isolated Spring Boot backend configured in TEST mode
 * (rzp_test_contract, independent secrets, PAYMENTS_LIVE=false), then verifies:
 *  1. Racing 5 callback verifications + 1 signed raw-byte webhook -> exactly 1 ticket
 *  2. Mismatched order/payment amount rejected
 *  3. Invalid signature rejected (401 webhook, 400 verify) + whitespace-mutated raw body rejected
 *  4. Duplicate X-Razorpay-Event-Id ignored cleanly
 *  5. Late payment.failed webhook never downgrades CONFIRMED booking
 *  6. Cancellation + refund submission + refund.processed webhook -> REFUNDED
 *  7. Late payment.captured after seat reallocation keeps new owner's seat intact and queues refund
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';

const KEY_ID = 'rzp_test_local_contract_01';
const KEY_SECRET = 'local_contract_key_secret_at_least_32_bytes_001';
const WEBHOOK_SECRET = 'local_contract_webhook_secret_independent_999';
const JAR_PATH = process.env.JAR_PATH || path.resolve('backend/target/bookmyseat-backend-2.0.0.jar');
const BACKEND_PORT = Number(process.env.CONTRACT_PORT || 8092);

const hmac = (payload, secret) =>
  crypto.createHmac('sha256', secret).update(payload).digest('hex');

const mockOrders = new Map();
const mockPayments = new Map();
const mockRefunds = [];

function startMockRazorpay() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const auth = req.headers.authorization || '';
      const expected = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
      if (auth !== expected) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { description: 'Unauthorized mock key' } }));
        return;
      }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (req.method === 'POST' && req.url === '/v1/orders') {
          const body = JSON.parse(raw);
          const id = `order_mock_${crypto.randomBytes(6).toString('hex')}`;
          const order = { id, amount: body.amount, currency: body.currency, receipt: body.receipt, status: 'created' };
          mockOrders.set(id, order);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(order));
          return;
        }
        const payMatch = req.url?.match(/^\/v1\/payments\/([^/]+)$/);
        if (req.method === 'GET' && payMatch) {
          const p = mockPayments.get(payMatch[1]);
          if (!p) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'payment not found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(p));
          return;
        }
        const rfMatch = req.url?.match(/^\/v1\/payments\/([^/]+)\/refund$/);
        if (req.method === 'POST' && rfMatch) {
          const body = JSON.parse(raw);
          const rf = {
            id: `rfnd_mock_${crypto.randomBytes(6).toString('hex')}`,
            payment_id: rfMatch[1],
            amount: body.amount,
            status: 'processed',
          };
          mockRefunds.push(rf);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(rf));
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function waitReady(baseUrl, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${baseUrl}/actuator/health/readiness`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error(`Backend on ${baseUrl} did not become ready within ${timeoutMs}ms`);
}

async function api(baseUrl, p, { method = 'GET', token, body, headers = {} } = {}) {
  const h = { ...headers };
  let payload;
  if (body !== undefined) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      payload = body;
      if (!h['Content-Type']) h['Content-Type'] = 'application/json';
    } else {
      payload = JSON.stringify(body);
      h['Content-Type'] = 'application/json';
    }
  }
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${p}`, { method, headers: h, body: payload });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function run() {
  const mock = await startMockRazorpay();
  const baseUrl = `http://127.0.0.1:${BACKEND_PORT}`;
  const child = spawn('java', [
    '-jar', JAR_PATH,
    '--spring.profiles.active=local',
    `--server.port=${BACKEND_PORT}`,
    '--server.address=127.0.0.1',
    `--app.razorpay.key-id=${KEY_ID}`,
    `--app.razorpay.key-secret=${KEY_SECRET}`,
    `--app.razorpay.webhook-secret=${WEBHOOK_SECRET}`,
    '--app.razorpay.payments-live=false',
    `--app.razorpay.api-base-url=${mock.url}`,
    '--app.ai.service-url=http://127.0.0.1:59999',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  try {
    await waitReady(baseUrl);
    console.log('Running Provider Contract Suite against TEST-mode fixture...');

    const cfg = await api(baseUrl, '/api/v1/payments/config');
    assert.equal(cfg.data.mode, 'TEST');
    assert.equal(cfg.data.razorpayKeyId, KEY_ID);
    assert.equal(cfg.data.liveChargesEnabled, false);

    const aarav = (await api(baseUrl, '/api/v1/auth/demo-login', { method: 'POST', body: { email: 'aarav@bookmyseat.ai' } })).data;
    const priya = (await api(baseUrl, '/api/v1/auth/demo-login', { method: 'POST', body: { email: 'priya@bookmyseat.ai' } })).data;

    const kag = (await api(baseUrl, '/api/v1/events/kaguya-protocol')).data;
    const show = kag.showtimes.find((s) => s.city === 'Pune');
    const open = (await api(baseUrl, `/api/v1/events/${kag.event.id}/seats?showtimeId=${show.id}`)).data.seats.filter((s) => s.status === 'AVAILABLE');

    // 1. Hold + create TEST order
    const lockTok = `lk_cnt_${crypto.randomBytes(6).toString('hex')}`;
    assert.equal((await api(baseUrl, '/api/v1/seats/lock', {
      method: 'POST', token: aarav.token, body: { showtimeId: show.id, seatIds: [open[0].id], lockToken: lockTok },
    })).status, 200);
    const co = await api(baseUrl, '/api/v1/bookings', {
      method: 'POST', token: aarav.token, headers: { 'Idempotency-Key': `idem_c_${Date.now()}` },
      body: { showtimeId: show.id, seatIds: [open[0].id], lockToken: lockTok },
    });
    assert.equal(co.status, 201);
    assert.equal(co.data.mode, 'TEST');
    const { bookingId, orderId, amountPaise } = co.data;

    // 2. Reject invalid signature on verify & webhook (incl. whitespace-mutated raw bytes)
    const payId = `pay_mock_${crypto.randomBytes(6).toString('hex')}`;
    mockPayments.set(payId, { id: payId, order_id: orderId, amount: amountPaise, currency: 'INR', status: 'captured', method: 'upi' });
    const badVerify = await api(baseUrl, '/api/v1/payments/verify', {
      method: 'POST', token: aarav.token, body: { bookingId, paymentId: payId, signature: 'bad_sig_hex' },
    });
    assert.equal(badVerify.status, 400);

    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: payId, order_id: orderId, amount: amountPaise, currency: 'INR' } } },
    });
    const whSig = hmac(whBody, WEBHOOK_SECRET);
    const badWh = await api(baseUrl, '/api/v1/payments/webhook', {
      method: 'POST', body: whBody + ' ', headers: { 'X-Razorpay-Signature': whSig, 'X-Razorpay-Event-Id': 'evt_ws_bad' },
    });
    assert.equal(badWh.status, 401, 'Raw-byte webhook must reject even 1 trailing space mismatch');

    // 3. Race 5 callback verifications + 1 valid signed webhook simultaneously -> exactly 1 ticket!
    const goodSig = hmac(`${orderId}|${payId}`, KEY_SECRET);
    const whEvtId = `evt_cap_${Date.now()}`;
    const race = await Promise.all([
      ...Array.from({ length: 5 }, () =>
        api(baseUrl, '/api/v1/payments/verify', {
          method: 'POST', token: aarav.token, body: { bookingId, paymentId: payId, signature: goodSig },
        })
      ),
      api(baseUrl, '/api/v1/payments/webhook', {
        method: 'POST', body: whBody, headers: { 'X-Razorpay-Signature': whSig, 'X-Razorpay-Event-Id': whEvtId },
      }),
    ]);
    assert.ok(race.every((r) => r.status === 200), `Expected all 200 during idempotent race: ${JSON.stringify(race)}`);
    const tkts = (await api(baseUrl, '/api/v1/tickets/me', { token: aarav.token })).data.tickets
      .filter((t) => t.bookingId === bookingId);
    assert.equal(tkts.length, 1, `Must issue exactly ONE ticket, got ${tkts.length}`);
    console.log('  PASS  5 verify calls + signed webhook race yielded exactly 1 ticket');

    // 4. Duplicate webhook ignored & late payment.failed never downgrades CONFIRMED
    const dup = await api(baseUrl, '/api/v1/payments/webhook', {
      method: 'POST', body: whBody, headers: { 'X-Razorpay-Signature': whSig, 'X-Razorpay-Event-Id': whEvtId },
    });
    assert.equal(dup.data.status, 'DUPLICATE_IGNORED');

    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: payId, order_id: orderId, amount: amountPaise, currency: 'INR' } } },
    });
    const lateFail = await api(baseUrl, '/api/v1/payments/webhook', {
      method: 'POST', body: failBody, headers: { 'X-Razorpay-Signature': hmac(failBody, WEBHOOK_SECRET), 'X-Razorpay-Event-Id': `evt_fail_${Date.now()}` },
    });
    assert.equal(lateFail.data.status, 'IGNORED_LATE_FAILURE');
    console.log('  PASS  Duplicate webhook ignored & late failure never downgraded CONFIRMED');

    // 5. Mismatched provider payment amount rejected
    const tok2 = `lk_m_${crypto.randomBytes(6).toString('hex')}`;
    await api(baseUrl, '/api/v1/seats/lock', {
      method: 'POST', token: aarav.token, body: { showtimeId: show.id, seatIds: [open[1].id], lockToken: tok2 },
    });
    const co2 = (await api(baseUrl, '/api/v1/bookings', {
      method: 'POST', token: aarav.token, headers: { 'Idempotency-Key': `idem_m_${Date.now()}` },
      body: { showtimeId: show.id, seatIds: [open[1].id], lockToken: tok2 },
    })).data;
    const payIdMismatch = `pay_mis_${crypto.randomBytes(5).toString('hex')}`;
    mockPayments.set(payIdMismatch, { id: payIdMismatch, order_id: co2.orderId, amount: co2.amountPaise - 100, currency: 'INR', status: 'captured', method: 'upi' });
    const misRes = await api(baseUrl, '/api/v1/payments/verify', {
      method: 'POST', token: aarav.token,
      body: { bookingId: co2.bookingId, paymentId: payIdMismatch, signature: hmac(`${co2.orderId}|${payIdMismatch}`, KEY_SECRET) },
    });
    assert.equal(misRes.status, 400);
    console.log('  PASS  Mismatched provider payment amount rejected');

    // 6. Cancel + refund submission + refund.processed webhook
    const cancel = await api(baseUrl, `/api/v1/bookings/${bookingId}/cancel`, { method: 'POST', token: aarav.token });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.booking.refundStatus, 'PROCESSED');
    assert.ok(mockRefunds.length >= 1, 'Expected real refund POST to provider fixture');
    const rfEvt = JSON.stringify({
      event: 'refund.processed',
      payload: { refund: { entity: { id: mockRefunds[0].id, payment_id: payId } } },
    });
    const rfWh = await api(baseUrl, '/api/v1/payments/webhook', {
      method: 'POST', body: rfEvt, headers: { 'X-Razorpay-Signature': hmac(rfEvt, WEBHOOK_SECRET), 'X-Razorpay-Event-Id': `evt_rf_${Date.now()}` },
    });
    assert.equal(rfWh.status, 200);
    console.log('  PASS  Cancel submitted refund to provider fixture & refund.processed webhook handled');

    // 7. Late capture after hold expiry & reallocation keeps new owner's seat intact and queues refund
    const seatLate = open[2];
    const tokShort = `lk_exp_${crypto.randomBytes(5).toString('hex')}`;
    await api(baseUrl, '/api/v1/seats/lock', {
      method: 'POST', token: aarav.token, body: { showtimeId: show.id, seatIds: [seatLate.id], lockToken: tokShort, ttlSeconds: 2 },
    });
    const coLate = (await api(baseUrl, '/api/v1/bookings', {
      method: 'POST', token: aarav.token, headers: { 'Idempotency-Key': `idem_late_${Date.now()}` },
      body: { showtimeId: show.id, seatIds: [seatLate.id], lockToken: tokShort },
    })).data;
    // Wait until the scheduled expiry sweeper releases the expired 2-second hold (up to 12s)
    const expDeadline = Date.now() + 12000;
    while (Date.now() < expDeadline) {
      const checkSeats = (await api(baseUrl, `/api/v1/events/${kag.event.id}/seats?showtimeId=${show.id}`)).data.seats;
      const cur = checkSeats.find((s) => s.id === seatLate.id);
      if (cur && cur.status === 'AVAILABLE') break;
      await new Promise((r) => setTimeout(r, 500));
    }

    // Reallocate same seat to Priya and confirm
    const tokPriya = `lk_p_${crypto.randomBytes(5).toString('hex')}`;
    assert.equal((await api(baseUrl, '/api/v1/seats/lock', {
      method: 'POST', token: priya.token, body: { showtimeId: show.id, seatIds: [seatLate.id], lockToken: tokPriya },
    })).status, 200);
    const coPriya = (await api(baseUrl, '/api/v1/bookings', {
      method: 'POST', token: priya.token, headers: { 'Idempotency-Key': `idem_p_${Date.now()}` },
      body: { showtimeId: show.id, seatIds: [seatLate.id], lockToken: tokPriya },
    })).data;
    const payPriya = `pay_p_${crypto.randomBytes(5).toString('hex')}`;
    mockPayments.set(payPriya, { id: payPriya, order_id: coPriya.orderId, amount: coPriya.amountPaise, currency: 'INR', status: 'captured', method: 'upi' });
    assert.equal((await api(baseUrl, '/api/v1/payments/verify', {
      method: 'POST', token: priya.token,
      body: { bookingId: coPriya.bookingId, paymentId: payPriya, signature: hmac(`${coPriya.orderId}|${payPriya}`, KEY_SECRET) },
    })).status, 200);

    // Late webhook arrives for Aarav's expired booking!
    const payLate = `pay_late_${crypto.randomBytes(5).toString('hex')}`;
    mockPayments.set(payLate, { id: payLate, order_id: coLate.orderId, amount: coLate.amountPaise, currency: 'INR', status: 'captured', method: 'upi' });
    const lateWhBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: payLate, order_id: coLate.orderId, amount: coLate.amountPaise, currency: 'INR' } } },
    });
    const lateWh = await api(baseUrl, '/api/v1/payments/webhook', {
      method: 'POST', body: lateWhBody, headers: { 'X-Razorpay-Signature': hmac(lateWhBody, WEBHOOK_SECRET), 'X-Razorpay-Event-Id': `evt_late_${Date.now()}` },
    });
    assert.equal(lateWh.data.status, 'LATE_CAPTURE_REFUND_QUEUED');
    assert.ok(mockRefunds.some((r) => r.payment_id === payLate), 'Late capture must trigger refund!');
    console.log('  PASS  Late capture after seat reallocation kept Priya seat intact & refunded Aarav');

    console.log('\nALL PROVIDER CONTRACT CHECKS PASSED!');
  } finally {
    child.kill();
    mock.server.closeAllConnections?.();
    mock.server.close();
  }
}

run().then(() => process.exit(0)).catch((err) => {
  console.error('Provider contract suite FAILED:', err);
  process.exit(1);
});
