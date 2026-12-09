package pe.bbva.backend.integracion;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import pe.bbva.backend.model.enums.EstadoNotificacion;
import pe.bbva.backend.model.notificacion.Notificacion;
import pe.bbva.backend.model.reporte.EncuestaSus;
import pe.bbva.backend.repository.notificacion.NotificacionRepository;
import pe.bbva.backend.service.fraude.AlertaService;
import pe.bbva.backend.service.notificacion.ValidacionCompraService;
import pe.bbva.backend.service.reporte.DashboardService;
import pe.bbva.backend.service.reporte.DisponibilidadService;
import pe.bbva.backend.service.transaccion.SimuladorService;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Indicadores de impacto del dashboard y encuesta de usabilidad. */
@SpringBootTest
@DirtiesContext
class IndicadoresImpactoIntegrationTest {

    @Autowired
    private DashboardService dashboardService;
    @Autowired
    private DisponibilidadService disponibilidadService;
    @Autowired
    private SimuladorService simuladorService;
    @Autowired
    private AlertaService alertaService;
    @Autowired
    private ValidacionCompraService validacionService;
    @Autowired
    private NotificacionRepository notificacionRepository;
    @Autowired
    private WebApplicationContext contexto;

    @SuppressWarnings("unchecked")
    private Map<String, Object> impacto() {
        return (Map<String, Object>) dashboardService.resumen().get("impacto");
    }

    @Test
    @WithMockUser(username = "supervisor@bbva.pe", roles = "ANALISTA")
    void elDashboardReflejaLaRespuestaDelClienteYElFraudeEvitado() {
        disponibilidadService.registrarSenal();
        var r = simuladorService.generar(true);
        Map<String, Object> antes = impacto();

        Notificacion aviso = notificacionRepository.findByAlertaIdOrderByFechaEnvioDesc(r.alerta().getId()).getFirst();
        assertThat(aviso.getEstado()).isEqualTo(EstadoNotificacion.ENVIADA);
        validacionService.responder(aviso.getToken(), false);
        alertaService.decidir(r.alerta().getId(), true, "Prueba", false);
        Map<String, Object> despues = impacto();

        assertThat((Long) despues.get("avisosRespondidos")).isEqualTo((Long) antes.get("avisosRespondidos") + 1);
        assertThat(despues.get("avisosEnviados")).isEqualTo(antes.get("avisosEnviados"));
        assertThat((BigDecimal) despues.get("montoEvitado"))
                .isEqualByComparingTo(((BigDecimal) antes.get("montoEvitado")).add(r.transaccion().getMonto()));
        assertThat((Double) despues.get("disponibilidad")).isGreaterThan(0);
    }

    @Test
    void elPuntajeSusUsaLaFormulaOficial() {
        assertThat(EncuestaSus.calcularPuntaje(List.of(5, 1, 5, 1, 5, 1, 5, 1, 5, 1))).isEqualTo(100);
        assertThat(EncuestaSus.calcularPuntaje(List.of(3, 3, 3, 3, 3, 3, 3, 3, 3, 3))).isEqualTo(50);
        assertThat(EncuestaSus.calcularPuntaje(List.of(4, 2, 4, 1, 5, 2, 4, 2, 4, 3))).isEqualTo(77.5);
    }

    @Test
    @WithMockUser(username = "operador@bbva.pe", roles = "OPERADOR")
    void laEncuestaSeRegistraYSoloLosResponsablesVenElResultado() throws Exception {
        MockMvc mvc = MockMvcBuilders.webAppContextSetup(contexto).apply(springSecurity()).build();
        mvc.perform(post("/api/encuesta-sus").contentType(APPLICATION_JSON)
                        .content("{\"respuestas\":[4,2,4,1,5,2,4,2,4,3],\"comentario\":\"Clara\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.puntaje").value(77.5));
        mvc.perform(post("/api/encuesta-sus").contentType(APPLICATION_JSON).content("{\"respuestas\":[4,2]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/encuesta-sus").contentType(APPLICATION_JSON)
                .content("{\"respuestas\":[9,2,4,1,5,2,4,2,4,3]}")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/encuesta-sus/resumen")).andExpect(status().isForbidden());
        mvc.perform(get("/api/encuesta-sus/resumen").with(
                        org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                                .user("admin@bbva.pe").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.promedio").value(77.5));
    }
}
