package ai.bookmyseat.service;

import ai.bookmyseat.entity.BookingAuditLog;
import ai.bookmyseat.entity.NotificationEvent;
import ai.bookmyseat.entity.OutboxEvent;
import ai.bookmyseat.entity.ProcessedEvent;
import ai.bookmyseat.infra.EventBusPublisher;
import ai.bookmyseat.repository.BookingAuditLogRepository;
import ai.bookmyseat.repository.NotificationEventRepository;
import ai.bookmyseat.repository.OutboxEventRepository;
import ai.bookmyseat.repository.ProcessedEventRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class SagaOutboxService {
    private final OutboxEventRepository outboxRepo;
    private final ProcessedEventRepository processedRepo;
    private final BookingAuditLogRepository auditRepo;
    private final NotificationEventRepository notificationRepo;
    private final EventBusPublisher publisher;

    public SagaOutboxService(
            OutboxEventRepository outboxRepo,
            ProcessedEventRepository processedRepo,
            BookingAuditLogRepository auditRepo,
            NotificationEventRepository notificationRepo,
            EventBusPublisher publisher) {
        this.outboxRepo = outboxRepo;
        this.processedRepo = processedRepo;
        this.auditRepo = auditRepo;
        this.notificationRepo = notificationRepo;
        this.publisher = publisher;
    }

    @Transactional
    public OutboxEvent enqueue(String aggregateType, String aggregateId, String eventType, String topic, String payloadJson) {
        OutboxEvent ev = new OutboxEvent();
        ev.setId("evt_" + UUID.randomUUID().toString().substring(0, 12));
        ev.setAggregateType(aggregateType);
        ev.setAggregateId(aggregateId);
        ev.setEventType(eventType);
        ev.setTopic(topic);
        ev.setPayloadJson(payloadJson);
        ev.setStatus("PENDING");
        ev.setRetryCount(0);
        ev.setMaxRetries(3);
        ev.setCreatedAt(Instant.now());
        return outboxRepo.save(ev);
    }

    @Transactional
    public void audit(String bookingId, String stepName, String status, String details) {
        BookingAuditLog log = new BookingAuditLog();
        log.setId("aud_" + UUID.randomUUID().toString().substring(0, 10));
        log.setBookingId(bookingId);
        log.setStepName(stepName);
        log.setStatus(status);
        log.setDetails(details);
        log.setCreatedAt(Instant.now());
        auditRepo.save(log);
    }

    @Transactional
    public void notifyUser(String userId, String subject, String body) {
        NotificationEvent ne = new NotificationEvent();
        ne.setId("ntf_" + UUID.randomUUID().toString().substring(0, 10));
        ne.setUserId(userId);
        ne.setChannel("IN_APP");
        ne.setSubject(subject);
        ne.setBody(body);
        ne.setStatus("DISPATCHED");
        ne.setCreatedAt(Instant.now());
        notificationRepo.save(ne);
    }

    /** Idempotent consumer guard preventing duplicate processing on redelivery. */
    @Transactional
    public boolean markProcessedOnce(String eventId, String consumerGroup) {
        if (processedRepo.existsById(eventId)) return false;
        processedRepo.save(new ProcessedEvent(eventId, consumerGroup, Instant.now()));
        return true;
    }

    @Scheduled(fixedDelay = 3000)
    @Transactional
    public void publishPendingOutbox() {
        List<OutboxEvent> pending = outboxRepo.findByStatusOrderByCreatedAtAsc("PENDING")
                .stream().limit(50).toList();
        for (OutboxEvent ev : pending) {
            try {
                publisher.publish(ev.getTopic(), ev.getAggregateId(), ev.getId(), ev.getEventType(), ev.getPayloadJson());
                ev.setStatus("PUBLISHED");
                ev.setPublishedAt(Instant.now());
                outboxRepo.save(ev);
            } catch (Exception ex) {
                int retries = ev.getRetryCount() + 1;
                ev.setRetryCount(retries);
                ev.setLastError(ex.getClass().getSimpleName() + ": " + (ex.getMessage() != null ? ex.getMessage() : "publish failed"));
                if (retries >= ev.getMaxRetries()) {
                    ev.setStatus("DEAD_LETTER");
                }
                outboxRepo.save(ev);
            }
        }
    }

    /** Simulates retry / DLQ transition explicitly for testing consumer retry resilience. */
    @Transactional
    public OutboxEvent replayDeadLetter(String outboxId) {
        OutboxEvent ev = outboxRepo.findById(outboxId).orElseThrow();
        ev.setStatus("PENDING");
        ev.setRetryCount(0);
        ev.setLastError(null);
        return outboxRepo.save(ev);
    }
}
