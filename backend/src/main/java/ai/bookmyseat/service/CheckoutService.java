package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.infra.DistributedStore;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.json.JSONObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Authoritative checkout, payment verification, webhook processing, refund claiming,
 * cancellation, rewards/tier calculation, and pending-hold expiry service.
 */
@Service
public class CheckoutService {
    private static final Logger log = LoggerFactory.getLogger(CheckoutService.class);
    private static final List<String> REWARD_ELIGIBLE_MODES = List.of("LIVE", "TEST", "DEMO");

    public record QuoteResult(int subtotal, int discount, int convenienceFee, int gstAmount, int totalAmount, String appliedPromo) {}

    private final SeatRepository seatRepo;
    private final BookingRepository bookingRepo;
    private final PaymentRepository paymentRepo;
    private final PaymentEventRepository paymentEventRepo;
    private final TicketRepository ticketRepo;
    private final ShowtimeRepository showtimeRepo;
    private final EventRepository eventRepo;
    private final AppUserRepository userRepo;
    private final ReferralRepository referralRepo;
    private final FraudAnalysisRepository fraudRepo;
    private final DistributedStore store;
    private final PaymentGatewayService gateway;
    private final QrTicketService qrService;
    private final SagaOutboxService saga;
    private final AiIntegrationService aiService;
    private final EmailNotificationService emailService;
    private final SeatLockBookingService seatService;
    private final RealtimeBroadcaster ws;
    private final MetricsService metrics;
    private final TransactionTemplate tx;
    private final org.springframework.beans.factory.ObjectProvider<GroupBookingService> groupServiceProvider;

    public CheckoutService(
            SeatRepository seatRepo,
            BookingRepository bookingRepo,
            PaymentRepository paymentRepo,
            PaymentEventRepository paymentEventRepo,
            TicketRepository ticketRepo,
            ShowtimeRepository showtimeRepo,
            EventRepository eventRepo,
            AppUserRepository userRepo,
            ReferralRepository referralRepo,
            FraudAnalysisRepository fraudRepo,
            DistributedStore store,
            PaymentGatewayService gateway,
            QrTicketService qrService,
            SagaOutboxService saga,
            AiIntegrationService aiService,
            EmailNotificationService emailService,
            SeatLockBookingService seatService,
            RealtimeBroadcaster ws,
            MetricsService metrics,
            TransactionTemplate tx,
            org.springframework.beans.factory.ObjectProvider<GroupBookingService> groupServiceProvider) {
        this.seatRepo = seatRepo;
        this.bookingRepo = bookingRepo;
        this.paymentRepo = paymentRepo;
        this.paymentEventRepo = paymentEventRepo;
        this.ticketRepo = ticketRepo;
        this.showtimeRepo = showtimeRepo;
        this.eventRepo = eventRepo;
        this.userRepo = userRepo;
        this.referralRepo = referralRepo;
        this.fraudRepo = fraudRepo;
        this.store = store;
        this.gateway = gateway;
        this.qrService = qrService;
        this.saga = saga;
        this.aiService = aiService;
        this.emailService = emailService;
        this.seatService = seatService;
        this.ws = ws;
        this.metrics = metrics;
        this.tx = tx;
        this.groupServiceProvider = groupServiceProvider;
    }

    /** Exact reference promo & fee computation in whole INR. Rejects unknown or ineligible promo codes. */
    public QuoteResult computeQuote(String userId, int subtotal, String promoCode) {
        int discount = 0;
        String appliedPromo = null;
        if (promoCode != null && !promoCode.isBlank()) {
            String code = promoCode.trim().toUpperCase(Locale.ROOT);
            switch (code) {
                case "FIRST100" -> {
                    if (subtotal < 399) {
                        throw new IllegalArgumentException("FIRST100 requires a minimum subtotal of ₹399.");
                    }
                    discount = 100;
                    appliedPromo = "FIRST100";
                }
                case "WEEKEND15" -> {
                    if (subtotal < 500) {
                        throw new IllegalArgumentException("WEEKEND15 requires a minimum subtotal of ₹500.");
                    }
                    discount = Math.min(250, Math.round(subtotal * 0.15f));
                    appliedPromo = "WEEKEND15";
                }
                case "MEMBER" -> {
                    long pts = computeRewardPoints(userId);
                    if (pts < 100) {
                        throw new IllegalArgumentException("MEMBER promo requires at least 100 reward points (current: " + pts + ").");
                    }
                    discount = Math.min(200, Math.round(subtotal * 0.05f));
                    appliedPromo = "MEMBER";
                }
                default -> throw new IllegalArgumentException("Invalid promo code: " + code);
            }
        }
        int afterDiscount = Math.max(0, subtotal - discount);
        int fee = Math.min(180, Math.max(25, Math.round(afterDiscount * 0.06f)));
        int gst = Math.round(fee * 0.18f);
        int total = afterDiscount + fee + gst;
        return new QuoteResult(subtotal, discount, fee, gst, total, appliedPromo);
    }

    public long computeRewardPoints(String userId) {
        if (userId == null || userId.isBlank()) return 0L;
        long spend = bookingRepo.sumEligibleSpendForUser(userId, REWARD_ELIGIBLE_MODES);
        long spendPts = Math.max(0L, spend) / 10L;
        long referralPts = referralRepo.countByReferrerUserIdAndQualifiedTrue(userId) * 50L;
        return spendPts + referralPts;
    }

    public String computeTier(long points) {
        if (points >= 500) return "Gold";
        if (points >= 100) return "Silver";
        return "Member";
    }

    /**
     * Initiates checkout safely:
     * 1. Requires non-blank Idempotency-Key and validates matching details on retry.
     * 2. Validates exact hold ownership, lockToken, unexpired seats, and no substitution.
     * 3. Creates PENDING_PAYMENT booking bound to held_ids & hold_until in a short transaction.
     * 4. Calls external Razorpay order creation OUTSIDE the seat transaction (if TEST/LIVE).
     */
    public Map<String, Object> initiateCheckout(
            String userId,
            String showtimeId,
            List<String> seatIds,
            String lockToken,
            String idempotencyKey,
            String promoCode,
            String groupBookingId) {

        if (gateway.isDisabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Online payments are currently disabled on this environment.");
        }
        if (idempotencyKey == null || idempotencyKey.isBlank() || idempotencyKey.trim().length() < 6) {
            throw new IllegalArgumentException("Idempotency-Key header (at least 6 characters) is required for checkout.");
        }
        if (showtimeId == null || showtimeId.isBlank() || seatIds == null || seatIds.isEmpty()) {
            throw new IllegalArgumentException("showtimeId and 1–10 seatIds are required.");
        }
        if (lockToken == null || lockToken.isBlank()) {
            throw new IllegalArgumentException("lockToken is required and must match your active seat hold.");
        }

        String idem = idempotencyKey.trim();
        List<String> sortedIds = seatIds.stream().filter(s -> s != null && !s.isBlank()).map(String::trim).distinct().sorted().toList();
        if (sortedIds.isEmpty() || sortedIds.size() > SeatLockBookingService.MAX_SEATS_PER_HOLD || sortedIds.size() != seatIds.size()) {
            throw new IllegalArgumentException("Provide between 1 and 10 distinct seatIds.");
        }
        String normalizedPromo = (promoCode == null || promoCode.isBlank()) ? null : promoCode.trim().toUpperCase(Locale.ROOT);

        // Check existing idempotency key FIRST
        Optional<Booking> existingOpt = bookingRepo.findByIdempotencyKey(idem);
        if (existingOpt.isPresent()) {
            Booking ex = existingOpt.get();
            if (!userId.equals(ex.getUserId())) {
                throw new IllegalStateException("Idempotency-Key already used by another account.");
            }
            List<String> exSeats = SeatLockBookingService.deserializeIds(ex.getHeldIds());
            Collections.sort(exSeats);
            boolean sameShow = showtimeId.equals(ex.getShowtimeId());
            boolean sameSeats = sortedIds.equals(exSeats);
            boolean samePromo = Objects.equals(normalizedPromo, ex.getPromoCode());
            if (!sameShow || !sameSeats || !samePromo) {
                throw new IllegalStateException("Idempotency-Key conflict: request payload does not match the original checkout.");
            }
            Map<String, Object> replay = buildCheckoutPayload(ex, true);
            return replay;
        }

        // Compute server-derived fraud telemetry (never trust client-submitted risk numbers!)
        Map<String, Object> serverTelemetry = computeServerTelemetry(userId);
        Showtime stCheck = showtimeRepo.findById(showtimeId)
                .orElseThrow(() -> new NoSuchElementException("Showtime not found."));
        Map<String, Object> fraudRes = aiService.analyzeFraud(userId, stCheck.getEventId(), sortedIds.size(), serverTelemetry);
        int riskScore = ((Number) fraudRes.getOrDefault("riskScore", 10)).intValue();
        String riskCat = String.valueOf(fraudRes.getOrDefault("riskCategory", "LOW"));

        // Short DB transaction: lock seats, verify exact hold binding, persist PENDING_PAYMENT booking
        Booking pending = tx.execute(status -> {
            Instant now = Instant.now();
            Showtime st = showtimeRepo.findById(showtimeId)
                    .orElseThrow(() -> new NoSuchElementException("Showtime not found."));
            if (st.getStartTime() != null && !st.getStartTime().isAfter(now)) {
                throw new IllegalStateException("This showtime has already started.");
            }
            List<Seat> seats = seatRepo.findForUpdate(showtimeId, sortedIds);
            if (seats.size() != sortedIds.size()) {
                throw new NoSuchElementException("One or more requested seats do not exist.");
            }

            Instant earliestExpiry = null;
            int subtotal = 0;
            for (Seat s : seats) {
                if ("BOOKED".equals(s.getStatus())) {
                    metrics.increment("bms_bookings_failed_total");
                    throw new IllegalStateException("Seat " + s.getSeatLabel() + " is already booked.");
                }
                if (!"LOCKED".equals(s.getStatus())
                        || s.getLockExpiresAt() == null
                        || !s.getLockExpiresAt().isAfter(now)) {
                    throw new IllegalStateException("Seat " + s.getSeatLabel() + " is not actively held. Lock your seats before checkout.");
                }
                if (!userId.equals(s.getLockedBy()) || !lockToken.trim().equals(s.getLockToken())) {
                    throw new SecurityException("Seat " + s.getSeatLabel() + " is held by another session or account.");
                }
                if (s.getBookingId() != null) {
                    throw new IllegalStateException("Seat " + s.getSeatLabel() + " is already bound to another pending checkout.");
                }
                if (earliestExpiry == null || s.getLockExpiresAt().isBefore(earliestExpiry)) {
                    earliestExpiry = s.getLockExpiresAt();
                }
                subtotal += s.getPrice();
            }

            QuoteResult quote = computeQuote(userId, subtotal, normalizedPromo);
            String bookingId = "bk_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            String bookingRef = "BMS-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);

            Booking b = new Booking();
            b.setId(bookingId);
            b.setBookingRef(bookingRef);
            b.setUserId(userId);
            b.setShowtimeId(showtimeId);
            b.setEventId(st.getEventId());
            b.setGroupBookingId(groupBookingId);
            b.setStatus("PENDING_PAYMENT");
            b.setSubtotal(quote.subtotal());
            b.setDiscount(quote.discount());
            b.setConvenienceFee(quote.convenienceFee());
            b.setGstAmount(quote.gstAmount());
            b.setTotalAmount(quote.totalAmount());
            b.setPromoCode(quote.appliedPromo());
            b.setIdempotencyKey(idem);
            b.setHeldIds(SeatLockBookingService.serializeIds(sortedIds));
            b.setHoldUntil(earliestExpiry);
            b.setProviderMode(gateway.mode());
            b.setFraudRiskScore(riskScore);
            b.setFraudRiskCategory(riskCat);
            b.setCreatedAt(now);
            b.setUpdatedAt(now);
            bookingRepo.save(b);

            for (Seat s : seats) {
                s.setBookingId(bookingId);
                seatRepo.save(s);
            }
            saga.audit(bookingId, "HOLD_BOUND", "OK",
                    "Bound " + seats.size() + " held seat(s) until " + earliestExpiry + " (" + gateway.mode() + ")");
            return b;
        });

        // External provider order call strictly OUTSIDE the database lock transaction
        Map<String, Object> order;
        try {
            order = gateway.createOrder(pending.getBookingRef(), pending.getTotalAmount());
        } catch (RuntimeException ex) {
            releaseFailedOrderBinding(pending.getId(), showtimeId, sortedIds, lockToken.trim(), ex.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, ex.getMessage());
        }

        String orderId = String.valueOf(order.get("orderId"));
        Booking updated = tx.execute(status -> {
            Booking b = bookingRepo.findByIdForUpdate(pending.getId()).orElseThrow();
            b.setRazorpayOrderId(orderId);
            b.setUpdatedAt(Instant.now());
            bookingRepo.save(b);

            Payment p = new Payment();
            p.setId("pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
            p.setBookingId(b.getId());
            p.setUserId(userId);
            p.setAmount(b.getTotalAmount());
            p.setCurrency("INR");
            p.setMethod(gateway.isDemoMode() ? "DEMO" : "RAZORPAY");
            p.setStatus("CREATED");
            p.setGatewayOrderId(orderId);
            p.setProviderMode(gateway.mode());
            p.setCreatedAt(Instant.now());
            p.setUpdatedAt(Instant.now());
            paymentRepo.save(p);

            saga.audit(b.getId(), "PAYMENT_ORDER_CREATED", "OK", "Order " + orderId + " mode=" + gateway.mode());
            return b;
        });

        return buildCheckoutPayload(updated, false);
    }

    /** Explicit local DEMO mode settlement (supports approve or decline). Never available outside DEMO mode. */
    @Transactional
    public Map<String, Object> settleDemoPayment(String userId, String bookingId, String outcome, String paymentMethod) {
        if (!gateway.isDemoMode()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Demo payment simulation is only available in local DEMO mode.");
        }
        Booking b = bookingRepo.findByIdForUpdate(bookingId)
                .orElseThrow(() -> new NoSuchElementException("Booking not found."));
        if (!userId.equals(b.getUserId())) {
            throw new SecurityException("Only the booking owner can settle this checkout.");
        }
        if (!"DEMO".equals(b.getProviderMode())) {
            throw new IllegalStateException("This booking is not a DEMO checkout.");
        }
        if ("CONFIRMED".equals(b.getStatus())) {
            return Map.of("ok", true, "replayed", true, "booking", seatService.buildBookingView(b));
        }
        if (!"PENDING_PAYMENT".equals(b.getStatus())) {
            throw new IllegalStateException("Booking is no longer awaiting payment (status: " + b.getStatus() + ").");
        }
        if (b.getHoldUntil() != null && b.getHoldUntil().isBefore(Instant.now())) {
            expireSinglePendingBookingLocked(b);
            throw new IllegalStateException("Your seat hold expired before payment was completed.");
        }

        boolean decline = "decline".equalsIgnoreCase(outcome) || "fail".equalsIgnoreCase(outcome);
        if (decline) {
            compensateFailureLocked(b, null, "Demo payment declined by customer (simulated).");
            return Map.of("ok", false, "status", 402, "sagaStatus", "FAILED_COMPENSATED",
                    "error", "Simulated payment declined. Seat holds were released.");
        }

        String simPayId = "pay_demo_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String method = (paymentMethod == null || paymentMethod.isBlank()) ? "DEMO_UPI" : paymentMethod.trim().toUpperCase(Locale.ROOT);
        Map<String, Object> fulfilled = finalizeCaptureLocked(b, simPayId, method, "DEMO Simulation (No Charge)");
        return fulfilled;
    }

    /**
     * Verifies checkout signature against stored orderId + paymentId, fetches provider payment
     * server-side OUTSIDE the seat lock, then atomically fulfills or queues late-capture refund.
     */
    public Map<String, Object> verifyCheckoutPayment(String userId, boolean isAdmin, String bookingId, String paymentId, String signature) {
        if (!gateway.isLiveConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Provider verification is unavailable in mode " + gateway.mode() + ".");
        }
        if (bookingId == null || bookingId.isBlank() || paymentId == null || paymentId.isBlank() || signature == null || signature.isBlank()) {
            throw new IllegalArgumentException("bookingId, paymentId, and signature are required.");
        }
        Booking snapshot = bookingRepo.findById(bookingId)
                .orElseThrow(() -> new NoSuchElementException("Booking not found."));
        if (!isAdmin && !userId.equals(snapshot.getUserId())) {
            throw new SecurityException("Only the booking owner can verify this payment.");
        }
        if ("CONFIRMED".equals(snapshot.getStatus())) {
            return Map.of("ok", true, "replayed", true, "booking", seatService.buildBookingView(snapshot));
        }
        if (snapshot.getRazorpayOrderId() == null || snapshot.getRazorpayOrderId().isBlank()) {
            throw new IllegalStateException("Booking does not have a provider order ID.");
        }

        boolean sigOk = gateway.verifyCheckoutSignature(snapshot.getRazorpayOrderId(), paymentId.trim(), signature.trim());
        if (!sigOk) {
            tx.executeWithoutResult(s -> bookingRepo.findByIdForUpdate(bookingId).ifPresent(b -> {
                if ("PENDING_PAYMENT".equals(b.getStatus())) {
                    saga.audit(b.getId(), "CHECKOUT_SIGNATURE_INVALID", "REJECTED", "Invalid HMAC checkout signature submitted.");
                }
            }));
            throw new IllegalArgumentException("Invalid Razorpay payment signature.");
        }

        // Server-side provider lookup outside DB locks
        Map<String, Object> fetched = gateway.fetchPayment(paymentId.trim());
        String fId = String.valueOf(fetched.getOrDefault("id", ""));
        String fOrder = String.valueOf(fetched.getOrDefault("orderId", ""));
        int fAmount = ((Number) fetched.getOrDefault("amount", -1)).intValue();
        String fCurrency = String.valueOf(fetched.getOrDefault("currency", ""));
        String fStatus = String.valueOf(fetched.getOrDefault("status", ""));
        String fMethod = String.valueOf(fetched.getOrDefault("method", "RAZORPAY")).toUpperCase(Locale.ROOT);

        int expectedPaise = Math.multiplyExact(snapshot.getTotalAmount(), 100);
        if (!paymentId.trim().equals(fId)
                || !snapshot.getRazorpayOrderId().equals(fOrder)
                || fAmount != expectedPaise
                || !"INR".equalsIgnoreCase(fCurrency)) {
            throw new IllegalArgumentException("Provider payment details do not match this booking order.");
        }
        if (!"captured".equalsIgnoreCase(fStatus)) {
            throw new IllegalStateException("Payment status is '" + fStatus + "' — booking is confirmed only after captured payment.");
        }

        Map<String, Object> result = tx.execute(s -> {
            Booking b = bookingRepo.findByIdForUpdate(bookingId).orElseThrow();
            if ("CONFIRMED".equals(b.getStatus())) {
                return Map.of("ok", true, "replayed", true, "booking", seatService.buildBookingView(b));
            }
            return finalizeCaptureLocked(b, paymentId.trim(), fMethod, "Razorpay " + fMethod);
        });

        // If late capture triggered refund-required state, submit refund cleanly outside the seat lock
        if (Boolean.TRUE.equals(result.get("refundRequired"))) {
            submitClaimedRefund(bookingId);
        }
        return result;
    }

    /** Exact raw-byte webhook verification + event deduplication + safe state transitions. */
    public Map<String, Object> handleRawWebhook(byte[] rawBytes, String signature, String eventIdHeader) {
        if (!gateway.isLiveConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Webhooks are unavailable while payments are " + gateway.mode() + ".");
        }
        if (signature == null || signature.isBlank() || !gateway.verifyWebhookSignature(rawBytes, signature)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid Razorpay webhook signature.");
        }

        JSONObject root = new JSONObject(new String(rawBytes, StandardCharsets.UTF_8));
        String eventType = root.optString("event", root.optString("eventType", ""));
        String eventId = (eventIdHeader != null && !eventIdHeader.isBlank())
                ? eventIdHeader.trim()
                : root.optString("id", sha256Hex(rawBytes));

        if (paymentEventRepo.existsById(eventId)) {
            return Map.of("status", "DUPLICATE_IGNORED", "eventId", eventId);
        }

        JSONObject payEntity = root.optJSONObject("payload") != null
                && root.getJSONObject("payload").optJSONObject("payment") != null
                ? root.getJSONObject("payload").getJSONObject("payment").optJSONObject("entity")
                : null;
        JSONObject rfndEntity = root.optJSONObject("payload") != null
                && root.getJSONObject("payload").optJSONObject("refund") != null
                ? root.getJSONObject("payload").getJSONObject("refund").optJSONObject("entity")
                : null;

        String orderId = payEntity != null ? payEntity.optString("order_id", "") : root.optString("orderId", "");
        String paymentId = payEntity != null ? payEntity.optString("id", "") : (rfndEntity != null ? rfndEntity.optString("payment_id", "") : root.optString("paymentId", ""));
        String refundId = rfndEntity != null ? rfndEntity.optString("id", "") : "";
        int amountPaise = payEntity != null ? payEntity.optInt("amount", -1) : -1;
        String currency = payEntity != null ? payEntity.optString("currency", "INR") : "INR";

        String payloadHash = sha256Hex(rawBytes);
        String[] pendingRefundBookingId = new String[1];

        Map<String, Object> outcome = tx.execute(status -> {
            if (paymentEventRepo.existsById(eventId)) {
                return Map.of("status", "DUPLICATE_IGNORED", "eventId", eventId);
            }
            PaymentEvent pe = new PaymentEvent();
            pe.setProviderEventId(eventId);
            pe.setProvider("RAZORPAY");
            pe.setEventType(eventType);
            pe.setOrderId(orderId.isBlank() ? null : orderId);
            pe.setPaymentId(paymentId.isBlank() ? null : paymentId);
            pe.setPayloadHash(payloadHash);
            pe.setStatus("PROCESSED");
            pe.setReceivedAt(Instant.now());
            paymentEventRepo.save(pe);

            if ("payment.captured".equals(eventType)) {
                Optional<Booking> bOpt = bookingRepo.findByRazorpayOrderIdForUpdate(orderId);
                if (bOpt.isEmpty()) {
                    pe.setStatus("UNMATCHED");
                    paymentEventRepo.save(pe);
                    return Map.of("status", "ORDER_NOT_FOUND", "eventId", eventId);
                }
                Booking b = bOpt.get();
                if (amountPaise >= 0 && (amountPaise != b.getTotalAmount() * 100 || !"INR".equalsIgnoreCase(currency))) {
                    pe.setStatus("AMOUNT_MISMATCH");
                    pe.setDetails("Expected " + (b.getTotalAmount() * 100) + " INR paise, got " + amountPaise + " " + currency);
                    paymentEventRepo.save(pe);
                    saga.audit(b.getId(), "WEBHOOK_AMOUNT_MISMATCH", "MANUAL_REVIEW", pe.getDetails());
                    return Map.of("status", "AMOUNT_MISMATCH", "eventId", eventId);
                }
                if ("CONFIRMED".equals(b.getStatus())) {
                    return Map.of("status", "ALREADY_CONFIRMED", "eventId", eventId);
                }
                Map<String, Object> res = finalizeCaptureLocked(b, paymentId, "RAZORPAY", "Razorpay Webhook Captured");
                if (Boolean.TRUE.equals(res.get("refundRequired"))) {
                    pendingRefundBookingId[0] = b.getId();
                    return Map.of("status", "LATE_CAPTURE_REFUND_QUEUED", "eventId", eventId);
                }
                return Map.of("status", "PROCESSED", "eventId", eventId, "bookingStatus", "CONFIRMED");
            }

            if ("payment.failed".equals(eventType)) {
                Optional<Booking> bOpt = bookingRepo.findByRazorpayOrderIdForUpdate(orderId);
                if (bOpt.isEmpty()) {
                    return Map.of("status", "ORDER_NOT_FOUND", "eventId", eventId);
                }
                Booking b = bOpt.get();
                // Late failure MUST NEVER downgrade a confirmed order!
                if ("CONFIRMED".equals(b.getStatus()) || "CANCELLED".equals(b.getStatus()) || "REFUNDED".equals(b.getStatus())) {
                    saga.audit(b.getId(), "LATE_FAILURE_IGNORED", "IGNORED", "Ignored late payment.failed after status=" + b.getStatus());
                    return Map.of("status", "IGNORED_LATE_FAILURE", "eventId", eventId, "bookingStatus", b.getStatus());
                }
                compensateFailureLocked(b, paymentId, "Payment failed webhook received.");
                return Map.of("status", "PROCESSED", "eventId", eventId, "bookingStatus", "FAILED_COMPENSATED");
            }

            if ("refund.processed".equals(eventType) || "refund.failed".equals(eventType)) {
                Optional<Payment> pOpt = !refundId.isBlank()
                        ? paymentRepo.findByRefundId(refundId)
                        : (!paymentId.isBlank() ? paymentRepo.findByGatewayPaymentId(paymentId) : Optional.empty());
                if (pOpt.isEmpty()) {
                    return Map.of("status", "PAYMENT_NOT_FOUND", "eventId", eventId);
                }
                Payment p = pOpt.get();
                boolean ok = "refund.processed".equals(eventType);
                p.setRefundStatus(ok ? "PROCESSED" : "FAILED");
                if (ok) p.setStatus("REFUNDED");
                if (!refundId.isBlank()) p.setRefundId(refundId);
                p.setUpdatedAt(Instant.now());
                paymentRepo.save(p);
                if (p.getBookingId() != null) {
                    bookingRepo.findByIdForUpdate(p.getBookingId()).ifPresent(b -> {
                        b.setRefundStatus(ok ? "PROCESSED" : "FAILED");
                        if (ok) {
                            b.setRefundedAmount(b.getTotalAmount());
                            if (!"CANCELLED".equals(b.getStatus())) b.setStatus("REFUNDED");
                        }
                        b.setUpdatedAt(Instant.now());
                        bookingRepo.save(b);
                        saga.audit(b.getId(), eventType.toUpperCase(Locale.ROOT), ok ? "OK" : "FAILED", "Refund " + refundId);
                    });
                }
                return Map.of("status", "PROCESSED", "eventId", eventId, "refundStatus", ok ? "PROCESSED" : "FAILED");
            }

            return Map.of("status", "IGNORED_EVENT_TYPE", "eventId", eventId, "eventType", eventType);
        });

        if (pendingRefundBookingId[0] != null) {
            submitClaimedRefund(pendingRefundBookingId[0]);
        }
        return outcome;
    }

    /** Full pre-show cancellation only when all tickets remain ACTIVE and owned by purchaser. */
    public Map<String, Object> cancelBooking(String bookingId, String requesterUserId, boolean isAdmin) {
        String refundBookingId = tx.execute(status -> {
            Booking b = bookingRepo.findByIdForUpdate(bookingId)
                    .orElseThrow(() -> new NoSuchElementException("Booking not found."));
            if (!isAdmin && !requesterUserId.equals(b.getUserId())) {
                throw new SecurityException("Only the booking owner can cancel this booking.");
            }
            if (!"CONFIRMED".equals(b.getStatus())) {
                throw new IllegalStateException("Only CONFIRMED bookings can be cancelled (current: " + b.getStatus() + ").");
            }
            Showtime st = showtimeRepo.findById(b.getShowtimeId()).orElseThrow();
            Instant now = Instant.now();
            if (st.getStartTime() != null && !st.getStartTime().isAfter(now)) {
                throw new IllegalStateException("Bookings cannot be cancelled after the show has started.");
            }

            List<Ticket> tickets = ticketRepo.findByBookingIdForUpdate(b.getId());
            if (tickets.isEmpty()) {
                throw new IllegalStateException("No issued tickets found for this booking.");
            }
            for (Ticket t : tickets) {
                if (!"ACTIVE".equals(t.getStatus())) {
                    throw new IllegalStateException("Cannot cancel booking: ticket " + t.getSeatLabel() + " is " + t.getStatus() + ".");
                }
                if (!b.getUserId().equals(t.getOwnerUserId())) {
                    throw new IllegalStateException("Cannot cancel booking: ticket " + t.getSeatLabel() + " was transferred to another account.");
                }
            }

            List<String> seatIds = tickets.stream().map(Ticket::getSeatId).sorted().toList();
            List<Seat> seats = seatRepo.findForUpdate(b.getShowtimeId(), seatIds);
            for (Ticket t : tickets) {
                t.setStatus("CANCELLED");
                t.setCancelledAt(now);
                t.setRefundAmount(t.getSeatPrice());
                ticketRepo.save(t);
            }
            for (Seat s : seats) {
                s.setStatus("AVAILABLE");
                s.setBookingId(null);
                s.setLockedBy(null);
                s.setLockToken(null);
                s.setLockExpiresAt(null);
                seatRepo.save(s);
            }

            b.setStatus("CANCELLED");
            b.setRefundClaimedAt(now);
            b.setUpdatedAt(now);
            boolean autoRefundable = "DEMO".equals(b.getProviderMode())
                    || "TEST".equals(b.getProviderMode())
                    || "LIVE".equals(b.getProviderMode());
            b.setRefundStatus(autoRefundable ? "PENDING" : "MANUAL_REVIEW");
            bookingRepo.save(b);

            paymentRepo.findByBookingId(b.getId()).ifPresent(p -> {
                p.setRefundStatus(b.getRefundStatus());
                p.setUpdatedAt(now);
                paymentRepo.save(p);
            });

            // Reverse referral qualification if this was the qualifying booking
            referralRepo.findByReferredUserId(b.getUserId()).ifPresent(ref -> {
                if (ref.isQualified() && b.getId().equals(ref.getQualifiedBookingId())) {
                    ref.setQualified(false);
                    ref.setQualifiedBookingId(null);
                    ref.setQualifiedAt(null);
                    referralRepo.save(ref);
                }
            });

            saga.audit(b.getId(), "BOOKING_CANCELLED", "OK",
                    "Invalidated " + tickets.size() + " ticket(s), released seats, refund=" + b.getRefundStatus());
            saga.enqueue("BOOKING", b.getId(), "BOOKING_CANCELLED", "booking.events",
                    "{\"bookingId\":\"" + b.getId() + "\",\"refundStatus\":\"" + b.getRefundStatus() + "\"}");
            saga.notifyUser(b.getUserId(), "Booking Cancelled: " + b.getBookingRef(),
                    autoRefundable
                            ? "Full refund of ₹" + b.getTotalAmount() + " initiated (" + b.getProviderMode() + ")."
                            : "Tickets cancelled and seats released. Historical record queued for manual refund review.");
            ws.broadcast("seats_released", Map.of("showtimeId", b.getShowtimeId(), "count", seats.size()));
            return autoRefundable ? b.getId() : null;
        });

        if (refundBookingId != null) {
            submitClaimedRefund(refundBookingId);
        }

        Booking finalBooking = bookingRepo.findById(bookingId).orElseThrow();
        return Map.of("ok", true, "booking", seatService.buildBookingView(finalBooking));
    }

    /** Executes provider refund OUTSIDE the seat DB transaction after transactional claim. */
    private void submitClaimedRefund(String bookingId) {
        Booking b = bookingRepo.findById(bookingId).orElse(null);
        if (b == null) return;
        if (!"PENDING".equals(b.getRefundStatus())) return;
        if ("LEGACY".equals(b.getProviderMode()) || "SAMPLE".equals(b.getProviderMode())) return;

        // Mark SUBMITTED first so ambiguous failures are never blindly double-refunded
        tx.executeWithoutResult(s -> bookingRepo.findByIdForUpdate(bookingId).ifPresent(lock -> {
            if ("PENDING".equals(lock.getRefundStatus())) {
                lock.setRefundStatus("SUBMITTED");
                lock.setRefundClaimedAt(Instant.now());
                lock.setUpdatedAt(Instant.now());
                bookingRepo.save(lock);
                paymentRepo.findByBookingId(bookingId).ifPresent(p -> {
                    p.setRefundStatus("SUBMITTED");
                    p.setUpdatedAt(Instant.now());
                    paymentRepo.save(p);
                });
            }
        }));

        String pmtId = b.getRazorpayPaymentId();
        if (pmtId == null || pmtId.isBlank() || gateway.isDisabled()) {
            markRefundOutcome(bookingId, null, "MANUAL_REVIEW", false, "Missing payment ID or gateway disabled.");
            return;
        }
        try {
            Map<String, Object> rf = gateway.createRefund(pmtId, b.getTotalAmount(), b.getBookingRef());
            String refundId = String.valueOf(rf.get("refundId"));
            String rStatus = String.valueOf(rf.getOrDefault("status", "pending"));
            boolean settled = "processed".equalsIgnoreCase(rStatus);
            markRefundOutcome(bookingId, refundId, settled ? "PROCESSED" : "SUBMITTED", settled, "Refund " + refundId + " (" + rStatus + ")");
        } catch (RuntimeException ex) {
            log.warn("Refund submission failed for booking {}: {}", bookingId, ex.getMessage());
            markRefundOutcome(bookingId, null, "FAILED", false, "Refund submission failed; queued for reconciliation review.");
        }
    }

    private void markRefundOutcome(String bookingId, String refundId, String refundStatus, boolean settled, String detail) {
        tx.executeWithoutResult(s -> bookingRepo.findByIdForUpdate(bookingId).ifPresent(b -> {
            b.setRefundStatus(refundStatus);
            if (settled) {
                b.setRefundedAmount(b.getTotalAmount());
            }
            b.setUpdatedAt(Instant.now());
            bookingRepo.save(b);
            paymentRepo.findByBookingId(bookingId).ifPresent(p -> {
                if (refundId != null && !refundId.isBlank()) p.setRefundId(refundId);
                p.setRefundStatus(refundStatus);
                if (settled) {
                    p.setStatus("REFUNDED");
                    p.setRefundedAmount(b.getTotalAmount());
                }
                p.setUpdatedAt(Instant.now());
                paymentRepo.save(p);
            });
            saga.audit(bookingId, "REFUND_" + refundStatus, settled ? "OK" : refundStatus, detail);
        }));
    }

    private Map<String, Object> finalizeCaptureLocked(Booking b, String paymentId, String method, String masked) {
        Instant now = Instant.now();
        List<String> heldIds = SeatLockBookingService.deserializeIds(b.getHeldIds());
        Collections.sort(heldIds);
        List<Seat> seats = heldIds.isEmpty()
                ? List.of()
                : seatRepo.findForUpdate(b.getShowtimeId(), heldIds);

        // Verify seats weren't reallocated to another booking after expiry (late capture protection!)
        boolean seatsReallocated = seats.size() != heldIds.size();
        for (Seat s : seats) {
            if ("BOOKED".equals(s.getStatus()) && !b.getId().equals(s.getBookingId())) {
                seatsReallocated = true;
                break;
            }
            if ("LOCKED".equals(s.getStatus()) && s.getBookingId() != null && !b.getId().equals(s.getBookingId())) {
                seatsReallocated = true;
                break;
            }
            if ("LOCKED".equals(s.getStatus()) && s.getLockExpiresAt() != null && s.getLockExpiresAt().isAfter(now)
                    && !b.getUserId().equals(s.getLockedBy())) {
                seatsReallocated = true;
                break;
            }
        }

        Payment p = paymentRepo.findByBookingId(b.getId()).orElseGet(() -> {
            Payment np = new Payment();
            np.setId("pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
            np.setBookingId(b.getId());
            np.setUserId(b.getUserId());
            np.setAmount(b.getTotalAmount());
            np.setCurrency("INR");
            np.setProviderMode(b.getProviderMode());
            np.setCreatedAt(now);
            return np;
        });
        p.setGatewayPaymentId(paymentId);
        p.setMethod(method);
        p.setMaskedInstrument(masked);
        p.setUpdatedAt(now);

        if (seatsReallocated) {
            // Keep the new owner's inventory intact; queue late payment for full refund!
            p.setStatus("CAPTURED_LATE");
            p.setRefundStatus("PENDING");
            paymentRepo.save(p);

            b.setStatus("REFUND_REQUIRED");
            b.setRazorpayPaymentId(paymentId);
            b.setRefundStatus("PENDING");
            b.setFailureReason("Payment arrived after seat hold expired and seats were reallocated. Full refund queued.");
            b.setUpdatedAt(now);
            bookingRepo.save(b);

            saga.audit(b.getId(), "LATE_CAPTURE_REFUND_QUEUED", "REFUND_PENDING",
                    "Kept reallocated seats intact; queued refund for late payment " + paymentId);
            saga.notifyUser(b.getUserId(), "Refund Queued: " + b.getBookingRef(),
                    "Your payment arrived after the hold expired and another guest booked the seat(s). A full refund of ₹" + b.getTotalAmount() + " has been queued.");
            return Map.of("ok", false, "refundRequired", true, "status", 409,
                    "error", "Payment captured after seat reallocation; full refund queued automatically.");
        }

        p.setStatus("SUCCEEDED");
        paymentRepo.save(p);

        b.setStatus("CONFIRMED");
        b.setRazorpayPaymentId(paymentId);
        b.setUpdatedAt(now);
        bookingRepo.save(b);

        Showtime st = showtimeRepo.findById(b.getShowtimeId()).orElseThrow();
        EventEntity ev = eventRepo.findById(b.getEventId()).orElseThrow();
        List<String> lockKeys = new ArrayList<>();
        List<Ticket> minted = new ArrayList<>();
        for (Seat s : seats) {
            String prevToken = s.getLockToken();
            s.setStatus("BOOKED");
            s.setLockedBy(null);
            s.setLockToken(null);
            s.setLockExpiresAt(null);
            s.setBookingId(b.getId());
            seatRepo.save(s);
            if (prevToken != null) {
                store.releaseMultiLock(List.of("lock:seat:" + b.getShowtimeId() + ":" + s.getId()), prevToken);
            }
            lockKeys.add("lock:seat:" + b.getShowtimeId() + ":" + s.getId());

            Ticket t = new Ticket();
            t.setId("tkt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
            t.setBookingId(b.getId());
            t.setShowtimeId(b.getShowtimeId());
            t.setSeatId(s.getId());
            t.setOwnerUserId(b.getUserId());
            t.setSeatLabel(s.getSeatLabel());
            t.setZone(s.getZone());
            t.setSeatPrice(s.getPrice());
            t.setTicketCode(b.getBookingRef() + "-" + s.getSeatLabel());
            t.setQrPayload(qrService.signPayload(t.getTicketCode(), b.getShowtimeId(), s.getSeatLabel(), 1));
            t.setStatus("ACTIVE");
            t.setExpiresAt(st.getEndTime() != null ? st.getEndTime().plusSeconds(3600) : now.plus(Duration.ofHours(24)));
            t.setCreatedAt(now);
            ticketRepo.save(t);
            minted.add(t);
        }

        // Qualify referral on first eligible confirmed booking
        if (REWARD_ELIGIBLE_MODES.contains(b.getProviderMode())) {
            referralRepo.findByReferredUserId(b.getUserId()).ifPresent(ref -> {
                if (!ref.isQualified()) {
                    ref.setQualified(true);
                    ref.setQualifiedBookingId(b.getId());
                    ref.setQualifiedAt(now);
                    referralRepo.save(ref);
                }
            });
        }

        saga.audit(b.getId(), "PAYMENT_VERIFIED", "OK", "Payment " + paymentId + " captured ₹" + b.getTotalAmount() + " (" + b.getProviderMode() + ")");
        saga.audit(b.getId(), "TICKETS_MINTED", "OK", "Issued " + minted.size() + " signed QR ticket(s)");
        saga.enqueue("BOOKING", b.getId(), "BOOKING_CONFIRMED", "booking.events",
                new JSONObject(Map.of("bookingId", b.getId(), "bookingRef", b.getBookingRef(), "total", b.getTotalAmount(), "mode", b.getProviderMode())).toString());
        saga.notifyUser(b.getUserId(), "Booking Confirmed: " + ev.getTitle(),
                "Ref " + b.getBookingRef() + " · " + minted.size() + " seat(s) confirmed (" + b.getProviderMode() + ").");
        userRepo.findById(b.getUserId()).ifPresent(u -> emailService.sendAfterCommit(
                u.getEmail(),
                "BookMySeat AI Ticket Confirmed — " + b.getBookingRef(),
                "Event: " + ev.getTitle() + "\nRef: " + b.getBookingRef() + "\nSeats: "
                        + String.join(", ", minted.stream().map(Ticket::getSeatLabel).toList())
                        + "\nTotal: INR " + b.getTotalAmount() + " (" + b.getProviderMode() + ")"
        ));
        if (b.getGroupBookingId() != null && !b.getGroupBookingId().isBlank()) {
            GroupBookingService gs = groupServiceProvider.getIfAvailable();
            if (gs != null) gs.refreshGroupMemberStatus(b.getGroupBookingId(), b.getUserId(), "PAID");
        }

        metrics.increment("bms_bookings_confirmed_total");
        ws.broadcast("seats_booked", Map.of("showtimeId", b.getShowtimeId(), "count", minted.size()));
        return Map.of("ok", true, "replayed", false, "booking", seatService.buildBookingView(b, minted, ev, st));
    }

    private void compensateFailureLocked(Booking b, String paymentId, String reason) {
        Instant now = Instant.now();
        b.setStatus("FAILED_COMPENSATED");
        if (paymentId != null && !paymentId.isBlank()) b.setRazorpayPaymentId(paymentId);
        b.setFailureReason(reason);
        b.setUpdatedAt(now);
        bookingRepo.save(b);

        paymentRepo.findByBookingId(b.getId()).ifPresent(p -> {
            if (!"SUCCEEDED".equals(p.getStatus())) {
                p.setStatus("FAILED");
                if (paymentId != null && !paymentId.isBlank()) p.setGatewayPaymentId(paymentId);
                p.setFailureReason(reason);
                p.setUpdatedAt(now);
                paymentRepo.save(p);
            }
        });

        List<String> heldIds = SeatLockBookingService.deserializeIds(b.getHeldIds());
        if (!heldIds.isEmpty()) {
            Collections.sort(heldIds);
            List<Seat> seats = seatRepo.findForUpdate(b.getShowtimeId(), heldIds);
            for (Seat s : seats) {
                if ("LOCKED".equals(s.getStatus()) && b.getId().equals(s.getBookingId())) {
                    String tok = s.getLockToken();
                    s.setStatus("AVAILABLE");
                    s.setLockedBy(null);
                    s.setLockToken(null);
                    s.setLockExpiresAt(null);
                    s.setBookingId(null);
                    seatRepo.save(s);
                    if (tok != null) store.releaseMultiLock(List.of("lock:seat:" + b.getShowtimeId() + ":" + s.getId()), tok);
                }
            }
        }
        if (b.getGroupBookingId() != null && !b.getGroupBookingId().isBlank()) {
            GroupBookingService gs = groupServiceProvider.getIfAvailable();
            if (gs != null) gs.refreshGroupMemberStatus(b.getGroupBookingId(), b.getUserId(), "FAILED");
        }
        saga.audit(b.getId(), "COMPENSATION_EXECUTED", "COMPENSATED", reason);
        saga.enqueue("BOOKING", b.getId(), "BOOKING_COMPENSATED", "payment.events",
                new JSONObject(Map.of("bookingId", b.getId(), "reason", reason)).toString());
        metrics.increment("bms_payments_failed_total");
        metrics.increment("bms_bookings_failed_total");
        ws.broadcast("seats_released", Map.of("showtimeId", b.getShowtimeId()));
    }

    private void releaseFailedOrderBinding(String bookingId, String showtimeId, List<String> seatIds, String lockToken, String reason) {
        tx.executeWithoutResult(s -> bookingRepo.findByIdForUpdate(bookingId).ifPresent(b -> {
            b.setStatus("FAILED_COMPENSATED");
            b.setFailureReason(reason);
            b.setUpdatedAt(Instant.now());
            bookingRepo.save(b);
            List<Seat> seats = seatRepo.findForUpdate(showtimeId, seatIds);
            for (Seat seat : seats) {
                if ("LOCKED".equals(seat.getStatus()) && bookingId.equals(seat.getBookingId())) {
                    seat.setBookingId(null);
                    seatRepo.save(seat);
                }
            }
            saga.audit(bookingId, "ORDER_CREATE_FAILED", "FAILED", "Unbound seats while keeping hold intact: " + reason);
        }));
    }

    @Scheduled(fixedDelay = 10000)
    @Transactional
    public void expirePendingBookings() {
        List<Booking> expired = bookingRepo.findExpiredPendingBookings(Instant.now());
        for (Booking b : expired) {
            bookingRepo.findByIdForUpdate(b.getId()).ifPresent(this::expireSinglePendingBookingLocked);
        }
    }

    private void expireSinglePendingBookingLocked(Booking b) {
        if (!"PENDING_PAYMENT".equals(b.getStatus())) return;
        compensateFailureLocked(b, null, "Seat hold expired before payment verification.");
        b.setStatus("EXPIRED");
        bookingRepo.save(b);
    }

    public Map<String, Object> myPayments(String userId, int page) {
        int safePage = Math.max(0, page);
        Page<Payment> res = paymentRepo.findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(safePage, 20));
        return Map.of(
                "payments", res.getContent(),
                "page", safePage,
                "size", 20,
                "total", res.getTotalElements(),
                "hasMore", res.hasNext()
        );
    }

    private Map<String, Object> buildCheckoutPayload(Booking b, boolean replayed) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("replayed", replayed);
        out.put("status", replayed ? 200 : 201);
        out.put("bookingId", b.getId());
        out.put("bookingRef", b.getBookingRef());
        out.put("bookingStatus", b.getStatus());
        out.put("orderId", b.getRazorpayOrderId());
        out.put("amountInr", b.getTotalAmount());
        out.put("amountPaise", b.getTotalAmount() * 100);
        out.put("currency", "INR");
        out.put("mode", b.getProviderMode());
        out.put("razorpayKeyId", gateway.getPublicKeyId());
        out.put("holdUntil", b.getHoldUntil());
        out.put("subtotal", b.getSubtotal());
        out.put("discount", b.getDiscount());
        out.put("convenienceFee", b.getConvenienceFee());
        out.put("gstAmount", b.getGstAmount());
        out.put("promoCode", b.getPromoCode());
        if ("CONFIRMED".equals(b.getStatus())) {
            out.put("booking", seatService.buildBookingView(b));
        }
        return out;
    }

    private Map<String, Object> computeServerTelemetry(String userId) {
        Instant now = Instant.now();
        List<Booking> recent = bookingRepo.findByUserIdOrderByCreatedAtDesc(userId);
        long last10m = recent.stream().filter(b -> b.getCreatedAt() != null && b.getCreatedAt().isAfter(now.minusSeconds(600))).count();
        long payFails1h = recent.stream().filter(b -> "FAILED_COMPENSATED".equals(b.getStatus())
                && b.getCreatedAt() != null && b.getCreatedAt().isAfter(now.minusSeconds(3600))).count();
        long ageDays = userRepo.findById(userId)
                .map(u -> Math.max(1L, Duration.between(u.getCreatedAt(), now).toDays()))
                .orElse(1L);
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("bookingsLast10m", last10m);
        t.put("paymentFailuresLast1h", payFails1h);
        t.put("distinctIps24h", 1);
        t.put("requestsPerMin", Math.max(1, last10m * 2));
        t.put("accountAgeDays", ageDays);
        t.put("avgCheckoutMs", 18000);
        t.put("cardAttemptsLast1h", Math.max(1, payFails1h + 1));
        t.put("isVpnOrProxy", false);
        return t;
    }

    private String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(bytes);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte x : digest) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 failed", e);
        }
    }
}
