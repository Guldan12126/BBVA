package pe.bbva.backend.service.reporte;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.bbva.backend.model.reporte.PeriodoServicio;
import pe.bbva.backend.repository.reporte.PeriodoServicioRepository;
import pe.bbva.backend.util.FechaUtils;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/** Disponibilidad del sistema: tiempo en servicio ÷ tiempo total del periodo. */
@Service
public class DisponibilidadService {

    /** porcentaje es null mientras no haya mediciones. */
    public record Disponibilidad(Double porcentaje, LocalDateTime desde) {
    }

    private final PeriodoServicioRepository repository;
    private Long periodoActual;

    public DisponibilidadService(PeriodoServicioRepository repository) {
        this.repository = repository;
    }

    /** Lo llama DisponibilidadScheduler cada minuto. */
    @Transactional
    public synchronized void registrarSenal() {
        LocalDateTime ahora = FechaUtils.ahora();
        PeriodoServicio p = periodoActual == null ? null : repository.findById(periodoActual).orElse(null);
        if (p == null) {
            p = new PeriodoServicio(ahora, ahora);
        }
        p.setUltimaSenal(ahora);
        periodoActual = repository.save(p).getId();
    }

    @Transactional(readOnly = true)
    public Disponibilidad ultimosDias(int dias) {
        LocalDateTime ahora = FechaUtils.ahora();
        LocalDateTime inicioVentana = ahora.minusDays(dias);
        List<PeriodoServicio> periodos = repository.findByUltimaSenalAfterOrderByInicioAsc(inicioVentana);
        return calcular(periodos, inicioVentana, ahora, repository.existsByInicioBefore(inicioVentana));
    }

    /** Si la medición empezó dentro de la ventana, el tiempo total se cuenta desde la primera señal. */
    static Disponibilidad calcular(List<PeriodoServicio> periodos, LocalDateTime inicioVentana, LocalDateTime ahora,
                                   boolean mediaAntes) {
        if (periodos.isEmpty()) {
            return new Disponibilidad(mediaAntes ? 0.0 : null, mediaAntes ? inicioVentana : null);
        }
        LocalDateTime desde = mediaAntes ? inicioVentana : periodos.getFirst().getInicio();
        LocalDateTime cubiertoHasta = desde;
        Duration enServicio = Duration.ZERO;
        for (PeriodoServicio p : periodos) {
            // cubiertoHasta evita contar dos veces el mismo tiempo si hubo dos instancias encendidas
            LocalDateTime a = p.getInicio().isAfter(cubiertoHasta) ? p.getInicio() : cubiertoHasta;
            if (p.getUltimaSenal().isAfter(a)) {
                enServicio = enServicio.plus(Duration.between(a, p.getUltimaSenal()));
                cubiertoHasta = p.getUltimaSenal();
            }
        }
        // Entre una señal y la siguiente pasa un minuto: ese tramo final cuenta como encendido
        if (Duration.between(cubiertoHasta, ahora).toSeconds() <= 90) {
            enServicio = enServicio.plus(Duration.between(cubiertoHasta, ahora));
        }
        long total = Duration.between(desde, ahora).toNanos();
        double porcentaje = total <= 0 ? 100 : (double) enServicio.toNanos() / total * 100;
        // Se redondea hacia abajo para no mostrar 100 % ni la meta cumplida cuando no lo está
        return new Disponibilidad(Math.floor(porcentaje * 100) / 100, desde);
    }
}
