package pe.bbva.backend.security.cifrado;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/**
 * Guarda la huella de un dato cifrado para poder buscarlo. También se aplica a los parámetros de las
 * consultas: existsByDniIndice("12345678") compara directamente con la huella guardada.
 */
@Component
@Converter
public class IndiceConverter implements AttributeConverter<String, String> {

    private final CifradoService cifrado;

    public IndiceConverter(CifradoService cifrado) {
        this.cifrado = cifrado;
    }

    @Override
    public String convertToDatabaseColumn(String valor) {
        return cifrado.indice(valor);
    }

    @Override
    public String convertToEntityAttribute(String columna) {
        return columna;
    }
}
