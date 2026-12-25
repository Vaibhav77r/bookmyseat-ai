package ai.bookmyseat.config;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.QrTicketService;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Seeds local development fixtures strictly when the "local" profile is active and "prod" is absent.
 * Never runs in production or cloud environments.
 */
@Component
@Profile("local & !prod & !cloud")
public class DataSeeder implements ApplicationRunner {
    private final AppUserRepository userRepo;
    private final VenueRepository venueRepo;
    private final EventRepository eventRepo;
    private final ShowtimeRepository showtimeRepo;
    private final SeatRepository seatRepo;
    private final FlashSaleRepository flashSaleRepo;
    private final PricingRecommendationRepository pricingRepo;
    private final FraudAnalysisRepository fraudRepo;
    private final BookingRepository bookingRepo;
    private final PaymentRepository paymentRepo;
    private final TicketRepository ticketRepo;
    private final GroupBookingRepository groupRepo;
    private final GroupMemberRepository groupMemberRepo;
    private final ReviewRepository reviewRepo;
    private final QrTicketService qrService;
    private final PasswordEncoder encoder;

    public DataSeeder(
            AppUserRepository userRepo, VenueRepository venueRepo, EventRepository eventRepo,
            ShowtimeRepository showtimeRepo, SeatRepository seatRepo, FlashSaleRepository flashSaleRepo,
            PricingRecommendationRepository pricingRepo, FraudAnalysisRepository fraudRepo,
            BookingRepository bookingRepo, PaymentRepository paymentRepo, TicketRepository ticketRepo,
            GroupBookingRepository groupRepo, GroupMemberRepository groupMemberRepo,
            ReviewRepository reviewRepo, QrTicketService qrService, PasswordEncoder encoder) {
        this.userRepo = userRepo;
        this.venueRepo = venueRepo;
        this.eventRepo = eventRepo;
        this.showtimeRepo = showtimeRepo;
        this.seatRepo = seatRepo;
        this.flashSaleRepo = flashSaleRepo;
        this.pricingRepo = pricingRepo;
        this.fraudRepo = fraudRepo;
        this.bookingRepo = bookingRepo;
        this.paymentRepo = paymentRepo;
        this.ticketRepo = ticketRepo;
        this.groupRepo = groupRepo;
        this.groupMemberRepo = groupMemberRepo;
        this.reviewRepo = reviewRepo;
        this.qrService = qrService;
        this.encoder = encoder;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (eventRepo.count() > 0) return;
        Instant now = Instant.now();
        String pass = encoder.encode("DemoPass!2026");

        // Designated local fixture users (disabled in prod)
        seedUser("usr_aarav", "Aarav Mehta", "aarav@bookmyseat.ai", pass, "USER", "Pune",
                "[\"Sci-Fi\",\"Thriller\",\"Anime\"]", "premium", "#ff5665", "Sci-Fi & IMAX Enthusiast", "AARAV-DEMO1");
        seedUser("usr_priya", "Priya Nair", "priya@bookmyseat.ai", pass, "USER", "Bengaluru",
                "[\"Electronic\",\"Indie\",\"Rock\"]", "mid", "#8b5cf6", "Live Music & Indie Fan", "PRIYA-DEMO2");
        seedUser("usr_rohan", "Rohan Kapoor", "rohan@bookmyseat.ai", pass, "USER", "Delhi",
                "[\"Comedy\",\"Theatre\",\"Musical\"]", "budget", "#3b82f6", "Comedy & Theatre Explorer", "ROHAN-DEMO3");
        seedUser("usr_staff", "Meera Joshi", "staff@bookmyseat.ai", pass, "ORGANIZER", "Pune",
                "[\"Drama\",\"Musical\",\"Theatre\"]", "mid", "#f59e0b", "Venue Organizer & Gate Staff", "STAFF-DEMO4");
        seedUser("usr_admin", "Ananya Verma", "organizer@bookmyseat.ai", pass, "ADMIN", "Mumbai",
                "[\"Sci-Fi\",\"Electronic\",\"Theatre\"]", "premium", "#10b981", "Platform Administrator", "ADMIN-DEMO5");

        // Venues (including Pune for reference fixture flows!)
        seedVenue("ven_pvr", "PVR ICON: Phoenix Palladium", "Mumbai", "Lower Parel", "High Street Phoenix, Mumbai", "cinema", 8, 10, "[2,8]", "IMAX LASER SCREEN");
        seedVenue("ven_pune", "Cinepolis: WestEnd Mall", "Pune", "Aundh", "WestEnd Mall, Aundh, Pune", "cinema", 8, 10, "[2,8]", "DOLBY ATMOS SCREEN");
        seedVenue("ven_jio", "Jio World Arena", "Mumbai", "BKC", "G Block, Bandra Kurla Complex, Mumbai", "arena", 8, 12, "[3,9]", "MAIN FESTIVAL STAGE");
        seedVenue("ven_inox", "INOX Laserplex: Garuda", "Bengaluru", "Indiranagar", "Magrath Road, Bengaluru", "cinema", 7, 10, "[2,8]", "DOLBY ATMOS SCREEN");
        seedVenue("ven_ncpa", "NCPA Tata Theatre", "Mumbai", "Nariman Point", "NCPA Marg, Mumbai", "theatre", 7, 10, "[3,7]", "GRAND PROSCENIUM STAGE");
        seedVenue("ven_club", "The Habitat Arena Club", "Bengaluru", "Koramangala", "80 Feet Road, Bengaluru", "club", 6, 10, "[5]", "INTIMATE LIVE STAGE");

        // 12 Events (preserving all supplied posters & artwork)
        seedEvent("evt_solaris", "solaris-drift", "Solaris Drift", "Beyond the final orbit lies the signal.", "movie", "[\"Sci-Fi\",\"Adventure\"]", "English", "[\"IMAX 3D\",\"Dolby Atmos\"]", 148, "UA", 0.0, 0, 97, 290, 720, "/posters/solaris-drift.svg", "#f59e0b", "A lone navigator and AI archivist descend toward a rogue ringed exoplanet emitting a rhythmic broadcast.", "Vikramaditya Sen", "[\"mind-bending\",\"space\",\"imax\"]", "[\"Mumbai\",\"Bengaluru\",\"Delhi\"]", true, false);
        seedEvent("evt_aurora", "aurora-pulse-live", "Aurora Pulse: World Tour", "360° holographic stadium sound experience.", "concert", "[\"Electronic\",\"Indie\"]", "English", "[\"Live Arena\",\"Dolby Spatial\"]", 150, "UA", 0.0, 0, 99, 1299, 3499, "/posters/aurora-live.jpg", "#a855f7", "Sold-out European arena tour featuring a 40-foot LED halo, laser domes, and live analog synths.", "Aurora Pulse", "[\"flash-sale\",\"festival\",\"edm\"]", "[\"Mumbai\"]", true, true);
        seedEvent("evt_kaguya", "kaguya-protocol", "Kaguya Protocol", "Memory is the last unregulated currency.", "movie", "[\"Anime\",\"Sci-Fi\",\"Action\"]", "Japanese", "[\"IMAX 3D\",\"4DX\"]", 118, "UA 13+", 0.0, 0, 95, 260, 690, "/posters/kaguya-protocol.jpg", "#ff5665", "A rookie courier discovers a banned neural blueprint beneath Neo-Kyoto's crimson eclipse.", "Haruto Sato", "[\"cyberpunk\",\"anime\",\"imax\"]", "[\"Pune\",\"Mumbai\",\"Bengaluru\"]", true, false);
        seedEvent("evt_monsoon", "monsoon-noir", "Monsoon Noir", "Every reflection hides a second alibi.", "movie", "[\"Thriller\",\"Crime\",\"Mystery\"]", "Hindi", "[\"Dolby Atmos\",\"2D\"]", 131, "UA 16+", 0.0, 0, 91, 220, 560, "/posters/monsoon-noir.svg", "#0ea5e9", "During Mumbai's heaviest cloudburst, a sound engineer decodes a 4-second voicemail linked to a marina crime.", "Kabir Malhotra", "[\"neo-noir\",\"suspense\"]", "[\"Pune\",\"Mumbai\",\"Delhi\"]", false, false);
        seedEvent("evt_iron", "iron-horizon-rock", "Iron Horizon: Rock Fest", "Loud riffs, pyrotechnics, zero compromise.", "concert", "[\"Rock\",\"Alternative\"]", "English", "[\"Live Arena\"]", 180, "UA 13+", 0.0, 0, 88, 999, 2799, "/posters/steel-anthem.jpg", "#ef4444", "Three powerhouse rock acts collide with blistering solos and fiery festival staging.", "Iron Horizon", "[\"rock\",\"festival\"]", "[\"Mumbai\"]", false, false);
        seedEvent("evt_raga", "the-last-raga", "The Last Raga", "Some melodies refuse to end at dusk.", "movie", "[\"Drama\",\"Musical\"]", "Hindi", "[\"Dolby Atmos\",\"2D\"]", 138, "U", 0.0, 0, 79, 190, 490, "/posters/the-last-raga.jpg", "#d97706", "An aging sitar maestro prepares his granddaughter for one final heritage courtyard recital.", "Siddharth Kulkarni", "[\"classical\",\"family\"]", "[\"Pune\",\"Mumbai\",\"Bengaluru\"]", false, false);
        seedEvent("evt_velvet", "velvet-heist", "Velvet Heist", "Seven charmers. One emerald chandelier.", "movie", "[\"Comedy\",\"Adventure\"]", "English", "[\"2D\",\"Dolby Atmos\"]", 124, "UA", 0.0, 0, 84, 210, 540, "/posters/velvet-heist.svg", "#10b981", "A breezy Monaco caper combining an escape magician, pastry chef, and skeptical auditor.", "Neha Sharma", "[\"heist\",\"fun\",\"family\"]", "[\"Bengaluru\",\"Mumbai\"]", false, false);
        seedEvent("evt_pines", "whispering-pines", "Whispering Pines", "Never answer the knock before sunrise.", "movie", "[\"Horror\",\"Mystery\"]", "English", "[\"Dolby Atmos\",\"2D\"]", 112, "A", 0.0, 0, 76, 200, 480, "/posters/whispering-pines.svg", "#6366f1", "Acoustic researchers in a fog-locked Himalayan cabin hear their own voices echoing from the pines.", "Daniel Mathews", "[\"horror\",\"mystery\"]", "[\"Mumbai\"]", false, false);
        seedEvent("evt_strings", "strings-and-echoes", "Strings & Echoes: Unplugged", "Candlelit indie-fusion evening.", "concert", "[\"Indie\",\"Acoustic\"]", "Hindi", "[\"Unplugged\",\"Club Live\"]", 120, "U", 0.0, 0, 82, 799, 1699, "/posters/strings-echoes.svg", "#f59e0b", "Warm acoustic storytelling blending fretless bass, guitar, and ambient tabla.", "The Banyan Collective", "[\"chill\",\"acoustic\",\"date-night\"]", "[\"Bengaluru\",\"Mumbai\"]", false, false);
        seedEvent("evt_comedy", "late-night-roast", "Late Night Roast & Improv", "Unfiltered stand-up & crowd-work.", "comedy", "[\"Comedy\",\"Stand-Up\"]", "Hindi", "[\"Club Live\"]", 95, "A", 0.0, 0, 86, 499, 999, "/posters/laugh-circuit.svg", "#f97316", "Four sharp touring comics trade unscripted roasts and spontaneous audience crowd-work.", "Kunal Deshpande", "[\"funny\",\"weekend\"]", "[\"Bengaluru\"]", false, false);
        seedEvent("evt_musical", "dynasty-of-light", "Dynasty of Light: The Musical", "28-piece live orchestra & royal spectacle.", "theatre", "[\"Theatre\",\"Musical\"]", "Hindi", "[\"Grand Stage\"]", 155, "U", 0.0, 0, 85, 650, 2100, "/posters/dynasty-of-light.svg", "#eab308", "Opulent painted sets, aerial choreography, and soaring orchestral music at Tata Theatre.", "Meghna Chatterjee", "[\"cultural\",\"family\"]", "[\"Mumbai\"]", false, false);
        seedEvent("evt_esports", "apex-arena-finals", "Apex Arena: Grand Finals", "Top 4 pro squads battle live.", "sports", "[\"Esports\",\"Action\"]", "English", "[\"Live Arena\"]", 210, "U", 0.0, 0, 90, 599, 1799, "/posters/apex-arena.svg", "#06b6d4", "Championship tactical esports inside a roaring arena with panoramic LED replay walls.", "Apex League", "[\"gaming\",\"adrenaline\"]", "[\"Mumbai\"]", false, false);

        // Future Showtimes (Pune + Mumbai + Bengaluru)
        seedShowtime("st_sol_1", "evt_solaris", "ven_pvr", "IMAX Audi 1", "IMAX 3D", "English", now.plus(8, ChronoUnit.HOURS), 148, 320, 0.42);
        seedShowtime("st_sol_2", "evt_solaris", "ven_inox", "Atmos Screen 2", "Dolby Atmos", "English", now.plus(32, ChronoUnit.HOURS), 148, 290, 0.28);
        seedShowtime("st_aur_flash", "evt_aurora", "ven_jio", "Main Bowl (FLASH SALE)", "Live Arena", "English", now.plus(26, ChronoUnit.HOURS), 150, 1499, 0.62);
        seedShowtime("st_kag_1", "evt_kaguya", "ven_pvr", "IMAX Audi 2", "IMAX 3D", "Japanese", now.plus(12, ChronoUnit.HOURS), 118, 290, 0.50);
        seedShowtime("st_kag_pune", "evt_kaguya", "ven_pune", "Atmos Audi 1", "Dolby Atmos", "Japanese", now.plus(16, ChronoUnit.HOURS), 118, 260, 0.25);
        seedShowtime("st_mon_1", "evt_monsoon", "ven_pvr", "Audi 3", "Dolby Atmos", "Hindi", now.plus(18, ChronoUnit.HOURS), 131, 240, 0.35);
        seedShowtime("st_mon_pune", "evt_monsoon", "ven_pune", "Audi 2", "Dolby Atmos", "Hindi", now.plus(20, ChronoUnit.HOURS), 131, 220, 0.20);
        seedShowtime("st_raga_pune", "evt_raga", "ven_pune", "Heritage Screen 3", "Dolby Atmos", "Hindi", now.plus(30, ChronoUnit.HOURS), 138, 190, 0.15);
        seedShowtime("st_iron_so", "evt_iron", "ven_jio", "Festival Pit (SOLD OUT)", "Live Arena", "English", now.plus(48, ChronoUnit.HOURS), 180, 1299, 1.0);
        seedShowtime("st_com_1", "evt_comedy", "ven_club", "Main Room", "Club Live", "Hindi", now.plus(22, ChronoUnit.HOURS), 95, 550, 0.40);
        seedShowtime("st_mus_1", "evt_musical", "ven_ncpa", "Grand Stage", "Grand Stage", "Hindi", now.plus(54, ChronoUnit.HOURS), 155, 790, 0.45);
        seedShowtime("st_esp_1", "evt_esports", "ven_jio", "Championship Stage", "Live Arena", "English", now.plus(72, ChronoUnit.HOURS), 210, 690, 0.50);
        seedShowtime("st_str_1", "evt_strings", "ven_club", "Acoustic Hall", "Unplugged", "Hindi", now.plus(40, ChronoUnit.HOURS), 120, 890, 0.30);

        // Active Flash Sale configuration
        FlashSale fs = new FlashSale();
        fs.setId("flash_aurora_2026");
        fs.setEventId("evt_aurora");
        fs.setShowtimeId("st_aur_flash");
        fs.setSaleStartTime(now.minus(5, ChronoUnit.MINUTES));
        fs.setMaxTicketsPerUser(4);
        fs.setTotalInventory(96);
        fs.setBatchAdmitSize(15);
        fs.setAdmitIntervalSeconds(10);
        fs.setBookingTimeLimitSeconds(300);
        fs.setActive(true);
        fs.setCreatedAt(now);
        flashSaleRepo.save(fs);

        // Seed 1 confirmed DEMO booking + payment + 2 signed QR tickets for Aarav
        Booking demoBk = new Booking();
        demoBk.setId("bk_demo_aarav");
        demoBk.setBookingRef("BMS-DEMO2026");
        demoBk.setUserId("usr_aarav");
        demoBk.setShowtimeId("st_sol_1");
        demoBk.setEventId("evt_solaris");
        demoBk.setStatus("CONFIRMED");
        demoBk.setSubtotal(860);
        demoBk.setConvenienceFee(52);
        demoBk.setGstAmount(9);
        demoBk.setTotalAmount(921);
        demoBk.setIdempotencyKey("seed_java_idem_01");
        demoBk.setRazorpayOrderId("order_seed_solaris_1");
        demoBk.setRazorpayPaymentId("pay_seed_solaris_1");
        demoBk.setProviderMode("DEMO");
        demoBk.setFraudRiskScore(12);
        demoBk.setFraudRiskCategory("LOW");
        demoBk.setCreatedAt(now.minus(2, ChronoUnit.HOURS));
        demoBk.setUpdatedAt(now.minus(2, ChronoUnit.HOURS));
        bookingRepo.save(demoBk);

        Payment demoPay = new Payment();
        demoPay.setId("pay_demo_aarav");
        demoPay.setBookingId(demoBk.getId());
        demoPay.setUserId("usr_aarav");
        demoPay.setAmount(921);
        demoPay.setMethod("DEMO");
        demoPay.setMaskedInstrument("DEMO Simulation (No Charge)");
        demoPay.setStatus("SUCCEEDED");
        demoPay.setGatewayOrderId("order_seed_solaris_1");
        demoPay.setGatewayPaymentId("pay_seed_solaris_1");
        demoPay.setProviderMode("DEMO");
        demoPay.setCreatedAt(now.minus(2, ChronoUnit.HOURS));
        demoPay.setUpdatedAt(now.minus(2, ChronoUnit.HOURS));
        paymentRepo.save(demoPay);

        for (String lbl : List.of("E5", "E6")) {
            String seatId = "seat_st_sol_1_" + lbl;
            seatRepo.findById(seatId).ifPresent(seat -> {
                seat.setStatus("BOOKED");
                seat.setBookingId(demoBk.getId());
                seatRepo.save(seat);
                Ticket t = new Ticket();
                t.setId("tkt_demo_" + lbl);
                t.setBookingId(demoBk.getId());
                t.setShowtimeId("st_sol_1");
                t.setSeatId(seatId);
                t.setOwnerUserId("usr_aarav");
                t.setSeatLabel(lbl);
                t.setZone(seat.getZone());
                t.setSeatPrice(seat.getPrice());
                t.setTicketCode("BMS-DEMO2026-" + lbl);
                t.setQrPayload(qrService.signPayload(t.getTicketCode(), "st_sol_1", lbl, 1));
                t.setStatus("ACTIVE");
                t.setExpiresAt(now.plus(24, ChronoUnit.HOURS));
                t.setCreatedAt(now);
                ticketRepo.save(t);
            });
        }

        // Seed 2 real member reviews on Solaris Drift & Kaguya Protocol so extractive highlights work honestly
        seedReview("usr_aarav", "evt_solaris", 5, "The sound mixing in IMAX shakes the entire auditorium. Visual pacing stays gripping right through the final act.", now.minus(3, ChronoUnit.HOURS));
        seedReview("usr_priya", "evt_solaris", 4, "Ambient synth score pairs brilliantly with deep space cinematography. Worth watching on the biggest screen available.", now.minus(2, ChronoUnit.HOURS));
        seedReview("usr_priya", "evt_kaguya", 5, "Sharp cyberpunk animation and kinetic chase sequences. The Dolby Atmos mix shines in Neo-Kyoto rain scenes.", now.minus(1, ChronoUnit.HOURS));
        seedReview("usr_rohan", "evt_raga", 5, "Deeply moving courtyard recital with warm acoustic sitar tones. An ideal Hindi cinema outing for families.", now.minus(1, ChronoUnit.HOURS));

        // Seed Pricing Recommendations (Pending Organizer Approval)
        seedPricingRec("prc_seed_aurora", "evt_aurora", "st_aur_flash", 1499, 1790, 19.4, 91, "SURGE", 143904, 166200, "Flash-sale demand at 62% fill with rapid booking velocity. Requires organizer approval before updating live prices.");
        seedPricingRec("prc_seed_solaris", "evt_solaris", "st_sol_1", 320, 360, 12.5, 76, "HIGH", 25600, 28100, "Strong IMAX prime-slot demand trajectory (+12.5% suggested uplift).");
        seedPricingRec("prc_seed_comedy", "evt_comedy", "st_com_1", 550, 500, -9.1, 41, "MODERATE", 33000, 34500, "Early-bird discount suggested to accelerate weekday club fill.");

        // Seed Fraud Alert history (demoing explainable risk tiers)
        seedFraudAlert("frd_seed_crit", "usr_rohan", "evt_aurora", 88, "CRITICAL", "MANUAL_REVIEW", 0.91, 0.82,
                "[{\"code\":\"BOT_REQUEST_RATE\",\"weight\":25,\"detail\":\"92 req/min automated polling\"},{\"code\":\"REPEATED_PAYMENT_FAILURES\",\"weight\":24,\"detail\":\"5 failed cards in 1h\"}]",
                "Sample simulator alert — flagged for manual review (never permanently auto-blocked).");
        seedFraudAlert("frd_seed_high", "usr_priya", "evt_iron", 67, "HIGH", "TEMPORARILY_RESTRICT", 0.72, 0.56,
                "[{\"code\":\"MULTI_IP_ROTATION\",\"weight\":15,\"detail\":\"5 distinct IPs in 24h\"}]",
                "Sample alert — review manually before applying restrictions.");
        seedFraudAlert("frd_seed_low", "usr_aarav", "evt_solaris", 12, "LOW", "ALLOW", 0.08, 0.14,
                "[{\"code\":\"NORMAL_ACTIVITY\",\"weight\":0,\"detail\":\"Consistent returning fan profile\"}]",
                "Low risk normal booking behavior.");

        // Seed 1 sample collaborative group booking session on The Last Raga (Pune)
        GroupBooking gb = new GroupBooking();
        gb.setId("grp_demo_raga");
        gb.setInviteCode("BMS-RAGA");
        gb.setShowtimeId("st_raga_pune");
        gb.setEventId("evt_raga");
        gb.setOrganizerUserId("usr_aarav");
        gb.setTitle("The Last Raga Pune Crew");
        gb.setMaxMembers(6);
        gb.setStatus("OPEN");
        gb.setExpiresAt(now.plus(6, ChronoUnit.HOURS));
        gb.setCreatedAt(now);
        groupRepo.save(gb);

        GroupMember gm = new GroupMember();
        gm.setId("gm_demo_aarav");
        gm.setGroupBookingId(gb.getId());
        gm.setUserId("usr_aarav");
        gm.setDisplayName("Aarav Mehta");
        gm.setPaymentStatus("PENDING");
        gm.setJoinedAt(now);
        groupMemberRepo.save(gm);
    }

    private void seedUser(String id, String name, String email, String passHash, String role, String city,
                          String genres, String budget, String color, String persona, String referralCode) {
        AppUser u = new AppUser();
        u.setId(id); u.setName(name); u.setEmail(email); u.setPasswordHash(passHash); u.setRole(role);
        u.setCity(city); u.setPreferredGenres(genres); u.setPreferredLanguages("[\"English\",\"Hindi\"]");
        u.setBudgetTier(budget); u.setAvatarColor(color); u.setPersonaLabel(persona);
        u.setReferralCode(referralCode); u.setCreatedAt(Instant.now());
        userRepo.save(u);
    }

    private void seedVenue(String id, String name, String city, String area, String addr, String type,
                           int rows, int cols, String aisles, String stage) {
        Venue v = new Venue();
        v.setId(id); v.setName(name); v.setCity(city); v.setArea(area); v.setAddress(addr);
        v.setVenueType(type); v.setTotalRows(rows); v.setTotalCols(cols); v.setAisleAfterCols(aisles); v.setStageLabel(stage);
        venueRepo.save(v);
    }

    private void seedEvent(String id, String slug, String title, String sub, String cat, String genres, String lang,
                           String fmts, int dur, String cert, double rating, int votes, double pop, int baseP, int maxP,
                           String poster, String accent, String desc, String dir, String tags, String cities, boolean feat, boolean flash) {
        EventEntity e = new EventEntity();
        e.setId(id); e.setSlug(slug); e.setTitle(title); e.setSubtitle(sub); e.setCategory(cat);
        e.setGenres(genres); e.setLanguage(lang); e.setFormats(fmts); e.setDurationMins(dur);
        e.setCertificate(cert); e.setRating(rating); e.setVoteCount(votes); e.setPopularityScore(pop);
        e.setBasePrice(baseP); e.setMaxPrice(maxP); e.setPosterUrl(poster); e.setAccentColor(accent);
        e.setDescription(desc); e.setDirectorOrArtist(dir); e.setTags(tags); e.setCities(cities);
        e.setFeatured(feat); e.setFlashSale(flash); e.setCreatedAt(Instant.now());
        eventRepo.save(e);
    }

    private void seedShowtime(String id, String eventId, String venueId, String screen, String format, String lang,
                              Instant start, int durMins, int basePrice, double occ) {
        Venue v = venueRepo.findById(venueId).orElseThrow();
        int total = v.getTotalRows() * v.getTotalCols();
        Showtime s = new Showtime();
        s.setId(id); s.setEventId(eventId); s.setVenueId(venueId); s.setScreenName(screen);
        s.setFormat(format); s.setLanguage(lang); s.setStartTime(start);
        s.setEndTime(start.plus(durMins, ChronoUnit.MINUTES)); s.setBasePrice(basePrice);
        s.setTotalSeats(total); s.setStatus(occ >= 1.0 ? "SOLD_OUT" : "ON_SALE");
        showtimeRepo.save(s);

        int targetBooked = (int) Math.round(total * occ);
        int count = 0;
        for (int r = 0; r < v.getTotalRows(); r++) {
            String rowLbl = String.valueOf((char) ('A' + r));
            String zone = r < 2 ? "Classic" : r >= v.getTotalRows() - 2 ? "VIP Recliner" : "Prime";
            String type = r < 2 ? "standard" : r >= v.getTotalRows() - 2 ? "recliner" : "prime";
            int price = (int) Math.round((basePrice * (r < 2 ? 1.0 : r >= v.getTotalRows() - 2 ? 1.85 : 1.35)) / 10.0) * 10;
            for (int c = 1; c <= v.getTotalCols(); c++) {
                String lbl = rowLbl + c;
                Seat seat = new Seat();
                seat.setId("seat_" + id + "_" + lbl);
                seat.setShowtimeId(id);
                seat.setSeatLabel(lbl);
                seat.setRowLabel(rowLbl);
                seat.setRowIndex(r);
                seat.setColIndex(c);
                seat.setZone(zone);
                seat.setPrice(price);
                seat.setSeatType(type);
                seat.setAisle(c == 1 || c == v.getTotalCols());
                seat.setAccessible(r == 0 && (c == 1 || c == v.getTotalCols()));
                boolean keepOpen = ("st_sol_1".equals(id) && (lbl.equals("E5") || lbl.equals("E6") || lbl.equals("E7") || lbl.equals("E8")));
                if (occ >= 1.0 || (count < targetBooked && !keepOpen)) {
                    seat.setStatus("BOOKED");
                    count++;
                } else {
                    seat.setStatus("AVAILABLE");
                }
                seatRepo.save(seat);
            }
        }
    }

    private void seedReview(String userId, String eventId, int rating, String comment, Instant at) {
        Review r = new Review();
        r.setUserId(userId);
        r.setEventId(eventId);
        r.setRating(rating);
        r.setComment(comment);
        r.setCreatedAt(at);
        r.setUpdatedAt(at);
        reviewRepo.save(r);
    }

    private void seedPricingRec(String id, String eventId, String showtimeId, int cur, int rec, double pct,
                                int score, String cls, int revBase, int revRec, String rationale) {
        PricingRecommendation pr = new PricingRecommendation();
        pr.setId(id); pr.setEventId(eventId); pr.setShowtimeId(showtimeId);
        pr.setCurrentPrice(cur); pr.setRecommendedPrice(rec); pr.setPriceChangePct(pct);
        pr.setPredictedDemandScore(score); pr.setDemandClassification(cls);
        pr.setEstimatedRevenueBase(revBase); pr.setEstimatedRevenueRecommended(revRec);
        pr.setTrendJson("[{\"label\":\"Now\",\"projectedPrice\":" + cur + "},{\"label\":\"+8h\",\"projectedPrice\":"
                + Math.round((cur + rec) / 2.0) + "},{\"label\":\"Show\",\"projectedPrice\":" + rec + "}]");
        pr.setRationale(rationale); pr.setModelVersion("pricing-gbr-v1.0");
        pr.setStatus("PENDING_APPROVAL"); pr.setCreatedAt(Instant.now());
        pricingRepo.save(pr);
    }

    private void seedFraudAlert(String id, String userId, String eventId, int score, String cat, String action,
                                double prob, double anom, String ind, String exp) {
        FraudAnalysis fa = new FraudAnalysis();
        fa.setId(id); fa.setUserId(userId); fa.setEventId(eventId);
        fa.setRiskScore(score); fa.setRiskCategory(cat); fa.setRecommendedAction(action);
        fa.setSupervisedProbability(prob); fa.setAnomalyScore(anom);
        fa.setIndicatorsJson(ind); fa.setExplanation(exp);
        fa.setModelVersion("fraud-ensemble-v1.0");
        fa.setResolutionStatus(score >= 60 ? "OPEN" : "AUTO_CLEARED");
        fa.setCreatedAt(Instant.now());
        fraudRepo.save(fa);
    }
}
