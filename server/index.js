import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';

import { getDb } from './db.js';
import { seedDatabase } from './seed.js';
import { initWebSocket, getWsStats } from './ws.js';
import { sweepExpiredLocks } from './services/bookingService.js';

import authRoutes from './routes/auth.js';
import eventsRoutes from './routes/events.js';
import showtimesRoutes from './routes/showtimes.js';
import bookingsRoutes from './routes/bookings.js';
import paymentsRoutes from './routes/payments.js';
import ticketsRoutes from './routes/tickets.js';
import reviewsRoutes from './routes/reviews.js';
import aiRoutes from './routes/ai.js';
import organizerRoutes from './routes/organizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;

// Initialize SQLite and auto-seed on first run
getDb();
const didSeed = seedDatabase({ force: false });
if (didSeed) {
  console.log('[BookMySeat AI] Seeded initial movies, concerts, events, venues, showtimes & reviews.');
}

const app = express();
const HOST = process.env.HOST || '127.0.0.1';
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.has(origin)) return cb(null, true);
    return cb(new Error('Origin not allowed on legacy loopback server'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'BookMySeat AI',
    uptimeSec: Math.round(process.uptime()),
    ws: getWsStats(),
    timestamp: Date.now(),
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/showtimes', showtimesRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/organizer', organizerRoutes);

// Serve built Vite frontend if present
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Error handler
app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

const server = http.createServer(app);
initWebSocket(server);

// Background sweeper releasing expired temporary seat locks every 2 seconds
const sweeper = setInterval(() => {
  try {
    sweepExpiredLocks();
  } catch (err) {
    console.error('[Lock Sweeper Error]', err.message);
  }
}, 2000);
sweeper.unref();

server.listen(PORT, HOST, () => {
  console.log(`[BookMySeat AI Legacy] Loopback server listening on http://${HOST}:${PORT} (simulated payments only; WebSocket /ws active)`);
});
