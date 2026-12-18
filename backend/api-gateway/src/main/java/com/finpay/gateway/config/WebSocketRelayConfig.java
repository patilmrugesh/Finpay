package com.finpay.gateway.config;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import java.util.List;

@Configuration
@EnableWebSocket
@RequiredArgsConstructor
public class WebSocketRelayConfig implements WebSocketConfigurer {

    private final WebSocketRelayHandler webSocketRelayHandler;

    @Value("${cors.allowed-origins:http://localhost:5173,http://localhost:4173}")
    private String allowedOrigins;

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = allowedOrigins.split("\\s*,\\s*");
        registry.addHandler(webSocketRelayHandler, "/ws")
                .setAllowedOrigins(origins)
                .setHandshakeHandler(new DefaultHandshakeHandler() {
                    @Override
                    protected String selectProtocol(List<String> requestedProtocols, org.springframework.web.socket.WebSocketHandler webSocketHandler) {
                        if (requestedProtocols != null && !requestedProtocols.isEmpty()) {
                            return requestedProtocols.get(0);
                        }
                        return null;
                    }
                });
    }
}
