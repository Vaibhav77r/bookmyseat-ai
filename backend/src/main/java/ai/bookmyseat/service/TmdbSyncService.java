package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Syncs REAL now-playing movies, official posters, backdrops, cast, trailers, ratings,
 * and audience reviews directly from the TMDB v3 REST API into PostgreSQL/H2.
 */
@Service
public class TmdbSyncService {
    private static final Logger log = LoggerFactory.getLogger(TmdbSyncService.class);
    private static final String TMDB_BASE = "https://api.themoviedb.org/3";
    private static final String IMG_W500 = "https://image.tmdb.org/t/p/w500";
    private static final String IMG_W1280 = "https://image.tmdb.org/t/p/w1280";

    private final String apiKey;
    private final String region;
    private final boolean syncOnStartup;
    private final RestClient client;
    private final EventRepository eventRepo;
    private final VenueRepository venueRepo;
    private final ShowtimeRepository showtimeRepo;
    private final SeatRepository seatRepo;
    private final EventReviewRepository reviewRepo;
    private final IntegrationSyncLogRepository syncLogRepo;

    public TmdbSyncService(
            @Value("${app.tmdb.api-key:}") String apiKey,
            @Value("${app.tmdb.region:IN}") String region,
            @Value("${app.tmdb.sync-on-startup:true}") boolean syncOnStartup,
            EventRepository eventRepo,
            VenueRepository venueRepo,
            ShowtimeRepository showtimeRepo,
            SeatRepository seatRepo,
            EventReviewRepository reviewRepo,
            IntegrationSyncLogRepository syncLogRepo) {
        this.apiKey = apiKey;
        this.region = region;
        this.syncOnStartup = syncOnStartup;
        this.client = RestClient.builder().baseUrl(TMDB_BASE).build();
        this.eventRepo = eventRepo;
        this.venueRepo = venueRepo;
        this.showtimeRepo = showtimeRepo;
        this.seatRepo = seatRepo;
        this.reviewRepo = reviewRepo;
        this.syncLogRepo = syncLogRepo;
    }

    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank() && !apiKey.contains("YOUR_TMDB");
    }

    @EventListener(ApplicationReadyEvent.class)
    public void maybeSyncOnStartup() {
        if (syncOnStartup && isConfigured()) {
            try {
                Map<String, Object> res = syncNowPlaying(8);
                log.info("TMDB startup sync completed: {}", res);
            } catch (Exception ex) {
                log.warn("TMDB startup sync skipped due to error: {}", ex.getMessage());
            }
        }
    }

    @CircuitBreaker(name = "tmdbApi")
    @Retry(name = "tmdbApi")
    @SuppressWarnings("unchecked")
    public Map<String, Object> syncNowPlaying(int limit) {
        if (!isConfigured()) {
            return Map.of(
                    "ok", false,
                    "status", "NOT_CONFIGURED",
                    "message", "Set TMDB_API_KEY in d:\\BookMySeat\\.env (free v3 key from themoviedb.org/settings/api) to sync real now-playing movies."
            );
        }

        Map<String, Object> genreResp = client.get()
                .uri("/genre/movie/list?api_key={k}&language=en-US", apiKey)
                .retrieve()
                .body(Map.class);
        Map<Integer, String> genreMap = new HashMap<>();
        if (genreResp != null && genreResp.get("genres") instanceof List<?> gs) {
            for (Object item : gs) {
                if (item instanceof Map<?, ?> gm) {
                    genreMap.put(((Number) gm.get("id")).intValue(), String.valueOf(gm.get("name")));
                }
            }
        }

        Map<String, Object> nowPlaying = client.get()
                .uri("/movie/now_playing?api_key={k}&language=en-US&page=1&region={r}", apiKey, region)
                .retrieve()
                .body(Map.class);

        List<?> results = nowPlaying != null && nowPlaying.get("results") instanceof List<?> l ? l : List.of();
        int maxCount = Math.min(Math.max(1, limit), 16);
        int syncedMovies = 0;
        int createdShowtimes = 0;
        int createdReviews = 0;

        List<Venue> venues = venueRepo.findAll().stream()
                .filter(v -> "cinema".equalsIgnoreCase(v.getVenueType()))
                .toList();
        if (venues.isEmpty()) {
            Venue mumbai = new Venue();
            mumbai.setId("ven_tmdb_mum");
            mumbai.setName("PVR ICON: Phoenix Palladium");
            mumbai.setCity("Mumbai");
            mumbai.setArea("Lower Parel");
            mumbai.setAddress("High Street Phoenix, Mumbai");
            mumbai.setVenueType("cinema");
            mumbai.setTotalRows(6);
            mumbai.setTotalCols(8);
            mumbai.setAisleAfterCols("[4]");
            mumbai.setStageLabel("DOLBY ATMOS SCREEN");
            Venue pune = new Venue();
            pune.setId("ven_tmdb_pune");
            pune.setName("Cinepolis: WestEnd Mall");
            pune.setCity("Pune");
            pune.setArea("Aundh");
            pune.setAddress("WestEnd Mall, Aundh, Pune");
            pune.setVenueType("cinema");
            pune.setTotalRows(6);
            pune.setTotalCols(8);
            pune.setAisleAfterCols("[4]");
            pune.setStageLabel("IMAX LASER SCREEN");
            venues = venueRepo.saveAll(List.of(mumbai, pune));
        }

        for (int i = 0; i < Math.min(maxCount, results.size()); i++) {
            if (!(results.get(i) instanceof Map<?, ?> summary)) continue;
            String tmdbId = String.valueOf(summary.get("id"));
            String posterPath = summary.get("poster_path") != null ? String.valueOf(summary.get("poster_path")) : null;
            if (posterPath == null || posterPath.equals("null")) continue;

            Map<String, Object> detail = client.get()
                    .uri("/movie/{id}?api_key={k}&append_to_response=credits,reviews,videos", tmdbId, apiKey)
                    .retrieve()
                    .body(Map.class);

            int[] stats = persistTmdbMovie(tmdbId, summary, detail, genreMap, venues, i);
            syncedMovies++;
            createdShowtimes += stats[0];
            createdReviews += stats[1];
        }

        IntegrationSyncLog logEntry = new IntegrationSyncLog();
        logEntry.setId("sync_" + UUID.randomUUID().toString().substring(0, 10));
        logEntry.setSource("TMDB");
        logEntry.setStatus("SUCCESS");
        logEntry.setItemsSynced(syncedMovies);
        logEntry.setDetails("Synced " + syncedMovies + " real movies, " + createdShowtimes + " showtimes, " + createdReviews + " reviews from TMDB (" + region + ").");
        logEntry.setSyncedAt(Instant.now());
        syncLogRepo.save(logEntry);

        return Map.of(
                "ok", true,
                "source", "TMDB",
                "region", region,
                "syncedMovies", syncedMovies,
                "createdShowtimes", createdShowtimes,
                "createdReviews", createdReviews
        );
    }

    @Transactional
    @SuppressWarnings("unchecked")
    protected int[] persistTmdbMovie(String tmdbId, Map<?, ?> summary, Map<String, Object> detail,
                                     Map<Integer, String> genreMap, List<Venue> venues, int idx) {
        String eventId = "tmdb_" + tmdbId;
        String title = String.valueOf(summary.get("title"));
        String slug = slugify(title) + "-" + tmdbId;
        EventEntity ev = eventRepo.findById(eventId).orElseGet(EventEntity::new);
        boolean isNew = ev.getId() == null;

        ev.setId(eventId);
        ev.setSlug(slug);
        ev.setTitle(title);
        String tagline = detail != null && detail.get("tagline") != null ? String.valueOf(detail.get("tagline")) : "";
        ev.setSubtitle(tagline.isBlank() ? "Now Playing in Theatres" : tagline);
        ev.setCategory("movie");

        List<String> genres = new ArrayList<>();
        if (summary.get("genre_ids") instanceof List<?> gids) {
            for (Object gid : gids) {
                String gn = genreMap.get(((Number) gid).intValue());
                if (gn != null) genres.add(gn);
            }
        }
        ev.setGenres(toJsonArray(genres.isEmpty() ? List.of("Drama") : genres));

        String origLang = String.valueOf(summary.get("original_language"));
        ev.setLanguage(switch (origLang) {
            case "hi" -> "Hindi";
            case "ta" -> "Tamil";
            case "te" -> "Telugu";
            case "ml" -> "Malayalam";
            case "ja" -> "Japanese";
            case "ko" -> "Korean";
            default -> "English";
        });
        ev.setFormats("[\"2D\",\"Dolby Atmos\",\"IMAX 3D\"]");
        int runtime = detail != null && detail.get("runtime") instanceof Number n && n.intValue() > 0 ? n.intValue() : 128;
        ev.setDurationMins(runtime);
        ev.setCertificate(Boolean.TRUE.equals(summary.get("adult")) ? "A" : "UA");
        double voteAvg = summary.get("vote_average") instanceof Number n ? Math.round((n.doubleValue() / 2.0) * 10.0) / 10.0 : 4.0;
        ev.setRating(Math.max(1.0, Math.min(5.0, voteAvg)));
        ev.setVoteCount(summary.get("vote_count") instanceof Number n ? n.intValue() : 100);
        double pop = summary.get("popularity") instanceof Number n ? Math.min(99.0, Math.max(55.0, Math.round(n.doubleValue()))) : 78.0;
        ev.setPopularityScore(pop);
        ev.setBasePrice(260 + (idx % 3) * 30);
        ev.setMaxPrice(ev.getBasePrice() + 420);
        ev.setPosterUrl(IMG_W500 + summary.get("poster_path"));
        if (summary.get("backdrop_path") != null && !"null".equals(String.valueOf(summary.get("backdrop_path")))) {
            ev.setBackdropUrl(IMG_W1280 + summary.get("backdrop_path"));
        }
        ev.setAccentColor("#ff5665");
        String overview = String.valueOf(summary.get("overview"));
        ev.setDescription(overview == null || overview.isBlank() ? "Live release synced from TMDB." : overview);

        // Director & cast
        String director = "TMDB Featured Release";
        List<String> castNames = new ArrayList<>();
        if (detail != null && detail.get("credits") instanceof Map<?, ?> credits) {
            if (credits.get("crew") instanceof List<?> crew) {
                for (Object c : crew) {
                    if (c instanceof Map<?, ?> cm && "Director".equals(cm.get("job"))) {
                        director = String.valueOf(cm.get("name"));
                        break;
                    }
                }
            }
            if (credits.get("cast") instanceof List<?> cast) {
                for (int c = 0; c < Math.min(5, cast.size()); c++) {
                    if (cast.get(c) instanceof Map<?, ?> cm && cm.get("name") != null) {
                        castNames.add(String.valueOf(cm.get("name")));
                    }
                }
            }
        }
        ev.setDirectorOrArtist(director);
        ev.setCastJson(toJsonArray(castNames));

        // Trailer URL (YouTube)
        if (detail != null && detail.get("videos") instanceof Map<?, ?> vids && vids.get("results") instanceof List<?> vList) {
            for (Object v : vList) {
                if (v instanceof Map<?, ?> vm && "YouTube".equals(vm.get("site")) && "Trailer".equals(vm.get("type"))) {
                    ev.setTrailerUrl("https://www.youtube.com/watch?v=" + vm.get("key"));
                    break;
                }
            }
        }

        ev.setTags("[\"tmdb-live\",\"now-playing\"]");
        ev.setCities("[\"Mumbai\",\"Bengaluru\"]");
        ev.setFeatured(idx < 2);
        ev.setExternalSource("TMDB");
        ev.setExternalId(tmdbId);
        if (isNew) ev.setCreatedAt(Instant.now());
        eventRepo.save(ev);

        int createdSt = 0;
        if (!venues.isEmpty()) {
            Venue v = venues.get(idx % venues.size());
            String stId = "st_tmdb_" + tmdbId + "_1";
            if (!showtimeRepo.existsById(stId)) {
                Showtime st = new Showtime();
                st.setId(stId);
                st.setEventId(eventId);
                st.setVenueId(v.getId());
                st.setScreenName("Audi " + ((idx % 4) + 1));
                st.setFormat("Dolby Atmos");
                st.setLanguage(ev.getLanguage());
                st.setStartTime(Instant.now().plus(6 + idx * 3L, ChronoUnit.HOURS));
                st.setEndTime(st.getStartTime().plus(runtime, ChronoUnit.MINUTES));
                st.setBasePrice(ev.getBasePrice());
                st.setTotalSeats(v.getTotalRows() * v.getTotalCols());
                st.setStatus("ON_SALE");
                showtimeRepo.save(st);

                List<Seat> batchSeats = new ArrayList<>(v.getTotalRows() * v.getTotalCols());
                for (int r = 0; r < v.getTotalRows(); r++) {
                    String rowLbl = String.valueOf((char) ('A' + r));
                    String zone = r < 2 ? "Classic" : r >= v.getTotalRows() - 2 ? "VIP Recliner" : "Prime";
                    String type = r < 2 ? "standard" : r >= v.getTotalRows() - 2 ? "recliner" : "prime";
                    int price = (int) Math.round((ev.getBasePrice() * (r < 2 ? 1.0 : r >= v.getTotalRows() - 2 ? 1.85 : 1.35)) / 10.0) * 10;
                    for (int c = 1; c <= v.getTotalCols(); c++) {
                        String lbl = rowLbl + c;
                        Seat s = new Seat();
                        s.setId("seat_" + stId + "_" + lbl);
                        s.setShowtimeId(stId);
                        s.setSeatLabel(lbl);
                        s.setRowLabel(rowLbl);
                        s.setRowIndex(r);
                        s.setColIndex(c);
                        s.setZone(zone);
                        s.setPrice(price);
                        s.setSeatType(type);
                        s.setAisle(c == 1 || c == v.getTotalCols());
                        s.setAccessible(r == 0 && (c == 1 || c == v.getTotalCols()));
                        s.setStatus("AVAILABLE");
                        batchSeats.add(s);
                    }
                }
                seatRepo.saveAll(batchSeats);
                createdSt++;
            }
        }

        int createdReviews = 0;
        if (detail != null && detail.get("reviews") instanceof Map<?, ?> revWrap && revWrap.get("results") instanceof List<?> rList) {
            for (int r = 0; r < Math.min(4, rList.size()); r++) {
                if (!(rList.get(r) instanceof Map<?, ?> rm)) continue;
                String extRevId = String.valueOf(rm.get("id"));
                if (reviewRepo.existsByEventIdAndExternalId(eventId, extRevId)) continue;
                EventReview er = new EventReview();
                er.setId("rev_tmdb_" + UUID.randomUUID().toString().substring(0, 10));
                er.setEventId(eventId);
                er.setAuthorName(rm.get("author") != null ? String.valueOf(rm.get("author")) : "TMDB Viewer");
                double revRating = 4.0;
                if (rm.get("author_details") instanceof Map<?, ?> ad && ad.get("rating") instanceof Number rn) {
                    revRating = Math.max(1.0, Math.min(5.0, rn.doubleValue() / 2.0));
                }
                er.setRating(revRating);
                String body = String.valueOf(rm.get("content"));
                er.setContent(body.length() > 900 ? body.substring(0, 900) + "..." : body);
                er.setSource("TMDB");
                er.setExternalId(extRevId);
                er.setCreatedAt(Instant.now());
                reviewRepo.save(er);
                createdReviews++;
            }
        }

        return new int[]{createdSt, createdReviews};
    }

    private String slugify(String text) {
        return text.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
    }

    private String toJsonArray(List<String> items) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < items.size(); i++) {
            if (i > 0) sb.append(",");
            sb.append("\"").append(items.get(i).replace("\"", "\\\"")).append("\"");
        }
        return sb.append("]").toString();
    }
}
