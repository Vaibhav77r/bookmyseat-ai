package ai.bookmyseat.repository;
import ai.bookmyseat.entity.BookingAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface BookingAuditLogRepository extends JpaRepository<BookingAuditLog, String> {
    List<BookingAuditLog> findByBookingIdOrderByCreatedAtAsc(String bookingId);
    List<BookingAuditLog> findTop30ByOrderByCreatedAtDesc();
}
