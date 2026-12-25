package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "ticket_check_in")
public class TicketCheckIn {
    @Id private String id;
    @Column(name = "ticket_id", nullable = false) private String ticketId;
    @Column(name = "verified_by", nullable = false) private String verifiedBy;
    @Column(name = "gate_name", nullable = false) private String gateName = "Gate A";
    @Column(nullable = false) private String result;
    @Column private String details;
    @Column(name = "checked_in_at", nullable = false) private Instant checkedInAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTicketId() { return ticketId; }
    public void setTicketId(String ticketId) { this.ticketId = ticketId; }
    public String getVerifiedBy() { return verifiedBy; }
    public void setVerifiedBy(String verifiedBy) { this.verifiedBy = verifiedBy; }
    public String getGateName() { return gateName; }
    public void setGateName(String gateName) { this.gateName = gateName; }
    public String getResult() { return result; }
    public void setResult(String result) { this.result = result; }
    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
    public Instant getCheckedInAt() { return checkedInAt; }
    public void setCheckedInAt(Instant checkedInAt) { this.checkedInAt = checkedInAt; }
}
