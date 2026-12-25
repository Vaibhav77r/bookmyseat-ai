package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "tickets")
public class Ticket {
    @Id private String id;
    @Column(name = "booking_id", nullable = false) private String bookingId;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "seat_id", nullable = false) private String seatId;
    @Column(name = "owner_user_id", nullable = false) private String ownerUserId;
    @Column(name = "seat_label", nullable = false) private String seatLabel;
    @Column(nullable = false) private String zone;
    @Column(name = "seat_price", nullable = false) private int seatPrice;
    @Column(name = "ticket_code", nullable = false, unique = true) private String ticketCode;
    @Column(name = "qr_payload", nullable = false, unique = true, length = 512) private String qrPayload;
    @Column(nullable = false) private String status = "ACTIVE"; // ACTIVE, TRANSFERRED, USED, CANCELLED, EXPIRED
    @Version @Column(nullable = false) private long version;
    @Column(name = "checked_in_at") private Instant checkedInAt;
    @Column(name = "transferred_at") private Instant transferredAt;
    @Column(name = "cancelled_at") private Instant cancelledAt;
    @Column(name = "expires_at") private Instant expiresAt;
    @Column(name = "refund_amount", nullable = false) private int refundAmount;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getBookingId() { return bookingId; }
    public void setBookingId(String bookingId) { this.bookingId = bookingId; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getSeatId() { return seatId; }
    public void setSeatId(String seatId) { this.seatId = seatId; }
    public String getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(String ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getSeatLabel() { return seatLabel; }
    public void setSeatLabel(String seatLabel) { this.seatLabel = seatLabel; }
    public String getZone() { return zone; }
    public void setZone(String zone) { this.zone = zone; }
    public int getSeatPrice() { return seatPrice; }
    public void setSeatPrice(int seatPrice) { this.seatPrice = seatPrice; }
    public String getTicketCode() { return ticketCode; }
    public void setTicketCode(String ticketCode) { this.ticketCode = ticketCode; }
    public String getQrPayload() { return qrPayload; }
    public void setQrPayload(String qrPayload) { this.qrPayload = qrPayload; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getVersion() { return version; }
    public void setVersion(long version) { this.version = version; }
    public Instant getCheckedInAt() { return checkedInAt; }
    public void setCheckedInAt(Instant checkedInAt) { this.checkedInAt = checkedInAt; }
    public Instant getTransferredAt() { return transferredAt; }
    public void setTransferredAt(Instant transferredAt) { this.transferredAt = transferredAt; }
    public Instant getCancelledAt() { return cancelledAt; }
    public void setCancelledAt(Instant cancelledAt) { this.cancelledAt = cancelledAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public int getRefundAmount() { return refundAmount; }
    public void setRefundAmount(int refundAmount) { this.refundAmount = refundAmount; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
