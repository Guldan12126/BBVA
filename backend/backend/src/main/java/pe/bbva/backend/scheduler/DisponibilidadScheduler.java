package pe.bbva.backend.scheduler;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import pe.bbva.backend.service.reporte.DisponibilidadService;

/** Cada minuto deja constancia de que el sistema está en servicio. */
@Component
public class DisponibilidadScheduler {

    private final DisponibilidadService disponibilidadService;

    public DisponibilidadScheduler(DisponibilidadService disponibilidadService) {
        this.disponibilidadService = disponibilidadService;
    }

    @Scheduled(fixedRate = 60_000)
    public void ejecutar() {
        disponibilidadService.registrarSenal();
    }
}
