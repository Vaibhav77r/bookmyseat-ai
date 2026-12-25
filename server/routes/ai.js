import { Router } from 'express';
import { optionalAuth } from '../auth.js';
import { getPersonalizedRecommendations } from '../ai/recommender.js';
import { recommendSeats } from '../ai/seatAdvisor.js';
import { runNaturalLanguageSearch } from '../ai/nlSearch.js';
import { summarizeEventReviews } from '../ai/reviewSummarizer.js';
import {
  getAllDemandOverview,
  predictEventDemandSummary,
  predictShowtimeDemand,
} from '../ai/demandPredictor.js';

const router = Router();

// 1. Personalized Movie & Event Recommendations
router.get('/recommendations', optionalAuth, (req, res) => {
  const limit = Math.min(12, Math.max(1, Number(req.query.limit) || 6));
  const guestGenres = req.query.genres ? String(req.query.genres).split(',').filter(Boolean) : null;
  const guestPrefs =
    guestGenres || req.query.city || req.query.budgetTier
      ? {
          genres: guestGenres || undefined,
          city: req.query.city ? String(req.query.city) : undefined,
          budgetTier: req.query.budgetTier ? String(req.query.budgetTier) : undefined,
        }
      : null;

  const data = getPersonalizedRecommendations({
    user: req.user || null,
    limit,
    guestPrefs,
  });
  res.json(data);
});

// 2. Intelligent Seat Recommendations
router.post('/seat-recommendations', optionalAuth, (req, res) => {
  const { showtimeId, groupSize = 2, preference = 'best' } = req.body || {};
  if (!showtimeId) return res.status(400).json({ error: 'showtimeId is required.' });
  const result = recommendSeats({
    showtimeId,
    groupSize,
    preference,
    userId: req.user?.id || null,
  });
  if (!result.ok) return res.status(result.status || 400).json(result);
  res.json(result);
});

// 3. Natural-Language Event Search
router.post('/search', (req, res) => {
  const { query } = req.body || {};
  if (!query || !String(query).trim()) {
    return res.status(400).json({ error: 'Enter a search query.' });
  }
  const result = runNaturalLanguageSearch(String(query));
  res.json(result);
});

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Enter a search query (?q=...).' });
  res.json(runNaturalLanguageSearch(q));
});

// 4. Movie & Event Review Summarization
router.get('/review-summary/:eventId', (req, res) => {
  const summary = summarizeEventReviews(req.params.eventId);
  if (!summary) return res.status(404).json({ error: 'Event not found.' });
  res.json({ summary });
});

// 5. Booking Demand Prediction
router.get('/demand/overview', (_req, res) => {
  const forecasts = getAllDemandOverview();
  res.json({ forecasts });
});

router.get('/demand/event/:eventId', (req, res) => {
  const summary = predictEventDemandSummary(req.params.eventId);
  if (!summary) return res.status(404).json({ error: 'No showtimes found for event.' });
  res.json(summary);
});

router.get('/demand/showtime/:showtimeId', (req, res) => {
  const forecast = predictShowtimeDemand(req.params.showtimeId);
  if (!forecast) return res.status(404).json({ error: 'Showtime not found.' });
  res.json({ forecast });
});

export default router;
