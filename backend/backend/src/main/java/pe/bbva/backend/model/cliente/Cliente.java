package pe.bbva.backend.model.cliente;

import com.fasterxml.jackson.annotation.*;
import jakarta.persistence.*;
import pe.bbva.backend.model.base.Auditable;
import pe.bbva.backend.security.cifrado.IndiceConverter;
import pe.bbva.backend.security.cifrado.NumeroCifradoConverter;
import pe.bbva.backend.security.cifrado.TextoCifradoConverter;

/**
 * Cliente del banco, dueño de las tarjetas.
 * DNI, teléfono, correo, dirección y coordenadas se guardan cifrados (ver security/cifrado).
 */
@Entity
@Table(name = "clientes")
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
public class Cliente extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String nombres;

    @Column(nullable = false, length = 100)
    private String apellidos;

    @Convert(converter = TextoCifradoConverter.class)
    @Column(nullable = false, length = 1000)
    private String dni;

    /** Huella del DNI: sirve para buscarlo y para que no se repita. */
    @JsonIgnore
    @Convert(converter = IndiceConverter.class)
    @Column(unique = true, length = 70)
    private String dniIndice;

    @Convert(converter = TextoCifradoConverter.class)
    @Column(length = 1000)
    private String telefono;

    @JsonIgnore
    @Convert(converter = IndiceConverter.class)
    @Column(length = 70)
    private String telefonoIndice;

    @Convert(converter = TextoCifradoConverter.class)
    @Column(length = 1000)
    private String correo;

    @Column(length = 80)
    private String ciudad;

    @Convert(converter = TextoCifradoConverter.class)
    @Column(length = 1000)
    private String direccion;

    /** Punto elegido en el mapa para la dirección (opcional). */
    @Convert(converter = NumeroCifradoConverter.class)
    @Column(name = "latitud_cifrada", length = 100)
    private Double latitud;

    @Convert(converter = NumeroCifradoConverter.class)
    @Column(name = "longitud_cifrada", length = 100)
    private Double longitud;

    public Cliente() {
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getNombres() {
        return nombres;
    }

    public void setNombres(String nombres) {
        this.nombres = nombres;
    }

    public String getApellidos() {
        return apellidos;
    }

    public void setApellidos(String apellidos) {
        this.apellidos = apellidos;
    }

    public String getDni() {
        return dni;
    }

    public void setDni(String dni) {
        this.dni = dni;
        this.dniIndice = dni;
    }

    public String getTelefono() {
        return telefono;
    }

    public void setTelefono(String telefono) {
        this.telefono = telefono;
        this.telefonoIndice = telefono;
    }

    public String getCorreo() {
        return correo;
    }

    public void setCorreo(String correo) {
        this.correo = correo;
    }

    public String getCiudad() {
        return ciudad;
    }

    public void setCiudad(String ciudad) {
        this.ciudad = ciudad;
    }

    public String getDireccion() {
        return direccion;
    }

    public void setDireccion(String direccion) {
        this.direccion = direccion;
    }

    public Double getLatitud() {
        return latitud;
    }

    public void setLatitud(Double latitud) {
        this.latitud = latitud;
    }

    public Double getLongitud() {
        return longitud;
    }

    public void setLongitud(Double longitud) {
        this.longitud = longitud;
    }

    public String getNombreCompleto() {
        return nombres + " " + apellidos;
    }
}
