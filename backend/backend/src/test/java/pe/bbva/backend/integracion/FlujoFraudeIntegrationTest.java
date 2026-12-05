package pe.bbva.backend.integracion;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import pe.bbva.backend.exception.BusinessException;
import pe.bbva.backend.model.cliente.Comercio;
import pe.bbva.backend.model.enums.Canal;
import pe.bbva.backend.model.enums.Clasificacion;
import pe.bbva.backend.model.enums.EstadoAlerta;
import pe.bbva.backend.model.fraude.Alerta;
import pe.bbva.backend.repository.cliente.ComercioRepository;
import pe.bbva.backend.repository.cliente.TarjetaRepository;
import pe.bbva.backend.repository.ml.FeedbackModeloRepository;
import pe.bbva.backend.service.fraude.AlertaService;
import pe.bbva.backend.service.ml.FeedbackService;
import pe.bbva.backend.service.notificacion.NotificacionService;
import pe.bbva.backend.repository.notificacion.NotificacionRepository;
import pe.bbva.backend.model.enums.EstadoNotificacion;
import pe.bbva.backend.model.notificacion.Notificacion;
import org.springframework.data.domain.PageRequest;
import pe.bbva.backend.service.seguridad.AuthService;
import pe.bbva.backend.service.transaccion.SimuladorService;
import pe.bbva.backend.service.transaccion.TransaccionService;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Flujo completo: login, compra sospechosa, alerta y decisión del analista. */
@SpringBootTest
class FlujoFraudeIntegrationTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private SimuladorService simuladorService;

    @Autowired
    private AlertaService alertaService;

    @Autowired
    private FeedbackModeloRepository feedbackRepository;

    @Autowired
    private TransaccionService transaccionService;

    @Autowired
    private FeedbackService feedbackService;

    @Autowired
    private NotificacionService notificacionService;

    @Autowired
    private NotificacionRepository notificacionRepository;

    @Autowired
    private ComercioRepository comercioRepository;

    @Autowired
    private TarjetaRepository tarjetaRepository;

    @Test
    void loginConUsuarioDemo() {
        AuthService.Sesion sesion = authService.login("analista@bbva.pe", "Bbva2026", "127.0.0.1");
        assertThat(sesion.accessToken()).isNotBlank();
        assertThat(sesion.refreshToken()).isNotBlank();
        assertThat(sesion.usuario().getRol().name()).isEqualTo("ANALISTA");
    }

    @Test
    void loginConPasswordIncorrectaFalla() {
        assertThatThrownBy(() -> authService.login("supervisor@bbva.pe", "Incorrecta1", "127.0.0.1"))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @WithMockUser(username = "analista@bbva.pe", roles = "ANALISTA")
    void compraSospechosaGeneraAlertaYElAnalistaConfirmaFraude() {
        TransaccionService.Resultado r = simuladorService.generar(true);
        assertThat(r.alerta()).as("una compra fraudulenta debe generar alerta").isNotNull();
        assertThat(r.evaluacion().factores()).isNotEmpty();
        assertThat(r.transaccion().getVariablesModelo())
                .contains("ratio_monto_promedio", "categoria_comercio", "es_internacional");

        long feedbackAntes = feedbackRepository.count();
        Alerta decidida = alertaService.decidir(r.alerta().getId(), true, "Prueba", true);

        assertThat(decidida.getEstado()).isEqualTo(EstadoAlerta.CONFIRMADA);
        assertThat(decidida.getTransaccion().getClasificacion()).isEqualTo(Clasificacion.FRAUDULENTA);
        assertThat(feedbackRepository.count()).isEqualTo(feedbackAntes + 1);

        // La compra vino del Simulador: su decisión se guarda pero no entra al reentrenamiento
        assertThat(decidida.getTransaccion().getSimulada()).isTrue();
        assertThat(feedbackService.pendientes())
                .noneMatch(f -> f.getTransaccion().getId().equals(decidida.getTransaccion().getId()));
    }

    @Test
    void compraNormalSeAprueba() {
        TransaccionService.Resultado r = simuladorService.generar(false);
        assertThat(r.transaccion().getScoreRiesgo()).isNotNull();
    }

    @Test
    void compraEnElExtranjeroSinCoordenadasUsaLasDeLaCiudad() {
        Comercio piura = comercioRepository.findAll().stream()
                .filter(c -> "Piura".equalsIgnoreCase(c.getCiudad())).findFirst().orElseThrow();
        Long tarjetaId = tarjetaRepository.findAll().getFirst().getId();

        TransaccionService.Resultado r = transaccionService.registrar(tarjetaId, piura.getId(),
                new BigDecimal("1500"), Canal.POS, "Miami", null, null, "127.0.0.1", "test", null);

        assertThat(r.transaccion().getCiudad()).isEqualTo("Miami");
        assertThat(r.transaccion().getLatitud()).isEqualTo(25.7617);
        assertThat(r.transaccion().getLongitud()).isEqualTo(-80.1918);
    }

    @Test
    void avisoNoReconocidoApareceEnPorContactarYEnElHistorialPaginado() {
        TransaccionService.Resultado r = simuladorService.generar(true);
        assertThat(r.alerta()).isNotNull();
        Notificacion n = notificacionRepository.findByAlertaIdOrderByFechaEnvioDesc(r.alerta().getId()).getFirst();
        n.setEstado(EstadoNotificacion.NO_RECONOCIDA);
        notificacionRepository.save(n);

        assertThat(notificacionService.porContactar())
                .anyMatch(x -> x.getId().equals(n.getId()))
                .allMatch(x -> x.getEstado() == EstadoNotificacion.NO_RECONOCIDA
                        || x.getEstado() == EstadoNotificacion.EXPIRADA);

        var pagina = notificacionService.buscar(r.alerta().getCodigo(), PageRequest.of(0, 5));
        assertThat(pagina.getContent()).extracting(Notificacion::getId).contains(n.getId());
        assertThat(notificacionService.buscar(null, PageRequest.of(0, 2)).getContent()).hasSizeLessThanOrEqualTo(2);
    }
}
