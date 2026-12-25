package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

@Entity
@Table(name = "saved_events")
@IdClass(SavedEvent.Key.class)
public class SavedEvent {
    @Id @Column(name = "user_id") private String userId;
    @Id @Column(name = "event_id") private String eventId;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public SavedEvent() {}
    public SavedEvent(String userId, String eventId, Instant createdAt) {
        this.userId = userId; this.eventId = eventId; this.createdAt = createdAt;
    }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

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
