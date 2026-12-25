package ai.bookmyseat.infra;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.*;

@Component
@ConditionalOnProperty(name = "app.infra.redis-enabled", havingValue = "true")
public class RedisDistributedStore implements DistributedStore {
    private static final String ACQUIRE_LUA =
            "for i, key in ipairs(KEYS) do " +
            "  local cur = redis.call('GET', key) " +
            "  if cur and cur ~= ARGV[1] then return 0 end " +
            "end " +
            "for i, key in ipairs(KEYS) do " +
            "  redis.call('SET', key, ARGV[1], 'PX', ARGV[2]) " +
            "end " +
            "return 1";

    private static final String RELEASE_LUA =
            "for i, key in ipairs(KEYS) do " +
            "  if redis.call('GET', key) == ARGV[1] then redis.call('DEL', key) end " +
            "end " +
            "return 1";

    private final StringRedisTemplate redis;
    private final DefaultRedisScript<Long> acquireScript = new DefaultRedisScript<>(ACQUIRE_LUA, Long.class);
    private final DefaultRedisScript<Long> releaseScript = new DefaultRedisScript<>(RELEASE_LUA, Long.class);

    public RedisDistributedStore(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public String mode() { return "redis-atomic-lua (prod profile)"; }

    @Override
    public boolean tryAcquireMultiLock(List<String> keys, String ownerToken, Duration ttl) {
        Long res = redis.execute(acquireScript, keys, ownerToken, String.valueOf(ttl.toMillis()));
        return res != null && res == 1L;
    }

    @Override
    public void releaseMultiLock(List<String> keys, String ownerToken) {
        redis.execute(releaseScript, keys, ownerToken);
    }

    @Override
    public Optional<String> getLockOwner(String key) {
        return Optional.ofNullable(redis.opsForValue().get(key));
    }

    @Override
    public boolean zAdd(String setKey, String member, double score) {
        return Boolean.TRUE.equals(redis.opsForZSet().add(setKey, member, score));
    }

    @Override
    public Long zRank(String setKey, String member) {
        return redis.opsForZSet().rank(setKey, member);
    }

    @Override
    public List<String> zRange(String setKey, long start, long end) {
        Set<String> res = redis.opsForZSet().range(setKey, start, end);
        return res == null ? List.of() : new ArrayList<>(res);
    }

    @Override
    public boolean zRem(String setKey, String member) {
        Long n = redis.opsForZSet().remove(setKey, member);
        return n != null && n > 0;
    }

    @Override
    public long zCard(String setKey) {
        Long n = redis.opsForZSet().zCard(setKey);
        return n == null ? 0L : n;
    }

    @Override
    public boolean allowRateLimit(String bucketKey, int limitPerWindow, Duration window) {
        Long count = redis.opsForValue().increment(bucketKey);
        if (count != null && count == 1L) {
            redis.expire(bucketKey, window);
        }
        return count != null && count <= limitPerWindow;
    }
}
