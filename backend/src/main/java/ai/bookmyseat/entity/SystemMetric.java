package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "system_metric")
public class SystemMetric {
    @Id private String id;
    @Column(name = "metric_name", nullable = false) private String metricName;
    @Column(name = "metric_value", nullable = false) private double metricValue;
    @Column(name = "tags_json", columnDefinition = "TEXT") private String tagsJson;
    @Column(name = "recorded_at", nullable = false) private Instant recordedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getMetricName() { return metricName; }
    public void setMetricName(String metricName) { this.metricName = metricName; }
    public double getMetricValue() { return metricValue; }
    public void setMetricValue(double metricValue) { this.metricValue = metricValue; }
    public String getTagsJson() { return tagsJson; }
    public void setTagsJson(String tagsJson) { this.tagsJson = tagsJson; }
    public Instant getRecordedAt() { return recordedAt; }
    public void setRecordedAt(Instant recordedAt) { this.recordedAt = recordedAt; }
}
