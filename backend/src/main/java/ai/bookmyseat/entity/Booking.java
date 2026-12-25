package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "bookings")
public class Booking {
    @Id private String id;
    @Column(name = "booking_ref", nullable = false, unique = true) private String bookingRef;
    @Column(name = "user_id", nullable = false) private String userId;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "group_booking_id") private String groupBookingId;
    @Column(nullable = false) private String status = "PENDING_PAYMENT";
    @Column(nullable = false) private int subtotal;
    @Column(nullable = false) private int discount;
    @Column(name = "convenience_fee", nullable = false) private int convenienceFee;
    @Column(name = "gst_amount", nullable = false) private int gstAmount;
    @Column(name = "total_amount", nullable = false) private int totalAmount;
    @Column(name = "refunded_amount", nullable = false) private int refundedAmount;
    @Column(name = "promo_code") private String promoCode;
    @Column(name = "idempotency_key", unique = true) private String idempotencyKey;
    @Column(name = "razorpay_order_id") private String razorpayOrderId;
    @Column(name = "razorpay_payment_id") private String razorpayPaymentId;
    @Column(name = "fraud_risk_score") private Integer fraudRiskScore = 0;
    @Column(name = "fraud_risk_category") private String fraudRiskCategory = "LOW";
    @Column(name = "failure_reason") private String failureReason;
    @Column(name = "held_ids", columnDefinition = "TEXT") private String heldIds;
    @Column(name = "hold_until") private Instant holdUntil;
    @Column(name = "provider_mode", nullable = false) private String providerMode = "LEGACY";
    @Column(name = "refund_status") private String refundStatus;
    @Column(name = "refund_claimed_at") private Instant refundClaimedAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getGroupBookingId() { return groupBookingId; }
    public void setGroupBookingId(String groupBookingId) { this.groupBookingId = groupBookingId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getSubtotal() { return subtotal; }
    public void setSubtotal(int subtotal) { this.subtotal = subtotal; }
    public int getDiscount() { return discount; }
    public void setDiscount(int discount) { this.discount = discount; }
    public int getConvenienceFee() { return convenienceFee; }
    public void setConvenienceFee(int convenienceFee) { this.convenienceFee = convenienceFee; }
    public int getGstAmount() { return gstAmount; }
    public void setGstAmount(int gstAmount) { this.gstAmount = gstAmount; }
    public int getTotalAmount() { return totalAmount; }
    public void setTotalAmount(int totalAmount) { this.totalAmount = totalAmount; }
    public int getRefundedAmount() { return refundedAmount; }
    public void setRefundedAmount(int refundedAmount) { this.refundedAmount = refundedAmount; }
    public String getPromoCode() { return promoCode; }
    public void setPromoCode(String promoCode) { this.promoCode = promoCode; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public String getRazorpayOrderId() { return razorpayOrderId; }
    public void setRazorpayOrderId(String razorpayOrderId) { this.razorpayOrderId = razorpayOrderId; }
    public String getRazorpayPaymentId() { return razorpayPaymentId; }
    public void setRazorpayPaymentId(String razorpayPaymentId) { this.razorpayPaymentId = razorpayPaymentId; }
    public Integer getFraudRiskScore() { return fraudRiskScore; }
    public void setFraudRiskScore(Integer fraudRiskScore) { this.fraudRiskScore = fraudRiskScore; }
    public String getFraudRiskCategory() { return fraudRiskCategory; }
    public void setFraudRiskCategory(String fraudRiskCategory) { this.fraudRiskCategory = fraudRiskCategory; }
    public String getFailureReason() { return failureReason; }
    public void setFailureReason(String failureReason) { this.failureReason = failureReason; }
    public String getHeldIds() { return heldIds; }
    public void setHeldIds(String heldIds) { this.heldIds = heldIds; }
    public Instant getHoldUntil() { return holdUntil; }
    public void setHoldUntil(Instant holdUntil) { this.holdUntil = holdUntil; }
    public String getProviderMode() { return providerMode; }
    public void setProviderMode(String providerMode) { this.providerMode = providerMode; }
    public String getRefundStatus() { return refundStatus; }
    public void setRefundStatus(String refundStatus) { this.refundStatus = refundStatus; }
    public Instant getRefundClaimedAt() { return refundClaimedAt; }
    public void setRefundClaimedAt(Instant refundClaimedAt) { this.refundClaimedAt = refundClaimedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
