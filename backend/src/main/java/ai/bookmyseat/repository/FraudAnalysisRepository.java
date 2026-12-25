package ai.bookmyseat.repository;
import ai.bookmyseat.entity.FraudAnalysis;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface FraudAnalysisRepository extends JpaRepository<FraudAnalysis, String> {
    List<FraudAnalysis> findTop50ByOrderByCreatedAtDesc();
    List<FraudAnalysis> findByRiskCategoryInOrderByCreatedAtDesc(List<String> categories);
    long countByRiskCategoryIn(List<String> categories);
}
