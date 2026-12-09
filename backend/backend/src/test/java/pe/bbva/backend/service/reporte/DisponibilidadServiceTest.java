package pe.bbva.backend.service.reporte;

import org.junit.jupiter.api.Test;
import pe.bbva.backend.model.reporte.PeriodoServicio;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Disponibilidad = tiempo en servicio ÷ tiempo total del periodo. */
class DisponibilidadServiceTest {

    private static final LocalDateTime AHORA = LocalDateTime.of(2026, 12, 7, 12, 0);
    private static final LocalDateTime VENTANA = AHORA.minusDays(30);

    private static PeriodoServicio periodo(LocalDateTime a, LocalDateTime b) {
        return new PeriodoServicio(a, b);
    }

    @Test
    void sinMedicionesNoInventaUnPorcentaje() {
        assertThat(DisponibilidadService.calcular(List.of(), VENTANA, AHORA, false).porcentaje()).isNull();
    }

    @Test
    void sinCortesMarcaCien() {
        var r = DisponibilidadService.calcular(List.of(periodo(AHORA.minusNanos(98_765_432_100L), AHORA.minusNanos(12_345_678_900L))),
                VENTANA, AHORA, false);
        assertThat(r.porcentaje()).isEqualTo(100.0);
    }

    @Test
    void descuentaElTiempoApagado() {
        // Encendido 10 h, apagado 1 h, encendido 9 h hasta ahora: 19 de 20 h
        var r = DisponibilidadService.calcular(List.of(
                periodo(AHORA.minusHours(20), AHORA.minusHours(10)),
                periodo(AHORA.minusHours(9), AHORA.minusSeconds(30))), VENTANA, AHORA, false);
        assertThat(r.porcentaje()).isEqualTo(95.0);
        assertThat(r.desde()).isEqualTo(AHORA.minusHours(20));
    }

    @Test
    void noCuentaDosVecesPeriodosSuperpuestosNiLoAnteriorALaVentana() {
        var r = DisponibilidadService.calcular(List.of(
                periodo(AHORA.minusDays(40), AHORA.minusDays(15)),
                periodo(AHORA.minusDays(20), AHORA.minusDays(15))), VENTANA, AHORA, true);
        assertThat(r.porcentaje()).isEqualTo(50.0);
        assertThat(r.desde()).isEqualTo(VENTANA);
    }
}
