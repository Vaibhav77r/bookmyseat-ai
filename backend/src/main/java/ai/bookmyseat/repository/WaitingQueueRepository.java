package ai.bookmyseat.repository;
import ai.bookmyseat.entity.WaitingQueue;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
public interface WaitingQueueRepository extends JpaRepository<WaitingQueue, String> {
    Optional<WaitingQueue> findByFlashSaleIdAndUserId(String flashSaleId, String userId);
    List<WaitingQueue> findByFlashSaleIdAndStatusOrderByQueueScoreAsc(String flashSaleId, String status);
    List<WaitingQueue> findByStatusAndExpiresAtLessThanEqual(String status, Instant now);
    long countByFlashSaleIdAndStatus(String flashSaleId, String status);
    long countByFlashSaleIdAndStatusAndQueueScoreLessThanEqual(String flashSaleId, String status, long score);
}
