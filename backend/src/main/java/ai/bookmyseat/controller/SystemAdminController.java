package ai.bookmyseat.controller;

import ai.bookmyseat.entity.Seat;
import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.infra.EventBusPublisher;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.AiIntegrationService;
import ai.bookmyseat.service.PaymentGatewayService;
import ai.bookmyseat.service.SagaOutboxService;
import ai.bookmyseat.service.SeatLockBookingService;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.concurrent.*;

@RestController
@RequestMapping("/api/v1")
public class SystemAdminController {
    private final DistributedStore store;
    private final EventBusPublisher bus;
    private final MetricsService metrics;
    private final AiIntegrationService aiService;
    private final PaymentGatewayService paymentGateway;
    private final CircuitBreakerRegistry breakers;
    private final RealtimeBroadcaster ws;
    private final BookingRepository bookingRepo;
    private final PaymentRepository paymentRepo;
    private final SeatRepository seatRepo;
    private final AppUserRepository userRepo;
    private final FraudAnalysisRepository fraudRepo;
    private final PricingRecommendationRepository pricingRepo;
    private final OutboxEventRepository outboxRepo;
    private final BookingAuditLogRepository auditRepo;
    private final TicketTransferRepository transferRepo;
    private final SagaOutboxService saga;
    private final SeatLockBookingService bookingService;
    private final boolean prodActive;

    public SystemAdminController(
            DistributedStore store, EventBusPublisher bus, MetricsService metrics,
            AiIntegrationService aiService, PaymentGatewayService paymentGateway,
            CircuitBreakerRegistry breakers, RealtimeBroadcaster ws,
            BookingRepository bookingRepo, PaymentRepository paymentRepo, SeatRepository seatRepo,
            AppUserRepository userRepo, FraudAnalysisRepository fraudRepo,
            PricingRecommendationRepository pricingRepo, OutboxEventRepository outboxRepo,
            BookingAuditLogRepository auditRepo, TicketTransferRepository transferRepo,
            SagaOutboxService saga, SeatLockBookingService bookingService,
            Environment env) {
        this.store = store;
        this.bus = bus;
        this.metrics = metrics;
        this.aiService = aiService;
        this.paymentGateway = paymentGateway;
        this.breakers = breakers;
        this.ws = ws;
        this.bookingRepo = bookingRepo;
        this.paymentRepo = paymentRepo;
        this.seatRepo = seatRepo;
        this.userRepo = userRepo;
        this.fraudRepo = fraudRepo;
        this.pricingRepo = pricingRepo;
        this.outboxRepo = outboxRepo;
        this.auditRepo = auditRepo;
        this.transferRepo = transferRepo;
        this.saga = saga;
        this.bookingService = bookingService;
        this.prodActive = env.acceptsProfiles(Profiles.of("prod", "cloud"));
    }

    @GetMapping("/system/health")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> systemHealth() {
        Map<String, String> breakerStates = new LinkedHashMap<>();
        breakers.getAllCircuitBreakers().forEach(cb -> breakerStates.put(cb.getName(), cb.getState().name()));
        return Map.of(
                "status", "UP",
                "service", "BookMySeat AI Spring Boot Backend",
                "modes", Map.of(
                        "database", metrics.getActiveDb(),
                        "distributedStore", store.mode(),
                        "eventBus", bus.mode(),
                        "paymentGateway", paymentGateway.mode()
                ),
                "aiService", aiService.checkAiHealth(),
                "circuitBreakers", breakerStates,
                "wsConnections", ws.activeConnections(),
                "outboxPending", outboxRepo.countByStatus("PENDING"),
                "outboxDeadLetter", outboxRepo.countByStatus("DEAD_LETTER"),
                "timestamp", System.currentTimeMillis()
        );
    }

    @GetMapping("/admin/dashboard")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> dashboard() {
        long confirmedBookings = bookingRepo.countByStatus("CONFIRMED");
        long failedBookings = bookingRepo.countByStatus("FAILED_COMPENSATED");
        long liveRevenue = bookingRepo.sumNetRevenueByProviderMode("LIVE");
        long testRevenue = bookingRepo.sumNetRevenueByProviderMode("TEST");
        long demoRevenue = bookingRepo.sumNetRevenueByProviderMode("DEMO");
        long legacyRevenue = bookingRepo.sumNetRevenueByProviderMode("LEGACY")
                + bookingRepo.sumNetRevenueByProviderMode("SAMPLE");

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("totalBookings", bookingRepo.count());
        kpis.put("confirmedBookings", confirmedBookings);
        kpis.put("failedBookings", failedBookings);
        kpis.put("liveRevenue", liveRevenue);
        kpis.put("testRevenue", testRevenue);
        kpis.put("demoRevenue", demoRevenue);
        kpis.put("legacyRevenue", legacyRevenue);
        kpis.put("sampleOrNonLiveRevenue", testRevenue + demoRevenue + legacyRevenue);
        kpis.put("activeUsers", userRepo.count());
        kpis.put("fraudAlerts", fraudRepo.countByRiskCategoryIn(List.of("HIGH", "CRITICAL")));
        kpis.put("pendingPricing", pricingRepo.findByStatusOrderByCreatedAtDesc("PENDING_APPROVAL").size());
        kpis.put("failedPayments", paymentRepo.countByStatus("FAILED"));
        kpis.put("ticketTransfers", transferRepo.count());
        kpis.put("lockedSeats", seatRepo.countByStatus("LOCKED"));
        kpis.put("bookedSeats", seatRepo.countByStatus("BOOKED"));
        kpis.put("wsConnections", ws.activeConnections());
        kpis.put("outboxPublished", outboxRepo.countByStatus("PUBLISHED"));
        kpis.put("outboxDeadLetter", outboxRepo.countByStatus("DEAD_LETTER"));

        return Map.of(
                "kpis", kpis,
                "recentBookings", bookingRepo.findTop20ByOrderByCreatedAtDesc(),
                "recentAuditLogs", auditRepo.findTop30ByOrderByCreatedAtDesc(),
                "recentOutbox", outboxRepo.findTop40ByOrderByCreatedAtDesc(),
                "recentTransfers", transferRepo.findTop20ByOrderByCreatedAtDesc(),
                "systemModes", Map.of(
                        "database", metrics.getActiveDb(),
                        "distributedStore", store.mode(),
                        "eventBus", bus.mode(),
                        "paymentGateway", paymentGateway.mode()
                )
        );
    }

    @PostMapping("/admin/outbox/{id}/replay")
    @PreAuthorize("hasRole('ADMIN')")
    public Object replayDlq(@PathVariable String id) {
        return saga.replayDeadLetter(id);
    }

    @PostMapping("/admin/concurrency-test")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> concurrencyTest(@RequestBody(required = false) Map<String, Object> body) throws Exception {
        if (prodActive) {
            throw new IllegalStateException("Controlled concurrency demonstration is disabled on live production environments.");
        }
        String showtimeId = body != null ? String.valueOf(body.getOrDefault("showtimeId", "st_sol_2")) : "st_sol_2";
        int contenders = body != null ? Math.min(40, Math.max(2, ((Number) body.getOrDefault("contenders", 16)).intValue())) : 16;
        Seat target = seatRepo.findByShowtimeIdAndStatus(showtimeId, "AVAILABLE").stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No available seats for disposable stress check."));

        ExecutorService pool = Executors.newFixedThreadPool(contenders);
        CountDownLatch ready = new CountDownLatch(contenders);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Map<String, Object>>> futures = new ArrayList<>();

        long startWall = System.nanoTime();
        for (int i = 0; i < contenders; i++) {
            final int idx = i + 1;
            futures.add(pool.submit(() -> {
                String owner = "sim_" + idx;
                String tok = "race_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
                ready.countDown();
                go.await();
                long t0 = System.nanoTime();
                Map<String, Object> res = bookingService.lockSeatsForStress(showtimeId, List.of(target.getId()), owner, tok, 15L);
                double ms = (System.nanoTime() - t0) / 1_000_000.0;
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("contender", "User #" + idx);
                row.put("owner", owner);
                row.put("token", tok);
                row.put("won", Boolean.TRUE.equals(res.get("ok")));
                row.put("status", res.get("status"));
                row.put("latencyMs", Math.round(ms * 100.0) / 100.0);
                return row;
            }));
        }
        ready.await();
        go.countDown();

        List<Map<String, Object>> outcomes = new ArrayList<>();
        String winnerOwner = null;
        String winnerToken = null;
        int winners = 0;
        for (Future<Map<String, Object>> f : futures) {
            Map<String, Object> o = f.get();
            boolean won = Boolean.TRUE.equals(o.get("won"));
            if (won) {
                winners++;
                winnerOwner = String.valueOf(o.get("owner"));
                winnerToken = String.valueOf(o.get("token"));
            }
            o.remove("token"); // never leak hold tokens
            o.remove("owner");
            outcomes.add(o);
        }
        pool.shutdown();
        double totalMs = Math.round(((System.nanoTime() - startWall) / 1_000_000.0) * 100.0) / 100.0;

        if (winnerToken != null && winnerOwner != null) {
            bookingService.releaseSeats(showtimeId, List.of(target.getId()), winnerOwner, winnerToken);
        }

        return Map.of(
                "showtimeId", showtimeId,
                "seatLabel", target.getSeatLabel(),
                "contenders", contenders,
                "winnersCount", winners,
                "conflictsCount", contenders - winners,
                "doubleBooked", winners > 1,
                "totalDurationMs", totalMs,
                "disposableOnly", true,
                "outcomes", outcomes
        );
    }
}
