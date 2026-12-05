package pe.bbva.backend.repository.ml;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import pe.bbva.backend.model.ml.FeedbackModelo;

import java.util.List;
import java.util.Optional;

public interface FeedbackModeloRepository extends JpaRepository<FeedbackModelo, Long> {

    /** Decisiones pendientes de entrenar, sin las transacciones generadas por el Simulador. */
    @Query("select f from FeedbackModelo f where f.usadoEnEntrenamiento = false"
            + " and (f.transaccion.simulada is null or f.transaccion.simulada = false)")
    List<FeedbackModelo> pendientesReales();

    @Query("select count(f) from FeedbackModelo f where f.usadoEnEntrenamiento = false"
            + " and (f.transaccion.simulada is null or f.transaccion.simulada = false)")
    long contarPendientesReales();

    @Query("select count(f) from FeedbackModelo f where f.usadoEnEntrenamiento = false"
            + " and f.transaccion.simulada = true")
    long contarPendientesSimulados();

    Optional<FeedbackModelo> findFirstByTransaccionId(Long transaccionId);

}
