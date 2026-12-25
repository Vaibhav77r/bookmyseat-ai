package ai.bookmyseat.repository;
import ai.bookmyseat.entity.SavedEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface SavedEventRepository extends JpaRepository<SavedEvent, SavedEvent.Key> {
    List<SavedEvent> findByUserIdOrderByCreatedAtDesc(String userId);
}
