"""
Variables del modelo. Los nombres coinciden con FeatureBuilder.java del backend:
si se cambia uno aquí, hay que cambiarlo también allá.
"""
from __future__ import annotations

import math
from typing import Any, Mapping

import numpy as np

# Mismo orden que los enums Canal.java y CategoriaComercio.java
CANALES = ["POS", "ATM", "ECOMMERCE", "APP_MOVIL"]
CATEGORIAS = [
    "SUPERMERCADO", "RESTAURANTE", "FARMACIA", "COMBUSTIBLE", "ROPA",
    "SERVICIOS", "ENTRETENIMIENTO", "TECNOLOGIA", "VIAJES", "CASINO",
]
RIESGO_CATEGORIA = {
    "SUPERMERCADO": 0.05, "RESTAURANTE": 0.05, "FARMACIA": 0.05, "COMBUSTIBLE": 0.10,
    "ROPA": 0.15, "SERVICIOS": 0.10, "ENTRETENIMIENTO": 0.25, "TECNOLOGIA": 0.45,
    "VIAJES": 0.50, "CASINO": 0.70,
}

COLUMNAS = [
    "monto",
    "ratio_monto_promedio",
    "hora",
    "es_madrugada",
    "dia_semana",
    "canal",
    "categoria_comercio",
    "riesgo_categoria",
    "distancia_ubicacion_habitual_km",
    "transacciones_ultima_hora",
    "es_comercio_nuevo",
    "es_internacional",
    "es_no_presencial",
]
CATEGORICAS = {"canal": CANALES, "categoria_comercio": CATEGORIAS}
MASCARA_CATEGORICA = [c in CATEGORICAS for c in COLUMNAS]


def _numero(valor: Any, defecto: float = 0.0) -> float:
    if isinstance(valor, bool):
        return 1.0 if valor else 0.0
    try:
        n = float(valor)
    except (TypeError, ValueError):
        return defecto
    return n if math.isfinite(n) else defecto


def _codigo(valor: Any, opciones: list[str]) -> float:
    texto = str(valor).upper() if valor is not None else ""
    return float(opciones.index(texto)) if texto in opciones else float("nan")


def vectorizar(v: Mapping[str, Any]) -> list[float]:
    """Convierte el JSON de una transacción en la fila numérica que recibe el modelo."""
    fila = []
    for col in COLUMNAS:
        if col in CATEGORICAS:
            fila.append(_codigo(v.get(col), CATEGORICAS[col]))
        elif col == "riesgo_categoria" and v.get(col) is None:
            fila.append(RIESGO_CATEGORIA.get(str(v.get("categoria_comercio", "")).upper(), 0.10))
        elif col == "es_madrugada" and v.get(col) is None:
            fila.append(1.0 if _numero(v.get("hora"), 12) < 6 else 0.0)
        else:
            fila.append(_numero(v.get(col)))
    return fila


def matriz(muestras: list[Mapping[str, Any]]) -> np.ndarray:
    return np.array([vectorizar(m) for m in muestras], dtype=float)


# ---------- Explicaciones ----------
# Cada factor agrupa variables relacionadas. Para medir su aporte se reemplazan por
# los valores de una compra "típica" y se ve cuánto baja la probabilidad de fraude.
GRUPOS_FACTORES: dict[str, list[str]] = {
    "ratio_monto_promedio": ["ratio_monto_promedio", "monto"],
    "hora": ["hora", "es_madrugada"],
    "canal": ["canal", "es_no_presencial"],
    "categoria_comercio": ["categoria_comercio", "riesgo_categoria"],
    "distancia_ubicacion_habitual_km": ["distancia_ubicacion_habitual_km"],
    "transacciones_ultima_hora": ["transacciones_ultima_hora"],
    "es_comercio_nuevo": ["es_comercio_nuevo"],
    "es_internacional": ["es_internacional"],
}

_IDX = {c: i for i, c in enumerate(COLUMNAS)}


def valores_tipicos(fila: list[float]) -> dict[str, float]:
    """Valores de una compra normal para el mismo cliente (mismo monto promedio)."""
    ratio = fila[_IDX["ratio_monto_promedio"]]
    monto = fila[_IDX["monto"]]
    promedio = monto / ratio if ratio > 0 else monto
    return {
        "ratio_monto_promedio": 1.0,
        "monto": promedio,
        "hora": 14.0,
        "es_madrugada": 0.0,
        "canal": float(CANALES.index("POS")),
        "es_no_presencial": 0.0,
        "categoria_comercio": float(CATEGORIAS.index("SUPERMERCADO")),
        "riesgo_categoria": RIESGO_CATEGORIA["SUPERMERCADO"],
        "distancia_ubicacion_habitual_km": 5.0,
        "transacciones_ultima_hora": 0.0,
        "es_comercio_nuevo": 0.0,
        "es_internacional": 0.0,
    }


def filas_contrafactuales(fila: list[float]) -> list[list[float]]:
    """Una fila por factor, con ese factor reemplazado por su valor típico."""
    tipicos = valores_tipicos(fila)
    filas = []
    for columnas in GRUPOS_FACTORES.values():
        nueva = list(fila)
        for c in columnas:
            nueva[_IDX[c]] = tipicos[c]
        filas.append(nueva)
    return filas


def describir(factor: str, v: Mapping[str, Any]) -> str:
    ratio = _numero(v.get("ratio_monto_promedio"), 1)
    if factor == "ratio_monto_promedio":
        if ratio < 0.5:
            return "Monto muy bajo para el cliente (posible prueba de tarjeta)"
        return f"Monto {ratio:.1f} veces mayor a su promedio"
    if factor == "hora":
        return f"Compra en horario inusual ({int(_numero(v.get('hora'))):02d}:00 h)"
    if factor == "canal":
        return f"Canal no presencial ({v.get('canal', '—')})"
    if factor == "categoria_comercio":
        return f"Comercio de categoría riesgosa ({v.get('categoria_comercio', '—')})"
    if factor == "distancia_ubicacion_habitual_km":
        return f"Ubicación atípica: {_numero(v.get(factor)):.0f} km de su zona habitual"
    if factor == "transacciones_ultima_hora":
        return f"{int(_numero(v.get(factor)))} compras en la última hora"
    if factor == "es_comercio_nuevo":
        return "Primera compra en este comercio"
    if factor == "es_internacional":
        return "Compra internacional"
    return factor
