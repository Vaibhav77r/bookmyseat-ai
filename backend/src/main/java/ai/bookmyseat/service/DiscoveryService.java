package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Grouped-query catalog discovery, Asia/Kolkata natural-language search, trending ranking,
 * personalized recommendations, member reviews with extractive highlights, and saved events.
 */
@Service
public class DiscoveryService {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final Pattern PRICE_PATTERN = Pattern.compile("(?:under|below|max|<=|<|within)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d{2,5})", Pattern.CASE_INSENSITIVE);
    private static final Set<String> STOP_WORDS = Set.of(
            "the", "and", "for", "with", "that", "this", "from", "was", "were", "are", "but", "not",
            "you", "your", "very", "have", "has", "had", "into", "just", "all", "its", "one", "out",
            "about", "film", "movie", "show", "event", "really", "also", "been", "they", "them", "their"
    );
    private static final List<String> KNOWN_CITIES = List.of("mumbai", "pune", "bengaluru", "bangalore", "delhi", "hyderabad", "chennai", "kolkata");
    private static final List<String> KNOWN_LANGUAGES = List.of("hindi", "english", "japanese", "tamil", "telugu", "marathi", "malayalam", "kannada", "bengali");

    private final EventRepository eventRepo;
    private final ShowtimeRepository showtimeRepo;
    private final VenueRepository venueRepo;
    private final SeatRepository seatRepo;
    private final BookingRepository bookingRepo;
    private final ReviewRepository reviewRepo;
    private final SavedEventRepository savedRepo;
    private final AppUserRepository userRepo;

    public DiscoveryService(
            EventRepository eventRepo,
            ShowtimeRepository showtimeRepo,
            VenueRepository venueRepo,
            SeatRepository seatRepo,
            BookingRepository bookingRepo,
            ReviewRepository reviewRepo,
            SavedEventRepository savedRepo,
            AppUserRepository userRepo) {
        this.eventRepo = eventRepo;
        this.showtimeRepo = showtimeRepo;
        this.venueRepo = venueRepo;
        this.seatRepo = seatRepo;
        this.bookingRepo = bookingRepo;
        this.reviewRepo = reviewRepo;
        this.savedRepo = savedRepo;
        this.userRepo = userRepo;
    }

    public record ParsedQuery(String category, String city, String language, Integer maxPrice, LocalDate startDate, LocalDate endDate, List<String> keywords) {}

    public ParsedQuery parseNaturalQuery(String raw) {
        if (raw == null || raw.isBlank()) return new ParsedQuery(null, null, null, null, null, null, List.of());
        String lower = raw.toLowerCase(Locale.ROOT);

        String category = null;
        if (lower.contains("film") || lower.contains("movie") || lower.contains("cinema")) category = "movie";
        else if (lower.contains("concert") || lower.contains("gig") || lower.contains("music")) category = "concert";
        else if (lower.contains("comedy") || lower.contains("standup") || lower.contains("stand-up")) category = "comedy";
        else if (lower.contains("theatre") || lower.contains("theater") || lower.contains("musical") || lower.contains("play")) category = "theatre";
        else if (lower.contains("sport") || lower.contains("esport") || lower.contains("match")) category = "sports";

        String city = null;
        for (String c : KNOWN_CITIES) {
            if (lower.contains(c)) {
                city = "bangalore".equals(c) ? "Bengaluru" : capitalize(c);
                break;
            }
        }

        String language = null;
        for (String lang : KNOWN_LANGUAGES) {
            if (lower.contains(lang)) {
                language = capitalize(lang);
                break;
            }
        }

        Integer maxPrice = null;
        Matcher pm = PRICE_PATTERN.matcher(raw);
        if (pm.find()) {
            maxPrice = Integer.parseInt(pm.group(1));
        }

        LocalDate today = LocalDate.now(IST);
        LocalDate startDate = null;
        LocalDate endDate = null;
        if (lower.contains("today") || lower.contains("tonight")) {
            startDate = today;
            endDate = today;
        } else if (lower.contains("tomorrow")) {
            startDate = today.plusDays(1);
            endDate = today.plusDays(1);
        } else if (lower.contains("weekend")) {
            DayOfWeek dow = today.getDayOfWeek();
            int daysToSat = (DayOfWeek.SATURDAY.getValue() - dow.getValue() + 7) % 7;
            LocalDate sat = dow == DayOfWeek.SUNDAY ? today : today.plusDays(daysToSat);
            startDate = dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY ? today : sat;
            endDate = dow == DayOfWeek.SUNDAY ? today : sat.plusDays(1);
        }

        String cleaned = lower
                .replaceAll("(?:under|below|max|<=|<|within)\\s*(?:₹|rs\\.?|inr)?\\s*\\d{2,5}", " ")
                .replaceAll("[^a-z0-9\\s]", " ");
        Set<String> ignore = new HashSet<>(Set.of(
                "in", "at", "on", "for", "under", "below", "near", "me", "the", "a", "an", "shows", "show",
                "films", "film", "movies", "movie", "cinema", "concerts", "concert", "comedy", "theatre",
                "theater", "sports", "events", "event", "today", "tomorrow", "tonight", "weekend", "this", "rs", "inr", "with"
        ));
        ignore.addAll(KNOWN_CITIES);
        ignore.addAll(KNOWN_LANGUAGES);
        List<String> keywords = Arrays.stream(cleaned.split("\\s+"))
                .filter(w -> w.length() >= 3 && !ignore.contains(w))
                .distinct()
                .toList();

        return new ParsedQuery(category, city, language, maxPrice, startDate, endDate, keywords);
    }

    /** Batched catalog listing with future shows, real seat availability, starting price, and real review averages. */
    public Map<String, Object> listEvents(String category, String city, String language, Integer maxPrice,
                                          String query, int page, int size, String viewerUserId) {
        int safeSize = Math.max(1, Math.min(48, size <= 0 ? 24 : size));
        int safePage = Math.max(0, page);
        ParsedQuery parsed = parseNaturalQuery(query);
        String effCategory = (category != null && !category.isBlank() && !"all".equalsIgnoreCase(category))
                ? category.trim().toLowerCase(Locale.ROOT) : parsed.category();
        String effCity = (city != null && !city.isBlank() && !"all".equalsIgnoreCase(city))
                ? city.trim() : parsed.city();
        String effLang = (language != null && !language.isBlank() && !"all".equalsIgnoreCase(language))
                ? language.trim() : parsed.language();
        Integer effMaxPrice = maxPrice != null && maxPrice > 0 ? maxPrice : parsed.maxPrice();

        List<EventEntity> allEvents = eventRepo.findAll();
        List<Showtime> futureShows = showtimeRepo.findByStartTimeAfterOrderByStartTimeAsc(Instant.now());
        Map<String, Venue> venuesById = venueRepo.findAll().stream()
                .collect(Collectors.toMap(Venue::getId, v -> v));

        // Batch summarize seats across all future showtimes in one grouped query (zero N+1!)
        Map<String, Long> availByShow = new HashMap<>();
        Map<String, Long> totalByShow = new HashMap<>();
        Map<String, Integer> minPriceByShow = new HashMap<>();
        if (!futureShows.isEmpty()) {
            List<String> stIds = futureShows.stream().map(Showtime::getId).toList();
            for (Object[] row : seatRepo.summarizeByShowtimeIds(stIds)) {
                String stId = (String) row[0];
                String stStatus = (String) row[1];
                long cnt = ((Number) row[2]).longValue();
                int minP = row[3] != null ? ((Number) row[3]).intValue() : 0;
                totalByShow.merge(stId, cnt, Long::sum);
                if ("AVAILABLE".equals(stStatus)) {
                    availByShow.merge(stId, cnt, Long::sum);
                    minPriceByShow.merge(stId, minP, Math::min);
                }
            }
        }

        // Batch summarize real member reviews across all events
        Map<String, Double> avgRatingByEvent = new HashMap<>();
        Map<String, Long> reviewCountByEvent = new HashMap<>();
        if (!allEvents.isEmpty()) {
            List<String> evIds = allEvents.stream().map(EventEntity::getId).toList();
            for (Object[] row : reviewRepo.summarizeRatingsByEventIds(evIds)) {
                String evId = (String) row[0];
                avgRatingByEvent.put(evId, row[1] != null ? Math.round(((Number) row[1]).doubleValue() * 10.0) / 10.0 : 0.0);
                reviewCountByEvent.put(evId, ((Number) row[2]).longValue());
            }
        }

        // Saved event IDs for current user
        Set<String> savedIds = viewerUserId == null ? Set.of()
                : savedRepo.findByUserIdOrderByCreatedAtDesc(viewerUserId).stream()
                .map(SavedEvent::getEventId).collect(Collectors.toSet());

        // Group future shows per event
        Map<String, List<Showtime>> showsByEvent = futureShows.stream()
                .collect(Collectors.groupingBy(Showtime::getEventId));

        List<Map<String, Object>> filtered = new ArrayList<>();
        for (EventEntity e : allEvents) {
            if (effCategory != null && !e.getCategory().equalsIgnoreCase(effCategory)) continue;
            if (effLang != null && !e.getLanguage().equalsIgnoreCase(effLang)) continue;

            List<Showtime> evShows = showsByEvent.getOrDefault(e.getId(), List.of());
            List<Showtime> matchingShows = evShows.stream().filter(st -> {
                Venue v = venuesById.get(st.getVenueId());
                if (effCity != null && (v == null || !v.getCity().equalsIgnoreCase(effCity))) return false;
                if (parsed.startDate() != null && parsed.endDate() != null) {
                    LocalDate stDate = st.getStartTime().atZone(IST).toLocalDate();
                    if (stDate.isBefore(parsed.startDate()) || stDate.isAfter(parsed.endDate())) return false;
                }
                if (effMaxPrice != null) {
                    int priceFloor = minPriceByShow.getOrDefault(st.getId(), st.getBasePrice());
                    if (priceFloor > effMaxPrice) return false;
                }
                return true;
            }).toList();

            // When user filters by city/date/maxPrice, require matching future showtime
            if ((effCity != null || effMaxPrice != null || parsed.startDate() != null) && matchingShows.isEmpty()) {
                continue;
            }

            if (!parsed.keywords().isEmpty()) {
                String haystack = (e.getTitle() + " " + e.getSubtitle() + " " + e.getDescription() + " "
                        + e.getGenres() + " " + e.getTags() + " " + e.getDirectorOrArtist() + " "
                        + matchingShows.stream().map(s -> {
                            Venue v = venuesById.get(s.getVenueId());
                            return v != null ? v.getName() + " " + v.getCity() : "";
                        }).collect(Collectors.joining(" "))).toLowerCase(Locale.ROOT);
                boolean allMatch = parsed.keywords().stream().allMatch(haystack::contains);
                if (!allMatch) continue;
            }

            List<Showtime> basis = matchingShows.isEmpty() ? evShows : matchingShows;
            long totalAvail = 0L;
            int minPrice = Integer.MAX_VALUE;
            Set<String> showCities = new LinkedHashSet<>();
            for (Showtime st : basis) {
                totalAvail += availByShow.getOrDefault(st.getId(), 0L);
                Integer mp = minPriceByShow.get(st.getId());
                if (mp != null && mp < minPrice) minPrice = mp;
                else if (st.getBasePrice() < minPrice) minPrice = st.getBasePrice();
                Venue v = venuesById.get(st.getVenueId());
                if (v != null) showCities.add(v.getCity());
            }

            Map<String, Object> card = toEventCard(e, basis.size(), totalAvail,
                    minPrice == Integer.MAX_VALUE ? e.getBasePrice() : minPrice,
                    avgRatingByEvent.getOrDefault(e.getId(), 0.0),
                    reviewCountByEvent.getOrDefault(e.getId(), 0L),
                    new ArrayList<>(showCities),
                    savedIds.contains(e.getId()));
            filtered.add(card);
        }

        // Trending secondary sort: confirmed 24h bookings -> popularity
        Map<String, Long> trend24h = getConfirmed24hCounts();
        filtered.sort((a, b) -> {
            int tc = Long.compare(
                    trend24h.getOrDefault(String.valueOf(b.get("id")), 0L),
                    trend24h.getOrDefault(String.valueOf(a.get("id")), 0L));
            if (tc != 0) return tc;
            return Double.compare(((Number) b.get("popularityScore")).doubleValue(),
                    ((Number) a.get("popularityScore")).doubleValue());
        });

        int total = filtered.size();
        int from = Math.min(total, safePage * safeSize);
        int to = Math.min(total, from + safeSize);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("events", filtered.subList(from, to));
        resp.put("count", total);
        resp.put("page", safePage);
        resp.put("size", safeSize);
        resp.put("hasMore", to < total);
        resp.put("parsedFilters", Map.of(
                "category", effCategory != null ? effCategory : "",
                "city", effCity != null ? effCity : "",
                "language", effLang != null ? effLang : "",
                "maxPrice", effMaxPrice != null ? effMaxPrice : 0,
                "keywords", parsed.keywords()
        ));
        return resp;
    }

    public List<Map<String, Object>> getTrending(int limit, String viewerUserId) {
        Map<String, Long> counts = getConfirmed24hCounts();
        Map<String, Object> all = listEvents(null, null, null, null, "", 0, 48, viewerUserId);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> events = new ArrayList<>((List<Map<String, Object>>) all.get("events"));
        events.sort((a, b) -> {
            long ca = counts.getOrDefault(String.valueOf(a.get("id")), 0L);
            long cb = counts.getOrDefault(String.valueOf(b.get("id")), 0L);
            if (cb != ca) return Long.compare(cb, ca);
            return Double.compare(((Number) b.get("popularityScore")).doubleValue(), ((Number) a.get("popularityScore")).doubleValue());
        });
        return events.stream().limit(Math.max(1, limit)).map(e -> {
            Map<String, Object> copy = new LinkedHashMap<>(e);
            copy.put("confirmedLast24h", counts.getOrDefault(String.valueOf(e.get("id")), 0L));
            return copy;
        }).toList();
    }

    public Map<String, Object> getEventDetails(String idOrSlug, String viewerUserId) {
        EventEntity ev = eventRepo.findById(idOrSlug)
                .or(() -> eventRepo.findBySlug(idOrSlug))
                .orElseThrow(() -> new NoSuchElementException("Event not found."));
        List<Showtime> showtimes = showtimeRepo.findByEventIdAndStartTimeAfterOrderByStartTimeAsc(ev.getId(), Instant.now());
        Map<String, Venue> venues = venueRepo.findAll().stream().collect(Collectors.toMap(Venue::getId, v -> v));

        Map<String, Long> availByShow = new HashMap<>();
        Map<String, Long> totalByShow = new HashMap<>();
        Map<String, Integer> minPriceByShow = new HashMap<>();
        if (!showtimes.isEmpty()) {
            List<String> stIds = showtimes.stream().map(Showtime::getId).toList();
            for (Object[] row : seatRepo.summarizeByShowtimeIds(stIds)) {
                String stId = (String) row[0];
                String stStatus = (String) row[1];
                long cnt = ((Number) row[2]).longValue();
                int minP = row[3] != null ? ((Number) row[3]).intValue() : 0;
                totalByShow.merge(stId, cnt, Long::sum);
                if ("AVAILABLE".equals(stStatus)) {
                    availByShow.merge(stId, cnt, Long::sum);
                    minPriceByShow.merge(stId, minP, Math::min);
                }
            }
        }

        List<Map<String, Object>> stViews = showtimes.stream().map(st -> {
            Venue v = venues.get(st.getVenueId());
            long avail = availByShow.getOrDefault(st.getId(), 0L);
            long total = totalByShow.getOrDefault(st.getId(), 0L);
            int starting = minPriceByShow.getOrDefault(st.getId(), st.getBasePrice());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", st.getId());
            m.put("eventId", st.getEventId());
            m.put("venueName", v != null ? v.getName() : "");
            m.put("city", v != null ? v.getCity() : "");
            m.put("area", v != null ? v.getArea() : "");
            m.put("screenName", st.getScreenName());
            m.put("format", st.getFormat());
            m.put("language", st.getLanguage());
            m.put("startTime", st.getStartTime());
            m.put("basePrice", st.getBasePrice());
            m.put("startingPrice", starting);
            m.put("status", avail == 0 ? "SOLD_OUT" : st.getStatus());
            m.put("availableSeats", avail);
            m.put("totalSeats", total);
            return m;
        }).toList();

        boolean saved = viewerUserId != null && savedRepo.existsById(new SavedEvent.Key(viewerUserId, ev.getId()));
        Map<String, Object> reviewSummary = getReviewsAndHighlights(ev.getId());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("event", ev);
        out.put("showtimes", stViews);
        out.put("saved", saved);
        out.put("ratingAverage", reviewSummary.get("averageRating"));
        out.put("reviewCount", reviewSummary.get("reviewCount"));
        out.put("highlights", reviewSummary.get("highlights"));
        return out;
    }

    /** One authenticated review per account per event (1–5 stars, <=1,200 chars) + extractive highlights. */
    @Transactional
    public Map<String, Object> upsertReview(String userId, String idOrSlug, int rating, String comment) {
        if (rating < 1 || rating > 5) {
            throw new IllegalArgumentException("Rating must be between 1 and 5.");
        }
        String trimmed = comment == null ? "" : comment.trim();
        if (trimmed.isEmpty() || trimmed.length() > 1200) {
            throw new IllegalArgumentException("Review comment must be between 1 and 1,200 characters.");
        }
        EventEntity ev = eventRepo.findById(idOrSlug)
                .or(() -> eventRepo.findBySlug(idOrSlug))
                .orElseThrow(() -> new NoSuchElementException("Event not found."));
        Instant now = Instant.now();
        Review.Key key = new Review.Key(userId, ev.getId());
        Review r = reviewRepo.findById(key).orElseGet(() -> {
            Review nr = new Review();
            nr.setUserId(userId);
            nr.setEventId(ev.getId());
            nr.setCreatedAt(now);
            return nr;
        });
        r.setRating(rating);
        r.setComment(trimmed);
        r.setUpdatedAt(now);
        reviewRepo.save(r);
        return getReviewsAndHighlights(ev.getId());
    }

    public Map<String, Object> getReviewsAndHighlights(String idOrSlug) {
        EventEntity ev = eventRepo.findById(idOrSlug)
                .or(() -> eventRepo.findBySlug(idOrSlug))
                .orElseThrow(() -> new NoSuchElementException("Event not found."));
        List<Review> latest100 = reviewRepo.findTop100ByEventIdOrderByUpdatedAtDesc(ev.getId());
        if (latest100.isEmpty()) {
            return Map.of(
                    "eventId", ev.getId(),
                    "averageRating", 0.0,
                    "reviewCount", 0,
                    "highlightMethod", "extractive-frequency-top100",
                    "highlights", List.of(),
                    "reviews", List.of()
            );
        }

        double avg = Math.round(latest100.stream().mapToInt(Review::getRating).average().orElse(0.0) * 10.0) / 10.0;
        List<String> highlights = extractHighlights(latest100);

        List<String> userIds = latest100.stream().map(Review::getUserId).distinct().toList();
        Map<String, String> names = userRepo.findAllById(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getName));

        List<Map<String, Object>> views = latest100.stream().map(r -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("userId", r.getUserId());
            m.put("authorName", names.getOrDefault(r.getUserId(), "Member"));
            m.put("rating", r.getRating());
            m.put("comment", r.getComment());
            m.put("updatedAt", r.getUpdatedAt());
            return m;
        }).toList();

        return Map.of(
                "eventId", ev.getId(),
                "averageRating", avg,
                "reviewCount", latest100.size(),
                "highlightMethod", "extractive-frequency-top100",
                "highlights", highlights,
                "reviews", views
        );
    }

    private List<String> extractHighlights(List<Review> reviews) {
        Map<String, Integer> freq = new HashMap<>();
        List<String> sentences = new ArrayList<>();
        for (Review r : reviews) {
            String[] split = r.getComment().split("(?<=[.!?])\\s+");
            for (String s : split) {
                String clean = s.trim();
                if (clean.length() < 20 || clean.length() > 240) continue;
                sentences.add(clean);
                for (String w : clean.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\s]", " ").split("\\s+")) {
                    if (w.length() >= 3 && !STOP_WORDS.contains(w)) {
                        freq.merge(w, 1, Integer::sum);
                    }
                }
            }
        }
        if (sentences.isEmpty()) return List.of();
        sentences.sort((a, b) -> Double.compare(scoreSentence(b, freq), scoreSentence(a, freq)));
        List<String> picked = new ArrayList<>();
        Set<String> seenNorm = new HashSet<>();
        for (String s : sentences) {
            String norm = s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
            if (seenNorm.add(norm)) {
                picked.add(s);
                if (picked.size() >= 2) break;
            }
        }
        return picked;
    }

    private double scoreSentence(String s, Map<String, Integer> freq) {
        String[] words = s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\s]", " ").split("\\s+");
        double score = 0.0;
        int counted = 0;
        for (String w : words) {
            if (w.length() >= 3 && !STOP_WORDS.contains(w)) {
                score += freq.getOrDefault(w, 0);
                counted++;
            }
        }
        return counted == 0 ? 0.0 : score / Math.sqrt(counted);
    }

    @Transactional
    public void saveEvent(String userId, String eventId) {
        if (!eventRepo.existsById(eventId)) {
            throw new NoSuchElementException("Event not found.");
        }
        SavedEvent.Key key = new SavedEvent.Key(userId, eventId);
        if (!savedRepo.existsById(key)) {
            SavedEvent se = new SavedEvent();
            se.setUserId(userId);
            se.setEventId(eventId);
            se.setCreatedAt(Instant.now());
            savedRepo.save(se);
        }
    }

    @Transactional
    public void unsaveEvent(String userId, String eventId) {
        savedRepo.deleteById(new SavedEvent.Key(userId, eventId));
    }

    public List<Map<String, Object>> getSavedEventCards(String userId) {
        List<SavedEvent> saved = savedRepo.findByUserIdOrderByCreatedAtDesc(userId);
        if (saved.isEmpty()) return List.of();
        Set<String> ids = saved.stream().map(SavedEvent::getEventId).collect(Collectors.toSet());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> all = (List<Map<String, Object>>) listEvents(null, null, null, null, "", 0, 48, userId).get("events");
        return all.stream().filter(e -> ids.contains(String.valueOf(e.get("id")))).toList();
    }

    private Map<String, Long> getConfirmed24hCounts() {
        Map<String, Long> map = new HashMap<>();
        Instant since = Instant.now().minus(Duration.ofHours(24));
        for (Object[] row : bookingRepo.countConfirmedByEventSince(since)) {
            map.put((String) row[0], ((Number) row[1]).longValue());
        }
        return map;
    }

    private Map<String, Object> toEventCard(EventEntity e, int futureShowCount, long availSeats, int startingPrice,
                                            double avgRating, long reviewCount, List<String> showCities, boolean saved) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", e.getId());
        m.put("slug", e.getSlug());
        m.put("title", e.getTitle());
        m.put("subtitle", e.getSubtitle());
        m.put("category", e.getCategory());
        m.put("genres", e.getGenres());
        m.put("language", e.getLanguage());
        m.put("formats", e.getFormats());
        m.put("durationMins", e.getDurationMins());
        m.put("certificate", e.getCertificate());
        m.put("rating", avgRating);
        m.put("reviewCount", reviewCount);
        m.put("popularityScore", e.getPopularityScore());
        m.put("basePrice", startingPrice);
        m.put("startingPrice", startingPrice);
        m.put("maxPrice", e.getMaxPrice());
        m.put("posterUrl", e.getPosterUrl());
        m.put("accentColor", e.getAccentColor());
        m.put("description", e.getDescription());
        m.put("directorOrArtist", e.getDirectorOrArtist());
        m.put("tags", e.getTags());
        m.put("cities", e.getCities());
        m.put("showCities", showCities);
        m.put("futureShowCount", futureShowCount);
        m.put("availableSeats", availSeats);
        m.put("soldOut", futureShowCount > 0 && availSeats == 0);
        m.put("featured", e.isFeatured());
        m.put("flashSale", e.isFlashSale());
        m.put("saved", saved);
        return m;
    }

    private String capitalize(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
