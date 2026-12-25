package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "group_member", uniqueConstraints = @UniqueConstraint(name = "uk_group_member", columnNames = {"group_booking_id", "user_id"}))
public class GroupMember {
    @Id private String id;
    @Column(name = "group_booking_id", nullable = false) private String groupBookingId;
    @Column(name = "user_id", nullable = false) private String userId;
    @Column(name = "display_name", nullable = false) private String displayName;
    @Column(name = "selected_seat_ids", nullable = false, columnDefinition = "TEXT") private String selectedSeatIds = "[]";
    @Column(name = "selected_seat_labels", nullable = false, columnDefinition = "TEXT") private String selectedSeatLabels = "[]";
    @Column(name = "share_amount", nullable = false) private int shareAmount;
    @Column(name = "payment_status", nullable = false) private String paymentStatus = "PENDING"; // PENDING, PAID, FAILED, EXPIRED
    @Column(name = "booking_id") private String bookingId;
    @Column(name = "joined_at", nullable = false) private Instant joinedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getGroupBookingId() { return groupBookingId; }
    public void setGroupBookingId(String groupBookingId) { this.groupBookingId = groupBookingId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getSelectedSeatIds() { return selectedSeatIds; }
    public void setSelectedSeatIds(String selectedSeatIds) { this.selectedSeatIds = selectedSeatIds; }
    public String getSelectedSeatLabels() { return selectedSeatLabels; }
    public void setSelectedSeatLabels(String selectedSeatLabels) { this.selectedSeatLabels = selectedSeatLabels; }
    public int getShareAmount() { return shareAmount; }
    public void setShareAmount(int shareAmount) { this.shareAmount = shareAmount; }
    public String getPaymentStatus() { return paymentStatus; }
    public void setPaymentStatus(String paymentStatus) { this.paymentStatus = paymentStatus; }
    public String getBookingId() { return bookingId; }
    public void setBookingId(String bookingId) { this.bookingId = bookingId; }
    public Instant getJoinedAt() { return joinedAt; }
    public void setJoinedAt(Instant joinedAt) { this.joinedAt = joinedAt; }
}
