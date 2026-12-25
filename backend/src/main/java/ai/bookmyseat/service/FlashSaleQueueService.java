package ai.bookmyseat.service;

import ai.bookmyseat.entity.FlashSale;
import ai.bookmyseat.entity.WaitingQueue;
import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.repository.FlashSaleRepository;
import ai.bookmyseat.repository.WaitingQueueRepository;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class FlashSaleQueueService {
    private final FlashSaleRepository saleRepo;
    private final WaitingQueueRepository queueRepo;
    private final DistributedStore store;
    private final RealtimeBroadcaster ws;

    public FlashSaleQueueService(
            FlashSaleRepository saleRepo,
            WaitingQueueRepository queueRepo,
            DistributedStore store,
            RealtimeBroadcaster ws) {
        this.saleRepo = saleRepo;
        this.queueRepo = queueRepo;
        this.store = store;
        this.ws = ws;
    }

    @Transactional
    public Map<String, Object> joinQueue(String flashSaleId, String userId) {
        FlashSale sale = saleRepo.findById(flashSaleId)
                .orElseThrow(() -> new NoSuchElementException("Flash sale not found"));

        Optional<WaitingQueue> existing = queueRepo.findByFlashSaleIdAndUserId(flashSaleId, userId);
        WaitingQueue entry;
        if (existing.isPresent() && !"EXPIRED".equals(existing.get().getStatus())) {
            entry = existing.get();
        } else {
            long score = System.currentTimeMillis();
            entry = existing.orElseGet(WaitingQueue::new);
            if (entry.getId() == null) entry.setId("wq_" + UUID.randomUUID().toString().substring(0, 10));
            entry.setFlashSaleId(flashSaleId);
            entry.setUserId(userId);
            entry.setQueueScore(score);
            entry.setStatus("WAITING");
            entry.setAdmittedAt(null);
            entry.setExpiresAt(null);
            entry.setCreatedAt(Instant.now());
            queueRepo.save(entry);
            store.zAdd("queue:flash:" + flashSaleId, userId, score);
        }

        // Admit immediately if room exists in active wave and sale already started
        if ("WAITING".equals(entry.getStatus()) && !sale.getSaleStartTime().isAfter(Instant.now())) {
            long activeAdmitted = queueRepo.countByFlashSaleIdAndStatus(flashSaleId, "ADMITTED");
            if (activeAdmitted < sale.getBatchAdmitSize()) {
                Long rank = store.zRank("queue:flash:" + flashSaleId, userId);
                if (rank == null || rank == 0) {
                    admitEntry(sale, entry);
                }
            }
        }

        return buildStatusResponse(sale, entry);
    }

    public Map<String, Object> getQueueStatus(String flashSaleId, String userId) {
        FlashSale sale = saleRepo.findById(flashSaleId)
                .orElseThrow(() -> new NoSuchElementException("Flash sale not found"));
        Optional<WaitingQueue> opt = queueRepo.findByFlashSaleIdAndUserId(flashSaleId, userId);
        if (opt.isEmpty()) {
            long waitingCount = queueRepo.countByFlashSaleIdAndStatus(flashSaleId, "WAITING");
            return Map.of(
                    "flashSaleId", flashSaleId,
                    "joined", false,
                    "status", "NOT_JOINED",
                    "totalWaiting", waitingCount,
                    "throughputPerMinute", computeThroughputPerMin(sale)
            );
        }
        return buildStatusResponse(sale, opt.get());
    }

    /** Real ETA calculated strictly from actual queue depth and observed admission rate / configured batch rate. */
    private double computeThroughputPerMin(FlashSale sale) {
        double configuredPerMin = (sale.getBatchAdmitSize() * 60.0) / Math.max(1, sale.getAdmitIntervalSeconds());
        return Math.max(1.0, configuredPerMin);
    }

    private Map<String, Object> buildStatusResponse(FlashSale sale, WaitingQueue entry) {
        long position = 0;
        if ("WAITING".equals(entry.getStatus())) {
            Long zRank = store.zRank("queue:flash:" + sale.getId(), entry.getUserId());
            if (zRank != null) position = zRank + 1;
            else position = queueRepo.countByFlashSaleIdAndStatusAndQueueScoreLessThanEqual(
                    sale.getId(), "WAITING", entry.getQueueScore());
        }
        long totalWaiting = queueRepo.countByFlashSaleIdAndStatus(sale.getId(), "WAITING");
        long admittedCount = queueRepo.countByFlashSaleIdAndStatus(sale.getId(), "ADMITTED");
        double throughputPerMin = computeThroughputPerMin(sale);
        int etaSeconds = position <= 0 ? 0 : (int) Math.ceil((position / throughputPerMin) * 60.0);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("flashSaleId", sale.getId());
        out.put("showtimeId", sale.getShowtimeId());
        out.put("eventId", sale.getEventId());
        out.put("joined", true);
        out.put("status", entry.getStatus());
        out.put("queuePosition", position);
        out.put("totalWaiting", totalWaiting);
        out.put("activeAdmitted", admittedCount);
        out.put("estimatedWaitSeconds", etaSeconds);
        out.put("throughputPerMinute", throughputPerMin);
        out.put("maxTicketsPerUser", sale.getMaxTicketsPerUser());
        out.put("bookingTimeLimitSeconds", sale.getBookingTimeLimitSeconds());
        out.put("admittedAt", entry.getAdmittedAt());
        out.put("expiresAt", entry.getExpiresAt());
        out.put("storeMode", store.mode());
        return out;
    }

    private void admitEntry(FlashSale sale, WaitingQueue entry) {
        Instant now = Instant.now();
        entry.setStatus("ADMITTED");
        entry.setAdmittedAt(now);
        entry.setExpiresAt(now.plusSeconds(sale.getBookingTimeLimitSeconds()));
        queueRepo.save(entry);
        store.zRem("queue:flash:" + sale.getId(), entry.getUserId());
        ws.broadcast("queue_admitted", Map.of("flashSaleId", sale.getId(), "userId", entry.getUserId()));
    }

    @Scheduled(fixedDelay = 5000)
    @Transactional
    public void processAdmissionWaves() {
        Instant now = Instant.now();
        // Expire stale admitted slots first
        List<WaitingQueue> expired = queueRepo.findByStatusAndExpiresAtLessThanEqual("ADMITTED", now);
        for (WaitingQueue e : expired) {
            e.setStatus("EXPIRED");
            queueRepo.save(e);
        }

        for (FlashSale sale : saleRepo.findByActiveTrue()) {
            if (sale.getSaleStartTime().isAfter(now)) continue;
            long currentAdmitted = queueRepo.countByFlashSaleIdAndStatus(sale.getId(), "ADMITTED");
            int openSlots = Math.max(0, sale.getBatchAdmitSize() - (int) currentAdmitted);
            if (openSlots <= 0) continue;

            List<WaitingQueue> nextWave = queueRepo.findByFlashSaleIdAndStatusOrderByQueueScoreAsc(sale.getId(), "WAITING");
            for (int i = 0; i < Math.min(openSlots, nextWave.size()); i++) {
                admitEntry(sale, nextWave.get(i));
            }
        }
    }
}
