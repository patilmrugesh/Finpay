package com.finpay.gateway.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class JwtAuthenticationFilterTest {

    private static final String TEST_SECRET = "dGVzdC1qd3Qtc2VjcmV0LWtleS1mb3ItdW5pdC10ZXN0cy1vbmx5LTI1Ni1iaXRz";
    private JwtUtil jwtUtil;
    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        jwtUtil = new JwtUtil();
        ReflectionTestUtils.setField(jwtUtil, "secret", TEST_SECRET);
        filter = new JwtAuthenticationFilter(jwtUtil);
    }

    private String generateToken(UUID userId, String email) {
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(TEST_SECRET));
        return Jwts.builder()
                .claim("userId", userId.toString())
                .subject(email)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(key)
                .compact();
    }

    @Test
    void stripsSpoofedLowercaseHeadersAndSetsTrustedIdentity() throws Exception {
        UUID realUserId = UUID.randomUUID();
        UUID attackerTargetId = UUID.randomUUID();
        String token = generateToken(realUserId, "alice@finpay.test");

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/wallet/" + realUserId + "/balance");
        request.addHeader("Authorization", "Bearer " + token);
        request.addHeader("x-user-id", attackerTargetId.toString());
        request.addHeader("x-internal-gateway-token", "forged-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        AtomicReference<HttpServletRequest> forwarded = new AtomicReference<>();
        FilterChain chain = (req, res) -> forwarded.set((HttpServletRequest) req);

        filter.doFilter(request, response, chain);

        assertNotNull(forwarded.get());
        assertEquals(realUserId.toString(), forwarded.get().getHeader("X-User-Id"));
        assertEquals(realUserId.toString(), forwarded.get().getHeader("x-user-id"));
        assertNull(forwarded.get().getHeader("X-Internal-Gateway-Token"));
        assertNull(forwarded.get().getHeader("x-internal-gateway-token"));
    }

    @Test
    void rejectsMissingAuthorizationHeaderWith401() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/wallet/123/balance");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> fail("Chain should not proceed"));

        assertEquals(401, response.getStatus());
    }

    @Test
    void rejectsUnauthenticatedUserLookupWith401() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/users/lookup?finpayId=bob@finpay");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> fail("Chain should not proceed"));

        assertEquals(401, response.getStatus());
    }

    @Test
    void blocksInternalUserEndpointsAtGatewayEvenWithValidJwt() throws Exception {
        UUID realUserId = UUID.randomUUID();
        String token = generateToken(realUserId, "alice@finpay.test");

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/users/internal/resolve");
        request.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> fail("Internal route must be blocked"));

        assertEquals(403, response.getStatus());
    }
}
