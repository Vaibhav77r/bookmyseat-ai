package ai.bookmyseat.infra;

public interface EventBusPublisher {
    String mode();
    void publish(String topic, String key, String eventId, String eventType, String payloadJson);
}
