package ai.bookmyseat.config;

import ai.bookmyseat.ws.RealtimeBroadcaster;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

import java.util.Arrays;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    private final RealtimeBroadcaster broadcaster;
    private final String[] allowedOrigins;

    public WebSocketConfig(
            RealtimeBroadcaster broadcaster,
            @Value("${app.origins:http://localhost:3000,http://127.0.0.1:3000}") String origins) {
        this.broadcaster = broadcaster;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toArray(String[]::new);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(broadcaster, "/ws/live").setAllowedOrigins(allowedOrigins);
    }
}
