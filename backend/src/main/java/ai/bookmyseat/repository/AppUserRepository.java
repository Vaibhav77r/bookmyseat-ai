package ai.bookmyseat.repository;

import ai.bookmyseat.entity.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface AppUserRepository extends JpaRepository<AppUser, String> {
    Optional<AppUser> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
    Optional<AppUser> findByReferralCodeIgnoreCase(String referralCode);
    boolean existsByReferralCodeIgnoreCase(String referralCode);
}
