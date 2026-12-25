package ai.bookmyseat.controller;

import ai.bookmyseat.entity.FlashSale;
import ai.bookmyseat.repository.EventRepository;
import ai.bookmyseat.repository.FlashSaleRepository;
import ai.bookmyseat.service.FlashSaleQueueService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class FlashSaleController {
    private final FlashSaleRepository saleRepo;
    private final EventRepository eventRepo;
    private final FlashSaleQueueService queueService;

    public FlashSaleController(FlashSaleRepository saleRepo, EventRepository eventRepo, FlashSaleQueueService queueService) {
        this.saleRepo = saleRepo;
        this.eventRepo = eventRepo;
        this.queueService = queueService;
    }

    @GetMapping("/flash-sales")
    public Map<String, Object> listFlashSales() {
        List<Map<String, Object>> sales = saleRepo.findByActiveTrue().stream().map(s -> {
            var ev = eventRepo.findById(s.getEventId()).orElse(null);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("flashSale", s);
            m.put("eventTitle", ev != null ? ev.getTitle() : s.getEventId());
            m.put("posterUrl", ev != null ? ev.getPosterUrl() : "/posters/aurora-live.jpg");
            return m;
        }).toList();
        return Map.of("flashSales", sales);
    }

    @PostMapping("/admin/flash-sales")
    @PreAuthorize("hasRole('ADMIN')")
    public FlashSale configureFlashSale(@RequestBody Map<String, Object> body) {
        String eventId = String.valueOf(body.getOrDefault("eventId", "")).trim();
        String showtimeId = String.valueOf(body.getOrDefault("showtimeId", "")).trim();
        if (eventId.isEmpty() || showtimeId.isEmpty()) {
            throw new IllegalArgumentException("eventId and showtimeId are required.");
        }
        String id = body.get("id") != null && !String.valueOf(body.get("id")).isBlank()
                ? String.valueOf(body.get("id")).trim()
                : "flash_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);

        // Enforce one active flash sale per showtime
        Optional<FlashSale> conflicting = saleRepo.findByActiveTrue().stream()
                .filter(existing -> showtimeId.equals(existing.getShowtimeId()) && !id.equals(existing.getId()))
                .findFirst();
        if (conflicting.isPresent()) {
            throw new IllegalStateException("An active flash sale already exists for showtime " + showtimeId + ".");
        }

        FlashSale fs = saleRepo.findById(id).orElseGet(FlashSale::new);
        fs.setId(id);
        fs.setEventId(eventId);
        fs.setShowtimeId(showtimeId);
        fs.setSaleStartTime(body.get("saleStartTime") != null ? Instant.parse(String.valueOf(body.get("saleStartTime"))) : Instant.now());
        fs.setMaxTicketsPerUser(Math.max(1, Math.min(10, ((Number) body.getOrDefault("maxTicketsPerUser", 4)).intValue())));
        fs.setTotalInventory(Math.max(1, ((Number) body.getOrDefault("totalInventory", 100)).intValue()));
        fs.setBatchAdmitSize(Math.max(1, ((Number) body.getOrDefault("batchAdmitSize", 15)).intValue()));
        fs.setAdmitIntervalSeconds(Math.max(5, ((Number) body.getOrDefault("admitIntervalSeconds", 10)).intValue()));
        fs.setBookingTimeLimitSeconds(Math.max(60, ((Number) body.getOrDefault("bookingTimeLimitSeconds", 300)).intValue()));
        fs.setActive(!Boolean.FALSE.equals(body.get("active")));
        if (fs.getCreatedAt() == null) fs.setCreatedAt(Instant.now());
        return saleRepo.save(fs);
    }

    @PostMapping("/waiting-room/join")
    public Map<String, Object> join(@RequestBody Map<String, String> body, Authentication auth) {
        String flashSaleId = body.get("flashSaleId");
        if (flashSaleId == null || flashSaleId.isBlank()) {
            throw new IllegalArgumentException("flashSaleId is required.");
        }
        return queueService.joinQueue(flashSaleId.trim(), auth.getName());
    }

    @GetMapping("/waiting-room/status")
    public Map<String, Object> status(@RequestParam String flashSaleId, Authentication auth) {
        return queueService.getQueueStatus(flashSaleId.trim(), auth.getName());
    }
}
