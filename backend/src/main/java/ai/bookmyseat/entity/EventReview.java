package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "event_reviews")
public class EventReview {
    @Id private String id;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "author_name", nullable = false) private String authorName;
    @Column(nullable = false) private double rating;
    @Column(nullable = false, columnDefinition = "TEXT") private String content;
    @Column(nullable = false) private String source = "USER";
    @Column(name = "external_id") private String externalId;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getAuthorName() { return authorName; }
    public void setAuthorName(String authorName) { this.authorName = authorName; }
    public double getRating() { return rating; }
    public void setRating(double rating) { this.rating = rating; }
    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public String getExternalId() { return externalId; }
    public void setExternalId(String externalId) { this.externalId = externalId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
