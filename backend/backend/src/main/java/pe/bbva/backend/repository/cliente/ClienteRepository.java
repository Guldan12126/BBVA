package pe.bbva.backend.repository.cliente;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import pe.bbva.backend.model.cliente.Cliente;

public interface ClienteRepository extends JpaRepository<Cliente, Long> {

    boolean existsByDniIndice(String dni);

    /** El DNI está cifrado: se encuentra solo si se escribe completo. */
    @Query("select c from Cliente c where lower(c.nombres) like lower(concat('%', :q, '%')) "
            + "or lower(c.apellidos) like lower(concat('%', :q, '%')) or c.dniIndice = :dni")
    Page<Cliente> buscar(@Param("q") String q, @Param("dni") String dni, Pageable pageable);

}
