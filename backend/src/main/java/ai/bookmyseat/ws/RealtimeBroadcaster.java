package ai.bookmyseat.ws;

import ai.bookmyseat.infra.MetricsService;
import org.json.JSONObject;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Public WebSocket invalidation channel (/ws/live).
 * Strictly transmits committed inventory and pricing invalidation hints — never personal, risk, or invite data.
 */
@Component
public class RealtimeBroadcaster extends TextWebSocketHandler {
    private final Set<WebSocketSession> sessions = ConcurrentHashMap.newKeySet();
    private final MetricsService metrics;
    private final ObjectProvider<InventoryRelay> relayProvider;

    public RealtimeBroadcaster(MetricsService metrics, ObjectProvider<InventoryRelay> relayProvider) {
        this.metrics = metrics;
        this.relayProvider = relayProvider;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        sessions.add(session);
        metrics.setGauge("bms_ws_connections", sessions.size());
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        sessions.remove(session);
        metrics.setGauge("bms_ws_connections", sessions.size());
    }

    public int activeConnections() {
        return sessions.size();
    }

    public void broadcast(String type, Map<String, Object> payload) {
        // Filter out sensitive keys defensively so personal, risk, or invite data never hits the public channel.
        Map<String, Object> sanitized = new LinkedHashMap<>();
        sanitized.put("type", type);
        sanitized.put("timestamp", System.currentTimeMillis());
        if (payload != null) {
            for (var e : payload.entrySet()) {
                String k = e.getKey();
                if ("userId".equals(k) || "email".equals(k) || "lockToken".equals(k)
                        || "inviteCode".equals(k) || "riskScore".equals(k) || "analysisId".equals(k)) {
                    continue;
                }
                sanitized.put(k, e.getValue());
            }
        }
        String json = new JSONObject(sanitized).toString();
        Runnable emit = () -> {
            InventoryRelay relay = relayProvider.getIfAvailable();
            if (relay != null) {
                relay.publish(json);
            } else {
                deliverLocal(json);
            }
        };
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    emit.run();
                }
            });
        } else {
            emit.run();
        }
    }

    public void deliverLocal(String json) {
        TextMessage msg = new TextMessage(json);
        for (WebSocketSession s : sessions) {
            if (s.isOpen()) {
                try {
                    synchronized (s) {
                        s.sendMessage(msg);
                    }
                } catch (IOException ignored) {}
            }
        }
    }
}
