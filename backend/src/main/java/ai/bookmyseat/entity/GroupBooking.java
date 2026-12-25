package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "group_booking")
public class GroupBooking {
    @Id private String id;
    @Column(name = "invite_code", nullable = false, unique = true) private String inviteCode;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "organizer_user_id", nullable = false) private String organizerUserId;
    @Column(nullable = false) private String title;
    @Column(name = "max_members", nullable = false) private int maxMembers = 6;
    @Column(nullable = false) private String status = "OPEN"; // OPEN, PARTIALLY_PAID, CONFIRMED, EXPIRED
    @Column(name = "expires_at", nullable = false) private Instant expiresAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getInviteCode() { return inviteCode; }
    public void setInviteCode(String inviteCode) { this.inviteCode = inviteCode; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getOrganizerUserId() { return organizerUserId; }
    public void setOrganizerUserId(String organizerUserId) { this.organizerUserId = organizerUserId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public int getMaxMembers() { return maxMembers; }
    public void setMaxMembers(int maxMembers) { this.maxMembers = maxMembers; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
