package pe.bbva.backend.security.cifrado;

import jakarta.annotation.PostConstruct;
import jakarta.persistence.EntityManagerFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.util.List;
import java.util.Map;

/**
 * Cifra los clientes que ya estaban guardados sin cifrar. Se ejecuta una vez al arrancar, antes de atender
 * peticiones y en una sola transacción: si algo falla, la base queda como estaba y la aplicación no arranca.
 */
@Component
public class CifradoInicial {

    private static final Logger log = LoggerFactory.getLogger(CifradoInicial.class);
    private static final List<String> TEXTOS = List.of("dni", "telefono", "correo", "direccion");
    private static final int LARGO_CIFRADO = 1000;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaccion;
    private final CifradoService cifrado;

    /** El EntityManagerFactory se pide para que Hibernate ya haya creado las columnas nuevas. */
    public CifradoInicial(EntityManagerFactory tablasListas, DataSource dataSource,
                          PlatformTransactionManager transacciones, CifradoService cifrado) {
        this.jdbc = new JdbcTemplate(dataSource);
        this.transaccion = new TransactionTemplate(transacciones);
        this.cifrado = cifrado;
    }

    @PostConstruct
    public void ejecutar() {
        transaccion.executeWithoutResult(estado -> {
            comprobarClave();
            int clientes = cifrarTextos();
            cifrarCoordenadas("clientes", "latitud", "longitud");
            cifrarCoordenadas("perfiles_cliente", "latitud_habitual", "longitud_habitual");
            if (clientes > 0) {
                log.info("Se cifraron los datos personales de {} clientes", clientes);
            }
        });
    }

    /** Evita mezclar datos cifrados con claves distintas. */
    private void comprobarClave() {
        jdbc.queryForList("select dni from clientes where dni like ? order by id limit 1", String.class,
                CifradoService.PREFIJO_CIFRADO + "%").forEach(cifrado::descifrar);
    }

    private int cifrarTextos() {
        for (String columna : TEXTOS) {
            Integer largo = largo("clientes", columna);
            if (largo != null && largo < LARGO_CIFRADO) {
                jdbc.execute("alter table clientes alter column " + columna
                        + " set data type varchar(" + LARGO_CIFRADO + ")");
            }
        }
        int total = 0;
        for (Map<String, Object> fila : jdbc.queryForList("select id, dni, telefono, correo, direccion from clientes")) {
            String dni = (String) fila.get("dni");
            if (CifradoService.estaCifrado(dni)) {
                continue;
            }
            String telefono = (String) fila.get("telefono");
            jdbc.update("update clientes set dni = ?, dni_indice = ?, telefono = ?, telefono_indice = ?, "
                            + "correo = ?, direccion = ? where id = ?",
                    cifrado.cifrar(dni), cifrado.indice(dni), cifrado.cifrar(telefono), cifrado.indice(telefono),
                    cifrado.cifrar((String) fila.get("correo")), cifrado.cifrar((String) fila.get("direccion")),
                    fila.get("id"));
            total++;
        }
        return total;
    }

    /** Las coordenadas eran columnas numéricas: se pasan cifradas a columnas de texto y se eliminan las antiguas. */
    private void cifrarCoordenadas(String tabla, String... columnas) {
        for (String columna : columnas) {
            if (!existe(tabla, columna)) {
                continue;
            }
            String nueva = columna + "_cifrada";
            for (Map<String, Object> fila : jdbc.queryForList(
                    "select id, " + columna + " as valor from " + tabla + " where " + columna + " is not null")) {
                double valor = ((Number) fila.get("valor")).doubleValue();
                jdbc.update("update " + tabla + " set " + nueva + " = ? where id = ?",
                        cifrado.cifrar(Double.toString(valor)), fila.get("id"));
            }
            jdbc.execute("alter table " + tabla + " drop column " + columna);
        }
    }

    private boolean existe(String tabla, String columna) {
        Integer n = jdbc.queryForObject("select count(*) from information_schema.columns where "
                        + "table_schema = current_schema and lower(table_name) = ? and lower(column_name) = ?",
                Integer.class, tabla, columna);
        return n != null && n > 0;
    }

    private Integer largo(String tabla, String columna) {
        return jdbc.queryForObject("select character_maximum_length from information_schema.columns where "
                        + "table_schema = current_schema and lower(table_name) = ? and lower(column_name) = ?",
                Integer.class, tabla, columna);
    }
}
