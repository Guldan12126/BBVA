package pe.bbva.backend.repository.reporte;

import org.springframework.data.jpa.repository.JpaRepository;
import pe.bbva.backend.model.reporte.EncuestaSus;

import java.util.List;

public interface EncuestaSusRepository extends JpaRepository<EncuestaSus, Long> {

    List<EncuestaSus> findAllByOrderByFechaDesc();
}
