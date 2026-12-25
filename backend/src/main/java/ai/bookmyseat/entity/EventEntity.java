package ai.bookmyseat.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "events")
public class EventEntity {
    @Id private String id;
    @Column(nullable = false, unique = true) private String slug;
    @Column(nullable = false) private String title;
    @Column(nullable = false) private String subtitle = "";
    @Column(nullable = false) private String category;
    @Column(nullable = false, columnDefinition = "TEXT") private String genres = "[]";
    @Column(nullable = false) private String language = "English";
    @Column(nullable = false, columnDefinition = "TEXT") private String formats = "[]";
    @Column(name = "duration_mins", nullable = false) private int durationMins;
    @Column(nullable = false) private String certificate = "UA";
    @Column(nullable = false) private double rating;
    @Column(name = "vote_count", nullable = false) private int voteCount;
    @Column(name = "popularity_score", nullable = false) private double popularityScore;
    @Column(name = "base_price", nullable = false) private int basePrice;
    @Column(name = "max_price", nullable = false) private int maxPrice;
    @Column(name = "poster_url", nullable = false) private String posterUrl;
    @Column(name = "accent_color", nullable = false) private String accentColor = "#7c3aed";
    @Column(nullable = false, columnDefinition = "TEXT") private String description;
    @Column(name = "director_or_artist", nullable = false) private String directorOrArtist;
    @Column(nullable = false, columnDefinition = "TEXT") private String tags = "[]";
    @Column(nullable = false, columnDefinition = "TEXT") private String cities = "[]";
    @Column(name = "is_featured", nullable = false) private boolean featured;
    @Column(name = "is_flash_sale", nullable = false) private boolean flashSale;
    @Column(name = "external_source", nullable = false) private String externalSource = "SEED";
    @Column(name = "external_id") private String externalId;
    @Column(name = "backdrop_url", length = 512) private String backdropUrl;
    @Column(name = "trailer_url", length = 512) private String trailerUrl;
    @Column(name = "cast_json", nullable = false, columnDefinition = "TEXT") private String castJson = "[]";
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getSlug() { return slug; }
    public void setSlug(String slug) { this.slug = slug; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSubtitle() { return subtitle; }
    public void setSubtitle(String subtitle) { this.subtitle = subtitle; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getGenres() { return genres; }
    public void setGenres(String genres) { this.genres = genres; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public String getFormats() { return formats; }
    public void setFormats(String formats) { this.formats = formats; }
    public int getDurationMins() { return durationMins; }
    public void setDurationMins(int durationMins) { this.durationMins = durationMins; }
    public String getCertificate() { return certificate; }
    public void setCertificate(String certificate) { this.certificate = certificate; }
    public double getRating() { return rating; }
    public void setRating(double rating) { this.rating = rating; }
    public int getVoteCount() { return voteCount; }
    public void setVoteCount(int voteCount) { this.voteCount = voteCount; }
    public double getPopularityScore() { return popularityScore; }
    public void setPopularityScore(double popularityScore) { this.popularityScore = popularityScore; }
    public int getBasePrice() { return basePrice; }
    public void setBasePrice(int basePrice) { this.basePrice = basePrice; }
    public int getMaxPrice() { return maxPrice; }
    public void setMaxPrice(int maxPrice) { this.maxPrice = maxPrice; }
    public String getPosterUrl() { return posterUrl; }
    public void setPosterUrl(String posterUrl) { this.posterUrl = posterUrl; }
    public String getAccentColor() { return accentColor; }
    public void setAccentColor(String accentColor) { this.accentColor = accentColor; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getDirectorOrArtist() { return directorOrArtist; }
    public void setDirectorOrArtist(String directorOrArtist) { this.directorOrArtist = directorOrArtist; }
    public String getTags() { return tags; }
    public void setTags(String tags) { this.tags = tags; }
    public String getCities() { return cities; }
    public void setCities(String cities) { this.cities = cities; }
    public boolean isFeatured() { return featured; }
    public void setFeatured(boolean featured) { this.featured = featured; }
    public boolean isFlashSale() { return flashSale; }
    public void setFlashSale(boolean flashSale) { this.flashSale = flashSale; }
    public String getExternalSource() { return externalSource; }
    public void setExternalSource(String externalSource) { this.externalSource = externalSource; }
    public String getExternalId() { return externalId; }
    public void setExternalId(String externalId) { this.externalId = externalId; }
    public String getBackdropUrl() { return backdropUrl; }
    public void setBackdropUrl(String backdropUrl) { this.backdropUrl = backdropUrl; }
    public String getTrailerUrl() { return trailerUrl; }
    public void setTrailerUrl(String trailerUrl) { this.trailerUrl = trailerUrl; }
    public String getCastJson() { return castJson; }
    public void setCastJson(String castJson) { this.castJson = castJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
