package ai.bookmyseat.controller;

import ai.bookmyseat.entity.EventEntity;
import ai.bookmyseat.entity.PricingRecommendation;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.AiIntegrationService;
import ai.bookmyseat.service.DiscoveryService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class AiController {
    private final AiIntegrationService aiService;
    private final DiscoveryService discovery;
    private final EventRepository eventRepo;
    private final BookingRepository bookingRepo;
    private final FraudAnalysisRepository fraudRepo;
    private final PricingRecommendationRepository pricingRepo;
    private final PriceHistoryRepository priceHistoryRepo;

    public AiController(
            AiIntegrationService aiService,
            DiscoveryService discovery,
            EventRepository eventRepo,
            BookingRepository bookingRepo,
            FraudAnalysisRepository fraudRepo,
            PricingRecommendationRepository pricingRepo,
            PriceHistoryRepository priceHistoryRepo) {
        this.aiService = aiService;
        this.discovery = discovery;
        this.eventRepo = eventRepo;
        this.bookingRepo = bookingRepo;
        this.fraudRepo = fraudRepo;
        this.pricingRepo = pricingRepo;
        this.priceHistoryRepo = priceHistoryRepo;
    }

    @GetMapping("/ai/recommendations")
    public Map<String, Object> recommendations(
            @RequestParam(required = false) String genres,
            @RequestParam(defaultValue = "") String city,
            @RequestParam(defaultValue = "") String context,
            @RequestParam(defaultValue = "6") int limit,
            Authentication auth) {
        List<EventEntity> all = eventRepo.findAll();
        int safeLimit = Math.max(1, Math.min(24, limit));
        List<String> gList = (genres == null || genres.isBlank()) ? List.of() : Arrays.asList(genres.split(","));
        List<String> booked = auth != null
                ? bookingRepo.findByUserIdOrderByCreatedAtDesc(auth.getName()).stream().map(b -> b.getEventId()).distinct().toList()
                : List.of();
        Map<String, Object> ml = aiService.getContextRecommendations(all, gList, city, booked, context, safeLimit);

        Map<String, EventEntity> byId = new HashMap<>();
        all.forEach(e -> byId.put(e.getId(), e));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> recs = (List<Map<String, Object>>) ml.getOrDefault("recommendations", List.of());
        List<Map<String, Object>> hydrated = recs.stream().map(r -> {
            Map<String, Object> m = new LinkedHashMap<>(r);
            m.put("event", byId.get(String.valueOf(r.get("eventId"))));
            return m;
        }).filter(m -> m.get("event") != null).toList();

        List<Map<String, Object>> trending = discovery.getTrending(safeLimit, auth != null ? auth.getName() : null);

        return Map.of(
                "backend", ml.getOrDefault("backend", "unknown"),
                "coldStart", ml.getOrDefault("coldStart", false),
                "recommendations", hydrated,
                "trending", trending
        );
    }

    @GetMapping("/ai/demand-prediction")
    public Map<String, Object> demandPrediction(@RequestParam String showtimeId) {
        PricingRecommendation pr = aiService.generatePricingRecommendation(showtimeId);
        return Map.of("prediction", pr);
    }

    /** Administrator scenario simulator: does not write synthetic records into real customer histories. */
    @PostMapping("/fraud/analyze")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> analyzeFraud(@RequestBody Map<String, Object> body, Authentication auth) {
        String eventId = String.valueOf(body.getOrDefault("eventId", "evt_aurora"));
        int tickets = body.get("ticketsRequested") instanceof Number n ? Math.max(1, Math.min(20, n.intValue())) : 2;
        return aiService.simulateFraudScenario("simulator_" + auth.getName(), eventId, tickets, body);
    }

    @GetMapping("/admin/fraud-alerts")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> fraudAlerts() {
        return Map.of(
                "alerts", fraudRepo.findTop50ByOrderByCreatedAtDesc(),
                "highOrCriticalCount", fraudRepo.countByRiskCategoryIn(List.of("HIGH", "CRITICAL"))
        );
    }

    @GetMapping("/organizer/pricing-recommendations")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public Map<String, Object> pricingRecommendations() {
        return Map.of(
                "recommendations", pricingRepo.findAllByOrderByCreatedAtDesc(),
                "priceHistory", priceHistoryRepo.findAllByOrderByCreatedAtDesc()
        );
    }

    @PostMapping("/organizer/pricing-recommendations/{showtimeId}/generate")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public PricingRecommendation generatePricing(@PathVariable String showtimeId) {
        return aiService.generatePricingRecommendation(showtimeId);
    }

    @PostMapping("/organizer/pricing-recommendations/{id}/review")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public Map<String, Object> reviewPricing(@PathVariable String id, @RequestBody Map<String, Object> body, Authentication auth) {
        boolean approve = Boolean.TRUE.equals(body.get("approve"));
        return aiService.reviewPricingRecommendation(id, approve, auth.getName());
    }
}
