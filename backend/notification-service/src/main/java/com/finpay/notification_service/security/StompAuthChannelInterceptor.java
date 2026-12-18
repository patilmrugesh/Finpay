package com.finpay.notification_service.security;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;

import java.security.Principal;
import java.util.List;

@Component
@RequiredArgsConstructor
@Slf4j
public class StompAuthChannelInterceptor implements ChannelInterceptor {

    private static final String ALLOWED_USER_QUEUE = "/user/queue/notifications";
    private final JwtUtil jwtUtil;

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null) {
            return message;
        }

        StompCommand command = accessor.getCommand();
        if (StompCommand.CONNECT.equals(command)) {
            String authHeader = accessor.getFirstNativeHeader("Authorization");
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                throw new MessagingException("Unauthorized: missing Authorization header");
            }
            String token = authHeader.substring(7).trim();
            String userId = jwtUtil.validateAndExtractUserId(token)
                    .orElseThrow(() -> new MessagingException("Unauthorized: invalid or expired JWT"));

            Principal principal = () -> userId;
            accessor.setUser(principal);
            log.debug("Authenticated STOMP WebSocket connection for user {}", userId);
        } else if (StompCommand.SUBSCRIBE.equals(command)) {
            Principal user = accessor.getUser();
            if (user == null || user.getName() == null || user.getName().isBlank()) {
                throw new MessagingException("Unauthorized: unauthenticated STOMP subscription");
            }
            String destination = accessor.getDestination();
            if (!ALLOWED_USER_QUEUE.equals(destination)) {
                log.warn("Rejected unauthorized STOMP subscription from user {} to {}", user.getName(), destination);
                throw new MessagingException("Forbidden: subscription not allowed for destination " + destination);
            }
        } else if (StompCommand.SEND.equals(command)) {
            // Clients only subscribe to notifications; they cannot broadcast arbitrary messages
            throw new MessagingException("Forbidden: client STOMP SEND is not permitted");
        }

        return message;
    }
}
