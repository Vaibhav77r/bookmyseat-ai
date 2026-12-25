package ai.bookmyseat.repository;
import ai.bookmyseat.entity.FlashSale;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
public interface FlashSaleRepository extends JpaRepository<FlashSale, String> {
    List<FlashSale> findByActiveTrue();
    Optional<FlashSale> findByEventIdAndActiveTrue(String eventId);
    Optional<FlashSale> findByShowtimeIdAndActiveTrue(String showtimeId);
}
