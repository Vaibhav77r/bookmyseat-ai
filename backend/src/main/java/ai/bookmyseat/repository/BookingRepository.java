package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Booking;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface BookingRepository extends JpaRepository<Booking, String> {
    Optional<Booking> findByIdempotencyKey(String idempotencyKey);
    Optional<Booking> findByBookingRef(String bookingRef);
    Optional<Booking> findByRazorpayOrderId(String razorpayOrderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.id = :id")
    Optional<Booking> findByIdForUpdate(@Param("id") String id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.razorpayOrderId = :orderId")
    Optional<Booking> findByRazorpayOrderIdForUpdate(@Param("orderId") String orderId);

    List<Booking> findByUserIdOrderByCreatedAtDesc(String userId);
    Page<Booking> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);
    List<Booking> findTop20ByOrderByCreatedAtDesc();
    List<Booking> findByShowtimeIdAndStatus(String showtimeId, String status);
    List<Booking> findByUserIdAndStatus(String userId, String status);
    long countByStatus(String status);
    long countByUserIdAndShowtimeIdAndStatusIn(String userId, String showtimeId, List<String> statuses);

    @Query("SELECT b FROM Booking b WHERE b.status = 'PENDING_PAYMENT' AND b.holdUntil IS NOT NULL AND b.holdUntil <= :now")
    List<Booking> findExpiredPendingBookings(@Param("now") Instant now);

    @Query("SELECT COALESCE(SUM(b.totalAmount - b.refundedAmount), 0) FROM Booking b WHERE b.status = 'CONFIRMED' AND b.providerMode = :mode")
    long sumNetRevenueByProviderMode(@Param("mode") String mode);

    @Query("SELECT COALESCE(SUM(b.totalAmount - b.refundedAmount), 0) FROM Booking b WHERE b.status = 'CONFIRMED' AND b.providerMode <> 'LIVE'")
    long sumNetRevenueNonLive();

    @Query("SELECT COALESCE(SUM(b.totalAmount - b.refundedAmount), 0) FROM Booking b WHERE b.status = 'CONFIRMED' AND b.userId = :userId AND b.providerMode IN :modes")
    long sumEligibleSpendForUser(@Param("userId") String userId, @Param("modes") List<String> modes);

    @Query("SELECT b.eventId, COUNT(b) FROM Booking b WHERE b.status = 'CONFIRMED' AND b.createdAt >= :since GROUP BY b.eventId")
    List<Object[]> countConfirmedByEventSince(@Param("since") Instant since);

    @Query("SELECT b.showtimeId, COUNT(b), COALESCE(SUM(b.totalAmount - b.refundedAmount), 0) FROM Booking b WHERE b.status = 'CONFIRMED' GROUP BY b.showtimeId")
    List<Object[]> aggregateConfirmedByShowtime();

    @Query("SELECT b.showtimeId, b.providerMode, COUNT(b), COALESCE(SUM(b.totalAmount - b.refundedAmount), 0) FROM Booking b WHERE b.status = 'CONFIRMED' GROUP BY b.showtimeId, b.providerMode")
    List<Object[]> aggregateConfirmedByShowtimeAndMode();
}
