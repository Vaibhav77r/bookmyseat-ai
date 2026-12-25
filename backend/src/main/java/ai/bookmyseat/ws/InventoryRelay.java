package ai.bookmyseat.ws;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;

/**
 * Multi-instance Redis pub/sub relay for public inventory and pricing invalidation messages.
 */
@Component
@ConditionalOnProperty(name = "app.infra.redis-enabled", havingValue = "true")
public class InventoryRelay implements MessageListener {
    private static final Logger log = LoggerFactory.getLogger(InventoryRelay.class);
    public static final String CHANNEL = "bms:inventory:invalidations";

    private final StringRedisTemplate redis;
    private final RealtimeBroadcaster broadcaster;

    public InventoryRelay(StringRedisTemplate redis, RealtimeBroadcaster broadcaster) {
        this.redis = redis;
        this.broadcaster = broadcaster;
    }

    public void publish(String json) {
        try {
            redis.convertAndSend(CHANNEL, json);
        } catch (Exception ex) {
            log.warn("Redis pub/sub publish failed; delivering locally only: {}", ex.getClass().getSimpleName());
            broadcaster.deliverLocal(json);
        }
    }

    @Override
    public void onMessage(Message message, byte[] pattern) {
        String body = new String(message.getBody(), StandardCharsets.UTF_8);
        broadcaster.deliverLocal(body);
    }

    @Bean
    public RedisMessageListenerContainer inventoryRelayContainer(RedisConnectionFactory factory) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(factory);
        container.addMessageListener(this, new ChannelTopic(CHANNEL));
        return container;
    }
}
