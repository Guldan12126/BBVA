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
Para compararlo con reglas estáticas, Regresión Logística, SVM, KNN, Árbol de Decisión y Random Forest: `.venv/Scripts/python comparar.py`.
Tests: `.venv/Scripts/python -m pytest -q`.

## Endpoints

| Método | Ruta          | Uso |
|--------|---------------|-----|
| GET    | `/health`     | Estado (sin API key) |
| POST   | `/predict`    | Score de fraude + factores explicativos |
| POST   | `/train`      | Reentrena con las decisiones de los analistas |
| GET    | `/model/info` | Versión, métricas, umbrales e importancia de variables |

Todas salvo `/health` exigen el header `X-API-KEY` (= `app.ia.api-key` del backend).

## Meta de calidad y límites de las métricas

1. **Algoritmo**: XGBoost con balanceo de clases (`scale_pos_weight`) y probabilidades calibradas.
   Los factores de cada alerta salen de los **valores SHAP** (TreeSHAP exacto de XGBoost, `pred_contribs`):
   se suman por factor y se expresan como la parte de la probabilidad que explica cada uno.
2. **Datos**: hasta 30 000 transacciones sintéticas con 4 patrones de fraude y ruido en las
   etiquetas, más las decisiones de analistas confirmadas. Los datos sintéticos permiten arrancar
   y comprobar el flujo; no demuestran el rendimiento sobre fraude real.
3. **Umbral de alerta**: se elige en un conjunto de validación como el más alto que detecta
   ≥ 96 % de los fraudes (margen sobre el 95 %). **Umbral crítico** (bloqueo automático): el más
   bajo con ≥ 97 % de precisión.
4. **Métricas** en un conjunto de prueba separado (el modelo nunca lo vio).
5. **Escala del score**: el modelo convierte su probabilidad para que su umbral de alerta coincida con
   `UMBRAL_ALERTA` del backend y su umbral crítico con `UMBRAL_CRITICO`. El backend envía esos valores en
   cada `/predict`, así que si el administrador los cambia, el modelo se adapta.
6. **Control de calidad al reentrenar**: si el candidato no alcanza recall ≥ 95 % y accuracy ≥ 95 %
   en la prueba combinada, o recall ≥ 90 % en la partición real cuando hay al menos 10 etiquetas
   reales y ambas clases, se rechaza (HTTP 422) y sigue el anterior. Las nuevas etiquetas solo se
   agregan al histórico después de activar un candidato aceptado.

La prueba combinada incluye muestras sintéticas y reales. `metricas_casos_reales` muestra aparte las
decisiones reservadas para prueba; si no aparece, aún no hay suficientes casos reales de ambas clases.
No se puede afirmar 95 % de aciertos en producción hasta medirlo en un volumen representativo de
resultados reales confirmados.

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
