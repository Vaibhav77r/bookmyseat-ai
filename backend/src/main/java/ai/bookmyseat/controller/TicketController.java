package ai.bookmyseat.controller;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.PdfTicketService;
import ai.bookmyseat.service.QrTicketService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/tickets")
public class TicketController {
    public record VerifyRequest(@NotBlank(message = "tokenOrCode is required.") String tokenOrCode, boolean checkIn, String gate) {}
    public record TransferRequest(@NotBlank(message = "toEmail is required.") @Email(message = "Valid recipient email required.") String toEmail) {}

    private final TicketRepository ticketRepo;
    private final BookingRepository bookingRepo;
    private final EventRepository eventRepo;
    private final ShowtimeRepository showtimeRepo;
    private final VenueRepository venueRepo;
    private final TicketCheckInRepository checkInRepo;
    private final TicketTransferRepository transferRepo;
    private final QrTicketService qrService;
    private final PdfTicketService pdfService;

    public TicketController(
            TicketRepository ticketRepo, BookingRepository bookingRepo, EventRepository eventRepo,
            ShowtimeRepository showtimeRepo, VenueRepository venueRepo, TicketCheckInRepository checkInRepo,
            TicketTransferRepository transferRepo, QrTicketService qrService, PdfTicketService pdfService) {
        this.ticketRepo = ticketRepo;
        this.bookingRepo = bookingRepo;
        this.eventRepo = eventRepo;
        this.showtimeRepo = showtimeRepo;
        this.venueRepo = venueRepo;
        this.checkInRepo = checkInRepo;
        this.transferRepo = transferRepo;
        this.qrService = qrService;
        this.pdfService = pdfService;
    }

    @GetMapping("/me")
    public Map<String, Object> myTickets(@RequestParam(defaultValue = "0") int page, Authentication auth) {
        int safePage = Math.max(0, page);
        Page<Ticket> res = ticketRepo.findByOwnerUserIdOrderByCreatedAtDesc(auth.getName(), PageRequest.of(safePage, 20));
        List<Ticket> items = res.getContent();

        // Batch fetch showtimes, events, bookings, venues (no N+1!)
        Set<String> stIds = items.stream().map(Ticket::getShowtimeId).collect(Collectors.toSet());
        Set<String> bkIds = items.stream().map(Ticket::getBookingId).collect(Collectors.toSet());
        Map<String, Showtime> shows = showtimeRepo.findAllById(stIds).stream().collect(Collectors.toMap(Showtime::getId, s -> s));
        Set<String> evIds = shows.values().stream().map(Showtime::getEventId).collect(Collectors.toSet());
        Set<String> venIds = shows.values().stream().map(Showtime::getVenueId).collect(Collectors.toSet());
        Map<String, EventEntity> events = eventRepo.findAllById(evIds).stream().collect(Collectors.toMap(EventEntity::getId, e -> e));
        Map<String, Venue> venues = venueRepo.findAllById(venIds).stream().collect(Collectors.toMap(Venue::getId, v -> v));
        Map<String, Booking> bookings = bookingRepo.findAllById(bkIds).stream().collect(Collectors.toMap(Booking::getId, b -> b));

        List<Map<String, Object>> out = items.stream().map(t -> {
            Showtime st = shows.get(t.getShowtimeId());
            EventEntity ev = st != null ? events.get(st.getEventId()) : null;
            Venue v = st != null ? venues.get(st.getVenueId()) : null;
            Booking b = bookings.get(t.getBookingId());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("bookingId", t.getBookingId());
            m.put("bookingRef", b != null ? b.getBookingRef() : "");
            m.put("providerMode", b != null ? b.getProviderMode() : "LEGACY");
            m.put("ticketCode", t.getTicketCode());
            m.put("seatLabel", t.getSeatLabel());
            m.put("zone", t.getZone());
            m.put("seatPrice", t.getSeatPrice());
            m.put("status", t.getStatus());
            m.put("qrPayload", t.getQrPayload());
            m.put("qrDataUrl", qrService.renderQrBase64Png(t.getQrPayload()));
            m.put("eventTitle", ev != null ? ev.getTitle() : "");
            m.put("posterUrl", ev != null ? ev.getPosterUrl() : "/posters/solaris-drift.svg");
            m.put("venueName", v != null ? v.getName() : "");
            m.put("city", v != null ? v.getCity() : "");
            m.put("showtimeStart", st != null ? st.getStartTime() : null);
            m.put("checkedInAt", t.getCheckedInAt());
            return m;
        }).toList();

        return Map.of("tickets", out, "page", safePage, "size", 20, "total", res.getTotalElements(), "hasMore", res.hasNext());
    }

    @PostMapping("/verify")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public Map<String, Object> verify(@Valid @RequestBody VerifyRequest body, Authentication auth) {
        String gate = (body.gate() == null || body.gate().isBlank()) ? "Gate A" : body.gate().trim();
        return qrService.verifyAndOptionallyCheckIn(body.tokenOrCode(), body.checkIn(), auth.getName(), gate);
    }

    @PostMapping("/{id}/transfer")
    public Map<String, Object> transfer(@PathVariable String id, @Valid @RequestBody TransferRequest body, Authentication auth) {
        return qrService.transferTicket(id, auth.getName(), body.toEmail().trim());
    }

    @GetMapping("/{id}/history")
    public Map<String, Object> history(@PathVariable String id, Authentication auth) {
        Ticket t = ticketRepo.findById(id).orElseThrow(() -> new NoSuchElementException("Ticket not found."));
        boolean isStaff = isStaff(auth);
        if (!isStaff && !auth.getName().equals(t.getOwnerUserId())) {
            throw new SecurityException("Only the ticket owner or staff can view ticket audit history.");
        }
        return Map.of(
                "ticket", t,
                "checkIns", checkInRepo.findByTicketIdOrderByCheckedInAtDesc(id),
                "transfers", transferRepo.findByTicketIdOrderByCreatedAtDesc(id)
        );
    }

    @GetMapping("/{id}/pdf")
    public ResponseEntity<byte[]> downloadPdf(@PathVariable String id, Authentication auth) {
        Ticket t = ticketRepo.findById(id).orElseThrow(() -> new NoSuchElementException("Ticket not found."));
        if (!isStaff(auth) && !auth.getName().equals(t.getOwnerUserId())) {
            throw new SecurityException("Only the ticket owner can download this PDF pass.");
        }
        Booking b = bookingRepo.findById(t.getBookingId()).orElse(null);
        Showtime st = showtimeRepo.findById(t.getShowtimeId()).orElse(null);
        EventEntity ev = st != null ? eventRepo.findById(st.getEventId()).orElse(null) : null;
        Venue v = st != null ? venueRepo.findById(st.getVenueId()).orElse(null) : null;
        byte[] pdf = pdfService.renderTicketPdf(t, b, ev, st, v);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + t.getTicketCode() + ".pdf\"")
                .body(pdf);
    }

    private boolean isStaff(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()) || "ROLE_ORGANIZER".equals(a.getAuthority()));
    }
}
