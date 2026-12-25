package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "payment_events")
public class PaymentEvent {
    @Id @Column(name = "provider_event_id") private String providerEventId;
    @Column(nullable = false) private String provider = "RAZORPAY";
    @Column(name = "event_type", nullable = false) private String eventType;
    @Column(name = "order_id") private String orderId;
    @Column(name = "payment_id") private String paymentId;
    @Column(name = "payload_hash", nullable = false) private String payloadHash;
    @Column(nullable = false) private String status = "PROCESSED";
    @Column(columnDefinition = "TEXT") private String details;
    @Column(name = "received_at", nullable = false) private Instant receivedAt;

    public String getProviderEventId() { return providerEventId; }
    public void setProviderEventId(String providerEventId) { this.providerEventId = providerEventId; }
    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public String getOrderId() { return orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }
    public String getPaymentId() { return paymentId; }
    public void setPaymentId(String paymentId) { this.paymentId = paymentId; }
    public String getPayloadHash() { return payloadHash; }
    public void setPayloadHash(String payloadHash) { this.payloadHash = payloadHash; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
    public Instant getReceivedAt() { return receivedAt; }
    public void setReceivedAt(Instant receivedAt) { this.receivedAt = receivedAt; }
}
