package pe.bbva.backend.model.reporte;

import jakarta.persistence.*;
import pe.bbva.backend.model.enums.Rol;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

/** Respuesta anónima a la encuesta de usabilidad SUS: solo guarda el rol, no quién respondió. */
@Entity
@Table(name = "encuestas_sus")
public class EncuestaSus {

    public static final int PREGUNTAS = 10;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Rol rol;

    /** Las 10 respuestas (1 a 5) separadas por comas, en el orden de las preguntas. */
    @Column(nullable = false, length = 30)
    private String respuestas;

    @Column(nullable = false)
    private Double puntaje;

    @Column(length = 500)
    private String comentario;

    @Column(nullable = false)
    private LocalDateTime fecha;

    protected EncuestaSus() {
    }

    public EncuestaSus(Rol rol, List<Integer> respuestas, String comentario, LocalDateTime fecha) {
        this.rol = rol;
        this.respuestas = respuestas.stream().map(String::valueOf).collect(Collectors.joining(","));
        this.puntaje = calcularPuntaje(respuestas);
        this.comentario = comentario;
        this.fecha = fecha;
    }

    /**
     * Fórmula oficial: en las preguntas impares (positivas) suma respuesta - 1, en las pares (negativas)
     * suma 5 - respuesta, y multiplica el total por 2,5 para obtener un puntaje de 0 a 100.
     */
    public static double calcularPuntaje(List<Integer> respuestas) {
        int suma = 0;
        for (int i = 0; i < PREGUNTAS; i++) {
            suma += i % 2 == 0 ? respuestas.get(i) - 1 : 5 - respuestas.get(i);
        }
        return suma * 2.5;
    }

    public Long getId() {
        return id;
    }

    public Rol getRol() {
        return rol;
    }

    public String getRespuestas() {
        return respuestas;
    }

    public Double getPuntaje() {
        return puntaje;
    }

    public String getComentario() {
        return comentario;
    }

    public LocalDateTime getFecha() {
        return fecha;
    }
}
