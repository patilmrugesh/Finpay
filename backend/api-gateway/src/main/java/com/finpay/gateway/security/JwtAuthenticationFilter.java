package com.finpay.gateway.security;

import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

@Component
@RequiredArgsConstructor
@Slf4j
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getRequestURI();

        return path.startsWith("/api/v1/auth/")
                || path.startsWith("/api/auth/")
                || path.equals("/api/users/availability")
                || path.equals("/ws")
                || path.startsWith("/ws/")
                || path.startsWith("/api/telemetry/")
                || path.startsWith("/fallback/")
                || path.startsWith("/actuator/");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain)
            throws ServletException, IOException {

        if (request.getRequestURI().startsWith("/api/users/internal")) {
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setContentType("application/json");
            response.getWriter().write("{\"status\":403,\"error\":\"Forbidden\",\"message\":\"Internal endpoint is not publicly accessible\"}");
            return;
        }

        // 1. Get Authorization header
        String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);

        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            sendUnauthorizedError(
                    response,
                    "Missing or invalid Authorization header"
            );
            return;
        }

        // 2. Extract JWT
        String token = authHeader.substring(7);

        // 3. Validate JWT
        if (!jwtUtil.isTokenValid(token)) {
            sendUnauthorizedError(
                    response,
                    "Invalid or expired JWT token"
            );
            return;
        }

        // 4. Extract claims
        Claims claims = jwtUtil.extractAllClaims(token);

        String userId = claims.get("userId", String.class);

        if (userId == null) {
            userId = claims.getSubject();
        }

        String email = claims.get("email", String.class);

        if (email == null) {
            email = claims.getSubject();
        }

        // 5. Create wrapped request
        HeaderMapRequestWrapper requestWrapper =
                new HeaderMapRequestWrapper(request);

        // 6. Add user information to headers
        if (userId != null) {
            requestWrapper.addHeader("X-User-Id", userId);
        }

        if (email != null) {
            requestWrapper.addHeader("X-User-Email", email);
        }

        // 7. IMPORTANT:
        // Continue the filter chain with the wrapped request
        filterChain.doFilter(requestWrapper, response);
    }

    private void sendUnauthorizedError(
            HttpServletResponse response,
            String message)
            throws IOException {

        response.setStatus(HttpStatus.UNAUTHORIZED.value());
        response.setContentType("application/json");

        response.getWriter().write("""
                {
                    "status": 401,
                    "error": "Unauthorized",
                    "message": "%s"
                }
                """.formatted(message));
    }

    /**
     * Wrapper used to add/override trusted identity headers case-insensitively
     * and strip any client-supplied internal or identity headers.
     */
    private static class HeaderMapRequestWrapper
            extends HttpServletRequestWrapper {

        private static final Set<String> STRIPPED_HEADERS = Set.of(
                "x-user-id",
                "x-user-email",
                "x-internal-gateway-token"
        );

        private final Map<String, String> customHeaders =
                new TreeMap<>(String.CASE_INSENSITIVE_ORDER);

        public HeaderMapRequestWrapper(
                HttpServletRequest request) {
            super(request);
        }

        public void addHeader(String name, String value) {
            customHeaders.put(name, value);
        }

        @Override
        public String getHeader(String name) {
            if (name != null && customHeaders.containsKey(name)) {
                return customHeaders.get(name);
            }
            if (name != null && STRIPPED_HEADERS.contains(name.toLowerCase())) {
                return null;
            }
            return super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {
            Set<String> headers = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            Enumeration<String> existingHeaders = super.getHeaderNames();
            while (existingHeaders.hasMoreElements()) {
                String h = existingHeaders.nextElement();
                if (!STRIPPED_HEADERS.contains(h.toLowerCase())) {
                    headers.add(h);
                }
            }
            headers.addAll(customHeaders.keySet());
            return Collections.enumeration(headers);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            if (name != null && customHeaders.containsKey(name)) {
                return Collections.enumeration(
                        Collections.singletonList(customHeaders.get(name))
                );
            }
            if (name != null && STRIPPED_HEADERS.contains(name.toLowerCase())) {
                return Collections.emptyEnumeration();
            }
            return super.getHeaders(name);
        }
    }
}