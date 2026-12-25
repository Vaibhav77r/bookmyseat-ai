package ai.bookmyseat.service;

import ai.bookmyseat.entity.Seat;
import ai.bookmyseat.entity.WaitlistEntry;
import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.repository.SeatRepository;
import ai.bookmyseat.repository.WaitlistEntryRepository;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class WaitlistService {
    private final WaitlistEntryRepository waitlistRepo;
    private final SeatRepository seatRepo;
    private final DistributedStore store;
    private final SagaOutboxService saga;
    private final SeatLockBookingService seatService;
    private final CheckoutService checkoutService;
    private final RealtimeBroadcaster ws;
    private final long claimWindowSeconds;

    public WaitlistService(
            WaitlistEntryRepository waitlistRepo,
            SeatRepository seatRepo,
            DistributedStore store,
            SagaOutboxService saga,
            SeatLockBookingService seatService,
            CheckoutService checkoutService,
            RealtimeBroadcaster ws,
            @Value("${app.waitlist.claim-window-seconds:180}") long claimWindowSeconds) {
        this.waitlistRepo = waitlistRepo;
        this.seatRepo = seatRepo;
        this.store = store;
        this.saga = saga;
        this.seatService = seatService;
        this.checkoutService = checkoutService;
        this.ws = ws;
        this.claimWindowSeconds = claimWindowSeconds;
    }

    @Transactional
    public Map<String, Object> joinWaitlist(String eventId, String showtimeId, String userId, int requestedSeats) {
        Optional<WaitlistEntry> dup = waitlistRepo.findByShowtimeIdAndUserId(showtimeId, userId);
        if (dup.isPresent() && ("WAITING".equals(dup.get().getStatus()) || "OFFERED".equals(dup.get().getStatus()))) {
            throw new IllegalStateException("Duplicate waitlist entry prevented: you are already on the waitlist for this showtime.");
        }
        long score = System.currentTimeMillis();
        WaitlistEntry entry = dup.orElseGet(WaitlistEntry::new);
        if (entry.getId() == null) entry.setId("wl_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
        entry.setEventId(eventId);
        entry.setShowtimeId(showtimeId);
        entry.setUserId(userId);
        entry.setRequestedSeats(Math.max(1, Math.min(6, requestedSeats)));
        entry.setPriorityScore(score);
        entry.setStatus("WAITING");
        entry.setOfferedSeatIds(null);
        entry.setOfferExpiresAt(null);
        entry.setCreatedAt(Instant.now());
        entry.setUpdatedAt(Instant.now());
        waitlistRepo.save(entry);
        store.zAdd("waitlist:" + showtimeId, userId, score);

        Long rank = store.zRank("waitlist:" + showtimeId, userId);
        long pos = rank != null ? rank + 1 : waitlistRepo.countByShowtimeIdAndStatus(showtimeId, "WAITING");
        return Map.of("entry", entry, "position", pos, "storeMode", store.mode());
    }

    public List<Map<String, Object>> myWaitlist(String userId) {
        return waitlistRepo.findAll().stream()
                .filter(e -> userId.equals(e.getUserId()))
                .sorted(Comparator.comparing(WaitlistEntry::getCreatedAt).reversed())
                .map(e -> {
                    Long rank = "WAITING".equals(e.getStatus()) ? store.zRank("waitlist:" + e.getShowtimeId(), userId) : null;
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("entry", e);
                    m.put("position", rank != null ? rank + 1 : 0);
                    return m;
                }).toList();
    }

    @Transactional
    public Optional<WaitlistEntry> promoteNextUser(String showtimeId, List<String> releasedSeatIds) {
        List<Seat> available = (releasedSeatIds == null || releasedSeatIds.isEmpty())
                ? seatRepo.findByShowtimeIdAndStatus(showtimeId, "AVAILABLE")
                : seatRepo.findByShowtimeIdAndStatus(showtimeId, "AVAILABLE").stream()
                .filter(s -> releasedSeatIds.contains(s.getId())).toList();
        if (available.isEmpty()) {
            available = seatRepo.findByShowtimeIdAndStatus(showtimeId, "AVAILABLE");
        }
        if (available.isEmpty()) {
            return Optional.empty();
        }
        List<WaitlistEntry> waiting = waitlistRepo.findByShowtimeIdAndStatusOrderByPriorityScoreAsc(showtimeId, "WAITING");
        if (waiting.isEmpty()) return Optional.empty();

        WaitlistEntry next = waiting.get(0);
        List<String> offered = available.stream()
                .limit(Math.max(1, next.getRequestedSeats()))
                .map(Seat::getId)
                .toList();
        Instant expires = Instant.now().plusSeconds(claimWindowSeconds);
        next.setStatus("OFFERED");
        next.setOfferedSeatIds(String.join(",", offered));
        next.setOfferExpiresAt(expires);
        next.setUpdatedAt(Instant.now());
        waitlistRepo.save(next);
        store.zRem("waitlist:" + showtimeId, next.getUserId());

        saga.notifyUser(next.getUserId(), "Waitlist Seat Available!",
                offered.size() + " seat(s) opened up. Claim within " + claimWindowSeconds + "s before offer passes to the next guest.");
        ws.broadcast("waitlist_offer", Map.of("showtimeId", showtimeId, "expiresAt", expires.toEpochMilli()));
        return Optional.of(next);
    }

    /** Atomically locks offered seats for the promoted member and initiates idempotent checkout. */
    public Map<String, Object> claimOffer(String showtimeId, String userId, String idempotencyKey, String promoCode) {
        WaitlistEntry entry = waitlistRepo.findByShowtimeIdAndUserId(showtimeId, userId)
                .orElseThrow(() -> new NoSuchElementException("Waitlist entry not found."));
        if (!"OFFERED".equals(entry.getStatus())) {
            throw new IllegalStateException("No active waitlist offer to claim (status: " + entry.getStatus() + ").");
        }
        if (entry.getOfferExpiresAt() == null || !entry.getOfferExpiresAt().isAfter(Instant.now())) {
            entry.setStatus("EXPIRED");
            waitlistRepo.save(entry);
            throw new IllegalStateException("Waitlist offer has expired.");
        }
        List<String> seatIds = Arrays.stream((entry.getOfferedSeatIds() == null ? "" : entry.getOfferedSeatIds()).split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
        if (seatIds.isEmpty()) {
            throw new IllegalStateException("No seats attached to this waitlist offer.");
        }

        String claimToken = "wlclaim_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        Map<String, Object> locked = seatService.lockSeats(showtimeId, seatIds, userId, claimToken, claimWindowSeconds);
        if (!Boolean.TRUE.equals(locked.get("ok"))) {
            throw new IllegalStateException(String.valueOf(locked.get("error")));
        }

        Map<String, Object> checkout = checkoutService.initiateCheckout(
                userId, showtimeId, seatIds, claimToken, idempotencyKey, promoCode, null
        );
        entry.setStatus("CLAIMED");
        entry.setUpdatedAt(Instant.now());
        waitlistRepo.save(entry);
        return checkout;
    }

    @Scheduled(fixedDelay = 5000)
    @Transactional
    public void expireUnclaimedOffers() {
        List<WaitlistEntry> expired = waitlistRepo.findByStatusAndOfferExpiresAtLessThanEqual("OFFERED", Instant.now());
        for (WaitlistEntry e : expired) {
            e.setStatus("EXPIRED");
            e.setUpdatedAt(Instant.now());
            waitlistRepo.save(e);
            List<String> seats = (e.getOfferedSeatIds() == null || e.getOfferedSeatIds().isBlank())
                    ? List.of()
                    : Arrays.asList(e.getOfferedSeatIds().split(","));
            promoteNextUser(e.getShowtimeId(), seats);
        }
    }
}
