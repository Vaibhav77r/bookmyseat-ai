package ai.bookmyseat.controller;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.DiscoveryService;
import ai.bookmyseat.service.SeatLockBookingService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class EventController {
    public record ReviewRequest(
            @Min(value = 1, message = "Rating must be between 1 and 5.") @Max(value = 5, message = "Rating must be between 1 and 5.") int rating,
            @NotBlank(message = "Comment is required.") @Size(max = 1200, message = "Comment must be 1,200 characters or fewer.") String comment
    ) {}

    private final EventRepository eventRepo;
    private final ShowtimeRepository showtimeRepo;
    private final VenueRepository venueRepo;
    private final SeatRepository seatRepo;
    private final SeatLockBookingService bookingService;
    private final DiscoveryService discovery;

    public EventController(EventRepository eventRepo, ShowtimeRepository showtimeRepo,
                           VenueRepository venueRepo, SeatRepository seatRepo,
                           SeatLockBookingService bookingService, DiscoveryService discovery) {
        this.eventRepo = eventRepo;
        this.showtimeRepo = showtimeRepo;
        this.venueRepo = venueRepo;
        this.seatRepo = seatRepo;
        this.bookingService = bookingService;
        this.discovery = discovery;
    }

    @GetMapping("/events")
    public Map<String, Object> listEvents(
            @RequestParam(defaultValue = "all") String category,
            @RequestParam(required = false) String city,
            @RequestParam(required = false) String language,
            @RequestParam(required = false) Integer maxPrice,
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size,
            Authentication auth) {
        String viewer = auth != null ? auth.getName() : null;
        return discovery.listEvents(category, city, language, maxPrice, q, page, size, viewer);
    }

    @GetMapping("/ai/search")
    public Map<String, Object> aiSearch(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(required = false) String city,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "24") int size,
            Authentication auth) {
        String viewer = auth != null ? auth.getName() : null;
        return discovery.listEvents(null, city, null, null, q, page, size, viewer);
    }

    @GetMapping("/events/{idOrSlug}")
    public Map<String, Object> getEvent(@PathVariable String idOrSlug, Authentication auth) {
        return discovery.getEventDetails(idOrSlug, auth != null ? auth.getName() : null);
    }

    @GetMapping("/events/{id}/reviews")
    public Map<String, Object> getReviews(@PathVariable String id) {
        return discovery.getReviewsAndHighlights(id);
    }

    @PostMapping("/events/{id}/reviews")
    public Map<String, Object> postReview(@PathVariable String id, @Valid @RequestBody ReviewRequest body, Authentication auth) {
        return discovery.upsertReview(auth.getName(), id, body.rating(), body.comment());
    }

    /** Authoritative non-cached seat inventory (never use cache for booking availability!). */
    @GetMapping("/events/{id}/seats")
    public Map<String, Object> getSeatsForEventOrShowtime(
            @PathVariable String id,
            @RequestParam(required = false) String showtimeId,
            Authentication auth) {
        String targetSt = showtimeId;
        if (targetSt == null || targetSt.isBlank()) {
            List<Showtime> sts = showtimeRepo.findByEventIdOrderByStartTimeAsc(id);
            targetSt = sts.isEmpty() ? id : sts.get(0).getId();
        }
        Showtime st = showtimeRepo.findById(targetSt).orElseThrow(() -> new NoSuchElementException("Showtime not found."));
        Venue v = venueRepo.findById(st.getVenueId()).orElseThrow();
        EventEntity ev = eventRepo.findById(st.getEventId()).orElseThrow();
        List<Seat> seats = seatRepo.findByShowtimeIdOrderByRowIndexAscColIndexAsc(st.getId());
        String viewer = auth != null ? auth.getName() : null;
        long avail = seats.stream().filter(s -> "AVAILABLE".equals(s.getStatus())).count();
        long locked = seats.stream().filter(s -> "LOCKED".equals(s.getStatus())).count();
        long booked = seats.stream().filter(s -> "BOOKED".equals(s.getStatus())).count();
        return Map.of(
                "showtime", st,
                "venue", v,
                "event", ev,
                "seats", seats.stream().map(s -> bookingService.toPublicSeatForViewer(s, viewer)).toList(),
                "stats", Map.of("total", seats.size(), "available", avail, "locked", locked, "booked", booked)
        );
    }

    @GetMapping("/showtimes/{id}/smart-seats")
    public Map<String, Object> smartSeats(
            @PathVariable String id,
            @RequestParam(defaultValue = "2") int count,
            @RequestParam(defaultValue = "false") boolean accessible,
            @RequestParam(defaultValue = "best") String mode) {
        return Map.of(
                "showtimeId", id,
                "recommendations", bookingService.recommendSeats(id, count, accessible, mode)
        );
    }
}
