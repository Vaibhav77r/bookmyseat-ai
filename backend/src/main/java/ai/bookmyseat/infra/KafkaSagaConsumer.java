package ai.bookmyseat.infra;

import ai.bookmyseat.service.SagaOutboxService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

/**
 * Real Apache Kafka consumer for Aiven / Confluent Cloud / Docker KRaft.
 * Guarantees idempotent event consumption via processed_event table and routes poison messages to dlq.events.
 */
@Component
@ConditionalOnProperty(name = "app.infra.kafka-enabled", havingValue = "true")
public class KafkaSagaConsumer {
    private static final Logger log = LoggerFactory.getLogger(KafkaSagaConsumer.class);
    private final SagaOutboxService saga;
    private final KafkaTemplate<String, String> kafkaTemplate;

    public KafkaSagaConsumer(SagaOutboxService saga, KafkaTemplate<String, String> kafkaTemplate) {
        this.saga = saga;
        this.kafkaTemplate = kafkaTemplate;
    }

    @KafkaListener(
            topics = {"booking.events", "payment.events", "ticket.events", "waitlist.events"},
            groupId = "bookmyseat-saga-group"
    )
    public void consume(String message) {
        String eventId = extractJsonField(message, "eventId");
        if (eventId == null || eventId.isBlank()) {
            log.warn("Kafka event missing eventId; routing to DLQ: {}", message);
            kafkaTemplate.send("dlq.events", "missing-id", message);
            return;
        }
        try {
            boolean firstTime = saga.markProcessedOnce(eventId, "bookmyseat-saga-group");
            if (!firstTime) {
                log.info("Duplicate Kafka event {} ignored (idempotent consumer).", eventId);
                return;
            }
            log.info("Processed Kafka Saga event {}: {}", eventId, message);
        } catch (Exception ex) {
            log.error("Failed processing Kafka event {}; forwarding to dlq.events", eventId, ex);
            kafkaTemplate.send("dlq.events", eventId, message);
        }
    }

    private String extractJsonField(String json, String field) {
        String key = "\"" + field + "\":\"";
        int start = json.indexOf(key);
        if (start < 0) return null;
        start += key.length();
        int end = json.indexOf('"', start);
        return end > start ? json.substring(start, end) : null;
    }
}
