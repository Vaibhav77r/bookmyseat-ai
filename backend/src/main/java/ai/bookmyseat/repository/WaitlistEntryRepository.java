package ai.bookmyseat.repository;
import ai.bookmyseat.entity.WaitlistEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
public interface WaitlistEntryRepository extends JpaRepository<WaitlistEntry, String> {
    Optional<WaitlistEntry> findByShowtimeIdAndUserId(String showtimeId, String userId);
    List<WaitlistEntry> findByShowtimeIdAndStatusOrderByPriorityScoreAsc(String showtimeId, String status);
    List<WaitlistEntry> findByStatusAndOfferExpiresAtLessThanEqual(String status, Instant now);
    List<WaitlistEntry> findByUserIdOrderByCreatedAtDesc(String userId);
    long countByShowtimeIdAndStatus(String showtimeId, String status);
}
