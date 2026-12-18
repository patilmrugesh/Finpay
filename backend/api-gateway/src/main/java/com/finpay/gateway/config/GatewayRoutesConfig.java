package com.finpay.gateway.config;

import com.finpay.gateway.security.RedisRateLimiterService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.function.HandlerFilterFunction;
import org.springframework.web.servlet.function.RequestPredicate;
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
import static org.springframework.web.servlet.function.RequestPredicates.method;

@Configuration
public class GatewayRoutesConfig {

    private final String internalToken;
    private final String authServiceUrl;
    private final String walletServiceUrl;
    private final String paymentServiceUrl;
    private final RedisRateLimiterService rateLimiterService;

    public GatewayRoutesConfig(
            RedisRateLimiterService rateLimiterService,

            @Value("${services.gateway.internal-token}")
            String internalToken,

            @Value("${services.auth.url:http://localhost:8082}")
            String authServiceUrl,

            @Value("${services.wallet.url:http://localhost:8084}")
            String walletServiceUrl,

            @Value("${services.payment.url:http://localhost:8086}")
            String paymentServiceUrl) {

        this.rateLimiterService = rateLimiterService;
        this.internalToken = internalToken;
        this.authServiceUrl = authServiceUrl;
        this.walletServiceUrl = walletServiceUrl;
        this.paymentServiceUrl = paymentServiceUrl;
    }

    private HandlerFilterFunction<ServerResponse, ServerResponse> rateLimitFilter(
            String limiterName, int limit, long windowMillis, boolean keyByUser) {

        return (request, next) -> {
            String subjectKey;
            if (keyByUser) {
                String userId = request.headers().firstHeader("X-User-Id");
                subjectKey = (userId != null && !userId.isBlank()) ? "user:" + userId : "ip:" + extractClientIp(request);
            } else {
                subjectKey = "ip:" + extractClientIp(request);
            }

            if (!rateLimiterService.tryAcquire(limiterName, subjectKey, limit, windowMillis)) {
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

    private String extractClientIp(org.springframework.web.servlet.function.ServerRequest request) {
        String forwarded = request.headers().firstHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.remoteAddress()
                .map(addr -> addr.getAddress().getHostAddress())
                .orElse("unknown");
    }

    @Bean
    public RouterFunction<ServerResponse> authRoute() {
        return route("auth-service")
                .route(path("/api/auth/**"), http())
                .before(uri(authServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(rateLimitFilter("authRateLimiter", 5, 10_000L, false))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> userAvailabilityRoute() {
        return route("user-availability")
                .route(method(HttpMethod.GET).and(path("/api/users/availability")), http())
                .before(uri(authServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(rateLimitFilter("availabilityRateLimiter", 20, 10_000L, false))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> userLookupRoute() {
        return route("user-lookup")
                .route(path("/api/users/lookup").or(path("/api/users/me")), http())
                .before(uri(authServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(rateLimitFilter("userLookupRateLimiter", 20, 10_000L, true))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> walletRoute() {
        RequestPredicate allWalletPaths = path("/api/wallet/**");

        RequestPredicate directDeposit =
                method(HttpMethod.POST)
                        .and(path("/api/wallet/*/deposit"));

        RequestPredicate safeWalletEndpoints =
                allWalletPaths.and(directDeposit.negate());

        return route("wallet-service")
                .route(safeWalletEndpoints, http())
                .before(uri(walletServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(circuitBreaker(
                        "walletCircuitBreaker",
                        URI.create("forward:/fallback/wallet")))
                .build();
    }

    @Bean
    public RouterFunction<ServerResponse> paymentRoute() {
        return route("payment-service")
                .route(path("/api/payments/**"), http())
                .before(uri(paymentServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(circuitBreaker(
                        "paymentCircuitBreaker",
                        URI.create("forward:/fallback/payment")))
                .filter(rateLimitFilter("paymentRateLimiter", 3, 10_000L, true))
                .build();
    }
}