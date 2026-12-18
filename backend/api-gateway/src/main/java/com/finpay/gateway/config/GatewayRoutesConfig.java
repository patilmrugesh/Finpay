package com.finpay.gateway.config;

import io.github.resilience4j.ratelimiter.RateLimiter;
import io.github.resilience4j.ratelimiter.RateLimiterRegistry;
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
    private final RateLimiterRegistry rateLimiterRegistry;

    public GatewayRoutesConfig(
            RateLimiterRegistry rateLimiterRegistry,

            @Value("${services.gateway.internal-token}")
            String internalToken,

            @Value("${services.auth.url:http://localhost:8082}")
            String authServiceUrl,

            @Value("${services.wallet.url:http://localhost:8084}")
            String walletServiceUrl,

            @Value("${services.payment.url:http://localhost:8086}")
            String paymentServiceUrl) {

        this.rateLimiterRegistry = rateLimiterRegistry;
        this.internalToken = internalToken;
        this.authServiceUrl = authServiceUrl;
        this.walletServiceUrl = walletServiceUrl;
        this.paymentServiceUrl = paymentServiceUrl;
    }

    private HandlerFilterFunction<ServerResponse, ServerResponse> rateLimitFilter(
            String limiterName) {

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
                .before(uri(authServiceUrl))
                .before(addRequestHeader("X-Internal-Gateway-Token", internalToken))
                .filter(rateLimitFilter("authRateLimiter"))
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
                .filter(rateLimitFilter("paymentRateLimiter"))
                .build();
    }
}