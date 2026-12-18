package com.finpay.gateway.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/telemetry")
public class TelemetryController {

    private final RestTemplate restTemplate;
    private final StringRedisTemplate redisTemplate;
    private final String internalToken;
    private final String authUrl;
    private final String walletUrl;
    private final String paymentUrl;
    private final String notificationUrl;
    private final String auditUrl;
    private final boolean telemetryEnabled;

    public TelemetryController(
            StringRedisTemplate redisTemplate,
            @Value("${services.gateway.internal-token}") String internalToken,
            @Value("${telemetry.enabled:false}") boolean telemetryEnabled,
            @Value("${services.auth.url:http://localhost:8082}") String authUrl,
            @Value("${services.wallet.url:http://localhost:8084}") String walletUrl,
            @Value("${services.payment.url:http://localhost:8086}") String paymentUrl,
            @Value("${services.notification.url:http://localhost:8085}") String notificationUrl,
            @Value("${services.audit.url:http://localhost:8087}") String auditUrl) {
        this.redisTemplate = redisTemplate;
        this.internalToken = internalToken;
        this.telemetryEnabled = telemetryEnabled;
        this.authUrl = authUrl;
        this.walletUrl = walletUrl;
        this.paymentUrl = paymentUrl;
        this.notificationUrl = notificationUrl;
        this.auditUrl = auditUrl;

        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1000);
        factory.setReadTimeout(1500);
        this.restTemplate = new RestTemplate(factory);
    }

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> overview() {
        if (!telemetryEnabled) {
            return ResponseEntity.status(403).body(Map.of(
                    "status", 403,
                    "error", "Forbidden",
                    "message", "Developer telemetry is disabled in this environment"
            ));
        }
        Map<String, String> services = new LinkedHashMap<>();
        services.put("api-gateway", "UP");
        services.put("auth-service", probeHealth(authUrl + "/actuator/health"));
        services.put("wallet-service", probeHealth(walletUrl + "/actuator/health"));
        services.put("payment-service", probeHealth(paymentUrl + "/actuator/health"));
        services.put("notification-service", probeHealth(notificationUrl + "/actuator/health"));
        services.put("audit-service", probeHealth(auditUrl + "/actuator/health"));

        boolean redisUp = checkRedis();
        Map<String, Object> infra = new LinkedHashMap<>();
        infra.put("redis", redisUp ? "UP" : "DOWN");
        infra.put("postgres", ("UP".equals(services.get("wallet-service")) || "UP".equals(services.get("auth-service"))) ? "UP" : "Unavailable");

        Object walletTelemetry = fetchInternal(walletUrl + "/api/wallet/internal/telemetry");
        Object paymentTelemetry = fetchInternal(paymentUrl + "/api/payments/internal/telemetry");

        Map<String, Object> rateLimiter = Map.of(
                "backend", redisUp ? "redis-lua" : "resilience4j-fallback",
                "authLimitPer10s", 5,
                "paymentLimitPer10s", 3
        );

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now().toString());
        body.put("services", services);
        body.put("infrastructure", infra);
        body.put("walletTelemetry", walletTelemetry != null ? walletTelemetry : "Unavailable");
        body.put("paymentTelemetry", paymentTelemetry != null ? paymentTelemetry : "Unavailable");
        body.put("rateLimiter", rateLimiter);
        return ResponseEntity.ok(body);
    }

    private String probeHealth(String url) {
        try {
            ResponseEntity<Map> resp = restTemplate.getForEntity(url, Map.class);
            Object status = resp.getBody() != null ? resp.getBody().get("status") : null;
            return status != null ? status.toString() : "UP";
        } catch (Exception e) {
            return "DOWN";
        }
    }

    private boolean checkRedis() {
        try {
            String pong = redisTemplate.getConnectionFactory().getConnection().ping();
            return "PONG".equalsIgnoreCase(pong);
        } catch (Exception e) {
            return false;
        }
    }

    private Object fetchInternal(String url) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("X-Internal-Gateway-Token", internalToken);
            ResponseEntity<Map> resp = restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), Map.class);
            return resp.getBody();
        } catch (Exception e) {
            return null;
        }
    }
}
