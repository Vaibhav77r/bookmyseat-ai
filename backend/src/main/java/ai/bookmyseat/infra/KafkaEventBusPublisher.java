package ai.bookmyseat.infra;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

@Component
@ConditionalOnProperty(name = "app.infra.kafka-enabled", havingValue = "true")
public class KafkaEventBusPublisher implements EventBusPublisher {
    private final KafkaTemplate<String, String> kafkaTemplate;

    public KafkaEventBusPublisher(KafkaTemplate<String, String> kafkaTemplate) {
        this.kafkaTemplate = kafkaTemplate;
    }

    @Override
    public String mode() { return "apache-kafka"; }

    @Override
    public void publish(String topic, String key, String eventId, String eventType, String payloadJson) {
        String envelope = "{\"eventId\":\"" + eventId + "\",\"eventType\":\"" + eventType + "\",\"payload\":" + payloadJson + "}";
        try {
            kafkaTemplate.send(topic, key, envelope).get(5, TimeUnit.SECONDS);
        } catch (Exception ex) {
            throw new IllegalStateException("Kafka publish failed for event " + eventId, ex);
        }
    }
}
