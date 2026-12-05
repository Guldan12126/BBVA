package pe.bbva.backend.controller.notificacion;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pe.bbva.backend.model.notificacion.Notificacion;
import pe.bbva.backend.service.notificacion.NotificacionService;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/notificaciones")
@Tag(name = "Notificaciones al cliente")
public class NotificacionController {

    private final NotificacionService notificacionService;

    public NotificacionController(NotificacionService notificacionService) {
        this.notificacionService = notificacionService;
    }

    @GetMapping
    @Operation(summary = "Historial de avisos al cliente, paginado (q: cliente, DNI, teléfono o código de alerta)")
    public Page<Notificacion> listar(@RequestParam(required = false) String q,
                                     @PageableDefault(size = 20) Pageable pageable) {
        return notificacionService.buscar(q, pageable);
    }

    @GetMapping("/por-contactar")
    @Operation(summary = "Cola del Operador: último aviso no reconocido o vencido de cada alerta activa")
    public List<Notificacion> porContactar() {
        return notificacionService.porContactar();
    }

    @GetMapping("/{id}")
    public Map<String, Object> obtener(@PathVariable Long id) {
        Notificacion n = notificacionService.obtener(id);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("notificacion", n);
        m.put("enlace", notificacionService.enlace(n));
        return m;
    }

    @PostMapping("/alerta/{alertaId}/reenviar")
    @Operation(summary = "Envía un nuevo enlace '¿Reconoces esta compra?' al cliente (Operador / Analista)")
    public Map<String, Object> reenviar(@PathVariable Long alertaId) {
        Notificacion n = notificacionService.reenviar(alertaId);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("notificacion", n);
        m.put("enlace", notificacionService.enlace(n));
        return m;
    }
}
