package ai.bookmyseat.repository;
import ai.bookmyseat.entity.OutboxEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface OutboxEventRepository extends JpaRepository<OutboxEvent, String> {
    List<OutboxEvent> findByStatusOrderByCreatedAtAsc(String status);
    List<OutboxEvent> findTop40ByOrderByCreatedAtDesc();
    long countByStatus(String status);
}
