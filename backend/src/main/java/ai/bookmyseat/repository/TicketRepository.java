package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Ticket;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface TicketRepository extends JpaRepository<Ticket, String> {
    List<Ticket> findByBookingIdOrderBySeatLabelAsc(String bookingId);
    List<Ticket> findByBookingIdInOrderBySeatLabelAsc(List<String> bookingIds);
    List<Ticket> findByOwnerUserIdOrderByCreatedAtDesc(String ownerUserId);
    Page<Ticket> findByOwnerUserIdOrderByCreatedAtDesc(String ownerUserId, Pageable pageable);
    Optional<Ticket> findByTicketCodeIgnoreCase(String ticketCode);
    Optional<Ticket> findByQrPayload(String qrPayload);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Ticket t WHERE t.bookingId = :bookingId ORDER BY t.id ASC")
    List<Ticket> findByBookingIdForUpdate(@Param("bookingId") String bookingId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Ticket t WHERE t.id = :id")
    Optional<Ticket> findByIdForUpdate(@Param("id") String id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Ticket t WHERE t.qrPayload = :payload")
    Optional<Ticket> findByQrPayloadForUpdate(@Param("payload") String payload);
}
