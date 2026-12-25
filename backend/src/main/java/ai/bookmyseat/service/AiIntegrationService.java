package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import io.github.resilience4j.bulkhead.annotation.Bulkhead;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.json.JSONArray;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class AiIntegrationService {
    private final RestClient client;
    private final FraudAnalysisRepository fraudRepo;
    private final RiskAssessmentRepository riskRepo;
    private final PricingRecommendationRepository pricingRepo;
    private final PriceHistoryRepository priceHistoryRepo;
    private final ShowtimeRepository showtimeRepo;
    private final EventRepository eventRepo;
    private final SeatRepository seatRepo;
    private final RealtimeBroadcaster ws;
    private final MetricsService metrics;
    private final String aiBaseUrl;

    public AiIntegrationService(
            @Value("${app.ai.service-url:http://localhost:8000}") String aiBaseUrl,
            FraudAnalysisRepository fraudRepo,
            RiskAssessmentRepository riskRepo,
            PricingRecommendationRepository pricingRepo,
            PriceHistoryRepository priceHistoryRepo,
            ShowtimeRepository showtimeRepo,
            EventRepository eventRepo,
            SeatRepository seatRepo,
            RealtimeBroadcaster ws,
            MetricsService metrics) {
        this.aiBaseUrl = aiBaseUrl;
        this.client = RestClient.builder().baseUrl(aiBaseUrl).build();
        this.fraudRepo = fraudRepo;
        this.riskRepo = riskRepo;
        this.pricingRepo = pricingRepo;
        this.priceHistoryRepo = priceHistoryRepo;
        this.showtimeRepo = showtimeRepo;
        this.eventRepo = eventRepo;
        this.seatRepo = seatRepo;
        this.ws = ws;
        this.metrics = metrics;
    }

    public Map<String, Object> checkAiHealth() {
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> res = client.get().uri("/health").retrieve().body(Map.class);
            return Map.of("status", "UP", "mode", "python-ml-live", "url", aiBaseUrl, "details", res != null ? res : Map.of());
        } catch (Exception e) {
            return Map.of("status", "DEGRADED", "mode", "resilience4j-fallback", "url", aiBaseUrl, "error", e.getMessage());
        }
    }

    @CircuitBreaker(name = "aiService", fallbackMethod = "fraudFallback")
    @Retry(name = "aiService")
    @Bulkhead(name = "aiService")
    @SuppressWarnings("unchecked")
    public Map<String, Object> analyzeFraud(String userId, String eventId, int ticketsRequested, Map<String, Object> telemetry) {
        return callFraudService(userId, eventId, ticketsRequested, telemetry, true);
    }

    /** Admin scenario simulator: never writes synthetic inputs into real customer histories. */
    @CircuitBreaker(name = "aiService", fallbackMethod = "fraudSimFallback")
    @Retry(name = "aiService")
    @Bulkhead(name = "aiService")
    public Map<String, Object> simulateFraudScenario(String userId, String eventId, int ticketsRequested, Map<String, Object> telemetry) {
        Map<String, Object> res = new LinkedHashMap<>(callFraudService(userId, eventId, ticketsRequested, telemetry, false));
        res.put("simulated", true);
        res.put("persistedToCustomerHistory", false);
        return res;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> callFraudService(String userId, String eventId, int ticketsRequested, Map<String, Object> telemetry, boolean persist) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("userId", userId);
        body.put("eventId", eventId);
        body.put("bookingsLast10m", telemetry.getOrDefault("bookingsLast10m", 0));
        body.put("paymentFailuresLast1h", telemetry.getOrDefault("paymentFailuresLast1h", 0));
        body.put("distinctIps24h", telemetry.getOrDefault("distinctIps24h", 1));
        body.put("requestsPerMin", telemetry.getOrDefault("requestsPerMin", 6));
        body.put("accountAgeDays", telemetry.getOrDefault("accountAgeDays", 45));
        body.put("avgCheckoutMs", telemetry.getOrDefault("avgCheckoutMs", 24000));
        body.put("ticketsRequested", ticketsRequested);
        body.put("cardAttemptsLast1h", telemetry.getOrDefault("cardAttemptsLast1h", 1));
        body.put("isVpnOrProxy", telemetry.getOrDefault("isVpnOrProxy", false));

        Map<String, Object> ml = client.post()
                .uri("/ml/fraud/analyze")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(Map.class);

        return persist ? persistFraudResult(userId, eventId, ml) : new LinkedHashMap<>(ml != null ? ml : Map.of());
    }

    public Map<String, Object> fraudSimFallback(String userId, String eventId, int ticketsRequested, Map<String, Object> telemetry, Throwable t) {
        Map<String, Object> fb = new LinkedHashMap<>(buildFraudFallbackMap(ticketsRequested, telemetry));
        fb.put("simulated", true);
        fb.put("persistedToCustomerHistory", false);
        return fb;
    }

    public Map<String, Object> fraudFallback(String userId, String eventId, int ticketsRequested, Map<String, Object> telemetry, Throwable t) {
        return persistFraudResult(userId, eventId, buildFraudFallbackMap(ticketsRequested, telemetry));
    }

    private Map<String, Object> buildFraudFallbackMap(int ticketsRequested, Map<String, Object> telemetry) {
        int bookings = ((Number) telemetry.getOrDefault("bookingsLast10m", 0)).intValue();
        int fails = ((Number) telemetry.getOrDefault("paymentFailuresLast1h", 0)).intValue();
        double rpm = ((Number) telemetry.getOrDefault("requestsPerMin", 5)).doubleValue();
        boolean vpn = Boolean.TRUE.equals(telemetry.get("isVpnOrProxy"));
        int score = Math.min(95, Math.max(6, bookings * 12 + fails * 16 + (rpm > 30 ? 28 : 0) + (ticketsRequested > 5 ? 14 : 0) + (vpn ? 10 : 0)));
        String cat = score >= 80 ? "CRITICAL" : score >= 60 ? "HIGH" : score >= 35 ? "MEDIUM" : "LOW";
        String action = score >= 80 ? "MANUAL_REVIEW" : score >= 60 ? "TEMPORARILY_RESTRICT" : score >= 35 ? "REQUEST_VERIFICATION" : "ALLOW";

        Map<String, Object> fallback = new LinkedHashMap<>();
        fallback.put("riskScore", score);
        fallback.put("riskCategory", cat);
        fallback.put("recommendedAction", action);
        fallback.put("supervisedProbability", score / 100.0);
        fallback.put("anomalyScore", score / 120.0);
        fallback.put("indicators", List.of(Map.of("code", "FALLBACK_HEURISTIC", "weight", score, "detail", "Python ML service unreachable — Resilience4j safe heuristic active")));
        fallback.put("explanation", "Graceful degradation active; scored locally without auto-banning user.");
        fallback.put("modelVersion", "java-resilience-fallback-v1");
        return fallback;
    }

    private Map<String, Object> persistFraudResult(String userId, String eventId, Map<String, Object> ml) {
        int score = ((Number) ml.getOrDefault("riskScore", 10)).intValue();
        String category = String.valueOf(ml.getOrDefault("riskCategory", "LOW"));
        String action = String.valueOf(ml.getOrDefault("recommendedAction", "ALLOW"));

        FraudAnalysis fa = new FraudAnalysis();
        fa.setId("frd_" + UUID.randomUUID().toString().substring(0, 10));
        fa.setUserId(userId);
        fa.setEventId(eventId);
        fa.setRiskScore(score);
        fa.setRiskCategory(category);
        fa.setRecommendedAction(action);
        fa.setSupervisedProbability(((Number) ml.getOrDefault("supervisedProbability", 0.0)).doubleValue());
        fa.setAnomalyScore(((Number) ml.getOrDefault("anomalyScore", 0.0)).doubleValue());
        fa.setIndicatorsJson(toValidJsonArray(ml.getOrDefault("indicators", List.of())));
        fa.setExplanation(String.valueOf(ml.getOrDefault("explanation", "")));
        fa.setModelVersion(String.valueOf(ml.getOrDefault("modelVersion", "unknown")));
        fa.setResolutionStatus(score >= 60 ? "OPEN" : "AUTO_CLEARED");
        fa.setCreatedAt(Instant.now());
        fraudRepo.save(fa);

        if (userId != null) {
            RiskAssessment ra = new RiskAssessment();
            ra.setId("rsk_" + UUID.randomUUID().toString().substring(0, 10));
            ra.setUserId(userId);
            ra.setFraudAnalysisId(fa.getId());
            ra.setRiskScore(score);
            ra.setRiskCategory(category);
            ra.setActionTaken(action);
            if ("TEMPORARILY_RESTRICT".equals(action)) {
                ra.setRestrictedUntil(Instant.now().plus(Duration.ofMinutes(15)));
            }
            ra.setCreatedAt(Instant.now());
            riskRepo.save(ra);
        }

        if ("HIGH".equals(category) || "CRITICAL".equals(category)) {
            metrics.increment("bms_fraud_alerts_total");
            ws.broadcast("fraud_alert", Map.of("analysisId", fa.getId(), "riskScore", score, "riskCategory", category));
        }

        Map<String, Object> out = new LinkedHashMap<>(ml);
        out.put("id", fa.getId());
        return out;
    }

    /** Generates an approval-gated AI dynamic pricing recommendation (NEVER silently changes active price!). */
    @CircuitBreaker(name = "aiService", fallbackMethod = "pricingFallback")
    @Retry(name = "aiService")
    @SuppressWarnings("unchecked")
    public PricingRecommendation generatePricingRecommendation(String showtimeId) {
        Showtime st = showtimeRepo.findById(showtimeId).orElseThrow();
        EventEntity ev = eventRepo.findById(st.getEventId()).orElseThrow();
        long booked = seatRepo.countByShowtimeIdAndStatus(showtimeId, "BOOKED");
        long total = Math.max(1, seatRepo.countByShowtimeId(showtimeId));
        long remaining = Math.max(0, total - booked);
        double hoursToShow = Math.max(0.5, Duration.between(Instant.now(), st.getStartTime()).toMinutes() / 60.0);
        double velocity = Math.max(0.5, booked / Math.max(1.0, (120.0 - Math.min(110.0, hoursToShow)) / 4.0));

        Map<String, Object> req = Map.of(
                "eventId", ev.getId(),
                "category", ev.getCategory(),
                "basePrice", st.getBasePrice(),
                "popularityScore", ev.getPopularityScore(),
                "totalSeats", total,
                "remainingSeats", remaining,
                "bookingVelocityPerHour", velocity,
                "hoursToShow", hoursToShow
        );
        Map<String, Object> ml = client.post()
                .uri("/ml/pricing/recommend")
                .contentType(MediaType.APPLICATION_JSON)
                .body(req)
                .retrieve()
                .body(Map.class);
        return savePricingRec(ev, st, ml);
    }

    public PricingRecommendation pricingFallback(String showtimeId, Throwable t) {
        Showtime st = showtimeRepo.findById(showtimeId).orElseThrow();
        EventEntity ev = eventRepo.findById(st.getEventId()).orElseThrow();
        long booked = seatRepo.countByShowtimeIdAndStatus(showtimeId, "BOOKED");
        long total = Math.max(1, seatRepo.countByShowtimeId(showtimeId));
        double occ = (double) booked / total;
        double mult = occ >= 0.75 ? 1.15 : occ >= 0.50 ? 1.08 : 0.95;
        int recPrice = (int) (Math.round((st.getBasePrice() * mult) / 10.0) * 10);
        Map<String, Object> fb = new LinkedHashMap<>();
        fb.put("currentPrice", st.getBasePrice());
        fb.put("recommendedPrice", recPrice);
        fb.put("priceChangePct", Math.round(((recPrice - st.getBasePrice()) / (double) st.getBasePrice()) * 1000.0) / 10.0);
        fb.put("predictedDemandScore", (int) Math.round(Math.min(99, occ * 85 + 15)));
        fb.put("demandClassification", occ >= 0.75 ? "SURGE" : occ >= 0.5 ? "HIGH" : "MODERATE");
        fb.put("estimatedRevenueBase", (int) (total * st.getBasePrice() * Math.max(occ, 0.45)));
        fb.put("estimatedRevenueRecommended", (int) (total * recPrice * Math.max(occ, 0.45)));
        fb.put("priceTrend", "[{\"label\":\"Now\",\"projectedPrice\":" + st.getBasePrice() + "},{\"label\":\"Show\",\"projectedPrice\":" + recPrice + "}]");
        fb.put("rationale", "Computed via Resilience4j fallback elasticity rule (Python ML offline). Requires organizer approval.");
        fb.put("modelVersion", "java-pricing-fallback-v1");
        return savePricingRec(ev, st, fb);
    }

    private PricingRecommendation savePricingRec(EventEntity ev, Showtime st, Map<String, Object> ml) {
        PricingRecommendation pr = new PricingRecommendation();
        pr.setId("prc_" + UUID.randomUUID().toString().substring(0, 10));
        pr.setEventId(ev.getId());
        pr.setShowtimeId(st.getId());
        pr.setCurrentPrice(((Number) ml.get("currentPrice")).intValue());
        pr.setRecommendedPrice(((Number) ml.get("recommendedPrice")).intValue());
        pr.setPriceChangePct(((Number) ml.get("priceChangePct")).doubleValue());
        pr.setPredictedDemandScore(((Number) ml.get("predictedDemandScore")).intValue());
        pr.setDemandClassification(String.valueOf(ml.get("demandClassification")));
        pr.setEstimatedRevenueBase(((Number) ml.get("estimatedRevenueBase")).intValue());
        pr.setEstimatedRevenueRecommended(((Number) ml.get("estimatedRevenueRecommended")).intValue());
        pr.setTrendJson(toValidJsonArray(ml.getOrDefault("priceTrend", List.of())));
        pr.setRationale(String.valueOf(ml.get("rationale")));
        pr.setModelVersion(String.valueOf(ml.getOrDefault("modelVersion", "unknown")));
        pr.setStatus("PENDING_APPROVAL");
        pr.setCreatedAt(Instant.now());
        return pricingRepo.save(pr);
    }

    @Transactional
    public Map<String, Object> reviewPricingRecommendation(String recId, boolean approve, String reviewer) {
        PricingRecommendation pr = pricingRepo.findById(recId).orElseThrow();
        if (!"PENDING_APPROVAL".equals(pr.getStatus())) {
            throw new IllegalStateException("Recommendation already reviewed: " + pr.getStatus());
        }
        pr.setStatus(approve ? "APPROVED" : "REJECTED");
        pr.setReviewedBy(reviewer == null ? "organizer@bookmyseat.ai" : reviewer);
        pr.setReviewedAt(Instant.now());
        pricingRepo.save(pr);

        if (approve) {
            Showtime st = showtimeRepo.findById(pr.getShowtimeId()).orElseThrow();
            int prev = st.getBasePrice();
            // Reject stale recommendation if active showtime base price changed since generation
            if (prev != pr.getCurrentPrice()) {
                pr.setStatus("REJECTED");
                pricingRepo.save(pr);
                throw new IllegalStateException("Stale pricing recommendation rejected: active price changed from ₹"
                        + pr.getCurrentPrice() + " to ₹" + prev + ".");
            }
            st.setBasePrice(pr.getRecommendedPrice());
            showtimeRepo.save(st);

            // Update available seats only (never retroactively alter locked/booked seats!)
            double ratio = pr.getRecommendedPrice() / Math.max(1.0, prev);
            List<Seat> available = seatRepo.findByShowtimeIdAndStatus(st.getId(), "AVAILABLE");
            for (Seat s : available) {
                s.setPrice((int) (Math.round((s.getPrice() * ratio) / 10.0) * 10));
                seatRepo.save(s);
            }

            PriceHistory ph = new PriceHistory();
            ph.setId("ph_" + UUID.randomUUID().toString().substring(0, 10));
            ph.setShowtimeId(st.getId());
            ph.setEventId(st.getEventId());
            ph.setPreviousPrice(prev);
            ph.setNewPrice(pr.getRecommendedPrice());
            ph.setReason("Organizer approved AI recommendation (" + pr.getModelVersion() + ")");
            ph.setApprovedBy(pr.getReviewedBy());
            ph.setPricingRecommendationId(pr.getId());
            ph.setCreatedAt(Instant.now());
            priceHistoryRepo.save(ph);

            ws.broadcast("pricing_updated", Map.of("showtimeId", st.getId(), "newBasePrice", st.getBasePrice()));
        }
        return Map.of("recommendation", pr, "approved", approve);
    }

    @CircuitBreaker(name = "aiService", fallbackMethod = "recommendationsFallback")
    @SuppressWarnings("unchecked")
    public Map<String, Object> getContextRecommendations(List<EventEntity> allEvents, List<String> genres, String city, List<String> bookedIds, String contextText, int limit) {
        List<Map<String, Object>> eventPayload = allEvents.stream().map(e -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", e.getId());
            m.put("title", e.getTitle());
            m.put("category", e.getCategory());
            m.put("genres", parseSimpleList(e.getGenres()));
            m.put("cities", parseSimpleList(e.getCities()));
            m.put("tags", parseSimpleList(e.getTags()));
            m.put("rating", e.getRating());
            m.put("popularityScore", e.getPopularityScore());
            m.put("description", e.getDescription());
            return m;
        }).toList();

        Map<String, Object> req = Map.of(
                "events", eventPayload,
                "preferredGenres", genres != null ? genres : List.of(),
                "preferredCity", city != null ? city : "",
                "bookedEventIds", bookedIds != null ? bookedIds : List.of(),
                "contextText", contextText != null ? contextText : "",
                "limit", limit
        );

        return client.post()
                .uri("/ml/recommendations/rank")
                .contentType(MediaType.APPLICATION_JSON)
                .body(req)
                .retrieve()
                .body(Map.class);
    }

    public Map<String, Object> recommendationsFallback(List<EventEntity> allEvents, List<String> genres, String city, List<String> bookedIds, String contextText, int limit, Throwable t) {
        List<Map<String, Object>> recs = allEvents.stream()
                .sorted((a, b) -> Double.compare(b.getPopularityScore(), a.getPopularityScore()))
                .limit(limit)
                .map(e -> Map.<String, Object>of(
                        "eventId", e.getId(),
                        "title", e.getTitle(),
                        "matchScore", (int) Math.min(95, Math.round(58 + e.getPopularityScore() * 0.36)),
                        "coldStart", true,
                        "reasons", List.of("Trending fallback pick (ML offline)")
                ))
                .toList();
        return Map.of("backend", "resilience4j-fallback", "coldStart", true, "recommendations", recs);
    }

    private String toValidJsonArray(Object val) {
        if (val == null) return "[]";
        if (val instanceof String s) {
            String t = s.trim();
            if (t.startsWith("[")) {
                try { return new JSONArray(t).toString(); } catch (Exception ignored) {}
            }
            return "[]";
        }
        if (val instanceof Collection<?> col) {
            return new JSONArray(col).toString();
        }
        return new JSONArray(List.of(val)).toString();
    }

    private List<String> parseSimpleList(String jsonArray) {
        if (jsonArray == null || jsonArray.length() <= 2) return List.of();
        String inner = jsonArray.trim().replaceAll("^\\[|\\]$", "");
        if (inner.isBlank()) return List.of();
        return Arrays.stream(inner.split(","))
                .map(s -> s.trim().replaceAll("^\"|\"$", ""))
                .filter(s -> !s.isBlank())
                .toList();
    }
}
