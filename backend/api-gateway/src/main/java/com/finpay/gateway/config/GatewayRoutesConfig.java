package com.finpay.gateway.config;

import io.github.resilience4j.ratelimiter.RateLimiter;
import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.function.HandlerFilterFunction;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

import java.net.URI;
import java.time.Instant;
import java.util.Map;

import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.addRequestHeader;
import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.uri;
import static org.springframework.cloud.gateway.server.mvc.filter.CircuitBreakerFilterFunctions.circuitBreaker;
import static org.springframework.cloud.gateway.server.mvc.handler.GatewayRouterFunctions.route;
import static org.springframework.cloud.gateway.server.mvc.handler.HandlerFunctions.http;
import static org.springframework.cloud.gateway.server.mvc.predicate.GatewayRequestPredicates.path;

@Configuration
public class GatewayRoutesConfig {

    private static final String INTERNAL_TOKEN = "finpay-internal-secret-key-2026";
    private final RateLimiterRegistry rateLimiterRegistry;

    public GatewayRoutesConfig(RateLimiterRegistry rateLimiterRegistry) {
        this.rateLimiterRegistry = rateLimiterRegistry;
    }

    private HandlerFilterFunction<ServerResponse, ServerResponse> rateLimitFilter(String limiterName) {
        return (request, next) -> {
            RateLimiter limiter = rateLimiterRegistry.rateLimiter(limiterName);
            if (!limiter.acquirePermission()) {
                return ServerResponse.status(HttpStatus.TOO_MANY_REQUESTS)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of(
                                "timestamp", Instant.now().toString(),
                                "status", 429,
                                "error", "Too Many Requests",
                                "message", "Rate limit exceeded. Please try again later."
                        ));
            }
            return next.handle(request);
        };
    }

    @Bean
    public RouterFunction<ServerResponse> authRoute() {
        return route("auth-service")
                .route(path("/api/auth/**"), http())
                .before(uri("http://localhost:8082"))
                .before(addRequestHeader("X-Internal-Gateway-Token", INTERNAL_TOKEN))
                .filter(rateLimitFilter("authRateLimiter"))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> walletRoute() {
        return route("wallet-service")
                .route(path("/api/wallet/**"), http())
                .before(uri("http://localhost:8084"))
                .before(addRequestHeader("X-Internal-Gateway-Token", INTERNAL_TOKEN))
                .filter(circuitBreaker("walletCircuitBreaker", URI.create("forward:/fallback/wallet")))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> paymentRoute() {
        return route("payment-service")
                .route(path("/api/payments/**"), http())
                .before(uri("http://localhost:8086"))
                .before(addRequestHeader("X-Internal-Gateway-Token", INTERNAL_TOKEN))
                .filter(circuitBreaker("paymentCircuitBreaker", URI.create("forward:/fallback/payment")))
                .filter(rateLimitFilter("paymentRateLimiter"))
                .build();
    }
}