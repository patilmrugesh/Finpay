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
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

@Component
@RequiredArgsConstructor
@Slf4j
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {

        String path = request.getRequestURI();

        return path.startsWith("/api/auth/")
                || path.startsWith("/fallback/");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain)
            throws ServletException, IOException {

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
     * Wrapper used to add custom headers to the request.
     */
    private static class HeaderMapRequestWrapper
            extends HttpServletRequestWrapper {

        private final Map<String, String> customHeaders =
                new HashMap<>();

        public HeaderMapRequestWrapper(
                HttpServletRequest request) {
            super(request);
        }

        public void addHeader(String name, String value) {
            customHeaders.put(name, value);
        }

        @Override
        public String getHeader(String name) {

            String headerValue = customHeaders.get(name);

            if (headerValue != null) {
                return headerValue;
            }

            return super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {

            Set<String> headers =
                    new HashSet<>(customHeaders.keySet());

            Enumeration<String> existingHeaders =
                    super.getHeaderNames();

            while (existingHeaders.hasMoreElements()) {
                headers.add(existingHeaders.nextElement());
            }

            return Collections.enumeration(headers);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {

            String headerValue =
                    customHeaders.get(name);

            if (headerValue != null) {
                return Collections.enumeration(
                        Collections.singletonList(headerValue)
                );
            }

            return super.getHeaders(name);
        }
    }
}