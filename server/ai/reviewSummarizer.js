import { getDb } from '../db.js';

const POSITIVE_WORDS = new Set([
  'amazing', 'awesome', 'best', 'brilliant', 'breathtaking', 'captivating', 'chilling', 'classic',
  'clean', 'crisp', 'dazzling', 'deeply', 'electrifying', 'emotional', 'entertaining', 'euphoria',
  'extraordinary', 'fantastic', 'flawless', 'fun', 'funny', 'genius', 'goosebumps', 'gorgeous',
  'great', 'gripping', 'haunting', 'heartfelt', 'heartwarming', 'hilarious', 'hooked', 'immersive',
  'incredible', 'insane', 'intimate', 'jaw-dropping', 'killer', 'laughed', 'likable', 'loved',
  'lovely', 'magic', 'magical', 'masterpiece', 'moving', 'non-stop', 'opulent', 'original',
  'passionate', 'perfect', 'perfection', 'phenomenal', 'poetic', 'powerful', 'punchy', 'raw',
  'razor-sharp', 'refreshing', 'refreshingly', 'remarkable', 'seamless', 'sharp', 'shine',
  'slick', 'smooth', 'soothing', 'soulful', 'spectacular', 'stellar', 'stunned', 'stunning',
  'stylish', 'super', 'superb', 'taut', 'terrifying', 'touching', 'transcendent', 'triumph',
  'unbeatable', 'unforgettable', 'unreal', 'vibrant', 'wild', 'witty', 'wonderful', 'worth',
]);

const NEGATIVE_WORDS = new Set([
  'bad', 'bleak', 'boring', 'cheap', 'congested', 'convoluted', 'disappointing', 'drag', 'drags',
  'dragged', 'dull', 'far-fetched', 'formula', 'long', 'loud', 'messy', 'muddled', 'overly',
  'predictable', 'pricey', 'slow', 'snug', 'tight', 'warm', 'weak', 'worst', 'confusing',
  'forgettable', 'crowded', 'flat', 'hollow',
]);

const NEGATIONS = new Set(['not', 'no', 'never', 'nothing', 'zero', 'without']);
const INTENSIFIERS = new Set(['very', 'super', 'extremely', 'truly', 'absolutely', 'pure', 'incredibly', 'completely']);
const HEDGES = new Set(['slightly', 'bit', 'little', 'somewhat', 'mildly', 'minor']);

const MOVIE_ASPECTS = [
  { name: 'Visuals & Cinematography', keywords: ['visual', 'visuals', 'cinematography', 'frame', 'lighting', 'animation', 'vfx', 'art', 'color', 'colors', 'shot', 'set'] },
  { name: 'Sound & Music', keywords: ['sound', 'audio', 'score', 'music', 'soundtrack', 'atmos', 'synth', 'sitar', 'mixing', 'songs'] },
  { name: 'Story & Screenplay', keywords: ['story', 'plot', 'script', 'screenplay', 'writing', 'twist', 'dialogue', 'ending', 'finale', 'concept'] },
  { name: 'Performances & Acting', keywords: ['acting', 'performance', 'performances', 'cast', 'chemistry', 'actors', 'character', 'characters'] },
  { name: 'Direction & Pacing', keywords: ['direction', 'pacing', 'paced', 'slow', 'long', 'filler', 'act', 'tempo', 'fast', 'burn', 'tension', 'suspense'] },
];

const LIVE_ASPECTS = [
  { name: 'Sound & Acoustics', keywords: ['sound', 'audio', 'bass', 'acoustics', 'mixing', 'clarity', 'vocals', 'guitar', 'music', 'orchestra'] },
  { name: 'Stage Production', keywords: ['stage', 'laser', 'led', 'lighting', 'production', 'visual', 'pyrotechnics', 'costumes', 'sets', 'backdrop'] },
  { name: 'Energy & Setlist', keywords: ['energy', 'setlist', 'crowd', 'atmosphere', 'vibe', 'hype', 'jokes', 'laughs', 'comedy', 'encore', 'adrenaline'] },
  { name: 'Venue & Comfort', keywords: ['venue', 'seat', 'seating', 'chairs', 'sightlines', 'parking', 'entry', 'queues', 'line', 'bar', 'warm', 'drinks', 'exit'] },
  { name: 'Value & Experience', keywords: ['value', 'worth', 'price', 'evening', 'night', 'date', 'family', 'memories', 'rupee'] },
];

function scoreSentence(sentence) {
  const words = sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let score = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = i > 0 ? words[i - 1] : '';
    const prev2 = i > 1 ? words[i - 2] : '';
    const isNegated = NEGATIONS.has(prev) || NEGATIONS.has(prev2);
    const mult = INTENSIFIERS.has(prev) ? 1.45 : HEDGES.has(prev) ? 0.55 : 1.0;

    if (POSITIVE_WORDS.has(w)) {
      score += (isNegated ? -0.9 : 1.2) * mult;
    } else if (NEGATIVE_WORDS.has(w)) {
      score += (isNegated ? 0.75 : -1.05) * mult;
    }
  }
  return score;
}

export function summarizeEventReviews(eventId) {
  const db = getDb();
  const event = db.prepare('SELECT id, title, category, rating, tags FROM events WHERE id = ?').get(eventId);
  if (!event) return null;

  const reviews = db
    .prepare('SELECT * FROM reviews WHERE event_id = ? ORDER BY created_at DESC')
    .all(eventId);

  if (reviews.length === 0) {
    return {
      eventId,
      totalReviews: 0,
      averageRating: event.rating || 0,
      sentimentLabel: 'Awaiting Reviews',
      sentimentBreakdown: { positivePct: 0, mixedPct: 0, negativePct: 0 },
      summaryParagraph: 'Be the first verified attendee to share your thoughts and unlock AI consensus insights.',
      pros: [],
      cons: [],
      aspects: [],
      bestFor: 'Early adopters',
      highlights: [],
    };
  }

  const isMovie = event.category === 'movie';
  const aspectDefs = isMovie ? MOVIE_ASPECTS : LIVE_ASPECTS;

  let posCount = 0;
  let mixedCount = 0;
  let negCount = 0;
  let ratingSum = 0;

  const aspectBuckets = aspectDefs.map((a) => ({
    name: a.name,
    keywords: a.keywords,
    pos: 0,
    neg: 0,
    mentions: 0,
    sumScore: 0,
  }));

  const proCandidates = [];
  const conCandidates = [];
  const quoteCandidates = [];

  for (const r of reviews) {
    ratingSum += r.rating;
    const text = `${r.title ? r.title + '. ' : ''}${r.body}`;
    const sentences = text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);

    const docScore = sentences.reduce((s, sent) => s + scoreSentence(sent), 0);
    if (r.rating >= 4 && docScore >= -0.3) posCount++;
    else if (r.rating <= 2 || docScore < -1.1) negCount++;
    else mixedCount++;

    for (const sent of sentences) {
      const lower = sent.toLowerCase();
      // Split contrastive sentences ("..., though ...", "..., but ...") so pros & cons stay crisp!
      const parts = sent.split(/\s+(?:but|though|however|yet)\s+/i);
      parts.forEach((clause, idx) => {
        const cleanClause = clause.trim().replace(/^[,.;:\s]+|[,.;:\s]+$/g, '');
        if (cleanClause.length < 14 || cleanClause.length > 140) return;
        const cs = scoreSentence(cleanClause);
        if (cs >= 1.15) {
          proCandidates.push({ text: cleanClause, score: cs, author: r.author_name, reviewId: r.id });
        } else if (cs <= -0.45 || (idx > 0 && cs < 0)) {
          conCandidates.push({ text: cleanClause, score: Math.abs(cs) + (idx > 0 ? 0.35 : 0), author: r.author_name, reviewId: r.id });
        }
      });

      const fullSentScore = scoreSentence(sent);
      if (sent.length >= 40 && sent.length <= 155) {
        quoteCandidates.push({
          text: sent,
          author: r.author_name,
          rating: r.rating,
          verified: Boolean(r.verified_booking),
          reviewId: r.id,
          strength: Math.abs(fullSentScore) + (r.verified_booking ? 0.4 : 0),
        });
      }

      // Attribute to aspects
      for (const bucket of aspectBuckets) {
        if (bucket.keywords.some((kw) => lower.includes(kw))) {
          bucket.mentions++;
          bucket.sumScore += fullSentScore;
          if (fullSentScore >= 0.4) bucket.pos++;
          else if (fullSentScore < -0.1) bucket.neg++;
        }
      }
    }
  }

  const total = reviews.length;
  const averageRating = Number((ratingSum / total).toFixed(1));
  const positivePct = Math.round((posCount / total) * 100);
  const negativePct = Math.round((negCount / total) * 100);
  const mixedPct = Math.max(0, 100 - positivePct - negativePct);

  const sentimentLabel =
    positivePct >= 80
      ? 'Overwhelmingly Positive'
      : positivePct >= 60
        ? 'Mostly Positive'
        : positivePct >= 40
          ? 'Mixed Reception'
          : 'Divisive';

  const aspects = aspectBuckets
    .filter((b) => b.mentions > 0)
    .map((b) => {
      const avg = b.sumScore / b.mentions;
      const pct = Math.max(32, Math.min(98, Math.round(62 + avg * 14)));
      return {
        name: b.name,
        score: pct,
        mentions: b.mentions,
        tone: pct >= 78 ? 'praise' : pct >= 58 ? 'mixed' : 'critique',
      };
    })
    .sort((a, b) => b.score - a.score);

  const dedupe = (list, max) => {
    const out = [];
    const seen = new Set();
    for (const item of list.sort((a, b) => b.score - a.score)) {
      const key = item.text.toLowerCase().slice(0, 26);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= max) break;
    }
    return out;
  };

  const pros = dedupe(proCandidates, 3).map((p) => ({
    point: p.text.charAt(0).toUpperCase() + p.text.slice(1).replace(/\.$/, ''),
    source: p.author,
    reviewId: p.reviewId,
  }));

  const cons = dedupe(conCandidates, 2).map((c) => ({
    point: c.text.charAt(0).toUpperCase() + c.text.slice(1).replace(/\.$/, ''),
    source: c.author,
    reviewId: c.reviewId,
  }));

  const topAspect = aspects[0]?.name || 'overall craft';
  const secondAspect = aspects[1]?.name;
  const cautionAspect = aspects.find((a) => a.score < 70)?.name;

  let summaryParagraph = `Across ${total} audience review${total > 1 ? 's' : ''} (${averageRating}★ avg), sentiment is ${sentimentLabel.toLowerCase()} with ${positivePct}% favorable feedback. `;
  summaryParagraph += secondAspect
    ? `Viewers consistently praise the ${topAspect.toLowerCase()} and ${secondAspect.toLowerCase()}`
    : `Viewers consistently highlight the ${topAspect.toLowerCase()}`;
  summaryParagraph += cons.length > 0
    ? `, while noting minor caveats around ${cautionAspect ? cautionAspect.toLowerCase() : 'pacing or logistics'}.`
    : ' with remarkably few complaints across verified ticket holders.';

  const bestFor = isMovie
    ? event.rating >= 4.7
      ? 'Big-screen IMAX / Dolby Atmos theatrical viewing'
      : 'Genre fans seeking a stylish weekend watch'
    : 'Live-experience fans & group nights out';

  const highlights = quoteCandidates
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 2)
    .map(({ strength: _s, ...q }) => q);

  return {
    eventId,
    eventTitle: event.title,
    totalReviews: total,
    averageRating,
    sentimentLabel,
    sentimentBreakdown: { positivePct, mixedPct, negativePct },
    summaryParagraph,
    pros,
    cons,
    aspects,
    bestFor,
    highlights,
  };
}
