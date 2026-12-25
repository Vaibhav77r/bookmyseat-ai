package ai.bookmyseat.repository;
import ai.bookmyseat.entity.Referral;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
public interface ReferralRepository extends JpaRepository<Referral, String> {
    Optional<Referral> findByReferredUserId(String referredUserId);
    long countByReferrerUserIdAndQualifiedTrue(String referrerUserId);
    long countByReferrerUserId(String referrerUserId);
}
