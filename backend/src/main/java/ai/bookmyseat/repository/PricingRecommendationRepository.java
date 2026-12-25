package ai.bookmyseat.repository;
import ai.bookmyseat.entity.PricingRecommendation;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface PricingRecommendationRepository extends JpaRepository<PricingRecommendation, String> {
    List<PricingRecommendation> findAllByOrderByCreatedAtDesc();
    List<PricingRecommendation> findByStatusOrderByCreatedAtDesc(String status);
}
