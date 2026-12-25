package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "referrals")
public class Referral {
    @Id private String id;
    @Column(name = "referrer_user_id", nullable = false) private String referrerUserId;
    @Column(name = "referred_user_id", nullable = false, unique = true) private String referredUserId;
    @Column(name = "referral_code", nullable = false) private String referralCode;
    @Column(nullable = false) private boolean qualified;
    @Column(name = "qualified_booking_id") private String qualifiedBookingId;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "qualified_at") private Instant qualifiedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getReferrerUserId() { return referrerUserId; }
    public void setReferrerUserId(String referrerUserId) { this.referrerUserId = referrerUserId; }
    public String getReferredUserId() { return referredUserId; }
    public void setReferredUserId(String referredUserId) { this.referredUserId = referredUserId; }
    public String getReferralCode() { return referralCode; }
    public void setReferralCode(String referralCode) { this.referralCode = referralCode; }
    public boolean isQualified() { return qualified; }
    public void setQualified(boolean qualified) { this.qualified = qualified; }
    public String getQualifiedBookingId() { return qualifiedBookingId; }
    public void setQualifiedBookingId(String qualifiedBookingId) { this.qualifiedBookingId = qualifiedBookingId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getQualifiedAt() { return qualifiedAt; }
    public void setQualifiedAt(Instant qualifiedAt) { this.qualifiedAt = qualifiedAt; }
}
