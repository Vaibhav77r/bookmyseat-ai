package ai.bookmyseat.repository;

import ai.bookmyseat.entity.EventEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface EventRepository extends JpaRepository<EventEntity, String> {
    Optional<EventEntity> findBySlug(String slug);
    List<EventEntity> findByCategory(String category);
    List<EventEntity> findByFlashSaleTrue();
}
