package ai.bookmyseat.controller;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.AiIntegrationService;
import ai.bookmyseat.service.CheckoutService;
import ai.bookmyseat.service.DiscoveryService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1")
public class MemberController {
    private final AppUserRepository userRepo;
    private final NotificationEventRepository notificationRepo;
    private final ReferralRepository referralRepo;
    private final BookingRepository bookingRepo;
    private final ShowtimeRepository showtimeRepo;
    private final EventRepository eventRepo;
    private final VenueRepository venueRepo;
    private final DiscoveryService discovery;
    private final CheckoutService checkout;
    private final AiIntegrationService aiService;

    public MemberController(
            AppUserRepository userRepo,
            NotificationEventRepository notificationRepo,
            ReferralRepository referralRepo,
            BookingRepository bookingRepo,
            ShowtimeRepository showtimeRepo,
            EventRepository eventRepo,
            VenueRepository venueRepo,
            DiscoveryService discovery,
            CheckoutService checkout,
            AiIntegrationService aiService) {
        this.userRepo = userRepo;
        this.notificationRepo = notificationRepo;
        this.referralRepo = referralRepo;
        this.bookingRepo = bookingRepo;
        this.showtimeRepo = showtimeRepo;
        this.eventRepo = eventRepo;
        this.venueRepo = venueRepo;
        this.discovery = discovery;
        this.checkout = checkout;
        this.aiService = aiService;
    }

    @GetMapping("/me/dashboard")
    public Map<String, Object> dashboard(Authentication auth) {
        String userId = auth.getName();
        AppUser u = userRepo.findById(userId).orElseThrow();
        long points = checkout.computeRewardPoints(userId);
        String tier = checkout.computeTier(points);
        long qualifiedReferrals = referralRepo.countByReferrerUserIdAndQualifiedTrue(userId);
        long totalReferrals = referralRepo.countByReferrerUserId(userId);

        List<NotificationEvent> notifications = notificationRepo.findTop20ByUserIdOrderByCreatedAtDesc(userId);
        List<Map<String, Object>> saved = discovery.getSavedEventCards(userId);

        List<String> bookedEventIds = bookingRepo.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(Booking::getEventId).distinct().toList();
        List<EventEntity> allEvents = eventRepo.findAll();
        List<String> genres = parseGenres(u.getPreferredGenres());
        Map<String, Object> ml = aiService.getContextRecommendations(allEvents, genres, u.getCity(), bookedEventIds, "", 4);

        Map<String, EventEntity> byId = allEvents.stream().collect(Collectors.toMap(EventEntity::getId, e -> e));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rawRecs = (List<Map<String, Object>>) ml.getOrDefault("recommendations", List.of());
        List<Map<String, Object>> recs = rawRecs.stream().map(r -> {
            Map<String, Object> m = new LinkedHashMap<>(r);
            m.put("event", byId.get(String.valueOf(r.get("eventId"))));
            return m;
        }).filter(m -> m.get("event") != null).toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("user", Map.of(
                "id", u.getId(),
                "name", u.getName(),
                "email", u.getEmail(),
                "role", u.getRole(),
                "city", u.getCity(),
                "referralCode", u.getReferralCode() != null ? u.getReferralCode() : "",
                "preferredGenres", u.getPreferredGenres()
        ));
        out.put("rewards", Map.of(
                "points", points,
                "tier", tier,
                "qualifiedReferrals", qualifiedReferrals,
                "totalReferrals", totalReferrals,
                "memberPromoEligible", points >= 100
        ));
        out.put("savedEvents", saved);
        out.put("recommendations", recs);
        out.put("notifications", notifications);
        return out;
    }

    @PutMapping("/me/saved/{id}")
    public Map<String, Object> save(@PathVariable String id, Authentication auth) {
        discovery.saveEvent(auth.getName(), id);
        return Map.of("ok", true, "eventId", id, "saved", true);
    }

    @DeleteMapping("/me/saved/{id}")
    public Map<String, Object> unsave(@PathVariable String id, Authentication auth) {
        discovery.unsaveEvent(auth.getName(), id);
        return Map.of("ok", true, "eventId", id, "saved", false);
    }

    @GetMapping("/organizer/analytics")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public Map<String, Object> organizerAnalytics() {
        long liveRevenue = bookingRepo.sumNetRevenueByProviderMode("LIVE");
        long testRevenue = bookingRepo.sumNetRevenueByProviderMode("TEST");
        long demoRevenue = bookingRepo.sumNetRevenueByProviderMode("DEMO");
        long legacyRevenue = bookingRepo.sumNetRevenueByProviderMode("LEGACY")
                + bookingRepo.sumNetRevenueByProviderMode("SAMPLE");

        Map<String, Showtime> showMap = showtimeRepo.findAll().stream().collect(Collectors.toMap(Showtime::getId, s -> s));
        Map<String, EventEntity> eventMap = eventRepo.findAll().stream().collect(Collectors.toMap(EventEntity::getId, e -> e));
        Map<String, Venue> venueMap = venueRepo.findAll().stream().collect(Collectors.toMap(Venue::getId, v -> v));

        Map<String, Map<String, Object>> byShow = new LinkedHashMap<>();
        for (Object[] row : bookingRepo.aggregateConfirmedByShowtimeAndMode()) {
            String showId = (String) row[0];
            String mode = String.valueOf(row[1]);
            long cnt = ((Number) row[2]).longValue();
            long rev = ((Number) row[3]).longValue();

            Map<String, Object> entry = byShow.computeIfAbsent(showId, id -> {
                Showtime st = showMap.get(id);
                EventEntity ev = st != null ? eventMap.get(st.getEventId()) : null;
                Venue v = st != null ? venueMap.get(st.getVenueId()) : null;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("showtimeId", id);
                m.put("eventTitle", ev != null ? ev.getTitle() : id);
                m.put("venueName", v != null ? v.getName() : "");
                m.put("city", v != null ? v.getCity() : "");
                m.put("startTime", st != null ? st.getStartTime() : null);
                m.put("liveBookings", 0L);
                m.put("liveRevenue", 0L);
                m.put("nonLiveBookings", 0L);
                m.put("nonLiveRevenue", 0L);
                return m;
            });
            if ("LIVE".equalsIgnoreCase(mode)) {
                entry.put("liveBookings", ((Number) entry.get("liveBookings")).longValue() + cnt);
                entry.put("liveRevenue", ((Number) entry.get("liveRevenue")).longValue() + rev);
            } else {
                entry.put("nonLiveBookings", ((Number) entry.get("nonLiveBookings")).longValue() + cnt);
                entry.put("nonLiveRevenue", ((Number) entry.get("nonLiveRevenue")).longValue() + rev);
            }
        }

        return Map.of(
                "liveRevenue", liveRevenue,
                "testRevenue", testRevenue,
                "demoRevenue", demoRevenue,
                "legacyOrSampleRevenue", legacyRevenue,
                "nonLiveTotalRevenue", testRevenue + demoRevenue + legacyRevenue,
                "perShowBreakdown", new ArrayList<>(byShow.values())
        );
    }

    private List<String> parseGenres(String json) {
        if (json == null || json.length() <= 2) return List.of();
        String inner = json.trim().replaceAll("^\\[|\\]$", "");
        if (inner.isBlank()) return List.of();
        return Arrays.stream(inner.split(","))
                .map(s -> s.trim().replaceAll("^\"|\"$", ""))
                .filter(s -> !s.isBlank())
                .toList();
    }
}
