package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "flash_sales")
public class FlashSale {
    @Id private String id;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "sale_start_time", nullable = false) private Instant saleStartTime;
    @Column(name = "max_tickets_per_user", nullable = false) private int maxTicketsPerUser = 2;
    @Column(name = "total_inventory", nullable = false) private int totalInventory;
    @Column(name = "batch_admit_size", nullable = false) private int batchAdmitSize = 15;
    @Column(name = "admit_interval_seconds", nullable = false) private int admitIntervalSeconds = 10;
    @Column(name = "booking_time_limit_seconds", nullable = false) private int bookingTimeLimitSeconds = 300;
    @Column(nullable = false) private boolean active = true;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public Instant getSaleStartTime() { return saleStartTime; }
    public void setSaleStartTime(Instant saleStartTime) { this.saleStartTime = saleStartTime; }
    public int getMaxTicketsPerUser() { return maxTicketsPerUser; }
    public void setMaxTicketsPerUser(int maxTicketsPerUser) { this.maxTicketsPerUser = maxTicketsPerUser; }
    public int getTotalInventory() { return totalInventory; }
    public void setTotalInventory(int totalInventory) { this.totalInventory = totalInventory; }
    public int getBatchAdmitSize() { return batchAdmitSize; }
    public void setBatchAdmitSize(int batchAdmitSize) { this.batchAdmitSize = batchAdmitSize; }
    public int getAdmitIntervalSeconds() { return admitIntervalSeconds; }
    public void setAdmitIntervalSeconds(int admitIntervalSeconds) { this.admitIntervalSeconds = admitIntervalSeconds; }
    public int getBookingTimeLimitSeconds() { return bookingTimeLimitSeconds; }
    public void setBookingTimeLimitSeconds(int bookingTimeLimitSeconds) { this.bookingTimeLimitSeconds = bookingTimeLimitSeconds; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
