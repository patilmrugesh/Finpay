package com.finpay.gateway.security;

import io.github.resilience4j.ratelimiter.RateLimiter;
import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.util.Collections;

@Service
@Slf4j
public class RedisRateLimiterService {

    private static final String LUA_FIXED_WINDOW = """
            local current = redis.call('INCR', KEYS[1])
            if current == 1 then
                redis.call('PEXPIRE', KEYS[1], ARGV[1])
            end
            if current > tonumber(ARGV[2]) then
                return 0
            end
            return 1
            """;

    private final StringRedisTemplate redisTemplate;
    private final RateLimiterRegistry fallbackRegistry;
    private final MeterRegistry meterRegistry;
    private final DefaultRedisScript<Long> rateLimitScript;

    public RedisRateLimiterService(
            StringRedisTemplate redisTemplate,
            RateLimiterRegistry fallbackRegistry,
            MeterRegistry meterRegistry) {
        this.redisTemplate = redisTemplate;
        this.fallbackRegistry = fallbackRegistry;
        this.meterRegistry = meterRegistry;
        this.rateLimitScript = new DefaultRedisScript<>(LUA_FIXED_WINDOW, Long.class);
    }

    public boolean tryAcquire(String limiterName, String subjectKey, int limit, long windowMillis) {
        String redisKey = "rl:" + limiterName + ":" + subjectKey;
        try {
            Long allowed = redisTemplate.execute(
                    rateLimitScript,
                    Collections.singletonList(redisKey),
                    String.valueOf(windowMillis),
                    String.valueOf(limit)
            );
            boolean permitted = allowed != null && allowed == 1L;
            meterRegistry.counter("finpay.ratelimit.requests",
                    "limiter", limiterName,
                    "backend", "redis",
                    "outcome", permitted ? "allowed" : "rejected").increment();
            return permitted;
        } catch (Exception ex) {
            log.warn("Redis rate limiter unavailable for key {}; falling back to local Resilience4j limiter: {}",
                    redisKey, ex.getMessage());
            meterRegistry.counter("finpay.ratelimit.redis.fallback", "limiter", limiterName).increment();
            RateLimiter fallback = fallbackRegistry.rateLimiter(limiterName);
            return fallback.acquirePermission();
        }
    }
}
