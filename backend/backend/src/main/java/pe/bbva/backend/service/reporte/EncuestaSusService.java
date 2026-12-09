package pe.bbva.backend.service.reporte;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.bbva.backend.model.enums.Rol;
import pe.bbva.backend.model.reporte.EncuestaSus;
import pe.bbva.backend.repository.reporte.EncuestaSusRepository;
import pe.bbva.backend.security.SecurityUtils;
import pe.bbva.backend.util.FechaUtils;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Encuesta de usabilidad SUS (System Usability Scale). */
@Service
public class EncuestaSusService {

    public static final int META = 70;

    private final EncuestaSusRepository repository;
    private final SecurityUtils securityUtils;

    public EncuestaSusService(EncuestaSusRepository repository, SecurityUtils securityUtils) {
        this.repository = repository;
        this.securityUtils = securityUtils;
    }

    @Transactional
    public double registrar(List<Integer> respuestas, String comentario) {
        String texto = comentario == null || comentario.isBlank() ? null : comentario.trim();
        return repository.save(new EncuestaSus(securityUtils.usuarioActual().getRol(), respuestas, texto,
                FechaUtils.ahora())).getPuntaje();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> resumen() {
        List<EncuestaSus> todas = repository.findAllByOrderByFechaDesc();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("meta", META);
        r.put("total", todas.size());
        r.put("promedio", promedio(todas));
        r.put("porRol", java.util.Arrays.stream(Rol.values()).map(rol -> {
            List<EncuestaSus> suyas = todas.stream().filter(e -> e.getRol() == rol).toList();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("rol", rol);
            m.put("total", suyas.size());
            m.put("promedio", promedio(suyas));
            return m;
        }).toList());
        r.put("comentarios", todas.stream().filter(e -> e.getComentario() != null).limit(20)
                .map(EncuestaSus::getComentario).toList());
        return r;
    }

    private static Double promedio(List<EncuestaSus> lista) {
        return lista.isEmpty() ? null
                : Math.round(lista.stream().mapToDouble(EncuestaSus::getPuntaje).average().orElse(0) * 10) / 10.0;
    }
}
