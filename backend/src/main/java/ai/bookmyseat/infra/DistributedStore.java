package ai.bookmyseat.infra;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

public interface DistributedStore {
    String mode();

    // Atomic multi-seat lock (all-or-nothing)
    boolean tryAcquireMultiLock(List<String> keys, String ownerToken, Duration ttl);
    void releaseMultiLock(List<String> keys, String ownerToken);
    Optional<String> getLockOwner(String key);

    // Sorted Set operations (Waiting Room & Intelligent Waitlist)
    boolean zAdd(String setKey, String member, double score);
    Long zRank(String setKey, String member);
    List<String> zRange(String setKey, long start, long end);
    boolean zRem(String setKey, String member);
    long zCard(String setKey);

    // Sliding-window API Rate Limiter
    boolean allowRateLimit(String bucketKey, int limitPerWindow, Duration window);
}
