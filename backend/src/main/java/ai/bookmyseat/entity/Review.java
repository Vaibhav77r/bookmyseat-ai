package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

@Entity
@Table(name = "reviews")
@IdClass(Review.Key.class)
public class Review {
    @Id @Column(name = "user_id") private String userId;
    @Id @Column(name = "event_id") private String eventId;
    @Column(nullable = false) private int rating;
    @Column(nullable = false, length = 1200) private String comment;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public int getRating() { return rating; }
    public void setRating(int rating) { this.rating = rating; }
    public String getComment() { return comment; }
    public void setComment(String comment) { this.comment = comment; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }

    public static class Key implements Serializable {
        public String userId;
        public String eventId;
        public Key() {}
        public Key(String userId, String eventId) { this.userId = userId; this.eventId = eventId; }
        @Override public boolean equals(Object o) {
            return (o instanceof Key k) && Objects.equals(userId, k.userId) && Objects.equals(eventId, k.eventId);
        }
        @Override public int hashCode() { return Objects.hash(userId, eventId); }
    }
}
