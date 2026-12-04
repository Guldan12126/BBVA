package pe.bbva.backend.util;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;

/** Cálculo de distancias entre ubicaciones (fórmula de Haversine). */
public final class GeoUtils {

    private static final double RADIO_TIERRA_KM = 6371.0;

    /** Coordenadas aproximadas de ciudades usadas en el simulador. */
    private static final Map<String, double[]> CIUDADES = Map.ofEntries(
            Map.entry("piura", new double[]{-5.1945, -80.6328}),
            Map.entry("sullana", new double[]{-4.9039, -80.6853}),
            Map.entry("talara", new double[]{-4.5772, -81.2719}),
            Map.entry("paita", new double[]{-5.0892, -81.1144}),
            Map.entry("chiclayo", new double[]{-6.7714, -79.8409}),
            Map.entry("trujillo", new double[]{-8.1116, -79.0288}),
            Map.entry("lima", new double[]{-12.0464, -77.0428}),
            Map.entry("arequipa", new double[]{-16.4090, -71.5375}),
            Map.entry("cusco", new double[]{-13.5319, -71.9675}),
            Map.entry("tumbes", new double[]{-3.5669, -80.4515}),
            Map.entry("bogota", new double[]{4.7110, -74.0721}),
            Map.entry("miami", new double[]{25.7617, -80.1918}),
            Map.entry("madrid", new double[]{40.4168, -3.7038}),
            Map.entry("shenzhen", new double[]{22.5431, 114.0579}),

            // Distritos de Piura (Nominatim suele devolverlos como "ciudad")
            Map.entry("castilla", new double[]{-5.1967, -80.6228}),
            Map.entry("veintiseis de octubre", new double[]{-5.1786, -80.6658}),
            Map.entry("26 de octubre", new double[]{-5.1786, -80.6658}),
            Map.entry("catacaos", new double[]{-5.2667, -80.6750}),
            Map.entry("la arena", new double[]{-5.3442, -80.7097}),
            Map.entry("tambogrande", new double[]{-4.9264, -80.3428}),
            Map.entry("chulucanas", new double[]{-5.0925, -80.1625}),
            Map.entry("sechura", new double[]{-5.5569, -80.8222}),

            // Distritos de Lima Metropolitana y Callao
            Map.entry("cercado de lima", new double[]{-12.0464, -77.0428}),
            Map.entry("miraflores", new double[]{-12.1211, -77.0297}),
            Map.entry("san isidro", new double[]{-12.0975, -77.0364}),
            Map.entry("santiago de surco", new double[]{-12.1450, -76.9917}),
            Map.entry("surco", new double[]{-12.1450, -76.9917}),
            Map.entry("surquillo", new double[]{-12.1128, -77.0197}),
            Map.entry("san borja", new double[]{-12.1008, -76.9997}),
            Map.entry("la molina", new double[]{-12.0806, -76.9375}),
            Map.entry("barranco", new double[]{-12.1497, -77.0211}),
            Map.entry("chorrillos", new double[]{-12.1683, -77.0144}),
            Map.entry("jesus maria", new double[]{-12.0711, -77.0436}),
            Map.entry("lince", new double[]{-12.0844, -77.0353}),
            Map.entry("pueblo libre", new double[]{-12.0747, -77.0631}),
            Map.entry("magdalena del mar", new double[]{-12.0911, -77.0700}),
            Map.entry("san miguel", new double[]{-12.0775, -77.0858}),
            Map.entry("brena", new double[]{-12.0592, -77.0517}),
            Map.entry("la victoria", new double[]{-12.0731, -77.0164}),
            Map.entry("rimac", new double[]{-12.0281, -77.0281}),
            Map.entry("los olivos", new double[]{-11.9917, -77.0706}),
            Map.entry("san martin de porres", new double[]{-12.0094, -77.0883}),
            Map.entry("comas", new double[]{-11.9442, -77.0611}),
            Map.entry("san juan de lurigancho", new double[]{-11.9817, -77.0050}),
            Map.entry("ate", new double[]{-12.0256, -76.9203}),
            Map.entry("villa el salvador", new double[]{-12.2133, -76.9367}),
            Map.entry("callao", new double[]{-12.0566, -77.1181})
    );

    private GeoUtils() {
    }

    public static double distanciaKm(Double lat1, Double lon1, Double lat2, Double lon2) {
        if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) {
            return 0.0;
        }
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return RADIO_TIERRA_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** Devuelve {latitud, longitud} de una ciudad conocida o null si no está en la lista. */
    public static double[] coordenadas(String ciudad) {
        if (ciudad == null) {
            return null;
        }
        String clave = normalizar(ciudad).replaceFirst("^(distrito|provincia) de ", "");
        return CIUDADES.get(clave);
    }

    /** Minúsculas, sin tildes y sin espacios sobrantes (para comparar nombres de lugares). */
    public static String normalizar(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim()
                .replaceAll("\\s+", " ");
    }
}
