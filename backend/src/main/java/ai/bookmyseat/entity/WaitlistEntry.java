package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "waitlist_entry", uniqueConstraints = @UniqueConstraint(name = "uk_waitlist_showtime_user", columnNames = {"showtime_id", "user_id"}))
public class WaitlistEntry {
    @Id private String id;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "user_id", nullable = false) private String userId;
    @Column(name = "requested_seats", nullable = false) private int requestedSeats = 1;
    @Column(name = "priority_score", nullable = false) private long priorityScore;
    @Column(nullable = false) private String status = "WAITING"; // WAITING, OFFERED, CLAIMED, EXPIRED, CANCELLED
    @Column(name = "offered_seat_ids", columnDefinition = "TEXT") private String offeredSeatIds;
    @Column(name = "offer_expires_at") private Instant offerExpiresAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public int getRequestedSeats() { return requestedSeats; }
    public void setRequestedSeats(int requestedSeats) { this.requestedSeats = requestedSeats; }
    public long getPriorityScore() { return priorityScore; }
    public void setPriorityScore(long priorityScore) { this.priorityScore = priorityScore; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getOfferedSeatIds() { return offeredSeatIds; }
    public void setOfferedSeatIds(String offeredSeatIds) { this.offeredSeatIds = offeredSeatIds; }
    public Instant getOfferExpiresAt() { return offerExpiresAt; }
    public void setOfferExpiresAt(Instant offerExpiresAt) { this.offerExpiresAt = offerExpiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
