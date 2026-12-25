package ai.bookmyseat.repository;
import ai.bookmyseat.entity.TicketCheckIn;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface TicketCheckInRepository extends JpaRepository<TicketCheckIn, String> {
    List<TicketCheckIn> findByTicketIdOrderByCheckedInAtDesc(String ticketId);
    List<TicketCheckIn> findTop30ByOrderByCheckedInAtDesc();
}
