package ai.bookmyseat.controller;

import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.infra.EventBusPublisher;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.IntegrationSyncLogRepository;
import ai.bookmyseat.service.AiIntegrationService;
import ai.bookmyseat.service.PaymentGatewayService;
import ai.bookmyseat.service.TmdbSyncService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.*;

/**
 * Admin-only integration status and TMDB catalog sync controller.
 * Payment config and Razorpay checkout/verify/webhook/refund live in BookingController + CheckoutService.
 */
@RestController
@RequestMapping("/api/v1/integrations")
public class RealIntegrationsController {
    private final TmdbSyncService tmdb;
    private final PaymentGatewayService razorpay;
    private final AiIntegrationService aiService;
    private final DistributedStore store;
    private final EventBusPublisher bus;
    private final MetricsService metrics;
    private final DataSource dataSource;
    private final IntegrationSyncLogRepository syncLogRepo;

    public RealIntegrationsController(
            TmdbSyncService tmdb, PaymentGatewayService razorpay, AiIntegrationService aiService,
            DistributedStore store, EventBusPublisher bus, MetricsService metrics,
            DataSource dataSource, IntegrationSyncLogRepository syncLogRepo) {
        this.tmdb = tmdb;
        this.razorpay = razorpay;
        this.aiService = aiService;
        this.store = store;
        this.bus = bus;
        this.metrics = metrics;
        this.dataSource = dataSource;
        this.syncLogRepo = syncLogRepo;
    }

    @GetMapping("/status")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> integrationStatus() {
        boolean dbPingOk = false;
        String dbProduct = metrics.getActiveDb();
        try (Connection c = dataSource.getConnection()) {
            dbPingOk = c.isValid(2);
            dbProduct = c.getMetaData().getDatabaseProductName() + " " + c.getMetaData().getDatabaseProductVersion();
        } catch (Exception ignored) {}

        Map<String, Object> postgres = new LinkedHashMap<>();
        postgres.put("name", "Database (PostgreSQL / H2 local)");
        postgres.put("connected", dbPingOk);
        postgres.put("mode", metrics.getActiveDb());
        postgres.put("details", dbProduct);
        postgres.put("envVars", List.of("SPRING_DATASOURCE_URL", "SPRING_DATASOURCE_USERNAME", "SPRING_DATASOURCE_PASSWORD"));

        Map<String, Object> redis = new LinkedHashMap<>();
        redis.put("name", "Redis (Atomic Locks & Pub/Sub)");
        redis.put("connected", store.mode().startsWith("redis"));
        redis.put("mode", store.mode());
        redis.put("envVars", List.of("REDIS_HOST", "REDIS_PORT", "REDIS_PASSWORD"));

        Map<String, Object> kafka = new LinkedHashMap<>();
        kafka.put("name", "Apache Kafka (Outbox & Saga)");
        kafka.put("connected", bus.mode().startsWith("apache-kafka"));
        kafka.put("mode", bus.mode());
        kafka.put("envVars", List.of("KAFKA_BOOTSTRAP_SERVERS", "KAFKA_SECURITY_PROTOCOL", "KAFKA_SASL_MECHANISM", "KAFKA_SASL_JAAS_CONFIG"));

        Map<String, Object> rzp = new LinkedHashMap<>();
        rzp.put("name", "Razorpay Payments");
        rzp.put("connected", razorpay.isLiveConfigured());
        rzp.put("mode", razorpay.mode());
        rzp.put("envVars", List.of("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENTS_LIVE"));

        Map<String, Object> tmdbInfo = new LinkedHashMap<>();
        tmdbInfo.put("name", "TMDB Movies API");
        tmdbInfo.put("connected", tmdb.isConfigured());
        tmdbInfo.put("mode", tmdb.isConfigured() ? "tmdb-v3-live" : "awaiting-api-key");
        tmdbInfo.put("envVars", List.of("TMDB_API_KEY", "TMDB_REGION"));

        return Map.of(
                "integrations", List.of(postgres, redis, kafka, rzp, tmdbInfo),
                "aiService", aiService.checkAiHealth(),
                "recentSyncLogs", syncLogRepo.findTop15ByOrderBySyncedAtDesc()
        );
    }

    @PostMapping("/tmdb/sync")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> syncTmdb(@RequestParam(defaultValue = "8") int limit) {
        Map<String, Object> res = tmdb.syncNowPlaying(limit);
        return ResponseEntity.status(Boolean.TRUE.equals(res.get("ok")) ? 200 : 400).body(res);
    }
}
