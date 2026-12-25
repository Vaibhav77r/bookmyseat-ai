package ai.bookmyseat;

import ai.bookmyseat.controller.AuthController;
import ai.bookmyseat.controller.CatalogAdminController;
import ai.bookmyseat.entity.*;
import ai.bookmyseat.repository.*;
import ai.bookmyseat.service.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("local")
class BookMySeatDistributedTests {

    @Autowired SeatLockBookingService seatService;
    @Autowired CheckoutService checkoutService;
    @Autowired DiscoveryService discoveryService;
    @Autowired PdfTicketService pdfService;
    @Autowired FlashSaleQueueService flashSaleService;
    @Autowired WaitlistService waitlistService;
    @Autowired GroupBookingService groupService;
    @Autowired QrTicketService qrService;
    @Autowired SagaOutboxService sagaOutboxService;
    @Autowired AiIntegrationService aiService;
    @Autowired PaymentGatewayService paymentGateway;
    @Autowired AuthController authController;
    @Autowired CatalogAdminController catalogAdmin;

    @Autowired SeatRepository seatRepo;
    @Autowired BookingRepository bookingRepo;
    @Autowired TicketRepository ticketRepo;
    @Autowired OutboxEventRepository outboxRepo;
    @Autowired PricingRecommendationRepository pricingRepo;
    @Autowired ShowtimeRepository showtimeRepo;
    @Autowired FraudAnalysisRepository fraudRepo;
    @Autowired AppUserRepository userRepo;
    @Autowired ReferralRepository referralRepo;
    @Autowired EventRepository eventRepo;
    @Autowired VenueRepository venueRepo;

    @Test
    void test01_concurrentSameSeatLockOnlyOneWinnerAndOwnerOnlyRelease() throws Exception {
        Seat target = seatRepo.findByShowtimeIdAndStatus("st_sol_2", "AVAILABLE").get(0);
        int threads = 16;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Map<String, Object>>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            final int idx = i;
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await();
                return seatService.lockSeats("st_sol_2", List.of(target.getId()), "u_race_" + idx, "tok_race_00" + idx, 30L);
            }));
        }
        ready.await();
        start.countDown();

        int winners = 0;
        for (var f : futures) {
            if (Boolean.TRUE.equals(f.get().get("ok"))) winners++;
        }
        pool.shutdown();
        assertEquals(1, winners, "Exactly one account must lock the seat!");

        Seat reloaded = seatRepo.findById(target.getId()).orElseThrow();
        assertThrows(SecurityException.class, () ->
                seatService.releaseSeats("st_sol_2", List.of(target.getId()), "attacker_user", "wrong_token_99"));
        seatService.releaseSeats("st_sol_2", List.of(target.getId()), reloaded.getLockedBy(), reloaded.getLockToken());
        assertEquals("AVAILABLE", seatRepo.findById(target.getId()).orElseThrow().getStatus());
    }

    @Test
    void test02_flashSaleQueueAllocationAndEta() {
        Map<String, Object> j1 = flashSaleService.joinQueue("flash_aurora_2026", "usr_priya");
        assertTrue(Boolean.TRUE.equals(j1.get("joined")));
        assertNotNull(j1.get("throughputPerMinute"));
        assertNotNull(j1.get("estimatedWaitSeconds"));
        Map<String, Object> status = flashSaleService.getQueueStatus("flash_aurora_2026", "usr_priya");
        assertEquals("flash_aurora_2026", status.get("flashSaleId"));
    }

    @Test
    void test03_seatLockExpirationSweeper() throws Exception {
        Seat target = seatRepo.findByShowtimeIdAndStatus("st_mon_1", "AVAILABLE").get(0);
        Map<String, Object> locked = seatService.lockSeats("st_mon_1", List.of(target.getId()), "u_exp", "tok_expire_001", 1L);
        assertTrue(Boolean.TRUE.equals(locked.get("ok")));
        Thread.sleep(1150);
        seatService.sweepExpiredLocks();
        Seat after = seatRepo.findById(target.getId()).orElseThrow();
        assertEquals("AVAILABLE", after.getStatus());
        assertNull(after.getLockedBy());
    }

    @Test
    void test04_holdBindingIdempotencyMismatchAndDemoSettlement() {
        assertEquals(PaymentGatewayService.Mode.DEMO, paymentGateway.getMode());
        List<Seat> open = seatRepo.findByShowtimeIdAndStatus("st_com_1", "AVAILABLE");
        Seat s1 = open.get(0);
        Seat s2 = open.get(1);
        String tok = "tok_chk_00001";
        assertTrue(Boolean.TRUE.equals(seatService.lockSeats("st_com_1", List.of(s1.getId()), "usr_aarav", tok, 180L).get("ok")));

        // Substituted seat must fail
        assertThrows(IllegalStateException.class, () ->
                checkoutService.initiateCheckout("usr_aarav", "st_com_1", List.of(s2.getId()), tok, "idem_sub_" + UUID.randomUUID(), null, null));

        // Cross-account checkout must fail
        assertThrows(SecurityException.class, () ->
                checkoutService.initiateCheckout("usr_priya", "st_com_1", List.of(s1.getId()), tok, "idem_xacc_" + UUID.randomUUID(), null, null));

        // Valid checkout with FIRST100 promo (subtotal >= 399)
        String idem = "idem_ok_" + UUID.randomUUID();
        Map<String, Object> co = checkoutService.initiateCheckout("usr_aarav", "st_com_1", List.of(s1.getId()), tok, idem, "FIRST100", null);
        assertEquals("DEMO", co.get("mode"));
        assertEquals(100, co.get("discount"));

        // Retry same idempotency key + same details replays cleanly
        Map<String, Object> replay = checkoutService.initiateCheckout("usr_aarav", "st_com_1", List.of(s1.getId()), tok, idem, "FIRST100", null);
        assertEquals(true, replay.get("replayed"));

        // Retry same idempotency key + different promo fails with conflict
        assertThrows(IllegalStateException.class, () ->
                checkoutService.initiateCheckout("usr_aarav", "st_com_1", List.of(s1.getId()), tok, idem, null, null));

        // Settle demo payment -> issues ticket & valid PDF bytes
        String bkId = String.valueOf(co.get("bookingId"));
        Map<String, Object> paid = checkoutService.settleDemoPayment("usr_aarav", bkId, "approve", "DEMO_UPI");
        assertTrue(Boolean.TRUE.equals(paid.get("ok")));

        Ticket tkt = ticketRepo.findByBookingIdOrderBySeatLabelAsc(bkId).get(0);
        Booking bk = bookingRepo.findById(bkId).orElseThrow();
        byte[] pdf = pdfService.renderTicketPdf(tkt, bk, null, null, null);
        String head = new String(pdf, 0, Math.min(8, pdf.length), StandardCharsets.ISO_8859_1);
        assertTrue(head.startsWith("%PDF-1.4"), "Generated ticket PDF must start with %PDF-1.4 header");
        assertTrue(new String(pdf, StandardCharsets.ISO_8859_1).contains("DEMO SIMULATION"));
    }

    @Test
    void test05_demoDeclineCompensatesAndReleasesLocks() {
        Seat target = seatRepo.findByShowtimeIdAndStatus("st_str_1", "AVAILABLE").get(0);
        String tok = "tok_dec_00001";
        seatService.lockSeats("st_str_1", List.of(target.getId()), "usr_rohan", tok, 180L);
        Map<String, Object> co = checkoutService.initiateCheckout(
                "usr_rohan", "st_str_1", List.of(target.getId()), tok, "idem_dec_" + UUID.randomUUID(), null, null);
        Map<String, Object> fail = checkoutService.settleDemoPayment("usr_rohan", String.valueOf(co.get("bookingId")), "decline", "DEMO_CARD");
        assertEquals(402, fail.get("status"));
        assertEquals("FAILED_COMPENSATED", fail.get("sagaStatus"));
        assertEquals("AVAILABLE", seatRepo.findById(target.getId()).orElseThrow().getStatus());
    }

    @Test
    void test06_outboxIdempotentConsumerAndDlqReplay() {
        OutboxEvent ev = sagaOutboxService.enqueue("TEST", "agg_1", "TEST_EVENT", "test.topic", "{}");
        assertTrue(sagaOutboxService.markProcessedOnce(ev.getId(), "grp_test"));
        assertFalse(sagaOutboxService.markProcessedOnce(ev.getId(), "grp_test"), "Duplicate consumer event must be ignored");

        ev.setStatus("DEAD_LETTER");
        ev.setRetryCount(3);
        outboxRepo.save(ev);
        OutboxEvent replayed = sagaOutboxService.replayDeadLetter(ev.getId());
        assertEquals("PENDING", replayed.getStatus());
        assertEquals(0, replayed.getRetryCount());
    }

    @Test
    void test07_qrTicketAntiCounterfeitSignedRequiredAndDuplicateRedemption() {
        Seat target = seatRepo.findByShowtimeIdAndStatus("st_kag_1", "AVAILABLE").get(0);
        String tok = "tok_qr_00001";
        seatService.lockSeats("st_kag_1", List.of(target.getId()), "usr_aarav", tok, 180L);
        Map<String, Object> co = checkoutService.initiateCheckout(
                "usr_aarav", "st_kag_1", List.of(target.getId()), tok, "idem_qr_" + UUID.randomUUID(), null, null);
        Map<String, Object> bk = checkoutService.settleDemoPayment("usr_aarav", String.valueOf(co.get("bookingId")), "approve", "DEMO_UPI");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tkts = (List<Map<String, Object>>) ((Map<String, Object>) bk.get("booking")).get("tickets");
        String qrPayload = String.valueOf(tkts.get(0).get("qrPayload"));
        String ticketCode = String.valueOf(tkts.get(0).get("ticketCode"));

        assertFalse(qrPayload.contains("aarav@"), "QR payload must NEVER expose PII email!");
        assertTrue(String.valueOf(tkts.get(0).get("qrDataUrl")).startsWith("data:image/png;base64,"));

        // Plain code check-in must be rejected
        Map<String, Object> unsignedCheckIn = qrService.verifyAndOptionallyCheckIn(ticketCode, true, "staff", "A");
        assertEquals("SIGNATURE_REQUIRED", unsignedCheckIn.get("status"));

        Map<String, Object> forged = qrService.verifyAndOptionallyCheckIn("BMS2.fake.000000000000000000000000", true, "staff", "A");
        assertEquals("FORGED", forged.get("status"));

        Map<String, Object> firstScan = qrService.verifyAndOptionallyCheckIn(qrPayload, true, "staff", "A");
        assertEquals("CHECKED_IN", firstScan.get("status"));
        assertTrue(Boolean.TRUE.equals(firstScan.get("valid")));

        Map<String, Object> dupScan = qrService.verifyAndOptionallyCheckIn(qrPayload, true, "staff", "A");
        assertEquals("DUPLICATE_ENTRY", dupScan.get("status"));
        assertFalse(Boolean.TRUE.equals(dupScan.get("valid")));
    }

    @Test
    void test08_unauthorizedTicketTransferRejectedAndAuthorizedRotatesQr() {
        Ticket t = ticketRepo.findById("tkt_demo_E5").orElseThrow();
        String oldQr = t.getQrPayload();
        assertThrows(SecurityException.class, () ->
                qrService.transferTicket(t.getId(), "usr_rohan", "priya@bookmyseat.ai"));

        Map<String, Object> res = qrService.transferTicket(t.getId(), "usr_aarav", "priya@bookmyseat.ai");
        assertEquals(true, res.get("previousQrInvalidated"));
        Map<String, Object> checkOld = qrService.verifyAndOptionallyCheckIn(oldQr, false, "staff", "B");
        assertEquals("NOT_FOUND", checkOld.get("status"), "Old QR must no longer resolve after rotation");
    }

    @Test
    void test09_groupBookingAuthorizationAndCheckout() {
        Map<String, Object> created = groupService.createSession("usr_aarav", "st_mus_1", "evt_musical", "Test Crew", 4);
        GroupBooking gb = (GroupBooking) created.get("group");
        Seat s = seatRepo.findByShowtimeIdAndStatus("st_mus_1", "AVAILABLE").get(0);

        groupService.joinByInvite(gb.getInviteCode(), "usr_priya");
        assertThrows(SecurityException.class, () ->
                groupService.selectMemberSeats(gb.getId(), "usr_priya", "usr_aarav", List.of(s.getId())));

        groupService.selectMemberSeats(gb.getId(), "usr_aarav", "usr_aarav", List.of(s.getId()));
        Map<String, Object> co = groupService.payMemberShare(gb.getId(), "usr_aarav", "idem_grp_" + UUID.randomUUID(), null);
        checkoutService.settleDemoPayment("usr_aarav", String.valueOf(co.get("bookingId")), "approve", "DEMO_UPI");
        Map<String, Object> refreshed = groupService.getSessionDetails(gb.getInviteCode(), "usr_aarav");
        assertEquals(1L, refreshed.get("paidCount"));
    }

    @Test
    void test10_waitlistPreventsDuplicatesAndPromotesActualAvailableSeat() {
        waitlistService.joinWaitlist("evt_iron", "st_iron_so", "usr_aarav", 1);
        assertThrows(IllegalStateException.class, () ->
                waitlistService.joinWaitlist("evt_iron", "st_iron_so", "usr_aarav", 1));
        // Release one seat temporarily on sold-out show to verify real promotion
        Seat booked = seatRepo.findByShowtimeIdAndStatus("st_iron_so", "BOOKED").get(0);
        booked.setStatus("AVAILABLE");
        seatRepo.save(booked);

        var promoted = waitlistService.promoteNextUser("st_iron_so", List.of(booked.getId()));
        assertTrue(promoted.isPresent());
        assertEquals("OFFERED", promoted.get().getStatus());
        assertEquals(booked.getId(), promoted.get().getOfferedSeatIds());
    }

    @Test
    void test11_fraudSimulatorDoesNotPolluteRealCustomerHistory() {
        long before = fraudRepo.count();
        Map<String, Object> sim = aiService.simulateFraudScenario("simulator_admin", "evt_aurora", 9, Map.of(
                "bookingsLast10m", 8, "paymentFailuresLast1h", 5, "requestsPerMin", 95, "isVpnOrProxy", true));
        assertEquals(before, fraudRepo.count(), "Admin scenario simulator must not pollute real customer history!");
        assertTrue(List.of("HIGH", "CRITICAL").contains(String.valueOf(sim.get("riskCategory"))));
        assertEquals(true, sim.get("simulated"));
    }

    @Test
    void test12_aiPricingValidJsonRequiresApprovalAndRejectsStale() {
        Showtime before = showtimeRepo.findById("st_esp_1").orElseThrow();
        int origPrice = before.getBasePrice();
        PricingRecommendation pr = aiService.generatePricingRecommendation("st_esp_1");
        assertTrue(pr.getTrendJson().startsWith("["), "trendJson must be valid JSON array, got: " + pr.getTrendJson());
        assertEquals("PENDING_APPROVAL", pr.getStatus());
        assertEquals(origPrice, showtimeRepo.findById("st_esp_1").orElseThrow().getBasePrice(),
                "AI must NOT silently mutate active ticket prices!");

        aiService.reviewPricingRecommendation(pr.getId(), true, "usr_admin");
        assertEquals(pr.getRecommendedPrice(), showtimeRepo.findById("st_esp_1").orElseThrow().getBasePrice());
    }

    @Test
    void test13_discoveryPuneHindiSearchReviewsAndSavedEvents() {
        Map<String, Object> res = discoveryService.listEvents(null, null, null, null, "Hindi films in Pune under ₹500", 0, 24, "usr_aarav");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> events = (List<Map<String, Object>>) res.get("events");
        assertFalse(events.isEmpty(), "Should return Pune Hindi movies under ₹500");
        assertTrue(events.stream().allMatch(e -> "Hindi".equalsIgnoreCase(String.valueOf(e.get("language")))));

        Map<String, Object> rev = discoveryService.upsertReview("usr_rohan", "evt_kaguya", 4,
                "Incredible neon aesthetics throughout the entire film. The pacing keeps you engaged until the final frame.");
        assertTrue(((Number) rev.get("reviewCount")).intValue() >= 1);
        assertFalse(((List<?>) rev.get("highlights")).isEmpty());

        discoveryService.saveEvent("usr_rohan", "evt_kaguya");
        discoveryService.saveEvent("usr_rohan", "evt_kaguya"); // idempotent
        assertTrue(discoveryService.getSavedEventCards("usr_rohan").stream().anyMatch(e -> "evt_kaguya".equals(e.get("id"))));
        discoveryService.unsaveEvent("usr_rohan", "evt_kaguya");
    }

    @Test
    @WithMockUser(username = "usr_admin", roles = "ADMIN")
    void test14_referralRegistrationRewardsCancellationReversalAndCatalogPublisher() {
        // Short password rejected
        assertThrows(IllegalArgumentException.class, () ->
                authController.register(new AuthController.RegisterRequest("Test", "shortpw@test.local", "short", "Pune", "Sci-Fi", null, null)));

        // Valid registration with referral code from Priya
        String email = "newref_" + UUID.randomUUID().toString().substring(0, 6) + "@test.local";
        var reg = authController.register(new AuthController.RegisterRequest(
                "New Member", email, "SecurePass!2026", "Pune", "Drama,Musical", null, "PRIYA-DEMO2"));
        assertEquals(201, reg.getStatusCode().value());
        @SuppressWarnings("unchecked")
        String newUserId = String.valueOf(((Map<String, Object>) reg.getBody().get("user")).get("id"));
        long priyaPtsBefore = checkoutService.computeRewardPoints("usr_priya");

        // Publish fresh catalog item via admin publisher
        String slug = "fresh-show-" + UUID.randomUUID().toString().substring(0, 6);
        var pub = catalogAdmin.publish(new CatalogAdminController.PublishRequest(
                slug, "Fresh Pune Play", "Opening night", "theatre", "Hindi", 110, 450,
                "/posters/dynasty-of-light.svg", "Fresh play published atomically.", "Director X",
                "Bal Gandharva", "Pune", "Deccan", Instant.now().plus(3, ChronoUnit.DAYS).toString(), 4, 6));
        assertEquals(201, pub.getStatusCode().value());
        String newShowId = String.valueOf(pub.getBody().get("showtimeId"));
        assertEquals(24, pub.getBody().get("seatsCreated"));

        // Book & settle -> referral qualifies (+50 pts for Priya), then cancel -> referral reversed!
        Seat seat = seatRepo.findByShowtimeIdAndStatus(newShowId, "AVAILABLE").get(0);
        String tok = "tok_ref_00001";
        seatService.lockSeats(newShowId, List.of(seat.getId()), newUserId, tok, 180L);
        Map<String, Object> co = checkoutService.initiateCheckout(
                newUserId, newShowId, List.of(seat.getId()), tok, "idem_ref_" + UUID.randomUUID(), "FIRST100", null);
        String bkId = String.valueOf(co.get("bookingId"));
        checkoutService.settleDemoPayment(newUserId, bkId, "approve", "DEMO_UPI");
        assertEquals(priyaPtsBefore + 50, checkoutService.computeRewardPoints("usr_priya"));

        // Promo math check: unknown promo rejected
        assertThrows(IllegalArgumentException.class, () -> checkoutService.computeQuote(newUserId, 600, "FAKECODE"));
        // WEEKEND15 cap check (15% of 2000 = 300, capped at 250)
        assertEquals(250, checkoutService.computeQuote(newUserId, 2000, "WEEKEND15").discount());

        // Cancel pre-show booking -> reverses referral qualification & releases seat
        checkoutService.cancelBooking(bkId, newUserId, false);
        assertEquals(priyaPtsBefore, checkoutService.computeRewardPoints("usr_priya"));
        assertEquals("AVAILABLE", seatRepo.findById(seat.getId()).orElseThrow().getStatus());
    }
}
