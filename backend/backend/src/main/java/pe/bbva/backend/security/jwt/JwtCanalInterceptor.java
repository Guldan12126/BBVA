package pe.bbva.backend.security.jwt;

import io.jsonwebtoken.JwtException;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Component;
import pe.bbva.backend.util.Constantes;

import java.util.Set;

/**
 * Seguridad del canal en tiempo real. El navegador no puede enviar headers HTTP al abrir un WebSocket,
 * así que el token viaja en el header "Authorization" del mensaje CONNECT de STOMP.
 * Los clientes solo pueden escuchar: no publican mensajes, para que nadie difunda alertas falsas.
 */
@Component
public class JwtCanalInterceptor implements ChannelInterceptor {

    private static final String PREFIJO = "Bearer ";
    private static final Set<String> CANALES = Set.of(Constantes.TOPIC_ALERTAS, Constantes.TOPIC_TRANSACCIONES);

    private final JwtService jwtService;
    private final UserDetailsService userDetailsService;

    public JwtCanalInterceptor(JwtService jwtService, UserDetailsService userDetailsService) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor stomp = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        StompCommand comando = stomp == null ? null : stomp.getCommand();
        if (comando == null) {
            return message; // latidos (heartbeat)
        }
        switch (comando) {
            case CONNECT, STOMP -> stomp.setUser(autenticar(stomp.getFirstNativeHeader("Authorization")));
            case SUBSCRIBE -> {
                if (stomp.getUser() == null || !CANALES.contains(String.valueOf(stomp.getDestination()))) {
                    throw new AccessDeniedException("Suscripción no permitida");
                }
            }
            case UNSUBSCRIBE, DISCONNECT -> { }
            default -> throw new AccessDeniedException("Operación no permitida");
        }
        return message;
    }

    private UsernamePasswordAuthenticationToken autenticar(String header) {
        if (header != null && header.startsWith(PREFIJO)) {
            try {
                UserDetails user = userDetailsService.loadUserByUsername(
                        jwtService.extraerCorreo(header.substring(PREFIJO.length())));
                if (user.isEnabled() && user.isAccountNonLocked()) {
                    return new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
                }
            } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
                // Token inválido o vencido: se rechaza abajo
            }
        }
        throw new AccessDeniedException("Debes iniciar sesión");
    }
}
