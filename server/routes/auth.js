import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db.js';
import { hashPassword, requireAuth, serializeUser, signToken, verifyPassword } from '../auth.js';

const router = Router();

const AVATAR_COLORS = ['#f43f5e', '#8b5cf6', '#f59e0b', '#10b981', '#0ea5e9', '#ec4899'];

router.get('/demo-accounts', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT id, name, email, role, city, avatar_color, persona_label FROM users WHERE id LIKE 'usr_%' ORDER BY created_at ASC`)
    .all();
  res.json({
    accounts: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      city: u.city,
      avatarColor: u.avatar_color,
      personaLabel: u.persona_label,
    })),
  });
});

router.post('/register', (req, res) => {
  const { name, email, password, city = 'Mumbai', preferredGenres = [], budgetTier = 'mid' } = req.body || {};
  if (!name || !email || !password || String(password).length < 4) {
    return res.status(400).json({ error: 'Name, valid email, and password (min 4 chars) are required.' });
  }
  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const now = Date.now();
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, city, preferred_genres, preferred_languages, preferred_formats, budget_tier, avatar_color, persona_label, created_at)
     VALUES (?, ?, ?, ?, 'user', ?, ?, '["English","Hindi"]', '["IMAX 3D","Dolby Atmos"]', ?, ?, 'Custom Member', ?)`
  ).run(
    id,
    String(name).trim(),
    normalizedEmail,
    hashPassword(String(password)),
    city,
    JSON.stringify(Array.isArray(preferredGenres) ? preferredGenres : []),
    budgetTier,
    color,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const user = serializeUser(row);
  const token = signToken(user);
  res.status(201).json({ token, user });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (!row || !verifyPassword(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const user = serializeUser(row);
  const token = signToken(user);
  res.json({ token, user });
});

const DEMO_EMAILS = new Set([
  'aarav@bookmyseat.ai',
  'priya@bookmyseat.ai',
  'rohan@bookmyseat.ai',
  'organizer@bookmyseat.ai',
]);

router.post('/demo-login', (req, res) => {
  const { email } = req.body || {};
  const normalized = String(email || '').trim().toLowerCase();
  if (!DEMO_EMAILS.has(normalized)) {
    return res.status(403).json({ error: 'Account is not in the allowed local demo list.' });
  }
  const db = getDb();
  const row = db.prepare(`SELECT * FROM users WHERE email = ? AND id LIKE 'usr_%'`).get(normalized);
  if (!row) {
    return res.status(404).json({ error: 'Demo account not found.' });
  }
  const user = serializeUser(row);
  const token = signToken(user);
  res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.put('/preferences', requireAuth, (req, res) => {
  const { city, preferredGenres, preferredLanguages, preferredFormats, budgetTier } = req.body || {};
  const db = getDb();
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!current) return res.status(404).json({ error: 'User not found.' });

  db.prepare(
    `UPDATE users
     SET city = ?, preferred_genres = ?, preferred_languages = ?, preferred_formats = ?, budget_tier = ?
     WHERE id = ?`
  ).run(
    city || current.city,
    Array.isArray(preferredGenres) ? JSON.stringify(preferredGenres) : current.preferred_genres,
    Array.isArray(preferredLanguages) ? JSON.stringify(preferredLanguages) : current.preferred_languages,
    Array.isArray(preferredFormats) ? JSON.stringify(preferredFormats) : current.preferred_formats,
    budgetTier || current.budget_tier,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: serializeUser(updated) });
});

export default router;
