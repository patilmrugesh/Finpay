package com.finpay.gateway.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

@Component
@Slf4j
public class WebSocketRelayHandler extends AbstractWebSocketHandler {

    private final StandardWebSocketClient webSocketClient = new StandardWebSocketClient();
    private final Map<String, WebSocketSession> upstreamSessions = new ConcurrentHashMap<>();
    private final String upstreamWsUrl;
    private final String internalToken;

    public WebSocketRelayHandler(
            @Value("${services.notification.url:http://localhost:8085}") String notificationUrl,
            @Value("${services.gateway.internal-token}") String internalToken) {
        String wsBase = notificationUrl
                .replaceFirst("^https://", "wss://")
                .replaceFirst("^http://", "ws://")
                .replaceAll("/+$", "");
        this.upstreamWsUrl = wsBase + "/ws";
        this.internalToken = internalToken;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession clientSession) throws Exception {
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.add("X-Internal-Gateway-Token", internalToken);
        List<String> origins = clientSession.getHandshakeHeaders().get("Origin");
        if (origins != null && !origins.isEmpty()) {
            headers.add("Origin", origins.get(0));
        }
        String acceptedProtocol = clientSession.getAcceptedProtocol();
        if (acceptedProtocol != null && !acceptedProtocol.isBlank()) {
            headers.setSecWebSocketProtocol(List.of(acceptedProtocol));
        }

        WebSocketSession upstream = webSocketClient.execute(
                new AbstractWebSocketHandler() {
                    @Override
                    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                        if (clientSession.isOpen()) {
                            synchronized (clientSession) {
                                clientSession.sendMessage(message);
                            }
                        }
                    }

                    @Override
                    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) throws Exception {
                        if (clientSession.isOpen()) {
                            synchronized (clientSession) {
                                clientSession.sendMessage(message);
                            }
                        }
                    }

                    @Override
                    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) throws Exception {
                        upstreamSessions.remove(clientSession.getId());
                        if (clientSession.isOpen()) {
                            clientSession.close(status);
                        }
                    }

                    @Override
                    public void handleTransportError(WebSocketSession session, Throwable exception) throws Exception {
                        log.warn("Upstream WebSocket error for session {}: {}", clientSession.getId(), exception.getMessage());
                        if (clientSession.isOpen()) {
                            clientSession.close(CloseStatus.SERVER_ERROR);
                        }
                    }
                },
                headers,
                URI.create(upstreamWsUrl)
        ).get(5, TimeUnit.SECONDS);

        upstreamSessions.put(clientSession.getId(), upstream);
    }

    @Override
    protected void handleTextMessage(WebSocketSession clientSession, TextMessage message) throws Exception {
        WebSocketSession upstream = upstreamSessions.get(clientSession.getId());
        if (upstream != null && upstream.isOpen()) {
            synchronized (upstream) {
                upstream.sendMessage(message);
            }
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession clientSession, BinaryMessage message) throws Exception {
        WebSocketSession upstream = upstreamSessions.get(clientSession.getId());
        if (upstream != null && upstream.isOpen()) {
            synchronized (upstream) {
                upstream.sendMessage(message);
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession clientSession, CloseStatus status) throws Exception {
        WebSocketSession upstream = upstreamSessions.remove(clientSession.getId());
        if (upstream != null && upstream.isOpen()) {
            try {
                upstream.close(status);
            } catch (IOException ignored) {
            }
        }
    }

    @Override
    public void handleTransportError(WebSocketSession clientSession, Throwable exception) throws Exception {
        log.debug("Client WebSocket transport error for {}: {}", clientSession.getId(), exception.getMessage());
        afterConnectionClosed(clientSession, CloseStatus.SERVER_ERROR);
    }
}
