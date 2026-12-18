package com.finpay.wallet_service.client;

import com.finpay.wallet_service.dto.UserIdentityDto;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

@Component
@Slf4j
public class AuthIdentityClient {

    private final RestClient restClient;
    private final String internalToken;

    public AuthIdentityClient(
            @Value("${services.auth.url:http://localhost:8082}") String authServiceUrl,
            @Value("${gateway.internal-secret}") String internalToken) {
        this.internalToken = internalToken;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1500);
        factory.setReadTimeout(2000);
        this.restClient = RestClient.builder()
                .baseUrl(authServiceUrl)
                .requestFactory(factory)
                .build();
    }

    public UserIdentityDto resolveByFinpayId(String finpayId) {
        try {
            UserIdentityDto dto = restClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/users/internal/resolve")
                            .queryParam("finpayId", finpayId)
                            .build())
                    .header("X-Internal-Gateway-Token", internalToken)
                    .retrieve()
                    .onStatus(status -> status.value() == 404, (req, res) -> {
                        throw new NoSuchElementException("No FinPay user found for " + finpayId);
                    })
                    .onStatus(status -> status.value() == 400, (req, res) -> {
                        throw new IllegalArgumentException("Invalid FinPay ID: " + finpayId);
                    })
                    .onStatus(HttpStatusCode::isError, (req, res) -> {
                        throw new IllegalStateException("Identity service returned " + res.getStatusCode());
                    })
                    .body(UserIdentityDto.class);
            if (dto == null || dto.userId() == null) {
                throw new NoSuchElementException("No FinPay user found for " + finpayId);
            }
            return dto;
        } catch (NoSuchElementException | IllegalArgumentException ex) {
            throw ex;
        } catch (RestClientException ex) {
            log.warn("Failed to resolve FinPay ID {} via auth-service: {}", finpayId, ex.getMessage());
            throw new IllegalStateException("Unable to verify recipient identity right now. Please try again.");
        }
    }

    public Optional<UserIdentityDto> getByUserId(UUID userId) {
        try {
            UserIdentityDto dto = restClient.get()
                    .uri("/api/users/internal/by-id/{userId}", userId)
                    .header("X-Internal-Gateway-Token", internalToken)
                    .retrieve()
                    .onStatus(status -> status.value() == 404, (req, res) -> {
                        throw new NoSuchElementException("User not found: " + userId);
                    })
                    .body(UserIdentityDto.class);
            return Optional.ofNullable(dto);
        } catch (NoSuchElementException ex) {
            return Optional.empty();
        } catch (Exception ex) {
            log.debug("Auth identity lookup fallback for userId {}: {}", userId, ex.getMessage());
            return Optional.empty();
        }
    }
}
