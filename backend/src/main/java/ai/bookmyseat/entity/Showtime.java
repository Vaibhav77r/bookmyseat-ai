package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "showtimes")
public class Showtime {
    @Id private String id;
    @Column(name = "event_id", nullable = false) private String eventId;
    @Column(name = "venue_id", nullable = false) private String venueId;
    @Column(name = "screen_name", nullable = false) private String screenName;
    @Column(nullable = false) private String format;
    @Column(nullable = false) private String language;
    @Column(name = "start_time", nullable = false) private Instant startTime;
    @Column(name = "end_time", nullable = false) private Instant endTime;
    @Column(name = "base_price", nullable = false) private int basePrice;
    @Column(name = "total_seats", nullable = false) private int totalSeats;
    @Column(nullable = false) private String status = "ON_SALE";

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getVenueId() { return venueId; }
    public void setVenueId(String venueId) { this.venueId = venueId; }
    public String getScreenName() { return screenName; }
    public void setScreenName(String screenName) { this.screenName = screenName; }
    public String getFormat() { return format; }
    public void setFormat(String format) { this.format = format; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public Instant getStartTime() { return startTime; }
    public void setStartTime(Instant startTime) { this.startTime = startTime; }
    public Instant getEndTime() { return endTime; }
    public void setEndTime(Instant endTime) { this.endTime = endTime; }
    public int getBasePrice() { return basePrice; }
    public void setBasePrice(int basePrice) { this.basePrice = basePrice; }
    public int getTotalSeats() { return totalSeats; }
    public void setTotalSeats(int totalSeats) { this.totalSeats = totalSeats; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
}
