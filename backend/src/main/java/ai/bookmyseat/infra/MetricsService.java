package ai.bookmyseat.infra;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class MetricsService {
    private final io.micrometer.core.instrument.MeterRegistry registry;
    private final ConcurrentHashMap<String, AtomicLong> gauges = new ConcurrentHashMap<>();
    private final String activeDb;

    public MetricsService(io.micrometer.core.instrument.MeterRegistry registry,
                          @Value("${spring.datasource.url:}") String dbUrl) {
        this.registry = registry;
        this.activeDb = dbUrl.contains("postgresql") ? "postgresql" : "h2-pg-compat";
    }

    public String getActiveDb() { return activeDb; }

    public void increment(String name, String... tags) {
        registry.counter(name, tags).increment();
    }

    public void setGauge(String name, long value) {
        gauges.computeIfAbsent(name, k -> {
            AtomicLong holder = new AtomicLong(value);
            registry.gauge(k, holder);
            return holder;
        }).set(value);
    }
}
