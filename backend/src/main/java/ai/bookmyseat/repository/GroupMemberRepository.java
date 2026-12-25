package ai.bookmyseat.repository;
import ai.bookmyseat.entity.GroupMember;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
public interface GroupMemberRepository extends JpaRepository<GroupMember, String> {
    List<GroupMember> findByGroupBookingIdOrderByJoinedAtAsc(String groupBookingId);
    Optional<GroupMember> findByGroupBookingIdAndUserId(String groupBookingId, String userId);
}
