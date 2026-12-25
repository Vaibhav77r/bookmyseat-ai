package ai.bookmyseat.controller;

import ai.bookmyseat.entity.Booking;
import ai.bookmyseat.repository.BookingAuditLogRepository;
import ai.bookmyseat.repository.BookingRepository;
import ai.bookmyseat.service.CheckoutService;
import ai.bookmyseat.service.PaymentGatewayService;
import ai.bookmyseat.service.SeatLockBookingService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class BookingController {
    public record HoldRequest(
            @NotBlank(message = "showtimeId is required.") String showtimeId,
            @NotEmpty(message = "Select at least one seat.") @Size(min = 1, max = 10, message = "Select 1 to 10 seats.") List<String> seatIds,
            @NotBlank(message = "lockToken is required.") @Size(min = 8, max = 96) String lockToken,
            Long ttlSeconds
    ) {}

    public record CheckoutRequest(
            @NotBlank(message = "showtimeId is required.") String showtimeId,
            @NotEmpty(message = "Select at least one seat.") @Size(min = 1, max = 10) List<String> seatIds,
            @NotBlank(message = "lockToken is required.") String lockToken,
            @Size(max = 32) String promoCode
    ) {}

    public record DemoPaymentRequest(
            @NotBlank(message = "bookingId is required.") String bookingId,
            String outcome,
            String paymentMethod
    ) {}

    public record VerifyPaymentRequest(
            @NotBlank(message = "bookingId is required.") String bookingId,
            @NotBlank(message = "paymentId is required.") String paymentId,
            @NotBlank(message = "signature is required.") String signature
    ) {}

    private final SeatLockBookingService seatService;
    private final CheckoutService checkoutService;
    private final BookingRepository bookingRepo;
    private final BookingAuditLogRepository auditRepo;
    private final PaymentGatewayService paymentGateway;

    public BookingController(
            SeatLockBookingService seatService,
            CheckoutService checkoutService,
            BookingRepository bookingRepo,
            BookingAuditLogRepository auditRepo,
            PaymentGatewayService paymentGateway) {
        this.seatService = seatService;
        this.checkoutService = checkoutService;
        this.bookingRepo = bookingRepo;
        this.auditRepo = auditRepo;
        this.paymentGateway = paymentGateway;
    }

    @PostMapping("/seats/lock")
    public ResponseEntity<Map<String, Object>> lockSeats(@Valid @RequestBody HoldRequest body, Authentication auth) {
        Map<String, Object> res = seatService.lockSeats(body.showtimeId(), body.seatIds(), auth.getName(), body.lockToken(), body.ttlSeconds());
        return ResponseEntity.status(((Number) res.getOrDefault("status", 200)).intValue()).body(res);
    }

    @DeleteMapping("/seats/lock")
    public ResponseEntity<Map<String, Object>> releaseSeats(@Valid @RequestBody HoldRequest body, Authentication auth) {
        return ResponseEntity.ok(seatService.releaseSeats(body.showtimeId(), body.seatIds(), auth.getName(), body.lockToken()));
    }

    @PostMapping("/bookings")
    public ResponseEntity<Map<String, Object>> createBooking(
            @Valid @RequestBody CheckoutRequest body,
            @RequestHeader(value = "Idempotency-Key", required = false) String idemHeader,
            Authentication auth) {
        Map<String, Object> res = checkoutService.initiateCheckout(
                auth.getName(), body.showtimeId(), body.seatIds(), body.lockToken(), idemHeader, body.promoCode(), null
        );
        return ResponseEntity.status(((Number) res.getOrDefault("status", 201)).intValue()).body(res);
    }

    @GetMapping("/bookings/me")
    public Map<String, Object> myBookings(@RequestParam(defaultValue = "0") int page, Authentication auth) {
        int safePage = Math.max(0, page);
        Page<Booking> res = bookingRepo.findByUserIdOrderByCreatedAtDesc(auth.getName(), PageRequest.of(safePage, 20));
        List<Map<String, Object>> list = res.getContent().stream().map(seatService::buildBookingView).toList();
        return Map.of(
                "bookings", list,
                "page", safePage,
                "size", 20,
                "total", res.getTotalElements(),
                "hasMore", res.hasNext()
        );
    }

    @GetMapping("/bookings/{id}/audit")
    public Map<String, Object> bookingAudit(@PathVariable String id, Authentication auth) {
        Booking b = bookingRepo.findById(id).orElseThrow(() -> new NoSuchElementException("Booking not found."));
        boolean isStaff = hasAnyRole(auth, "ROLE_ADMIN", "ROLE_ORGANIZER");
        if (!isStaff && !auth.getName().equals(b.getUserId())) {
            throw new SecurityException("Only the booking owner or staff can view this audit log.");
        }
        return Map.of("booking", b, "sagaAuditLog", auditRepo.findByBookingIdOrderByCreatedAtAsc(id));
    }

    @PostMapping("/bookings/{id}/cancel")
    public ResponseEntity<Map<String, Object>> cancelBooking(@PathVariable String id, Authentication auth) {
        boolean isAdmin = hasAnyRole(auth, "ROLE_ADMIN");
        return ResponseEntity.ok(checkoutService.cancelBooking(id, auth.getName(), isAdmin));
    }

    @GetMapping("/payments/config")
    public Map<String, Object> paymentConfig() {
        return paymentGateway.publicConfig();
    }

    @GetMapping("/payments/me")
    public Map<String, Object> myPayments(@RequestParam(defaultValue = "0") int page, Authentication auth) {
        return checkoutService.myPayments(auth.getName(), page);
    }

    @PostMapping("/payments/demo")
    public ResponseEntity<Map<String, Object>> demoPayment(@Valid @RequestBody DemoPaymentRequest body, Authentication auth) {
        Map<String, Object> res = checkoutService.settleDemoPayment(auth.getName(), body.bookingId(), body.outcome(), body.paymentMethod());
        int code = res.get("status") instanceof Number n ? n.intValue() : 200;
        return ResponseEntity.status(code).body(res);
    }

    @PostMapping("/payments/verify")
    public ResponseEntity<Map<String, Object>> verifyPayment(@Valid @RequestBody VerifyPaymentRequest body, Authentication auth) {
        boolean isAdmin = hasAnyRole(auth, "ROLE_ADMIN");
        Map<String, Object> res = checkoutService.verifyCheckoutPayment(
                auth.getName(), isAdmin, body.bookingId(), body.paymentId(), body.signature()
        );
        int code = res.get("status") instanceof Number n ? n.intValue() : 200;
        return ResponseEntity.status(code).body(res);
    }

    /** Reads exact raw request bytes before JSON parsing for authentic HMAC-SHA256 webhook verification. */
    @PostMapping("/payments/webhook")
    public ResponseEntity<Map<String, Object>> paymentWebhook(
            HttpServletRequest request,
            @RequestHeader(value = "X-Razorpay-Signature", required = false) String sig,
            @RequestHeader(value = "X-Razorpay-Event-Id", required = false) String eventId) throws IOException {
        byte[] rawBytes = request.getInputStream().readAllBytes();
        return ResponseEntity.ok(checkoutService.handleRawWebhook(rawBytes, sig, eventId));
    }

    private boolean hasAnyRole(Authentication auth, String... roles) {
        if (auth == null) return false;
        Set<String> set = Set.of(roles);
        return auth.getAuthorities().stream().anyMatch(a -> set.contains(a.getAuthority()));
    }
}
