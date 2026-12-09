package pe.bbva.backend.config.properties;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Clave (app.cifrado.clave) con la que se protegen los datos personales de los clientes. */
@ConfigurationProperties(prefix = "app.cifrado")
public record CifradoProperties(String clave) {
}
