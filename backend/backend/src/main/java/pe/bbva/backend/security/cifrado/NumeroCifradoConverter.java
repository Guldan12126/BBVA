package pe.bbva.backend.security.cifrado;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/** Igual que {@link TextoCifradoConverter}, para números (coordenadas del domicilio). */
@Component
@Converter
public class NumeroCifradoConverter implements AttributeConverter<Double, String> {

    private final CifradoService cifrado;

    public NumeroCifradoConverter(CifradoService cifrado) {
        this.cifrado = cifrado;
    }

    @Override
    public String convertToDatabaseColumn(Double valor) {
        return valor == null ? null : cifrado.cifrar(valor.toString());
    }

    @Override
    public Double convertToEntityAttribute(String columna) {
        return columna == null ? null : Double.valueOf(cifrado.descifrar(columna));
    }
}
