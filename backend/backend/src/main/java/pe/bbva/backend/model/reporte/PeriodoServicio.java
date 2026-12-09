package pe.bbva.backend.model.reporte;

import jakarta.persistence.*;

import java.time.LocalDateTime;

/** Tramo en el que el sistema estuvo encendido: se abre al arrancar y se extiende cada minuto. */
@Entity
@Table(name = "periodos_servicio")
public class PeriodoServicio {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private LocalDateTime inicio;

    @Column(nullable = false)
    private LocalDateTime ultimaSenal;

    protected PeriodoServicio() {
    }

    public PeriodoServicio(LocalDateTime inicio, LocalDateTime ultimaSenal) {
        this.inicio = inicio;
        this.ultimaSenal = ultimaSenal;
    }

    public Long getId() {
        return id;
    }

    public LocalDateTime getInicio() {
        return inicio;
    }

    public LocalDateTime getUltimaSenal() {
        return ultimaSenal;
    }

    public void setUltimaSenal(LocalDateTime ultimaSenal) {
        this.ultimaSenal = ultimaSenal;
    }
}
