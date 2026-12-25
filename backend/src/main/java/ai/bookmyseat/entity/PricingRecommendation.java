package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "pricing_recommendation")
public class PricingRecommendation {
    @Id private String id;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "current_price", nullable = false) private int currentPrice;
    @Column(name = "recommended_price", nullable = false) private int recommendedPrice;
    @Column(name = "price_change_pct", nullable = false) private double priceChangePct;
    @Column(name = "predicted_demand_score", nullable = false) private int predictedDemandScore;
    @Column(name = "demand_classification", nullable = false) private String demandClassification;
    @Column(name = "estimated_revenue_base", nullable = false) private int estimatedRevenueBase;
    @Column(name = "estimated_revenue_recommended", nullable = false) private int estimatedRevenueRecommended;
    @Column(name = "trend_json", nullable = false, columnDefinition = "TEXT") private String trendJson;
    @Column(nullable = false, columnDefinition = "TEXT") private String rationale;
    @Column(name = "model_version", nullable = false) private String modelVersion;
    @Column(nullable = false) private String status = "PENDING_APPROVAL"; // PENDING_APPROVAL, APPROVED, REJECTED
    @Column(name = "reviewed_by") private String reviewedBy;
    @Column(name = "reviewed_at") private Instant reviewedAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public int getCurrentPrice() { return currentPrice; }
    public void setCurrentPrice(int currentPrice) { this.currentPrice = currentPrice; }
    public int getRecommendedPrice() { return recommendedPrice; }
    public void setRecommendedPrice(int recommendedPrice) { this.recommendedPrice = recommendedPrice; }
    public double getPriceChangePct() { return priceChangePct; }
    public void setPriceChangePct(double priceChangePct) { this.priceChangePct = priceChangePct; }
    public int getPredictedDemandScore() { return predictedDemandScore; }
    public void setPredictedDemandScore(int predictedDemandScore) { this.predictedDemandScore = predictedDemandScore; }
    public String getDemandClassification() { return demandClassification; }
    public void setDemandClassification(String demandClassification) { this.demandClassification = demandClassification; }
    public int getEstimatedRevenueBase() { return estimatedRevenueBase; }
    public void setEstimatedRevenueBase(int estimatedRevenueBase) { this.estimatedRevenueBase = estimatedRevenueBase; }
    public int getEstimatedRevenueRecommended() { return estimatedRevenueRecommended; }
    public void setEstimatedRevenueRecommended(int estimatedRevenueRecommended) { this.estimatedRevenueRecommended = estimatedRevenueRecommended; }
    public String getTrendJson() { return trendJson; }
    public void setTrendJson(String trendJson) { this.trendJson = trendJson; }
    public String getRationale() { return rationale; }
    public void setRationale(String rationale) { this.rationale = rationale; }
    public String getModelVersion() { return modelVersion; }
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(Instant reviewedAt) { this.reviewedAt = reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
