package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Payment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, String> {
    Optional<Payment> findByWebhookEventId(String webhookEventId);
    Optional<Payment> findByBookingId(String bookingId);
    Optional<Payment> findByGatewayOrderId(String gatewayOrderId);
    Optional<Payment> findByGatewayPaymentId(String gatewayPaymentId);
    Optional<Payment> findByRefundId(String refundId);
    List<Payment> findByUserIdOrderByCreatedAtDesc(String userId);
    Page<Payment> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);
    long countByStatus(String status);
}
