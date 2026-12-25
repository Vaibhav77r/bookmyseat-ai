package ai.bookmyseat.infra;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Component
@ConditionalOnProperty(name = "app.infra.redis-enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryDistributedStore implements DistributedStore {
    private record LockEntry(String owner, long expiresAtMs) {}
    private record WindowCounter(long windowStartMs, int count) {}

    private final ConcurrentHashMap<String, LockEntry> locks = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, TreeMap<Double, List<String>>> sortedSets = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, WindowCounter> rateBuckets = new ConcurrentHashMap<>();
    private final ReentrantLock multiLockGuard = new ReentrantLock();

    @Override
    public String mode() { return "in-memory-atomic (single-instance; DB locks authoritative)"; }

    @Override
    public boolean tryAcquireMultiLock(List<String> keys, String ownerToken, Duration ttl) {
        long now = System.currentTimeMillis();
        long exp = now + ttl.toMillis();
        multiLockGuard.lock();
        try {
            for (String k : keys) {
                LockEntry existing = locks.get(k);
                if (existing != null && existing.expiresAtMs() > now && !existing.owner().equals(ownerToken)) {
                    return false;
                }
            }
            for (String k : keys) {
                locks.put(k, new LockEntry(ownerToken, exp));
            }
            return true;
        } finally {
            multiLockGuard.unlock();
        }
    }

    @Override
    public void releaseMultiLock(List<String> keys, String ownerToken) {
        multiLockGuard.lock();
        try {
            for (String k : keys) {
                LockEntry existing = locks.get(k);
                if (existing != null && (ownerToken == null || existing.owner().equals(ownerToken))) {
                    locks.remove(k);
                }
            }
        } finally {
            multiLockGuard.unlock();
        }
    }

    @Override
    public Optional<String> getLockOwner(String key) {
        LockEntry existing = locks.get(key);
        if (existing == null || existing.expiresAtMs() <= System.currentTimeMillis()) {
            locks.remove(key);
            return Optional.empty();
        }
        return Optional.of(existing.owner());
    }

    @Override
    public synchronized boolean zAdd(String setKey, String member, double score) {
        TreeMap<Double, List<String>> set = sortedSets.computeIfAbsent(setKey, k -> new TreeMap<>());
        // Remove existing occurrence first to maintain unique member semantics
        boolean alreadyPresent = removeMember(set, member);
        set.computeIfAbsent(score, k -> new ArrayList<>()).add(member);
        return !alreadyPresent;
    }

    private boolean removeMember(TreeMap<Double, List<String>> set, String member) {
        Iterator<Map.Entry<Double, List<String>>> it = set.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<Double, List<String>> e = it.next();
            if (e.getValue().remove(member)) {
                if (e.getValue().isEmpty()) it.remove();
                return true;
            }
        }
        return false;
    }

    @Override
    public synchronized Long zRank(String setKey, String member) {
        TreeMap<Double, List<String>> set = sortedSets.get(setKey);
        if (set == null) return null;
        long idx = 0;
        for (List<String> members : set.values()) {
            for (String m : members) {
                if (m.equals(member)) return idx;
                idx++;
            }
        }
        return null;
    }

    @Override
    public synchronized List<String> zRange(String setKey, long start, long end) {
        TreeMap<Double, List<String>> set = sortedSets.get(setKey);
        if (set == null) return List.of();
        List<String> flat = new ArrayList<>();
        set.values().forEach(flat::addAll);
        if (flat.isEmpty() || start >= flat.size()) return List.of();
        int from = (int) Math.max(0, start);
        int to = (int) Math.min(flat.size(), end < 0 ? flat.size() : end + 1);
        return new ArrayList<>(flat.subList(from, to));
    }

    @Override
    public synchronized boolean zRem(String setKey, String member) {
        TreeMap<Double, List<String>> set = sortedSets.get(setKey);
        return set != null && removeMember(set, member);
    }

    @Override
    public synchronized long zCard(String setKey) {
        TreeMap<Double, List<String>> set = sortedSets.get(setKey);
        if (set == null) return 0;
        return set.values().stream().mapToLong(List::size).sum();
    }

    private static final int MAX_RATE_BUCKETS = 10_000;
    private long lastPruneMs = 0L;

    @Override
    public boolean allowRateLimit(String bucketKey, int limitPerWindow, Duration window) {
        long now = System.currentTimeMillis();
        long winMs = window.toMillis();
        if (rateBuckets.size() > 512 && now - lastPruneMs > 30_000L) {
            pruneBuckets(now, winMs);
        }
        if (rateBuckets.size() >= MAX_RATE_BUCKETS && !rateBuckets.containsKey(bucketKey)) {
            pruneBuckets(now, winMs);
            if (rateBuckets.size() >= MAX_RATE_BUCKETS) {
                return false;
            }
        }
        WindowCounter updated = rateBuckets.compute(bucketKey, (k, existing) -> {
            if (existing == null || now - existing.windowStartMs() >= winMs) {
                return new WindowCounter(now, 1);
            }
            return new WindowCounter(existing.windowStartMs(), existing.count() + 1);
        });
        return updated.count() <= limitPerWindow;
    }

    private void pruneBuckets(long now, long winMs) {
        lastPruneMs = now;
        rateBuckets.entrySet().removeIf(e -> now - e.getValue().windowStartMs() >= winMs);
        locks.entrySet().removeIf(e -> e.getValue().expiresAtMs() <= now);
    }
}
