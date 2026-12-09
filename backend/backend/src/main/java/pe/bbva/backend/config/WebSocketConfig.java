package pe.bbva.backend.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import pe.bbva.backend.config.properties.AppProperties;
import pe.bbva.backend.security.jwt.JwtCanalInterceptor;

/**
 * Alertas en tiempo real para el dashboard.
 * React se conecta a ws://localhost:8080/ws y se suscribe a /topic/alertas y /topic/transacciones.
 * La conexión exige el token JWT (ver JwtCanalInterceptor).
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final AppProperties props;
    private final JwtCanalInterceptor jwtCanalInterceptor;

    public WebSocketConfig(AppProperties props, JwtCanalInterceptor jwtCanalInterceptor) {
        this.props = props;
        this.jwtCanalInterceptor = jwtCanalInterceptor;
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(jwtCanalInterceptor);
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] origenes = props.corsOrigins().toArray(String[]::new);
        registry.addEndpoint("/ws").setAllowedOriginPatterns(origenes);
        registry.addEndpoint("/ws-sockjs").setAllowedOriginPatterns(origenes).withSockJS();
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic");
        registry.setApplicationDestinationPrefixes("/app");
    }
}
