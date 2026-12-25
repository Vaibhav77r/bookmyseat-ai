package ai.bookmyseat.repository;
import ai.bookmyseat.entity.ProcessedEvent;
import org.springframework.data.jpa.repository.JpaRepository;
public interface ProcessedEventRepository extends JpaRepository<ProcessedEvent, String> {}
