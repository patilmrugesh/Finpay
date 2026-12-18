package com.finpay.auth_service;

import com.finpay.auth_service.controller.UserController;
import com.finpay.auth_service.dto.AuthResponse;
import com.finpay.auth_service.dto.PublicUserResponse;
import com.finpay.auth_service.dto.RegisterRequest;
import com.finpay.auth_service.exception.UserAlreadyExistsException;
import com.finpay.auth_service.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.ResponseEntity;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Testcontainers
class FinpayIdIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    private AuthService authService;

    @Autowired
    private UserController userController;

    @Test
    void concurrentRegistrationWithSameFinpayIdAllowsOnlyOneSuccess() throws Exception {
        int threads = 8;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            final int idx = i;
            futures.add(executor.submit(() -> {
                RegisterRequest req = new RegisterRequest();
                req.setFullName("Race User " + idx);
                req.setEmail("race_" + idx + "@example.com");
                req.setFinpayId(idx % 2 == 0 ? "racer@finpay" : "RACER@FinPay");
                req.setPassword("secret123");
                ready.countDown();
                start.await();
                try {
                    authService.register(req);
                    return true;
                } catch (UserAlreadyExistsException ex) {
                    return false;
                }
            }));
        }

        ready.await();
        start.countDown();

        int successes = 0;
        for (Future<Boolean> f : futures) {
            if (Boolean.TRUE.equals(f.get(15, TimeUnit.SECONDS))) {
                successes++;
            }
        }
        executor.shutdown();

        assertEquals(1, successes, "Exactly one concurrent registration should claim racer@finpay");
    }

    @Test
    void rejectsReservedFinpayIds() {
        RegisterRequest req = new RegisterRequest();
        req.setFullName("Admin Wannabe");
        req.setEmail("admin.wannabe@example.com");
        req.setFinpayId("admin@finpay");
        req.setPassword("secret123");

        assertThrows(IllegalArgumentException.class, () -> authService.register(req));
    }

    @Test
    void caseInsensitiveLookupRequiresAuthAndHidesPrivateFields() {
        RegisterRequest req = new RegisterRequest();
        req.setFullName("Alice Consumer");
        req.setEmail("alice.consumer@example.com");
        req.setFinpayId("AlicePay@FinPay");
        req.setPassword("secret123");

        AuthResponse registered = authService.register(req);
        assertEquals("alicepay@finpay", registered.getFinpayId());

        ResponseEntity<PublicUserResponse> unauth = userController.lookupByFinpayId("ALICEPAY@finpay", null);
        assertEquals(401, unauth.getStatusCode().value());

        ResponseEntity<PublicUserResponse> authed = userController.lookupByFinpayId(
                "ALICEPAY@finpay", registered.getUserId().toString());
        assertEquals(200, authed.getStatusCode().value());
        assertNotNull(authed.getBody());
        assertEquals("Alice Consumer", authed.getBody().getFullName());
        assertEquals("alicepay@finpay", authed.getBody().getFinpayId());
        assertEquals(registered.getUserId(), authed.getBody().getUserId());
    }
}
