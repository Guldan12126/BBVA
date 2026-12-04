# fraude-ml — Microservicio de Machine Learning

Modelo de detección de fraude que consume el backend (`ModeloIaClient` / `EntrenamientoClient`).
Si este servicio está apagado, el backend usa las reglas de respaldo (`ReglasFallback`).

## Levantar

```bash
cd fraude-ml
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # Linux/Mac: .venv/bin/pip
.venv/Scripts/python -m uvicorn app.main:app --port 8000
```

La primera vez entrena el modelo inicial (~15 s) y lo guarda en `modelos/`.
Para ver las métricas desde consola: `.venv/Scripts/python entrenar.py`.
Tests: `.venv/Scripts/python -m pytest -q`.

## Endpoints

| Método | Ruta          | Uso |
|--------|---------------|-----|
| GET    | `/health`     | Estado (sin API key) |
| POST   | `/predict`    | Score de fraude + factores explicativos |
| POST   | `/train`      | Reentrena con las decisiones de los analistas |
| GET    | `/model/info` | Versión, métricas, umbrales e importancia de variables |

Todas salvo `/health` exigen el header `X-API-KEY` (= `app.ia.api-key` del backend).

## Cómo cumple la meta del 95 %

1. **Algoritmo**: Gradient Boosting (scikit-learn) con probabilidades calibradas.
2. **Datos**: 30 000 transacciones sintéticas con 4 patrones de fraude (compra online de alto
   valor, prueba de tarjeta, tarjeta clonada en otra ciudad, robo de cuenta en la app) y ruido
   realista en las etiquetas, más todas las decisiones reales de analistas acumuladas.
3. **Umbral de alerta**: se elige en un conjunto de validación como el más alto que detecta
   ≥ 96 % de los fraudes (margen sobre el 95 %). **Umbral crítico** (bloqueo automático): el más
   bajo con ≥ 97 % de precisión.
4. **Métricas** en un conjunto de prueba separado (el modelo nunca lo vio).
5. **Escala del score**: el modelo convierte su probabilidad para que su umbral de alerta coincida con
   `UMBRAL_ALERTA` del backend y su umbral crítico con `UMBRAL_CRITICO`. El backend envía esos valores en
   cada `/predict`, así que si el administrador los cambia, el modelo se adapta.
6. **Control de calidad al reentrenar**: si el modelo nuevo no alcanza recall ≥ 95 % y accuracy ≥ 95 %
   (y ≥ 90 % de recall en los casos reales de analistas), se rechaza (HTTP 422) y sigue el anterior.

Resultado actual en prueba: recall ≈ 96.7 %, accuracy ≈ 99.3 %, precisión ≈ 96.2 %, AUC ≈ 0.999.
**Ojo**: son datos sintéticos. La cifra que vale es `metricas_casos_reales`, que aparece cuando hay
suficientes decisiones de analistas.

## Roles (los controla el backend)

| Rol | Relación con el modelo |
|-----|-----------------------|
| ADMIN | Reentrena el modelo y edita umbrales / peso de la IA |
| ANALISTA | Sus decisiones (fraude / no fraude) son etiquetas de entrenamiento (peso 2) |
| SUPERVISOR | Sus decisiones también son etiquetas y pesan más (peso 3); ve las métricas |
| OPERADOR | Sin acceso al modelo; solo atiende al cliente y escala alertas |

## Variables de entorno

`IA_API_KEY`, `META_RECALL` (0.95), `META_ACCURACY` (0.95), `META_RECALL_REAL` (0.90),
`PRECISION_BLOQUEO` (0.97), `MUESTRAS_SINTETICAS` (30000), `CARPETA_MODELOS`, `CARPETA_DATOS`.
