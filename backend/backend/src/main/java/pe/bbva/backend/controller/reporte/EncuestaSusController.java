package pe.bbva.backend.controller.reporte;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.bbva.backend.model.reporte.EncuestaSus;
import pe.bbva.backend.service.reporte.EncuestaSusService;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/encuesta-sus")
@Tag(name = "Encuesta de usabilidad (SUS)")
public class EncuestaSusController {

    public record EncuestaRequest(
            @NotNull @Size(min = EncuestaSus.PREGUNTAS, max = EncuestaSus.PREGUNTAS,
                    message = "debe tener las 10 respuestas")
            List<@NotNull @Min(1) @Max(5) Integer> respuestas,
            @Size(max = 500) String comentario) {
    }

    private final EncuestaSusService service;

    public EncuestaSusController(EncuestaSusService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Registra una respuesta anónima (solo se guarda el rol) y devuelve su puntaje")
    public Map<String, Object> responder(@Valid @RequestBody EncuestaRequest req) {
        return Map.of("puntaje", service.registrar(req.respuestas(), req.comentario()));
    }

    @GetMapping("/resumen")
    @Operation(summary = "Puntaje promedio general y por rol (Administrador y Supervisor)")
    public Map<String, Object> resumen() {
        return service.resumen();
    }
}
