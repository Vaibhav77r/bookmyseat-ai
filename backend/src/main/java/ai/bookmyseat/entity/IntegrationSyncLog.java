package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "integration_sync_log")
public class IntegrationSyncLog {
    @Id private String id;
    @Column(nullable = false) private String source;
    @Column(nullable = false) private String status;
    @Column(name = "items_synced", nullable = false) private int itemsSynced;
    @Column(columnDefinition = "TEXT") private String details;
    @Column(name = "synced_at", nullable = false) private Instant syncedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getItemsSynced() { return itemsSynced; }
    public void setItemsSynced(int itemsSynced) { this.itemsSynced = itemsSynced; }
    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
    public Instant getSyncedAt() { return syncedAt; }
    public void setSyncedAt(Instant syncedAt) { this.syncedAt = syncedAt; }
}
