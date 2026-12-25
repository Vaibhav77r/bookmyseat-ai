package ai.bookmyseat.repository;

import ai.bookmyseat.entity.NotificationEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface NotificationEventRepository extends JpaRepository<NotificationEvent, String> {
    List<NotificationEvent> findTop20ByUserIdOrderByCreatedAtDesc(String userId);
    List<NotificationEvent> findByUserIdOrderByCreatedAtDesc(String userId);
}
