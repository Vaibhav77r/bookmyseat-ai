package ai.bookmyseat.repository;
import ai.bookmyseat.entity.PaymentEvent;
import org.springframework.data.jpa.repository.JpaRepository;
public interface PaymentEventRepository extends JpaRepository<PaymentEvent, String> {}
