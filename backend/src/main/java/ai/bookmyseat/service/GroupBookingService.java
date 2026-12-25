package ai.bookmyseat.service;

import ai.bookmyseat.entity.GroupBooking;
import ai.bookmyseat.entity.GroupMember;
import ai.bookmyseat.entity.Seat;
import ai.bookmyseat.repository.AppUserRepository;
import ai.bookmyseat.repository.GroupBookingRepository;
import ai.bookmyseat.repository.GroupMemberRepository;
import ai.bookmyseat.repository.SeatRepository;
import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class GroupBookingService {
    private final GroupBookingRepository groupRepo;
    private final GroupMemberRepository memberRepo;
    private final AppUserRepository userRepo;
    private final SeatLockBookingService bookingService;
    private final CheckoutService checkoutService;
    private final RealtimeBroadcaster ws;
    private final long ttlMinutes;

    public GroupBookingService(
            GroupBookingRepository groupRepo,
            GroupMemberRepository memberRepo,
            AppUserRepository userRepo,
            SeatLockBookingService bookingService,
            CheckoutService checkoutService,
            RealtimeBroadcaster ws,
            @Value("${app.group.session-ttl-minutes:20}") long ttlMinutes) {
        this.groupRepo = groupRepo;
        this.memberRepo = memberRepo;
        this.userRepo = userRepo;
        this.bookingService = bookingService;
        this.checkoutService = checkoutService;
        this.ws = ws;
        this.ttlMinutes = ttlMinutes;
    }

    @Transactional
    public Map<String, Object> createSession(String organizerUserId, String showtimeId, String eventId, String title, int maxMembers) {
        var user = userRepo.findById(organizerUserId).orElseThrow();
        String code = "GRP-" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
        GroupBooking gb = new GroupBooking();
        gb.setId("grp_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
        gb.setInviteCode(code);
        gb.setShowtimeId(showtimeId);
        gb.setEventId(eventId);
        gb.setOrganizerUserId(organizerUserId);
        gb.setTitle(title == null || title.isBlank() ? user.getName() + "'s Crew Booking" : title.trim());
        gb.setMaxMembers(Math.max(2, Math.min(10, maxMembers)));
        gb.setStatus("OPEN");
        gb.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60));
        gb.setCreatedAt(Instant.now());
        groupRepo.save(gb);

        GroupMember gm = new GroupMember();
        gm.setId("gm_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
        gm.setGroupBookingId(gb.getId());
        gm.setUserId(organizerUserId);
        gm.setDisplayName(user.getName());
        gm.setPaymentStatus("PENDING");
        gm.setJoinedAt(Instant.now());
        memberRepo.save(gm);

        return getSessionDetails(gb.getInviteCode(), organizerUserId);
    }

    @Transactional
    public Map<String, Object> joinByInvite(String inviteCode, String userId) {
        GroupBooking gb = groupRepo.findByInviteCode(inviteCode.toUpperCase(Locale.ROOT))
                .orElseThrow(() -> new NoSuchElementException("Group session not found."));
        if ("EXPIRED".equals(gb.getStatus()) || gb.getExpiresAt().isBefore(Instant.now())) {
            throw new IllegalStateException("This group booking session has expired.");
        }
        Optional<GroupMember> existing = memberRepo.findByGroupBookingIdAndUserId(gb.getId(), userId);
        if (existing.isEmpty()) {
            List<GroupMember> members = memberRepo.findByGroupBookingIdOrderByJoinedAtAsc(gb.getId());
            if (members.size() >= gb.getMaxMembers()) {
                throw new IllegalStateException("Group booking room is already full.");
            }
            var user = userRepo.findById(userId).orElseThrow();
            GroupMember gm = new GroupMember();
            gm.setId("gm_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
            gm.setGroupBookingId(gb.getId());
            gm.setUserId(userId);
            gm.setDisplayName(user.getName());
            gm.setPaymentStatus("PENDING");
            gm.setJoinedAt(Instant.now());
            memberRepo.save(gm);
            ws.broadcast("group_update", Map.of("showtimeId", gb.getShowtimeId(), "event", "MEMBER_JOINED"));
        }
        return getSessionDetails(gb.getInviteCode(), userId);
    }

    @Transactional
    public Map<String, Object> selectMemberSeats(String groupId, String requesterUserId, String targetUserId, List<String> seatIds) {
        if (!requesterUserId.equals(targetUserId)) {
            throw new SecurityException("Authorization failed: you cannot modify another member's seat reservation.");
        }
        GroupBooking gb = groupRepo.findById(groupId).orElseThrow();
        if ("EXPIRED".equals(gb.getStatus()) || gb.getExpiresAt().isBefore(Instant.now())) {
            throw new IllegalStateException("Group session expired.");
        }
        GroupMember gm = memberRepo.findByGroupBookingIdAndUserId(groupId, requesterUserId)
                .orElseThrow(() -> new SecurityException("Join this group session first."));
        if ("PAID".equals(gm.getPaymentStatus())) {
            throw new IllegalStateException("Your share is already paid.");
        }

        String groupToken = "grp_" + groupId + "_" + requesterUserId;
        Map<String, Object> lockRes = bookingService.lockSeats(gb.getShowtimeId(), seatIds, requesterUserId, groupToken, 600L);
        if (!Boolean.TRUE.equals(lockRes.get("ok"))) {
            throw new IllegalStateException(String.valueOf(lockRes.get("error")));
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> locked = (List<Map<String, Object>>) lockRes.get("seats");
        int share = locked.stream().mapToInt(s -> ((Number) s.get("price")).intValue()).sum();
        gm.setSelectedSeatIds(String.join(",", locked.stream().map(s -> String.valueOf(s.get("id"))).toList()));
        gm.setSelectedSeatLabels(String.join(",", locked.stream().map(s -> String.valueOf(s.get("seatLabel"))).toList()));
        gm.setShareAmount(share);
        memberRepo.save(gm);

        ws.broadcast("group_update", Map.of("showtimeId", gb.getShowtimeId(), "event", "SEATS_SELECTED"));
        return getSessionDetails(gb.getInviteCode(), requesterUserId);
    }

    /** Initiates unified checkout for a member's own group share (requires Idempotency-Key). */
    public Map<String, Object> payMemberShare(String groupId, String requesterUserId, String idempotencyKey, String promoCode) {
        GroupBooking gb = groupRepo.findById(groupId).orElseThrow();
        GroupMember gm = memberRepo.findByGroupBookingIdAndUserId(groupId, requesterUserId)
                .orElseThrow(() -> new SecurityException("You are not a member of this group booking."));
        if (gm.getSelectedSeatIds() == null || gm.getSelectedSeatIds().isBlank() || "[]".equals(gm.getSelectedSeatIds())) {
            throw new IllegalStateException("Select seats before paying your split share.");
        }
        List<String> seatIds = Arrays.stream(gm.getSelectedSeatIds().split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
        String groupToken = "grp_" + groupId + "_" + requesterUserId;

        Map<String, Object> checkout = checkoutService.initiateCheckout(
                requesterUserId, gb.getShowtimeId(), seatIds, groupToken, idempotencyKey, promoCode, groupId
        );
        // Link pending booking id so UI & settlement track member progress cleanly
        gm.setBookingId(String.valueOf(checkout.get("bookingId")));
        memberRepo.save(gm);
        return checkout;
    }

    /** Synchronizes group member payment state after demo/verify confirmation. */
    @Transactional
    public void refreshGroupMemberStatus(String groupId, String userId, String status) {
        memberRepo.findByGroupBookingIdAndUserId(groupId, userId).ifPresent(gm -> {
            gm.setPaymentStatus(status);
            memberRepo.save(gm);
        });
        groupRepo.findById(groupId).ifPresent(gb -> {
            List<GroupMember> all = memberRepo.findByGroupBookingIdOrderByJoinedAtAsc(groupId);
            boolean allPaid = !all.isEmpty() && all.stream().allMatch(m -> "PAID".equals(m.getPaymentStatus()));
            boolean somePaid = all.stream().anyMatch(m -> "PAID".equals(m.getPaymentStatus()));
            gb.setStatus(allPaid ? "CONFIRMED" : somePaid ? "PARTIALLY_PAID" : gb.getStatus());
            groupRepo.save(gb);
            ws.broadcast("group_update", Map.of("showtimeId", gb.getShowtimeId(), "event", "MEMBER_STATUS", "status", gb.getStatus()));
        });
    }

    public List<GroupBooking> listUserGroups(String userId) {
        Set<String> ids = new HashSet<>();
        memberRepo.findAll().stream()
                .filter(m -> userId.equals(m.getUserId()))
                .forEach(m -> ids.add(m.getGroupBookingId()));
        if (ids.isEmpty()) return List.of();
        return groupRepo.findAllById(ids).stream()
                .sorted(Comparator.comparing(GroupBooking::getCreatedAt).reversed())
                .toList();
    }

    public Map<String, Object> getSessionDetails(String inviteCode, String requesterUserId) {
        GroupBooking gb = groupRepo.findByInviteCode(inviteCode.toUpperCase(Locale.ROOT))
                .orElseThrow(() -> new NoSuchElementException("Group session not found."));
        List<GroupMember> members = memberRepo.findByGroupBookingIdOrderByJoinedAtAsc(gb.getId());
        boolean isMember = requesterUserId != null && members.stream().anyMatch(m -> requesterUserId.equals(m.getUserId()));
        long paidCount = members.stream().filter(m -> "PAID".equals(m.getPaymentStatus())).count();
        int totalShare = members.stream().mapToInt(GroupMember::getShareAmount).sum();

        // Hide member userIds for non-members viewing an invite preview
        List<Map<String, Object>> memberViews = members.stream().map(m -> {
            Map<String, Object> mv = new LinkedHashMap<>();
            mv.put("id", m.getId());
            mv.put("displayName", m.getDisplayName());
            mv.put("selectedSeatLabels", m.getSelectedSeatLabels());
            mv.put("shareAmount", m.getShareAmount());
            mv.put("paymentStatus", m.getPaymentStatus());
            mv.put("isMe", requesterUserId != null && requesterUserId.equals(m.getUserId()));
            if (isMember) mv.put("userId", m.getUserId());
            return mv;
        }).toList();

        return Map.of(
                "group", gb,
                "members", memberViews,
                "isMember", isMember,
                "paidCount", paidCount,
                "totalShare", totalShare,
                "progressPct", members.isEmpty() ? 0 : (int) Math.round((paidCount * 100.0) / members.size()),
                "adjacentSuggestions", bookingService.recommendSeats(gb.getShowtimeId(), Math.max(2, members.size()), false, "best")
        );
    }

    @Scheduled(fixedDelay = 10000)
    @Transactional
    public void expireInactiveGroups() {
        List<GroupBooking> expired = groupRepo.findByStatusAndExpiresAtLessThanEqual("OPEN", Instant.now());
        for (GroupBooking gb : expired) {
            gb.setStatus("EXPIRED");
            groupRepo.save(gb);
            for (GroupMember m : memberRepo.findByGroupBookingIdOrderByJoinedAtAsc(gb.getId())) {
                if (!"PAID".equals(m.getPaymentStatus()) && m.getSelectedSeatIds() != null
                        && !m.getSelectedSeatIds().isBlank() && !"[]".equals(m.getSelectedSeatIds())) {
                    List<String> seats = Arrays.stream(m.getSelectedSeatIds().split(","))
                            .map(String::trim).filter(s -> !s.isEmpty()).toList();
                    try {
                        bookingService.releaseSeats(gb.getShowtimeId(), seats, m.getUserId(), "grp_" + gb.getId() + "_" + m.getUserId());
                    } catch (Exception ignored) {}
                    m.setPaymentStatus("EXPIRED");
                    memberRepo.save(m);
                }
            }
        }
    }
}
