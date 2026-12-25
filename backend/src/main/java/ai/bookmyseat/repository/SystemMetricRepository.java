package ai.bookmyseat.repository;
import ai.bookmyseat.entity.SystemMetric;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface SystemMetricRepository extends JpaRepository<SystemMetric, String> {
    List<SystemMetric> findTop30ByOrderByRecordedAtDesc();
}
