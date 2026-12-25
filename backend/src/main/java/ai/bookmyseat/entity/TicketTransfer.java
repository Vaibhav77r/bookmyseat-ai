package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "ticket_transfer")
public class TicketTransfer {
    @Id private String id;
    @Column(name = "ticket_id", nullable = false) private String ticketId;
    @Column(name = "from_user_id", nullable = false) private String fromUserId;
    @Column(name = "to_user_id", nullable = false) private String toUserId;
    @Column(name = "previous_qr_payload", nullable = false, length = 512) private String previousQrPayload;
    @Column(name = "new_qr_payload", nullable = false, length = 512) private String newQrPayload;
    @Column(nullable = false) private String status = "COMPLETED";
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTicketId() { return ticketId; }
    public void setTicketId(String ticketId) { this.ticketId = ticketId; }
    public String getFromUserId() { return fromUserId; }
    public void setFromUserId(String fromUserId) { this.fromUserId = fromUserId; }
    public String getToUserId() { return toUserId; }
    public void setToUserId(String toUserId) { this.toUserId = toUserId; }
    public String getPreviousQrPayload() { return previousQrPayload; }
    public void setPreviousQrPayload(String previousQrPayload) { this.previousQrPayload = previousQrPayload; }
    public String getNewQrPayload() { return newQrPayload; }
    public void setNewQrPayload(String newQrPayload) { this.newQrPayload = newQrPayload; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
