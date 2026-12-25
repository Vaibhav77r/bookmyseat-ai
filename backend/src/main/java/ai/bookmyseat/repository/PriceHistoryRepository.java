package ai.bookmyseat.repository;
import ai.bookmyseat.entity.PriceHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface PriceHistoryRepository extends JpaRepository<PriceHistory, String> {
    List<PriceHistory> findAllByOrderByCreatedAtDesc();
    List<PriceHistory> findByShowtimeIdOrderByCreatedAtDesc(String showtimeId);
}
