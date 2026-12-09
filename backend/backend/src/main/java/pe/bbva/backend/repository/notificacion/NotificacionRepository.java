package pe.bbva.backend.repository.notificacion;

import java.util.Collection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import pe.bbva.backend.model.enums.EstadoAlerta;
import pe.bbva.backend.model.enums.*;
import pe.bbva.backend.model.notificacion.Notificacion;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface NotificacionRepository extends JpaRepository<Notificacion, Long>, JpaSpecificationExecutor<Notificacion> {

    Optional<Notificacion> findByToken(String token);

    List<Notificacion> findByAlertaIdOrderByFechaEnvioDesc(Long alertaId);

    List<Notificacion> findByClienteIdOrderByFechaEnvioDesc(Long clienteId);

    /**
     * Cola "Por contactar": el último aviso de cada alerta activa cuyo estado está en {@code estados}.
     * Su tamaño depende de las alertas abiertas, no del historial completo.
     */
    @Query("select n from Notificacion n where n.estado in :estados and n.alerta.estado in :activas"
            + " and n.fechaEnvio = (select max(n2.fechaEnvio) from Notificacion n2 where n2.alerta = n.alerta)")
    List<Notificacion> ultimasPorAlertaActiva(@Param("estados") Collection<EstadoNotificacion> estados,
                                              @Param("activas") Collection<EstadoAlerta> activas);

    List<Notificacion> findByEstadoAndFechaExpiracionBefore(EstadoNotificacion estado, LocalDateTime limite);


    long countByFechaEnvioAfter(LocalDateTime desde);

    long countByFechaEnvioAfterAndFechaRespuestaIsNotNull(LocalDateTime desde);

    long countByEstado(EstadoNotificacion estado);

    long countByEstadoIn(Collection<EstadoNotificacion> estados);

    List<Notificacion> findTop8ByEstadoInOrderByFechaEnvioDesc(Collection<EstadoNotificacion> estados);

}
