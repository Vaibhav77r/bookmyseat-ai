package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Seat;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.List;

public interface SeatRepository extends JpaRepository<Seat, String> {
    List<Seat> findByShowtimeIdOrderByRowIndexAscColIndexAsc(String showtimeId);
    List<Seat> findByShowtimeIdAndStatus(String showtimeId, String status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Seat s WHERE s.showtimeId = :showtimeId AND s.id IN :seatIds ORDER BY s.id ASC")
    List<Seat> findForUpdate(@Param("showtimeId") String showtimeId, @Param("seatIds") List<String> seatIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Seat s WHERE s.status = 'LOCKED' AND s.lockExpiresAt IS NOT NULL AND s.lockExpiresAt <= :now ORDER BY s.id ASC")
    List<Seat> findExpiredLocksForUpdate(@Param("now") Instant now);

    @Query("SELECT s FROM Seat s WHERE s.status = 'LOCKED' AND s.lockExpiresAt IS NOT NULL AND s.lockExpiresAt <= :now")
    List<Seat> findExpiredLocks(@Param("now") Instant now);

    @Query("SELECT s.showtimeId, s.status, COUNT(s), MIN(s.price) FROM Seat s WHERE s.showtimeId IN :showtimeIds GROUP BY s.showtimeId, s.status")
    List<Object[]> summarizeByShowtimeIds(@Param("showtimeIds") List<String> showtimeIds);

    long countByShowtimeIdAndStatus(String showtimeId, String status);
    long countByShowtimeId(String showtimeId);
    long countByStatus(String status);
}
