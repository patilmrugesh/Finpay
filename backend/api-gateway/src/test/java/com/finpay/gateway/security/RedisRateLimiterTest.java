package com.finpay.gateway.security;

import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@Testcontainers
class RedisRateLimiterTest {

    @Container
    static GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
            .withExposedPorts(6379);

    @Test
    void rateLimitIsIsolatedPerUser_andFallsBackWhenRedisUnavailable() {
        LettuceConnectionFactory cf = new LettuceConnectionFactory(redis.getHost(), redis.getMappedPort(6379));
        cf.afterPropertiesSet();
        StringRedisTemplate template = new StringRedisTemplate(cf);
        SimpleMeterRegistry meterRegistry = new SimpleMeterRegistry();
        RedisRateLimiterService limiter = new RedisRateLimiterService(
                template, RateLimiterRegistry.ofDefaults(), meterRegistry);

        String userA = "user:" + UUID.randomUUID();
        String userB = "user:" + UUID.randomUUID();

        // User A hits limit of 3
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertFalse(limiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));

        // User B is completely isolated and allowed 3 requests
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userB, 3, 10_000));
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userB, 3, 10_000));
        assertTrue(limiter.tryAcquire("paymentRateLimiter", userB, 3, 10_000));
        assertFalse(limiter.tryAcquire("paymentRateLimiter", userB, 3, 10_000));

        cf.destroy();

        // Point to unreachable port to verify graceful fallback to Resilience4j (3/10s for paymentRateLimiter)
        LettuceConnectionFactory badCf = new LettuceConnectionFactory("localhost", 1);
        badCf.afterPropertiesSet();
        RedisRateLimiterService fallbackLimiter = new RedisRateLimiterService(
                new StringRedisTemplate(badCf),
                new com.finpay.gateway.config.RateLimiterFallbackConfig().rateLimiterRegistry(),
                meterRegistry);

        assertTrue(fallbackLimiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertTrue(fallbackLimiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertTrue(fallbackLimiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertFalse(fallbackLimiter.tryAcquire("paymentRateLimiter", userA, 3, 10_000));
        assertTrue(meterRegistry.counter("finpay.ratelimit.redis.fallback", "limiter", "paymentRateLimiter").count() >= 4.0);
        badCf.destroy();
    }
}
