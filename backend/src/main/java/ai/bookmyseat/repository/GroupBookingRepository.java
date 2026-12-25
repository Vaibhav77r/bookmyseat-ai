package ai.bookmyseat.repository;
import ai.bookmyseat.entity.GroupBooking;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
public interface GroupBookingRepository extends JpaRepository<GroupBooking, String> {
    Optional<GroupBooking> findByInviteCode(String inviteCode);
    List<GroupBooking> findByStatusAndExpiresAtLessThanEqual(String status, Instant now);
    List<GroupBooking> findTop20ByOrderByCreatedAtDesc();
}
