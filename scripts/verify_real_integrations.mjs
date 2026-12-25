/**
 * Real Cloud & Live API Connectivity Probe for BookMySeat AI v2
 * Reads `d:\BookMySeat\.env` and validates every configured real service (never prints secrets!).
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';

const envPath = path.resolve('d:/BookMySeat/.env');
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const idx = t.indexOf('=');
    env[t.slice(0, idx).trim()] = t.slice(idx + 1).trim();
  }
} else {
  console.log('INFO  No d:\\BookMySeat\\.env found yet. Copy .env.example -> .env and fill in real keys.');
}

function tcpCheck(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (ok, msg) => { sock.destroy(); resolve({ ok, msg }); };
    sock.setTimeout(timeoutMs);
    sock.on('connect', () => done(true, `TCP reachable (${host}:${port})`));
    sock.on('timeout', () => done(false, `TCP timeout (${host}:${port})`));
    sock.on('error', (e) => done(false, e.message));
  });
}

async function run() {
  console.log('=== BookMySeat AI Real Integrations Probe ===\n');

  // 1. Supabase Postgres
  const dbUrl = env.SPRING_DATASOURCE_URL || '';
  if (dbUrl && !dbUrl.includes('YOUR_PROJECT_REF')) {
    const m = dbUrl.match(/jdbc:postgresql:\/\/([^:/]+):?(\d+)?/);
    if (m) {
      const r = await tcpCheck(m[1], Number(m[2] || 5432));
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  Supabase Postgres: ${r.msg}`);
    }
  } else {
    console.log('SKIP  Supabase Postgres: set SPRING_DATASOURCE_URL / USERNAME / PASSWORD in .env');
  }

  // 2. Upstash Redis
  const rHost = env.REDIS_HOST || '';
  if (rHost && !rHost.includes('YOUR-DB-NAME')) {
    const r = await tcpCheck(rHost, Number(env.REDIS_PORT || 6379));
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  Upstash Redis: ${r.msg}`);
  } else {
    console.log('SKIP  Upstash Redis: set REDIS_HOST / REDIS_PASSWORD in .env');
  }

  // 3. Aiven / Confluent Kafka
  const kBoot = env.KAFKA_BOOTSTRAP_SERVERS || '';
  if (kBoot && !kBoot.includes('your-kafka-host')) {
    const [kh, kp] = kBoot.split(',')[0].split(':');
    const r = await tcpCheck(kh, Number(kp || 9092));
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  Kafka Broker: ${r.msg}`);
  } else {
    console.log('SKIP  Kafka Broker: set KAFKA_BOOTSTRAP_SERVERS & SASL config in .env');
  }

  // 4. Razorpay Test Mode API
  const rKey = env.RAZORPAY_KEY_ID || '';
  const rSec = env.RAZORPAY_KEY_SECRET || '';
  if (rKey && rSec && !rKey.includes('YOUR_KEY_ID')) {
    try {
      const auth = Buffer.from(`${rKey}:${rSec}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        headers: { Authorization: `Basic ${auth}` },
      });
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  Razorpay API (${rKey.startsWith('rzp_test_') ? 'Test' : 'Live'}): HTTP ${res.status}`);
    } catch (e) {
      console.log(`FAIL  Razorpay API: ${e.message}`);
    }
  } else {
    console.log('SKIP  Razorpay API: set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET in .env');
  }

  // 5. TMDB v3 API
  const tKey = env.TMDB_API_KEY || '';
  if (tKey && !tKey.includes('YOUR_TMDB')) {
    try {
      const res = await fetch(`https://api.themoviedb.org/3/movie/now_playing?api_key=${encodeURIComponent(tKey)}&region=${encodeURIComponent(env.TMDB_REGION || 'IN')}&page=1`);
      const data = await res.json().catch(() => ({}));
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  TMDB Live Movies API: HTTP ${res.status} (${(data.results || []).length} movies fetched)`);
    } catch (e) {
      console.log(`FAIL  TMDB API: ${e.message}`);
    }
  } else {
    console.log('SKIP  TMDB API: set TMDB_API_KEY in .env');
  }
}

run();
