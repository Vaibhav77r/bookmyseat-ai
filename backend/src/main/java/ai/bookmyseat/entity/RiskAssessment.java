package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "risk_assessment")
public class RiskAssessment {
    @Id private String id;
    @Column(name = "user_id", nullable = false) private String userId;
    @Column(name = "fraud_analysis_id") private String fraudAnalysisId;
    @Column(name = "risk_score", nullable = false) private int riskScore;
    @Column(name = "risk_category", nullable = false) private String riskCategory;
    @Column(name = "action_taken", nullable = false) private String actionTaken;
    @Column(name = "restricted_until") private Instant restrictedUntil;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getFraudAnalysisId() { return fraudAnalysisId; }
    public void setFraudAnalysisId(String fraudAnalysisId) { this.fraudAnalysisId = fraudAnalysisId; }
    public int getRiskScore() { return riskScore; }
    public void setRiskScore(int riskScore) { this.riskScore = riskScore; }
    public String getRiskCategory() { return riskCategory; }
    public void setRiskCategory(String riskCategory) { this.riskCategory = riskCategory; }
    public String getActionTaken() { return actionTaken; }
    public void setActionTaken(String actionTaken) { this.actionTaken = actionTaken; }
    public Instant getRestrictedUntil() { return restrictedUntil; }
    public void setRestrictedUntil(Instant restrictedUntil) { this.restrictedUntil = restrictedUntil; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
