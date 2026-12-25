export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'organizer' | 'admin';
  city: string;
  preferredGenres: string[];
  preferredLanguages: string[];
  preferredFormats: string[];
  budgetTier: 'budget' | 'mid' | 'premium';
  avatarColor: string;
  personaLabel: string | null;
}

export interface DemoAccount {
  id: string;
  name: string;
  email: string;
  role: string;
  city: string;
  avatarColor: string;
  personaLabel: string;
}

export interface ShowtimeSummary {
  id: string;
  startTime: number;
  venueName: string;
  city: string;
  format: string;
  availableSeats: number;
  occupancyPct?: number;
}

export interface EventItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: 'movie' | 'concert' | 'comedy' | 'theatre' | 'sports';
  genres: string[];
  language: string;
  formats: string[];
  durationMins: number;
  certificate: string;
  rating: number;
  voteCount: number;
  popularityScore: number;
  basePrice: number;
  maxPrice: number;
  posterUrl: string;
  accentColor: string;
  description?: string;
  directorOrArtist: string;
  castList?: string[];
  tags: string[];
  releaseDate?: string;
  isFeatured: boolean;
  cities: string[];
  nextShowtime?: ShowtimeSummary | null;
  isSaved?: boolean;
}

export interface RecommendationItem {
  event: EventItem;
  matchScore: number;
  alreadyBooked: boolean;
  isSaved: boolean;
  reasons: string[];
  breakdown: {
    contentAffinity: number;
    collaborativeSignal: number;
    cityMatch: boolean;
    budgetFit: number;
    popularity: number;
  };
}

export interface ShowtimeDetail {
  id: string;
  eventId: string;
  eventSlug?: string;
  eventTitle?: string;
  eventCategory?: string;
  posterUrl?: string;
  accentColor?: string;
  durationMins?: number;
  certificate?: string;
  rating?: number;
  venueId: string;
  venueName: string;
  city: string;
  area: string;
  address: string;
  venueType: string;
  screenName: string;
  format: string;
  language: string;
  startTime: number;
  endTime: number;
  status?: string;
  minPrice?: number;
  maxPrice?: number;
  rows?: number;
  cols?: number;
  aisleAfterCols?: number[];
  stageLabel?: string;
  zones?: Array<{ name: string; price: number; seatType: string; color: string; available: number }>;
  lockTtlSeconds?: number;
  liveViewers?: number;
  stats?: SeatStats;
}

export interface SeatStats {
  total: number;
  available: number;
  locked: number;
  booked: number;
  blocked: number;
  occupancyPct: number;
}

export interface Seat {
  id: string;
  showtimeId: string;
  seatLabel: string;
  rowLabel: string;
  rowIndex: number;
  colIndex: number;
  zone: string;
  price: number;
  seatType: 'standard' | 'prime' | 'recliner' | 'vip';
  isAisle: boolean;
  isAccessible: boolean;
  status: 'available' | 'locked' | 'booked' | 'blocked';
  isLockedByMe: boolean;
  lockExpiresAt: number | null;
  version: number;
}

export interface SeatRecommendation {
  rank: number;
  badge: string;
  seatIds: string[];
  seatLabels: string[];
  rowLabel: string;
  zone: string;
  seatType: string;
  totalPrice: number;
  avgPrice: number;
  score: number;
  sightlineScore: number;
  acousticScore: number;
  valueScore: number;
  crossesAisle: boolean;
  reasons: string[];
  tags: string[];
}

export interface ReviewItem {
  id: string;
  eventId: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  verifiedBooking: boolean;
  helpfulCount: number;
  createdAt: number;
}

export interface ReviewSummary {
  eventId: string;
  totalReviews: number;
  averageRating: number;
  sentimentLabel: string;
  sentimentBreakdown: { positivePct: number; mixedPct: number; negativePct: number };
  summaryParagraph: string;
  pros: Array<{ point: string; source: string; reviewId: string }>;
  cons: Array<{ point: string; source: string; reviewId: string }>;
  aspects: Array<{ name: string; score: number; mentions: number; tone: 'praise' | 'mixed' | 'critique' }>;
  bestFor: string;
  highlights: Array<{ text: string; author: string; rating: number; verified: boolean; reviewId: string }>;
}

export interface DemandForecast {
  showtimeId: string;
  eventId: string;
  eventTitle: string;
  venueName: string;
  city: string;
  startTime: number;
  hoursUntilShow: number;
  stats: SeatStats;
  liveViewers: number;
  sellOutProbability: number;
  demandLevel: 'Calm' | 'Steady' | 'High' | 'Surge' | 'Near Sell-Out';
  estimatedHoursToSellOut: number | null;
  projectedFinalOccupancyPct: number;
  velocityPerHour: number;
  pricingAdvisory: {
    action: string;
    multiplier: number;
    color: string;
    organizerNote: string;
    buyerNudge: string;
  };
  hourlyCurve: Array<{
    label: string;
    hoursBeforeShow: number;
    actualPct: number | null;
    forecastPct: number | null;
    p10Pct: number | null;
    p90Pct: number | null;
  }>;
  drivers: Array<{ label: string; impact: number; detail: string }>;
}

export interface BookingTicket {
  id: string;
  bookingId: string;
  seatId: string;
  seatLabel: string;
  zone: string;
  seatPrice: number;
  ticketCode: string;
  qrToken: string;
  qrDataUrl: string;
  status: 'active' | 'cancelled';
  checkedInAt: number | null;
  cancelledAt: number | null;
  refundAmount: number;
}

export interface RefundRecord {
  id: string;
  ticketIds: string[];
  reason: string;
  policyTier: string;
  refundPercent: number;
  grossAmount: number;
  refundAmount: number;
  cancellationFee: number;
  status: string;
  gatewayRefundRef: string;
  createdAt: number;
}

export interface Booking {
  id: string;
  bookingRef: string;
  userId: string;
  showtimeId: string;
  eventId: string;
  eventTitle: string;
  eventCategory: string;
  posterUrl: string;
  accentColor: string;
  durationMins: number;
  certificate: string;
  startTime: number;
  endTime: number;
  screenName: string;
  format: string;
  language: string;
  venueName: string;
  venueCity: string;
  venueArea: string;
  venueAddress: string;
  status: 'confirmed' | 'partially_cancelled' | 'cancelled';
  subtotal: number;
  discount: number;
  convenienceFee: number;
  gstAmount: number;
  totalAmount: number;
  refundedAmount: number;
  promoCode: string | null;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  payment: {
    id: string;
    method: string;
    maskedInstrument: string;
    gatewayRef: string;
    status: string;
    refundedAmount: number;
  };
  tickets: BookingTicket[];
  refunds: RefundRecord[];
  refundPolicy: {
    tier: string;
    percent: number;
    hoursUntil: number;
    note: string;
  };
  createdAt: number;
}

export interface PromoCode {
  code: string;
  description: string;
  discountType: 'flat' | 'percent';
  discountValue: number;
  maxDiscount: number;
  minAmount: number;
  categoryFilter: string | null;
}

export interface NlSearchResponse {
  query: string;
  parsedIntent: Record<string, unknown>;
  chips: Array<{ type: string; label: string }>;
  matchedCount: number;
  fallbackUsed: boolean;
  summary: string;
  results: Array<{
    event: EventItem;
    relevanceScore: number;
    strictPass: boolean;
    matchReasons: string[];
  }>;
}
