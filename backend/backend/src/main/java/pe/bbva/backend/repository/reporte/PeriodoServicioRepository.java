package pe.bbva.backend.repository.reporte;

import org.springframework.data.jpa.repository.JpaRepository;
import pe.bbva.backend.model.reporte.PeriodoServicio;

import java.time.LocalDateTime;
import java.util.List;

public interface PeriodoServicioRepository extends JpaRepository<PeriodoServicio, Long> {

    List<PeriodoServicio> findByUltimaSenalAfterOrderByInicioAsc(LocalDateTime desde);

    boolean existsByInicioBefore(LocalDateTime fecha);
}
