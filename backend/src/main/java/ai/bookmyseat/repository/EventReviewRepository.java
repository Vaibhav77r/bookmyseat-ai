package ai.bookmyseat.repository;
import ai.bookmyseat.entity.EventReview;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface EventReviewRepository extends JpaRepository<EventReview, String> {
    List<EventReview> findByEventIdOrderByCreatedAtDesc(String eventId);
    boolean existsByEventIdAndExternalId(String eventId, String externalId);
}
