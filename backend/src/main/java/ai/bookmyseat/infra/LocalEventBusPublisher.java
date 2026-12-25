package ai.bookmyseat.infra;

import ai.bookmyseat.service.SagaOutboxService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.infra.kafka-enabled", havingValue = "false", matchIfMissing = true)
public class LocalEventBusPublisher implements EventBusPublisher {
    private final SagaOutboxService sagaOutboxService;

    public LocalEventBusPublisher(@Lazy SagaOutboxService sagaOutboxService) {
        this.sagaOutboxService = sagaOutboxService;
    }

    @Override
    public String mode() { return "in-process-outbox-dispatcher (single-instance)"; }

    @Override
    public void publish(String topic, String key, String eventId, String eventType, String payloadJson) {
        // Idempotent local consumer processing mirroring Kafka consumer group semantics
        sagaOutboxService.markProcessedOnce(eventId, "bookmyseat-local-saga-consumer");
    }
}
