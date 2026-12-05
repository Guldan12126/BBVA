package pe.bbva.backend.seguridad;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import pe.bbva.backend.config.properties.JwtProperties;
import pe.bbva.backend.model.notificacion.Notificacion;
import pe.bbva.backend.security.jwt.JwtService;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Controles de seguridad: token del enlace oculto y clave JWT obligatoria. */
@SpringBootTest
class SeguridadTest {

    @Autowired
    private JsonMapper jsonMapper;

    @Test
    void elTokenDelEnlaceNoSeEnviaEnElJson() {
        Notificacion n = new Notificacion();
        n.setToken("token-secreto-123");
        String json = jsonMapper.writeValueAsString(n);
        assertThat(json).doesNotContain("token-secreto-123").doesNotContain("\"token\"");
    }

    @Test
    void sinJwtSecretLaAplicacionNoArranca() {
        assertThatThrownBy(() -> new JwtService(new JwtProperties("", 60, 7)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }

    @Test
    void laClaveJwtPublicadaEnElRepositorioSeRechaza() {
        assertThatThrownBy(() -> new JwtService(new JwtProperties(
                "ZnJhdWRlLWJidmEtcGl1cmEtY2xhdmUtc2VjcmV0YS0yMDI2LXNlZ3VyaWRhZC1qd3Q=", 60, 7)))
                .isInstanceOf(IllegalStateException.class);
    }
}
