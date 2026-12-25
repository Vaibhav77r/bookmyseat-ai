package ai.bookmyseat.repository;
import ai.bookmyseat.entity.RiskAssessment;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface RiskAssessmentRepository extends JpaRepository<RiskAssessment, String> {
    List<RiskAssessment> findByUserIdOrderByCreatedAtDesc(String userId);
}
