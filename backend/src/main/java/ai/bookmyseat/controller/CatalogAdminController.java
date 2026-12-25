package ai.bookmyseat.controller;

import ai.bookmyseat.entity.EventEntity;
import ai.bookmyseat.entity.Seat;
import ai.bookmyseat.entity.Showtime;
import ai.bookmyseat.entity.Venue;
import ai.bookmyseat.repository.EventRepository;
import ai.bookmyseat.repository.SeatRepository;
import ai.bookmyseat.repository.ShowtimeRepository;
import ai.bookmyseat.repository.VenueRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Admin-only simple catalog publisher creating a venue, event, future showtime,
 * and Standard seat inventory atomically in one transaction.
 */
@RestController
@RequestMapping("/api/v1/admin/catalog")
public class CatalogAdminController {
    private static final Set<String> VALID_CATEGORIES = Set.of("movie", "concert", "sports", "comedy", "theatre");

    public record PublishRequest(
            @NotBlank @Pattern(regexp = "^[a-z0-9]+(?:-[a-z0-9]+)*$", message = "Slug must be lowercase kebab-case.") @Size(max = 100) String slug,
            @NotBlank @Size(max = 160) String title,
            @Size(max = 240) String subtitle,
            @NotBlank String category,
            @NotBlank @Size(max = 48) String language,
            @Min(15) @Max(600) int durationMins,
            @Min(50) @Max(50000) int basePrice,
            @NotBlank @Pattern(regexp = "^/posters/[A-Za-z0-9._-]+\\.(?:svg|jpg|jpeg|png|webp)$", message = "Poster must be a local /posters/ asset path.") String posterUrl,
            @NotBlank @Size(max = 1200) String description,
            @NotBlank @Size(max = 120) String directorOrArtist,
            @NotBlank @Size(max = 140) String venueName,
            @NotBlank @Size(max = 80) String city,
            @NotBlank @Size(max = 100) String area,
            @NotBlank String startTime,
            @Min(1) @Max(26) int rows,
            @Min(2) @Max(12) int cols
    ) {}

    private final VenueRepository venueRepo;
    private final EventRepository eventRepo;
    private final ShowtimeRepository showtimeRepo;
    private final SeatRepository seatRepo;

    public CatalogAdminController(VenueRepository venueRepo, EventRepository eventRepo,
                                  ShowtimeRepository showtimeRepo, SeatRepository seatRepo) {
        this.venueRepo = venueRepo;
        this.eventRepo = eventRepo;
        this.showtimeRepo = showtimeRepo;
        this.seatRepo = seatRepo;
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    public ResponseEntity<Map<String, Object>> publish(@Valid @RequestBody PublishRequest req) {
        String cat = req.category().trim().toLowerCase(Locale.ROOT);
        if (!VALID_CATEGORIES.contains(cat)) {
            throw new IllegalArgumentException("Category must be one of: movie, concert, sports, comedy, theatre.");
        }
        if (eventRepo.findBySlug(req.slug()).isPresent()) {
            throw new IllegalStateException("An event with slug '" + req.slug() + "' already exists.");
        }
        Instant start;
        try {
            start = Instant.parse(req.startTime().trim());
        } catch (Exception e) {
            throw new IllegalArgumentException("startTime must be a valid ISO-8601 UTC timestamp.");
        }
        if (!start.isAfter(Instant.now())) {
            throw new IllegalArgumentException("Showtime startTime must be in the future.");
        }

        String venId = "ven_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Venue v = new Venue();
        v.setId(venId);
        v.setName(req.venueName().trim());
        v.setCity(req.city().trim());
        v.setArea(req.area().trim());
        v.setAddress(req.area().trim() + ", " + req.city().trim());
        v.setVenueType("movie".equals(cat) ? "cinema" : "arena");
        v.setTotalRows(req.rows());
        v.setTotalCols(req.cols());
        v.setAisleAfterCols("[]");
        v.setStageLabel("movie".equals(cat) ? "SCREEN" : "MAIN STAGE");
        venueRepo.save(v);

        String evtId = "evt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        EventEntity e = new EventEntity();
        e.setId(evtId);
        e.setSlug(req.slug().trim());
        e.setTitle(req.title().trim());
        e.setSubtitle(req.subtitle() != null ? req.subtitle().trim() : "");
        e.setCategory(cat);
        e.setGenres("[\"" + cat + "\"]");
        e.setLanguage(req.language().trim());
        e.setFormats("[\"Standard\"]");
        e.setDurationMins(req.durationMins());
        e.setCertificate("UA");
        e.setRating(0.0);
        e.setVoteCount(0);
        e.setPopularityScore(50.0);
        e.setBasePrice(req.basePrice());
        e.setMaxPrice(req.basePrice());
        e.setPosterUrl(req.posterUrl().trim());
        e.setAccentColor("#ff5665");
        e.setDescription(req.description().trim());
        e.setDirectorOrArtist(req.directorOrArtist().trim());
        e.setTags("[]");
        e.setCities("[\"" + req.city().trim() + "\"]");
        e.setFeatured(false);
        e.setFlashSale(false);
        e.setCreatedAt(Instant.now());
        eventRepo.save(e);

        String stId = "st_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        int totalSeats = req.rows() * req.cols();
        Showtime s = new Showtime();
        s.setId(stId);
        s.setEventId(evtId);
        s.setVenueId(venId);
        s.setScreenName("Auditorium 1");
        s.setFormat("Standard");
        s.setLanguage(req.language().trim());
        s.setStartTime(start);
        s.setEndTime(start.plus(req.durationMins(), ChronoUnit.MINUTES));
        s.setBasePrice(req.basePrice());
        s.setTotalSeats(totalSeats);
        s.setStatus("ON_SALE");
        showtimeRepo.save(s);

        List<Seat> seats = new ArrayList<>(totalSeats);
        for (int r = 0; r < req.rows(); r++) {
            String rowLbl = String.valueOf((char) ('A' + r));
            for (int c = 1; c <= req.cols(); c++) {
                String lbl = rowLbl + c;
                Seat seat = new Seat();
                seat.setId("seat_" + stId + "_" + lbl);
                seat.setShowtimeId(stId);
                seat.setSeatLabel(lbl);
                seat.setRowLabel(rowLbl);
                seat.setRowIndex(r);
                seat.setColIndex(c);
                seat.setZone("Standard");
                seat.setPrice(req.basePrice());
                seat.setSeatType("standard");
                seat.setAisle(c == 1 || c == req.cols());
                seat.setAccessible(r == 0 && (c == 1 || c == req.cols()));
                seat.setStatus("AVAILABLE");
                seats.add(seat);
            }
        }
        seatRepo.saveAll(seats);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "ok", true,
                "venueId", venId,
                "eventId", evtId,
                "slug", e.getSlug(),
                "showtimeId", stId,
                "seatsCreated", seats.size()
        ));
    }
}
