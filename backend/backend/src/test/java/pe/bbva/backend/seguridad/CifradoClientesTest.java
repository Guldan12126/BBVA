package pe.bbva.backend.seguridad;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import pe.bbva.backend.config.properties.CifradoProperties;
import pe.bbva.backend.exception.BusinessException;
import pe.bbva.backend.model.cliente.Cliente;
import pe.bbva.backend.security.cifrado.CifradoInicial;
import pe.bbva.backend.security.cifrado.CifradoService;
import pe.bbva.backend.service.cliente.ClienteService;
import pe.bbva.backend.service.fraude.AlertaService;
import pe.bbva.backend.service.notificacion.NotificacionService;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Los datos personales de los clientes se guardan cifrados y el sistema los sigue usando con normalidad. */
@SpringBootTest
@DirtiesContext
class CifradoClientesTest {

    private static final String OTRA_CLAVE = "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=";

    @Autowired
    private ClienteService clienteService;
    @Autowired
    private AlertaService alertaService;
    @Autowired
    private NotificacionService notificacionService;
    @Autowired
    private CifradoInicial cifradoInicial;
    @Autowired
    private CifradoService cifrado;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private JsonMapper jsonMapper;

    @Test
    void laBaseNoContieneLosDatosPersonalesYElSistemaLosLee() {
        Cliente c = clienteService.crear(cliente("70000001", "987654321"));

        String fila = jdbc.queryForMap("select * from clientes where id = ?", c.getId()).toString();
        assertThat(fila).doesNotContain("70000001", "987654321", "prueba@example.com", "Calle Secreta", "-5.19", "-80.63");

        Cliente leido = clienteService.obtener(c.getId());
        assertThat(leido.getDni()).isEqualTo("70000001");
        assertThat(leido.getTelefono()).isEqualTo("987654321");
        assertThat(leido.getCorreo()).isEqualTo("prueba@example.com");
        assertThat(leido.getDireccion()).isEqualTo("Calle Secreta 123");
        assertThat(leido.getLatitud()).isEqualTo(-5.19);
        assertThat(jsonMapper.writeValueAsString(leido)).contains("70000001").doesNotContain("ndice");
    }

    @Test
    void seBuscaPorDniCompletoYNoSePuedeRepetir() {
        Cliente c = clienteService.crear(cliente("70000002", "987000002"));
        // Al editar otro dato, la huella del DNI debe conservarse
        Cliente cambios = cliente("70000002", "987000002");
        cambios.setNombres("Nombre Nuevo");
        clienteService.actualizar(c.getId(), cambios);

        assertThat(clienteService.listar("70000002", PageRequest.of(0, 5)).getContent())
                .extracting(Cliente::getNombres).containsExactly("Nombre Nuevo");
        assertThat(clienteService.listar("7000000", PageRequest.of(0, 5)).getContent()).isEmpty();
        assertThatThrownBy(() -> clienteService.crear(cliente("70000002", null))).isInstanceOf(BusinessException.class);
    }

    @Test
    void lasAlertasYLosAvisosSeEncuentranPorDniYTelefono() {
        var aviso = notificacionService.buscar(null, PageRequest.of(0, 1)).getContent().getFirst();
        Cliente c = aviso.getCliente();
        assertThat(notificacionService.buscar(c.getDni(), PageRequest.of(0, 50)).getContent())
                .isNotEmpty().allMatch(n -> n.getCliente().getId().equals(c.getId()));
        assertThat(notificacionService.buscar(c.getTelefono(), PageRequest.of(0, 50)).getContent())
                .isNotEmpty().allMatch(n -> n.getCliente().getId().equals(c.getId()));
        assertThat(alertaService.buscar(null, null, null, false, c.getDni(), PageRequest.of(0, 50)).getContent())
                .isNotEmpty().allMatch(a -> a.getTransaccion().getTarjeta().getCliente().getId().equals(c.getId()));
    }

    @Test
    void losClientesAntiguosSinCifrarSeCifranAlArrancar() {
        jdbc.execute("alter table clientes add column latitud double precision");
        jdbc.update("insert into clientes (nombres, apellidos, dni, telefono, ciudad, latitud) values (?,?,?,?,?,?)",
                "Antiguo", "Sin Cifrar", "70000003", "987000003", "Piura", -5.2);

        cifradoInicial.ejecutar();
        cifradoInicial.ejecutar(); // repetirlo no cambia nada

        Map<String, Object> fila = jdbc.queryForMap("select * from clientes where nombres = 'Antiguo'");
        assertThat(fila).doesNotContainKey("latitud");
        assertThat(fila.toString()).doesNotContain("70000003", "987000003", "-5.2");
        Cliente c = clienteService.listar("70000003", PageRequest.of(0, 5)).getContent().getFirst();
        assertThat(c.getTelefono()).isEqualTo("987000003");
        assertThat(c.getCorreo()).isNull();
        assertThat(c.getLatitud()).isEqualTo(-5.2);
    }

    @Test
    void sinLaClaveCorrectaNoSePuedenLeer() {
        assertThatThrownBy(() -> new CifradoService(new CifradoProperties("")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("DATOS_SECRET");
        assertThatThrownBy(() -> new CifradoService(new CifradoProperties("Y29ydGE=")))
                .isInstanceOf(IllegalStateException.class);
        String guardado = cifrado.cifrar("70000004");
        assertThat(guardado).isNotEqualTo(cifrado.cifrar("70000004"));
        assertThatThrownBy(() -> new CifradoService(new CifradoProperties(OTRA_CLAVE)).descifrar(guardado))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("DATOS_SECRET");
    }

    private static Cliente cliente(String dni, String telefono) {
        Cliente c = new Cliente();
        c.setNombres("Prueba");
        c.setApellidos("Cifrado");
        c.setDni(dni);
        c.setTelefono(telefono);
        c.setCorreo("prueba@example.com");
        c.setCiudad("Piura");
        c.setDireccion("Calle Secreta 123");
        c.setLatitud(-5.19);
        c.setLongitud(-80.63);
        return c;
    }
}
