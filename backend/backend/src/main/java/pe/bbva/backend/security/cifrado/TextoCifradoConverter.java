package pe.bbva.backend.security.cifrado;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/** Guarda un texto cifrado en la base de datos; en Java se sigue usando el valor normal. */
@Component
@Converter
public class TextoCifradoConverter implements AttributeConverter<String, String> {

    private final CifradoService cifrado;

    public TextoCifradoConverter(CifradoService cifrado) {
        this.cifrado = cifrado;
    }

    @Override
    public String convertToDatabaseColumn(String valor) {
        return cifrado.cifrar(valor);
    }

    @Override
    public String convertToEntityAttribute(String columna) {
        return cifrado.descifrar(columna);
    }
}
