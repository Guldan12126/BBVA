package pe.bbva.backend.security.cifrado;

import org.springframework.stereotype.Service;
import pe.bbva.backend.config.properties.CifradoProperties;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

/**
 * Cifra los datos personales antes de guardarlos (AES-256-GCM).
 * El mismo dato cifrado dos veces da textos distintos, así que no se puede buscar sobre él: para buscar
 * por DNI o teléfono se guarda además un índice (HMAC-SHA256), que no permite recuperar el dato sin la clave.
 */
@Service
public class CifradoService {

    static final String PREFIJO_CIFRADO = "c1:";
    static final String PREFIJO_INDICE = "i1:";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec claveCifrado;
    private final SecretKeySpec claveIndice;
    private final SecureRandom random = new SecureRandom();

    public CifradoService(CifradoProperties props) {
        byte[] maestra = leerClave(props.clave());
        this.claveCifrado = new SecretKeySpec(hmac(new SecretKeySpec(maestra, "HmacSHA256"), "cifrado"), "AES");
        this.claveIndice = new SecretKeySpec(hmac(new SecretKeySpec(maestra, "HmacSHA256"), "indice"), "HmacSHA256");
    }

    public String cifrar(String texto) {
        if (texto == null) {
            return null;
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, claveCifrado, new GCMParameterSpec(TAG_BITS, iv));
            byte[] cifrado = cipher.doFinal(texto.getBytes(StandardCharsets.UTF_8));
            byte[] todo = ByteBuffer.allocate(iv.length + cifrado.length).put(iv).put(cifrado).array();
            return PREFIJO_CIFRADO + Base64.getEncoder().encodeToString(todo);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("No se pudo cifrar el dato", e);
        }
    }

    public String descifrar(String valor) {
        if (valor == null) {
            return null;
        }
        if (!estaCifrado(valor)) {
            throw new IllegalStateException("Se encontró un dato personal sin cifrar en la base de datos");
        }
        try {
            byte[] todo = Base64.getDecoder().decode(valor.substring(PREFIJO_CIFRADO.length()));
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, claveCifrado, new GCMParameterSpec(TAG_BITS, todo, 0, IV_BYTES));
            return new String(cipher.doFinal(todo, IV_BYTES, todo.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException(
                    "No se pudo descifrar un dato personal: DATOS_SECRET no es la clave con la que se guardó", e);
        }
    }

    /** Huella del dato para buscarlo por coincidencia exacta. Si ya es una huella, la devuelve igual. */
    public String indice(String texto) {
        if (texto == null || texto.isBlank()) {
            return null;
        }
        if (texto.startsWith(PREFIJO_INDICE)) {
            return texto;
        }
        return PREFIJO_INDICE + HexFormat.of().formatHex(hmac(claveIndice, texto.trim()));
    }

    static boolean estaCifrado(String valor) {
        return valor.startsWith(PREFIJO_CIFRADO);
    }

    private static byte[] hmac(SecretKeySpec clave, String texto) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(clave);
            return mac.doFinal(texto.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Detiene el arranque si falta DATOS_SECRET o si es demasiado corta. */
    private static byte[] leerClave(String clave) {
        String ayuda = " (clave Base64 de al menos 32 bytes). Genera una con: openssl rand -base64 32";
        if (clave == null || clave.isBlank()) {
            throw new IllegalStateException("Falta la variable de entorno DATOS_SECRET" + ayuda);
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(clave.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("DATOS_SECRET no es válida" + ayuda, e);
        }
        if (bytes.length < 32) {
            throw new IllegalStateException("DATOS_SECRET es demasiado corta" + ayuda);
        }
        return bytes;
    }
}
