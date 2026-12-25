package ai.bookmyseat.controller;

import ai.bookmyseat.repository.GroupBookingRepository;
import ai.bookmyseat.repository.WaitlistEntryRepository;
import ai.bookmyseat.service.GroupBookingService;
import ai.bookmyseat.service.WaitlistService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class WaitlistGroupController {
    public record JoinWaitlistRequest(@NotBlank String eventId, @NotBlank String showtimeId, @Min(1) @Max(6) int requestedSeats) {}
    public record CreateGroupRequest(@NotBlank String showtimeId, @NotBlank String eventId, String title, @Min(2) @Max(10) int maxMembers) {}
    public record GroupSeatsRequest(@NotEmpty List<String> seatIds, String targetUserId) {}

    private final WaitlistService waitlistService;
    private final WaitlistEntryRepository waitlistRepo;
    private final GroupBookingService groupService;

    public WaitlistGroupController(WaitlistService waitlistService, WaitlistEntryRepository waitlistRepo,
                                   GroupBookingService groupService, GroupBookingRepository ignored) {
        this.waitlistService = waitlistService;
        this.waitlistRepo = waitlistRepo;
        this.groupService = groupService;
    }

    @PostMapping("/waitlist/join")
    public Map<String, Object> joinWaitlist(@Valid @RequestBody JoinWaitlistRequest body, Authentication auth) {
        return waitlistService.joinWaitlist(body.eventId(), body.showtimeId(), auth.getName(), body.requestedSeats());
    }

    @GetMapping("/waitlist/me")
    public Map<String, Object> myWaitlist(Authentication auth) {
        return Map.of("entries", waitlistService.myWaitlist(auth.getName()));
    }

    @PostMapping("/waitlist/{show}/claim")
    public Map<String, Object> claimWaitlist(
            @PathVariable String show,
            @RequestHeader(value = "Idempotency-Key", required = false) String idemHeader,
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        String promo = body != null ? body.get("promoCode") : null;
        return waitlistService.claimOffer(show, auth.getName(), idemHeader, promo);
    }

    @GetMapping("/waitlist/showtime/{showtimeId}")
    @PreAuthorize("hasAnyRole('ORGANIZER','ADMIN')")
    public Map<String, Object> getWaitlist(@PathVariable String showtimeId) {
        return Map.of(
                "showtimeId", showtimeId,
                "waitingCount", waitlistRepo.countByShowtimeIdAndStatus(showtimeId, "WAITING"),
                "entries", waitlistRepo.findByShowtimeIdAndStatusOrderByPriorityScoreAsc(showtimeId, "WAITING")
        );
    }

    @PostMapping("/waitlist/showtime/{showtimeId}/promote")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Object> promoteNext(@PathVariable String showtimeId, @RequestBody(required = false) Map<String, Object> body) {
        @SuppressWarnings("unchecked")
        List<String> seatIds = body != null && body.get("seatIds") instanceof List<?> l
                ? l.stream().map(String::valueOf).toList()
                : List.of();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("promoted", waitlistService.promoteNextUser(showtimeId, seatIds).orElse(null));
        return out;
    }

    @GetMapping("/group-bookings")
    public Map<String, Object> listGroups(Authentication auth) {
        return Map.of("groups", groupService.listUserGroups(auth.getName()));
    }

    @PostMapping("/group-bookings")
    public Map<String, Object> createGroup(@Valid @RequestBody CreateGroupRequest body, Authentication auth) {
        return groupService.createSession(auth.getName(), body.showtimeId(), body.eventId(), body.title(), body.maxMembers());
    }

    @GetMapping("/group-bookings/invite/{inviteCode}")
    public Map<String, Object> getGroupByInvite(@PathVariable String inviteCode, Authentication auth) {
        return groupService.getSessionDetails(inviteCode, auth != null ? auth.getName() : null);
    }

    @PostMapping("/group-bookings/{inviteCode}/invite")
    public Map<String, Object> joinGroup(@PathVariable String inviteCode, Authentication auth) {
        return groupService.joinByInvite(inviteCode, auth.getName());
    }

    @PostMapping("/group-bookings/{groupId}/seats")
    public Map<String, Object> selectSeats(@PathVariable String groupId, @Valid @RequestBody GroupSeatsRequest body, Authentication auth) {
        String target = (body.targetUserId() == null || body.targetUserId().isBlank()) ? auth.getName() : body.targetUserId();
        return groupService.selectMemberSeats(groupId, auth.getName(), target, body.seatIds());
    }

    @PostMapping("/group-bookings/{groupId}/pay")
    public Map<String, Object> payShare(
            @PathVariable String groupId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idemHeader,
            @RequestBody(required = false) Map<String, Object> body,
            Authentication auth) {
        String promo = body != null && body.get("promoCode") != null ? String.valueOf(body.get("promoCode")) : null;
        return groupService.payMemberShare(groupId, auth.getName(), idemHeader, promo);
    }
}
