package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Review;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface ReviewRepository extends JpaRepository<Review, Review.Key> {
    List<Review> findTop100ByEventIdOrderByUpdatedAtDesc(String eventId);
    List<Review> findByEventIdOrderByUpdatedAtDesc(String eventId);

    @Query("SELECT r.eventId, AVG(r.rating), COUNT(r) FROM Review r WHERE r.eventId IN :eventIds GROUP BY r.eventId")
    List<Object[]> summarizeRatingsByEventIds(@Param("eventIds") List<String> eventIds);
}
