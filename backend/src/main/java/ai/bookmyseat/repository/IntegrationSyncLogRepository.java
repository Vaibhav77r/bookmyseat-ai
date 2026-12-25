package ai.bookmyseat.repository;
import ai.bookmyseat.entity.IntegrationSyncLog;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface IntegrationSyncLogRepository extends JpaRepository<IntegrationSyncLog, String> {
    List<IntegrationSyncLog> findTop15ByOrderBySyncedAtDesc();
}
