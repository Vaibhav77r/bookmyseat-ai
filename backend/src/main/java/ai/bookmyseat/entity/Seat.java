package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "seats", uniqueConstraints = @UniqueConstraint(name = "uk_seat_showtime_label", columnNames = {"showtime_id", "seat_label"}))
public class Seat {
    @Id private String id;
    @Column(name = "showtime_id", nullable = false) private String showtimeId;
    @Column(name = "seat_label", nullable = false) private String seatLabel;
    @Column(name = "row_label", nullable = false) private String rowLabel;
    @Column(name = "row_index", nullable = false) private int rowIndex;
    @Column(name = "col_index", nullable = false) private int colIndex;
    @Column(nullable = false) private String zone;
    @Column(nullable = false) private int price;
    @Column(name = "seat_type", nullable = false) private String seatType = "standard";
    @Column(name = "is_aisle", nullable = false) private boolean aisle;
    @Column(name = "is_accessible", nullable = false) private boolean accessible;
    @Column(nullable = false) private String status = "AVAILABLE";
    @Column(name = "locked_by") private String lockedBy;
    @Column(name = "lock_token") private String lockToken;
    @Column(name = "lock_expires_at") private Instant lockExpiresAt;
    @Column(name = "booking_id") private String bookingId;
    @Version @Column(nullable = false) private long version;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getShowtimeId() { return showtimeId; }
    public void setShowtimeId(String showtimeId) { this.showtimeId = showtimeId; }
    public String getSeatLabel() { return seatLabel; }
    public void setSeatLabel(String seatLabel) { this.seatLabel = seatLabel; }
    public String getRowLabel() { return rowLabel; }
    public void setRowLabel(String rowLabel) { this.rowLabel = rowLabel; }
    public int getRowIndex() { return rowIndex; }
    public void setRowIndex(int rowIndex) { this.rowIndex = rowIndex; }
    public int getColIndex() { return colIndex; }
    public void setColIndex(int colIndex) { this.colIndex = colIndex; }
    public String getZone() { return zone; }
    public void setZone(String zone) { this.zone = zone; }
    public int getPrice() { return price; }
    public void setPrice(int price) { this.price = price; }
    public String getSeatType() { return seatType; }
    public void setSeatType(String seatType) { this.seatType = seatType; }
    public boolean isAisle() { return aisle; }
    public void setAisle(boolean aisle) { this.aisle = aisle; }
    public boolean isAccessible() { return accessible; }
    public void setAccessible(boolean accessible) { this.accessible = accessible; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getLockedBy() { return lockedBy; }
    public void setLockedBy(String lockedBy) { this.lockedBy = lockedBy; }
    public String getLockToken() { return lockToken; }
    public void setLockToken(String lockToken) { this.lockToken = lockToken; }
    public Instant getLockExpiresAt() { return lockExpiresAt; }
    public void setLockExpiresAt(Instant lockExpiresAt) { this.lockExpiresAt = lockExpiresAt; }
    public String getBookingId() { return bookingId; }
    public void setBookingId(String bookingId) { this.bookingId = bookingId; }
    public long getVersion() { return version; }
    public void setVersion(long version) { this.version = version; }
}
