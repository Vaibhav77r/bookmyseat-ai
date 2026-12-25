/**
 * Isolated Local Same-Seat Race & Endpoint Latency Benchmark for BookMySeat AI v2.
 * Requires the local profile Spring Boot backend. Separates contention from throughput.
 */
import crypto from 'node:crypto';

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function timedFetch(url, opts = {}) {
  const t0 = performance.now();
  try {
    const res = await fetch(url, opts);
    await res.text();
    return { status: res.status, ms: performance.now() - t0, ok: res.ok };
  } catch {
    return { status: 0, ms: performance.now() - t0, ok: false };
  }
}

async function runPool(name, totalRequests, concurrency, fn) {
  const latencies = [];
  let errors = 0;
  let idx = 0;
  const wall0 = performance.now();
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < totalRequests) {
      const cur = idx++;
      const r = await fn(cur);
      latencies.push(r.ms);
      if (!r.ok && r.status !== 409) errors++;
    }
  });
  await Promise.all(workers);
  const wallSec = (performance.now() - wall0) / 1000;
  latencies.sort((a, b) => a - b);
  return {
    name,
    requests: totalRequests,
    concurrency,
    throughputRps: Number((totalRequests / wallSec).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    errorPct: Number(((errors / totalRequests) * 100).toFixed(2)),
  };
}

async function main() {
  console.log(`Benchmarking BookMySeat AI v2 (isolated local) at ${BASE}...\n`);

  const login = async (email) => {
    const r = await fetch(`${BASE}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!r.ok) throw new Error(`demo-login failed (${r.status})`);
    return (await r.json()).token;
  };
  const aaravTok = await login('aarav@bookmyseat.ai');
  const priyaTok = await login('priya@bookmyseat.ai');

  // Keep read pools below the 90/min per-IP search rate limit so we measure backend latency honestly
  const results = [];
  results.push(await runPool('GET /api/v1/events (batched SQL)', 30, 10, () => timedFetch(`${BASE}/api/v1/events`)));
  results.push(await runPool('GET /api/v1/events/evt_solaris/seats (authoritative DB)', 30, 10, () => timedFetch(`${BASE}/api/v1/events/evt_solaris/seats?showtimeId=st_sol_1`)));

  // Separate 25-request same-seat race with unique lock tokens across two real accounts
  const seatRes = await fetch(`${BASE}/api/v1/events/evt_solaris/seats?showtimeId=st_sol_2`).then((r) => r.json());
  const avail = seatRes.seats.find((s) => s.status === 'AVAILABLE');
  const raceTokens = Array.from({ length: 25 }, (_, i) => ({
    jwt: i % 2 === 0 ? aaravTok : priyaTok,
    lockToken: `bmlk_${i}_${crypto.randomBytes(5).toString('hex')}`,
  }));

  const raceWall0 = performance.now();
  const raceOut = await Promise.all(
    raceTokens.map(async (entry) => {
      const t0 = performance.now();
      const res = await fetch(`${BASE}/api/v1/seats/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.jwt}` },
        body: JSON.stringify({ showtimeId: 'st_sol_2', seatIds: [avail.id], lockToken: entry.lockToken }),
      });
      const body = await res.json().catch(() => ({}));
      return { status: res.status, ms: performance.now() - t0, entry, body };
    })
  );
  const raceWallMs = Number((performance.now() - raceWall0).toFixed(2));
  const raceLatencies = raceOut.map((x) => x.ms).sort((a, b) => a - b);
  const winners = raceOut.filter((x) => x.status === 200);
  const conflicts = raceOut.filter((x) => x.status === 409);
  const otherErr = raceOut.filter((x) => x.status !== 200 && x.status !== 409);

  if (winners.length === 1) {
    const win = winners[0].entry;
    await fetch(`${BASE}/api/v1/seats/lock`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${win.jwt}` },
      body: JSON.stringify({ showtimeId: 'st_sol_2', seatIds: [avail.id], lockToken: win.lockToken }),
    });
  }

  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(),
    environment: 'isolated-local-h2-inmemory',
    baseUrl: BASE,
    readBenchmarks: results,
    sameSeatRace25: {
      targetSeat: avail.seatLabel,
      contenders: 25,
      winners200: winners.length,
      conflicts409: conflicts.length,
      otherErrors: otherErr.length,
      doubleBooked: winners.length > 1,
      wallMs: raceWallMs,
      p50Ms: percentile(raceLatencies, 50),
      p95Ms: percentile(raceLatencies, 95),
      p99Ms: percentile(raceLatencies, 99),
    },
  }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
