package com.finpay.notification_service.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.util.Date;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class StompAuthChannelInterceptorTest {

    private static final String TEST_SECRET = "dGVzdC1qd3Qtc2VjcmV0LWtleS1mb3ItdW5pdC10ZXN0cy1vbmx5LTI1Ni1iaXRz";
    private JwtUtil jwtUtil;
    private StompAuthChannelInterceptor interceptor;

    @BeforeEach
    void setUp() {
        jwtUtil = new JwtUtil();
        ReflectionTestUtils.setField(jwtUtil, "secret", TEST_SECRET);
        interceptor = new StompAuthChannelInterceptor(jwtUtil);
    }

    private String makeToken(UUID userId, long offsetMs) {
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(TEST_SECRET));
        return Jwts.builder()
                .claim("userId", userId.toString())
                .subject("alice@example.com")
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + offsetMs))
                .signWith(key)
                .compact();
    }

    @Test
    void connectWithValidJwtAuthenticatesUser() {
        UUID userId = UUID.randomUUID();
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        accessor.setNativeHeader("Authorization", "Bearer " + makeToken(userId, 60_000));
        accessor.setLeaveMutable(true);
        Message<byte[]> msg = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());

        interceptor.preSend(msg, null);
        assertNotNull(accessor.getUser());
        assertEquals(userId.toString(), accessor.getUser().getName());
    }

    @Test
    void connectWithExpiredOrMissingJwtIsRejected() {
        StompHeaderAccessor missing = StompHeaderAccessor.create(StompCommand.CONNECT);
        Message<byte[]> missingMsg = MessageBuilder.createMessage(new byte[0], missing.getMessageHeaders());
        assertThrows(MessagingException.class, () -> interceptor.preSend(missingMsg, null));

        StompHeaderAccessor expired = StompHeaderAccessor.create(StompCommand.CONNECT);
        expired.setNativeHeader("Authorization", "Bearer " + makeToken(UUID.randomUUID(), -10_000));
        Message<byte[]> expiredMsg = MessageBuilder.createMessage(new byte[0], expired.getMessageHeaders());
        assertThrows(MessagingException.class, () -> interceptor.preSend(expiredMsg, null));
    }

    @Test
    void subscribeAllowsUserQueueAndRejectsUnauthorizedDestinations() {
        UUID userId = UUID.randomUUID();
        StompHeaderAccessor ok = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        ok.setUser(() -> userId.toString());
        ok.setDestination("/user/queue/notifications");
        assertDoesNotThrow(() -> interceptor.preSend(
                MessageBuilder.createMessage(new byte[0], ok.getMessageHeaders()), null));

        StompHeaderAccessor unauthorizedDest = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        unauthorizedDest.setUser(() -> userId.toString());
        unauthorizedDest.setDestination("/user/" + UUID.randomUUID() + "/queue/notifications");
        assertThrows(MessagingException.class, () -> interceptor.preSend(
                MessageBuilder.createMessage(new byte[0], unauthorizedDest.getMessageHeaders()), null));

        StompHeaderAccessor unauthed = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        unauthed.setDestination("/user/queue/notifications");
        assertThrows(MessagingException.class, () -> interceptor.preSend(
                MessageBuilder.createMessage(new byte[0], unauthed.getMessageHeaders()), null));
    }
}
