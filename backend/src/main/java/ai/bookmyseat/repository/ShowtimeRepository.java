package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Showtime;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;

public interface ShowtimeRepository extends JpaRepository<Showtime, String> {
    List<Showtime> findByEventIdOrderByStartTimeAsc(String eventId);
    List<Showtime> findByEventIdAndStartTimeAfterOrderByStartTimeAsc(String eventId, Instant after);
    List<Showtime> findByStartTimeAfterOrderByStartTimeAsc(Instant after);
}
