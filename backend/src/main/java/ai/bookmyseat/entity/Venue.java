package ai.bookmyseat.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "venues")
public class Venue {
    @Id private String id;
    @Column(nullable = false) private String name;
    @Column(nullable = false) private String city;
    @Column(nullable = false) private String area;
    @Column(nullable = false) private String address;
    @Column(name = "venue_type", nullable = false) private String venueType;
    @Column(name = "total_rows", nullable = false) private int totalRows;
    @Column(name = "total_cols", nullable = false) private int totalCols;
    @Column(name = "aisle_after_cols", nullable = false) private String aisleAfterCols = "[]";
    @Column(name = "stage_label", nullable = false) private String stageLabel = "SCREEN / STAGE";

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
    public String getArea() { return area; }
    public void setArea(String area) { this.area = area; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getVenueType() { return venueType; }
    public void setVenueType(String venueType) { this.venueType = venueType; }
    public int getTotalRows() { return totalRows; }
    public void setTotalRows(int totalRows) { this.totalRows = totalRows; }
    public int getTotalCols() { return totalCols; }
    public void setTotalCols(int totalCols) { this.totalCols = totalCols; }
    public String getAisleAfterCols() { return aisleAfterCols; }
    public void setAisleAfterCols(String aisleAfterCols) { this.aisleAfterCols = aisleAfterCols; }
    public String getStageLabel() { return stageLabel; }
    public void setStageLabel(String stageLabel) { this.stageLabel = stageLabel; }
}
