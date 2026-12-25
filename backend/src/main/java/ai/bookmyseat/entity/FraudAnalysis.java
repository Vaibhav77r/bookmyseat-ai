package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "fraud_analysis")
public class FraudAnalysis {
    @Id private String id;
    @Column(name = "user_id") private String userId;
    @Column(name = "booking_id") private String bookingId;
    @Column(name = "event_id") private String eventId;
    @Column(name = "risk_score", nullable = false) private int riskScore;
    @Column(name = "risk_category", nullable = false) private String riskCategory;
    @Column(name = "recommended_action", nullable = false) private String recommendedAction;
    @Column(name = "supervised_probability") private Double supervisedProbability;
    @Column(name = "anomaly_score") private Double anomalyScore;
    @Column(name = "indicators_json", nullable = false, columnDefinition = "TEXT") private String indicatorsJson;
    @Column(nullable = false, columnDefinition = "TEXT") private String explanation;
    @Column(name = "model_version", nullable = false) private String modelVersion;
    @Column(name = "reviewed_by") private String reviewedBy;
    @Column(name = "resolution_status", nullable = false) private String resolutionStatus = "OPEN";
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getBookingId() { return bookingId; }
    public void setBookingId(String bookingId) { this.bookingId = bookingId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public int getRiskScore() { return riskScore; }
    public void setRiskScore(int riskScore) { this.riskScore = riskScore; }
    public String getRiskCategory() { return riskCategory; }
    public void setRiskCategory(String riskCategory) { this.riskCategory = riskCategory; }
    public String getRecommendedAction() { return recommendedAction; }
    public void setRecommendedAction(String recommendedAction) { this.recommendedAction = recommendedAction; }
    public Double getSupervisedProbability() { return supervisedProbability; }
    public void setSupervisedProbability(Double supervisedProbability) { this.supervisedProbability = supervisedProbability; }
    public Double getAnomalyScore() { return anomalyScore; }
    public void setAnomalyScore(Double anomalyScore) { this.anomalyScore = anomalyScore; }
    public String getIndicatorsJson() { return indicatorsJson; }
    public void setIndicatorsJson(String indicatorsJson) { this.indicatorsJson = indicatorsJson; }
    public String getExplanation() { return explanation; }
    public void setExplanation(String explanation) { this.explanation = explanation; }
    public String getModelVersion() { return modelVersion; }
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }
    public String getResolutionStatus() { return resolutionStatus; }
    public void setResolutionStatus(String resolutionStatus) { this.resolutionStatus = resolutionStatus; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
