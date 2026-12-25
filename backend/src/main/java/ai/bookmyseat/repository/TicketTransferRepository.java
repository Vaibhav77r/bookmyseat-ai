package ai.bookmyseat.repository;
import ai.bookmyseat.entity.TicketTransfer;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface TicketTransferRepository extends JpaRepository<TicketTransfer, String> {
    List<TicketTransfer> findByTicketIdOrderByCreatedAtDesc(String ticketId);
    List<TicketTransfer> findTop20ByOrderByCreatedAtDesc();
}
