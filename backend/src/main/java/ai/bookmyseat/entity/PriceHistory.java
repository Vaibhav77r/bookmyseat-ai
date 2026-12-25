package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "price_history")
public class PriceHistory {
    @Id private String id;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "previous_price", nullable = false) private int previousPrice;
    @Column(name = "new_price", nullable = false) private int newPrice;
    @Column(nullable = false) private String reason;
    @Column(name = "approved_by", nullable = false) private String approvedBy;
    @Column(name = "pricing_recommendation_id") private String pricingRecommendationId;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public int getPreviousPrice() { return previousPrice; }
    public void setPreviousPrice(int previousPrice) { this.previousPrice = previousPrice; }
    public int getNewPrice() { return newPrice; }
    public void setNewPrice(int newPrice) { this.newPrice = newPrice; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getApprovedBy() { return approvedBy; }
    public void setApprovedBy(String approvedBy) { this.approvedBy = approvedBy; }
    public String getPricingRecommendationId() { return pricingRecommendationId; }
    public void setPricingRecommendationId(String pricingRecommendationId) { this.pricingRecommendationId = pricingRecommendationId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
