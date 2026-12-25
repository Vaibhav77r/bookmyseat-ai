package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "waiting_queue", uniqueConstraints = @UniqueConstraint(name = "uk_waiting_queue_sale_user", columnNames = {"flash_sale_id", "user_id"}))
public class WaitingQueue {
    @Id private String id;
    @Column(name = "flash_sale_id", nullable = false) private String flashSaleId;
    @Column(name = "user_id", nullable = false) private String userId;
    @Column(name = "queue_score", nullable = false) private long queueScore;
    @Column(nullable = false) private String status = "WAITING"; // WAITING, ADMITTED, EXPIRED, COMPLETED
    @Column(name = "admitted_at") private Instant admittedAt;
    @Column(name = "expires_at") private Instant expiresAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getFlashSaleId() { return flashSaleId; }
    public void setFlashSaleId(String flashSaleId) { this.flashSaleId = flashSaleId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public long getQueueScore() { return queueScore; }
    public void setQueueScore(long queueScore) { this.queueScore = queueScore; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getAdmittedAt() { return admittedAt; }
    public void setAdmittedAt(Instant admittedAt) { this.admittedAt = admittedAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
