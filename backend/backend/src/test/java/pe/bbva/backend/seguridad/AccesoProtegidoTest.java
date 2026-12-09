package pe.bbva.backend.seguridad;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.messaging.converter.SimpleMessageConverter;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import pe.bbva.backend.service.seguridad.AuthService;
import pe.bbva.backend.util.Constantes;

import java.lang.reflect.Type;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Accesos no autorizados a la API REST (401/403) y al canal en tiempo real (WebSocket). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AccesoProtegidoTest {

    @Autowired
    private Environment env;
    @Autowired
    private AuthService authService;
    @Autowired
    private SimpMessagingTemplate mensajes;
    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping rutas;

    private final HttpClient http = HttpClient.newHttpClient();
    private WebSocketStompClient stomp;

    @BeforeEach
    void preparar() {
        stomp = new WebSocketStompClient(new StandardWebSocketClient());
        stomp.setMessageConverter(new SimpleMessageConverter());
    }

    @AfterEach
    void cerrar() {
        stomp.stop();
    }

    // ---------- API REST ----------

    @Test
    void todosLosEndpointsPrivadosResponden401SinToken() throws Exception {
        AntPathMatcher comparador = new AntPathMatcher();
        List<String> abiertos = new ArrayList<>();
        int revisados = 0;
        for (var info : rutas.getHandlerMethods().keySet()) {
            for (String patron : info.getPatternValues()) {
                boolean publico = Arrays.stream(Constantes.RUTAS_PUBLICAS).anyMatch(p -> comparador.match(p, patron));
                if (!patron.startsWith("/api/") || publico) {
                    continue;
                }
                for (RequestMethod metodo : info.getMethodsCondition().getMethods()) {
                    revisados++;
                    int estado = pedir(metodo.name(), patron.replaceAll("\\{[^/]+}", "1"), null);
                    if (estado != 401) {
                        abiertos.add(metodo + " " + patron + " -> " + estado);
                    }
                }
            }
        }
        assertThat(revisados).isGreaterThan(30);
        assertThat(abiertos).isEmpty();
    }

    @Test
    void unRolSinPermisoRecibe403() throws Exception {
        String operador = token("operador@bbva.pe");
        assertThat(pedir("GET", "/api/usuarios", operador)).isEqualTo(403);
        assertThat(pedir("GET", "/api/reportes", operador)).isEqualTo(403);
        assertThat(pedir("PATCH", "/api/alertas/1/decision", operador)).isEqualTo(403);
        assertThat(pedir("GET", "/api/usuarios", token("admin@bbva.pe"))).isEqualTo(200);
    }

    // ---------- Canal en tiempo real ----------

    @Test
    void elCanalEnVivoRechazaConexionesSinTokenValido() {
        assertThatThrownBy(() -> conectar(null)).isNotNull();
        assertThatThrownBy(() -> conectar("token-falso")).isNotNull();
    }

    @Test
    void unUsuarioConSesionRecibeLasAlertas() throws Exception {
        StompSession sesion = conectar(token("analista@bbva.pe"));
        BlockingQueue<String> recibidos = escuchar(sesion, Constantes.TOPIC_ALERTAS);
        assertThat(esperarAlerta(recibidos)).contains("ALERTA-PRUEBA");
    }

    @Test
    void noSePuedeEscucharOtroCanalNiPublicarAlertas() throws Exception {
        String token = token("analista@bbva.pe");

        StompSession curioso = conectar(token);
        escuchar(curioso, "/topic/**");
        assertThat(seCierra(curioso)).isTrue();

        BlockingQueue<String> recibidos = escuchar(conectar(token), Constantes.TOPIC_ALERTAS);
        esperarAlerta(recibidos); // la suscripción ya está activa
        StompSession intruso = conectar(token);
        intruso.send(Constantes.TOPIC_ALERTAS, "ALERTA-FALSA".getBytes(StandardCharsets.UTF_8));
        assertThat(seCierra(intruso)).isTrue();
        String m;
        while ((m = recibidos.poll(500, TimeUnit.MILLISECONDS)) != null) {
            assertThat(m).doesNotContain("ALERTA-FALSA");
        }
    }

    // ---------- Apoyo ----------

    private String puerto() {
        return env.getProperty("local.server.port");
    }

    private String token(String correo) {
        return authService.login(correo, "Bbva2026", "127.0.0.1").accessToken();
    }

    private int pedir(String metodo, String ruta, String token) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + puerto() + ruta))
                .header("Content-Type", "application/json")
                .method(metodo, "GET".equals(metodo) ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString("{}"));
        if (token != null) {
            b.header("Authorization", "Bearer " + token);
        }
        return http.send(b.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private StompSession conectar(String token) throws Exception {
        StompHeaders headers = new StompHeaders();
        if (token != null) {
            headers.add("Authorization", "Bearer " + token);
        }
        return stomp.connectAsync("ws://localhost:" + puerto() + "/ws", new WebSocketHttpHeaders(), headers,
                new StompSessionHandlerAdapter() { }).get(5, TimeUnit.SECONDS);
    }

    private BlockingQueue<String> escuchar(StompSession sesion, String canal) {
        BlockingQueue<String> cola = new LinkedBlockingQueue<>();
        sesion.subscribe(canal, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return byte[].class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                cola.add(new String((byte[]) payload, StandardCharsets.UTF_8));
            }
        });
        return cola;
    }

    /** La suscripción es asíncrona: se reenvía hasta que llegue el primer mensaje. */
    private String esperarAlerta(BlockingQueue<String> cola) throws InterruptedException {
        for (int i = 0; i < 25; i++) {
            mensajes.convertAndSend(Constantes.TOPIC_ALERTAS, (Object) Map.of("codigo", "ALERTA-PRUEBA"));
            String m = cola.poll(200, TimeUnit.MILLISECONDS);
            if (m != null) {
                return m;
            }
        }
        throw new AssertionError("No llegó la alerta");
    }

    private boolean seCierra(StompSession sesion) throws InterruptedException {
        for (int i = 0; i < 50 && sesion.isConnected(); i++) {
            Thread.sleep(100);
        }
        return !sesion.isConnected();
    }
}
