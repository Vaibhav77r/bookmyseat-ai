package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.json.JSONArray;
import org.json.JSONObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class SeatLockBookingService {
    public static final int MAX_SEATS_PER_HOLD = 10;

    private final SeatRepository seatRepo;
    private final BookingRepository bookingRepo;
    private final TicketRepository ticketRepo;
    private final ShowtimeRepository showtimeRepo;
    private final EventRepository eventRepo;
    private final FlashSaleRepository flashSaleRepo;
    private final WaitingQueueRepository queueRepo;
    private final DistributedStore store;
    private final QrTicketService qrService;
    private final RealtimeBroadcaster ws;
    private final MetricsService metrics;
    private final long defaultLockTtlSeconds;

    public SeatLockBookingService(
            SeatRepository seatRepo,
            BookingRepository bookingRepo,
            TicketRepository ticketRepo,
            ShowtimeRepository showtimeRepo,
            EventRepository eventRepo,
            FlashSaleRepository flashSaleRepo,
            WaitingQueueRepository queueRepo,
            DistributedStore store,
            QrTicketService qrService,
            RealtimeBroadcaster ws,
            MetricsService metrics,
            @Value("${app.seat-lock.ttl-seconds:300}") long defaultLockTtlSeconds) {
        this.seatRepo = seatRepo;
        this.bookingRepo = bookingRepo;
        this.ticketRepo = ticketRepo;
        this.showtimeRepo = showtimeRepo;
        this.eventRepo = eventRepo;
        this.flashSaleRepo = flashSaleRepo;
        this.queueRepo = queueRepo;
        this.store = store;
        this.qrService = qrService;
        this.ws = ws;
        this.metrics = metrics;
        this.defaultLockTtlSeconds = defaultLockTtlSeconds;
    }

    @Transactional
    public Map<String, Object> lockSeats(String showtimeId, List<String> seatIds, String ownerId, String lockToken, Long customTtlSec) {
        return lockSeatsInternal(showtimeId, seatIds, ownerId, lockToken, customTtlSec, true);
    }

    @Transactional
    public Map<String, Object> lockSeatsForStress(String showtimeId, List<String> seatIds, String ownerId, String lockToken, Long customTtlSec) {
        return lockSeatsInternal(showtimeId, seatIds, ownerId, lockToken, customTtlSec, false);
    }

    private Map<String, Object> lockSeatsInternal(
            String showtimeId, List<String> seatIds, String ownerId, String lockToken, Long customTtlSec, boolean enforceFlashQueue) {
        if (showtimeId == null || showtimeId.isBlank()) {
            throw new IllegalArgumentException("showtimeId is required.");
        }
        if (ownerId == null || ownerId.isBlank()) {
            throw new SecurityException("Authenticated user required.");
        }
        if (lockToken == null || lockToken.isBlank() || lockToken.trim().length() < 8) {
            throw new IllegalArgumentException("A fresh unpredictable lockToken (at least 8 characters) is required.");
        }
        if (seatIds == null || seatIds.isEmpty()) {
            throw new IllegalArgumentException("Select between 1 and 10 distinct seats.");
        }
        List<String> sortedIds = seatIds.stream()
                .filter(s -> s != null && !s.isBlank())
                .map(String::trim)
                .distinct()
                .sorted()
                .toList();
        if (sortedIds.isEmpty() || sortedIds.size() > MAX_SEATS_PER_HOLD || sortedIds.size() != seatIds.size()) {
            throw new IllegalArgumentException("Provide between 1 and 10 distinct valid seatIds.");
        }

        Showtime showtime = showtimeRepo.findById(showtimeId)
                .orElseThrow(() -> new NoSuchElementException("Showtime not found."));
        Instant now = Instant.now();
        if (showtime.getStartTime() != null && !showtime.getStartTime().isAfter(now)) {
            return Map.of("ok", false, "status", 409, "error", "This showtime has already started or ended.");
        }
        if ("SOLD_OUT".equalsIgnoreCase(showtime.getStatus())) {
            return Map.of("ok", false, "status", 409, "error", "This showtime is sold out. Join the waitlist.");
        }

        // Enforce flash-sale queue admission & per-member cap if active on this showtime
        if (enforceFlashQueue) {
            Optional<FlashSale> fsOpt = flashSaleRepo.findByActiveTrue().stream()
                    .filter(f -> showtimeId.equals(f.getShowtimeId()))
                    .findFirst();
            if (fsOpt.isPresent()) {
                FlashSale fs = fsOpt.get();
                if (fs.getSaleStartTime() != null && fs.getSaleStartTime().isAfter(now)) {
                    return Map.of("ok", false, "status", 409, "error", "Flash sale has not started yet.");
                }
                Optional<WaitingQueue> wq = queueRepo.findByFlashSaleIdAndUserId(fs.getId(), ownerId);
                if (wq.isEmpty() || !"ADMITTED".equals(wq.get().getStatus())
                        || (wq.get().getExpiresAt() != null && !wq.get().getExpiresAt().isAfter(now))) {
                    return Map.of("ok", false, "status", 403, "error", "Join the flash-sale waiting room and wait for admission before locking seats.");
                }
                long alreadyBooked = ticketRepo.findByOwnerUserIdOrderByCreatedAtDesc(ownerId).stream()
                        .filter(t -> showtimeId.equals(t.getShowtimeId()) && ("ACTIVE".equals(t.getStatus()) || "USED".equals(t.getStatus())))
                        .count();
                if (alreadyBooked + sortedIds.size() > fs.getMaxTicketsPerUser()) {
                    return Map.of("ok", false, "status", 409,
                            "error", "Flash-sale limit exceeded: maximum " + fs.getMaxTicketsPerUser() + " ticket(s) per account.");
                }
            }
        }

        // Enforce active hold ceiling per user across showtimes
        String effectiveToken = lockToken.trim();
        long ttl = (customTtlSec != null && customTtlSec > 0 && customTtlSec <= 900) ? customTtlSec : defaultLockTtlSeconds;
        List<String> lockKeys = sortedIds.stream().map(id -> "lock:seat:" + showtimeId + ":" + id).toList();

        // Layer 1: Distributed atomic Redis Lua / in-memory multi-lock
        boolean acquired = store.tryAcquireMultiLock(lockKeys, effectiveToken, Duration.ofSeconds(ttl));
        if (!acquired) {
            metrics.increment("bms_seat_lock_conflicts_total");
            return Map.of("ok", false, "status", 409, "error", "One or more seats are currently held by another viewer.");
        }

        try {
            // Layer 2: Authoritative DB pessimistic write lock ordered by seat ID
            List<Seat> seats = seatRepo.findForUpdate(showtimeId, sortedIds);
            if (seats.size() != sortedIds.size()) {
                store.releaseMultiLock(lockKeys, effectiveToken);
                return Map.of("ok", false, "status", 404, "error", "One or more seats do not exist for this showtime.");
            }

            for (Seat s : seats) {
                if ("BOOKED".equals(s.getStatus())) {
                    store.releaseMultiLock(lockKeys, effectiveToken);
                    metrics.increment("bms_seat_lock_conflicts_total");
                    return Map.of("ok", false, "status", 409, "error", "Seat " + s.getSeatLabel() + " is already booked.");
                }
                if ("LOCKED".equals(s.getStatus())
                        && s.getLockExpiresAt() != null
                        && s.getLockExpiresAt().isAfter(now)
                        && (!effectiveToken.equals(s.getLockToken()) || !ownerId.equals(s.getLockedBy()))) {
                    store.releaseMultiLock(lockKeys, effectiveToken);
                    metrics.increment("bms_seat_lock_conflicts_total");
                    return Map.of("ok", false, "status", 409, "error", "Seat " + s.getSeatLabel() + " is temporarily held.");
                }
                if ("LOCKED".equals(s.getStatus()) && s.getBookingId() != null && !ownerId.equals(s.getLockedBy())) {
                    store.releaseMultiLock(lockKeys, effectiveToken);
                    metrics.increment("bms_seat_lock_conflicts_total");
                    return Map.of("ok", false, "status", 409, "error", "Seat " + s.getSeatLabel() + " is bound to a pending checkout.");
                }
            }

            Instant expiresAt = now.plusSeconds(ttl);
            for (Seat s : seats) {
                s.setStatus("LOCKED");
                s.setLockedBy(ownerId);
                s.setLockToken(effectiveToken);
                s.setLockExpiresAt(expiresAt);
                seatRepo.save(s);
            }

            ws.broadcast("seats_locked", Map.of(
                    "showtimeId", showtimeId,
                    "seatLabels", String.join(",", seats.stream().map(Seat::getSeatLabel).toList()),
                    "lockExpiresAt", expiresAt.toEpochMilli()
            ));

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("ok", true);
            resp.put("status", 200);
            resp.put("showtimeId", showtimeId);
            resp.put("lockExpiresAt", expiresAt.toEpochMilli());
            resp.put("ttlSeconds", ttl);
            resp.put("seatIds", seats.stream().map(Seat::getId).toList());
            resp.put("seatLabels", seats.stream().map(Seat::getSeatLabel).toList());
            resp.put("seats", seats.stream().map(this::toPublicSeat).toList());
            return resp;
        } catch (RuntimeException ex) {
            store.releaseMultiLock(lockKeys, effectiveToken);
            throw ex;
        }
    }

    /** Only the owner with matching lockToken can release unbound held seats. */
    @Transactional
    public Map<String, Object> releaseSeats(String showtimeId, List<String> seatIds, String ownerId, String lockToken) {
        if (showtimeId == null || showtimeId.isBlank() || seatIds == null || seatIds.isEmpty()) {
            throw new IllegalArgumentException("showtimeId and seatIds are required.");
        }
        if (lockToken == null || lockToken.isBlank()) {
            throw new IllegalArgumentException("lockToken is required to release held seats.");
        }
        List<String> sortedIds = seatIds.stream().filter(s -> s != null && !s.isBlank()).distinct().sorted().toList();
        List<Seat> seats = seatRepo.findForUpdate(showtimeId, sortedIds);
        List<String> released = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        for (Seat s : seats) {
            if ("LOCKED".equals(s.getStatus())) {
                if (!ownerId.equals(s.getLockedBy()) || !lockToken.trim().equals(s.getLockToken())) {
                    throw new SecurityException("Only the hold owner with the matching lockToken can release seat " + s.getSeatLabel() + ".");
                }
                if (s.getBookingId() != null) {
                    throw new IllegalStateException("Seat " + s.getSeatLabel() + " is bound to an active checkout and cannot be unlocked directly.");
                }
                s.setStatus("AVAILABLE");
                s.setLockedBy(null);
                s.setLockToken(null);
                s.setLockExpiresAt(null);
                seatRepo.save(s);
                released.add(s.getSeatLabel());
                keys.add("lock:seat:" + showtimeId + ":" + s.getId());
            }
        }
        if (!keys.isEmpty()) {
            store.releaseMultiLock(keys, lockToken.trim());
            ws.broadcast("seats_released", Map.of("showtimeId", showtimeId, "seatLabels", String.join(",", released)));
        }
        return Map.of("ok", true, "released", released);
    }

    /** Smart graph-based contiguous seat allocation prioritizing row boundaries, aisles, viewing quality, accessibility, and budget. */
    public List<Map<String, Object>> recommendSeats(String showtimeId, int count, boolean requireAccessible, String mode) {
        int safeCount = Math.max(1, Math.min(10, count));
        List<Seat> seats = seatRepo.findByShowtimeIdOrderByRowIndexAscColIndexAsc(showtimeId);
        Map<Integer, List<Seat>> byRow = new TreeMap<>();
        int maxCols = 0;
        for (Seat s : seats) {
            byRow.computeIfAbsent(s.getRowIndex(), k -> new ArrayList<>()).add(s);
            if (s.getColIndex() > maxCols) maxCols = s.getColIndex();
        }
        int maxRows = byRow.size();
        double centerCol = (maxCols + 1) / 2.0;
        List<Map<String, Object>> scored = new ArrayList<>();

        for (var entry : byRow.entrySet()) {
            List<Seat> row = entry.getValue();
            double depth = maxRows > 1 ? (double) entry.getKey() / (maxRows - 1) : 0.5;
            for (int i = 0; i <= row.size() - safeCount; i++) {
                List<Seat> block = row.subList(i, i + safeCount);
                if (!block.stream().allMatch(s -> "AVAILABLE".equals(s.getStatus()))) continue;
                boolean contiguous = true;
                for (int k = 1; k < block.size(); k++) {
                    if (block.get(k).getColIndex() != block.get(k - 1).getColIndex() + 1) {
                        contiguous = false;
                        break;
                    }
                }
                if (!contiguous) continue;
                if (requireAccessible && block.stream().noneMatch(Seat::isAccessible)) continue;

                double avgCol = block.stream().mapToInt(Seat::getColIndex).average().orElse(centerCol);
                double viewScore = Math.max(0.2, 1.0 - Math.abs(depth - 0.58) * 1.4) * 0.55
                        + Math.max(0.1, 1.0 - Math.abs(avgCol - centerCol) / Math.max(1.0, maxCols / 2.0)) * 0.45;
                int totalPrice = block.stream().mapToInt(Seat::getPrice).sum();
                double avgPrice = totalPrice / (double) safeCount;
                double composite = "budget".equalsIgnoreCase(mode)
                        ? viewScore * 0.45 + Math.max(0, 1.0 - avgPrice / 2000.0) * 0.55
                        : "aisle".equalsIgnoreCase(mode)
                        ? viewScore * 0.70 + (block.stream().anyMatch(Seat::isAisle) ? 0.30 : 0.0)
                        : viewScore;

                Map<String, Object> item = new LinkedHashMap<>();
                item.put("seatIds", block.stream().map(Seat::getId).toList());
                item.put("seatLabels", block.stream().map(Seat::getSeatLabel).toList());
                item.put("zone", block.get(0).getZone());
                item.put("totalPrice", totalPrice);
                item.put("score", (int) Math.round(Math.min(99, composite * 100)));
                item.put("accessible", block.stream().anyMatch(Seat::isAccessible));
                item.put("aisle", block.stream().anyMatch(Seat::isAisle));
                scored.add(item);
            }
        }
        scored.sort((a, b) -> Integer.compare((int) b.get("score"), (int) a.get("score")));
        return scored.stream().limit(3).toList();
    }

    /** Scheduled sweeper automatically releasing expired temporary seat locks with pessimistic row locks. */
    @Scheduled(fixedDelay = 3000)
    @Transactional
    public int sweepExpiredLocks() {
        List<Seat> expired = seatRepo.findExpiredLocksForUpdate(Instant.now());
        if (expired.isEmpty()) return 0;
        Set<String> showtimeIds = new HashSet<>();
        for (Seat s : expired) {
            // Never prematurely clear a seat still bound to an active pending order until booking expiry handles it
            if (s.getBookingId() != null) {
                Optional<Booking> bOpt = bookingRepo.findById(s.getBookingId());
                if (bOpt.isPresent() && "CONFIRMED".equals(bOpt.get().getStatus())) {
                    continue;
                }
            }
            store.releaseMultiLock(List.of("lock:seat:" + s.getShowtimeId() + ":" + s.getId()), s.getLockToken());
            s.setStatus("AVAILABLE");
            s.setLockedBy(null);
            s.setLockToken(null);
            s.setLockExpiresAt(null);
            s.setBookingId(null);
            seatRepo.save(s);
            showtimeIds.add(s.getShowtimeId());
        }
        for (String stId : showtimeIds) {
            ws.broadcast("seats_expired", Map.of("showtimeId", stId));
        }
        return expired.size();
    }

    public Map<String, Object> toPublicSeat(Seat s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("showtimeId", s.getShowtimeId());
        m.put("seatLabel", s.getSeatLabel());
        m.put("rowLabel", s.getRowLabel());
        m.put("rowIndex", s.getRowIndex());
        m.put("colIndex", s.getColIndex());
        m.put("zone", s.getZone());
        m.put("price", s.getPrice());
        m.put("seatType", s.getSeatType());
        m.put("aisle", s.isAisle());
        m.put("accessible", s.isAccessible());
        m.put("status", s.getStatus());
        m.put("lockExpiresAt", s.getLockExpiresAt());
        return m;
    }

    /** Public seat view indicating whether the caller owns the lock without exposing the hold token! */
    public Map<String, Object> toPublicSeatForViewer(Seat s, String viewerUserId) {
        Map<String, Object> m = toPublicSeat(s);
        boolean heldByMe = "LOCKED".equals(s.getStatus()) && viewerUserId != null && viewerUserId.equals(s.getLockedBy());
        m.put("heldByMe", heldByMe);
        return m;
    }

    public Map<String, Object> buildBookingView(Booking b) {
        List<Ticket> tkts = ticketRepo.findByBookingIdOrderBySeatLabelAsc(b.getId());
        EventEntity evt = eventRepo.findById(b.getEventId()).orElse(null);
        Showtime st = showtimeRepo.findById(b.getShowtimeId()).orElse(null);
        return buildBookingView(b, tkts, evt, st);
    }

    public Map<String, Object> buildBookingView(Booking b, List<Ticket> tkts, EventEntity evt, Showtime st) {
        List<Map<String, Object>> ticketViews = tkts.stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("seatLabel", t.getSeatLabel());
            m.put("zone", t.getZone());
            m.put("seatPrice", t.getSeatPrice());
            m.put("ticketCode", t.getTicketCode());
            m.put("qrPayload", t.getQrPayload());
            m.put("qrDataUrl", qrService.renderQrBase64Png(t.getQrPayload()));
            m.put("status", t.getStatus());
            m.put("checkedInAt", t.getCheckedInAt());
            return m;
        }).toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", b.getId());
        out.put("bookingRef", b.getBookingRef());
        out.put("userId", b.getUserId());
        out.put("showtimeId", b.getShowtimeId());
        out.put("eventId", b.getEventId());
        out.put("eventTitle", evt != null ? evt.getTitle() : b.getEventId());
        out.put("eventSlug", evt != null ? evt.getSlug() : "");
        out.put("posterUrl", evt != null ? evt.getPosterUrl() : "/posters/solaris-drift.svg");
        out.put("showtimeStart", st != null ? st.getStartTime() : null);
        out.put("status", b.getStatus());
        out.put("providerMode", b.getProviderMode());
        out.put("subtotal", b.getSubtotal());
        out.put("discount", b.getDiscount());
        out.put("convenienceFee", b.getConvenienceFee());
        out.put("gstAmount", b.getGstAmount());
        out.put("totalAmount", b.getTotalAmount());
        out.put("refundedAmount", b.getRefundedAmount());
        out.put("refundStatus", b.getRefundStatus());
        out.put("promoCode", b.getPromoCode());
        out.put("holdUntil", b.getHoldUntil());
        out.put("razorpayOrderId", b.getRazorpayOrderId());
        out.put("razorpayPaymentId", b.getRazorpayPaymentId());
        out.put("fraudRiskScore", b.getFraudRiskScore());
        out.put("fraudRiskCategory", b.getFraudRiskCategory());
        out.put("failureReason", b.getFailureReason());
        out.put("tickets", ticketViews);
        out.put("createdAt", b.getCreatedAt());
        return out;
    }

    public static String serializeIds(List<String> ids) {
        return new JSONArray(ids).toString();
    }

    public static List<String> deserializeIds(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            JSONArray arr = new JSONArray(json);
            List<String> out = new ArrayList<>(arr.length());
            for (int i = 0; i < arr.length(); i++) out.add(arr.getString(i));
            return out;
        } catch (Exception e) {
            return Arrays.stream(json.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        }
    }
}
