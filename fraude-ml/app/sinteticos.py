"""
Datos sintéticos etiquetados para el entrenamiento inicial.

No hay histórico real de fraude, así que se generan compras que imitan el comportamiento
de clientes de la agencia (y del SimuladorService.java) más cuatro patrones de fraude
conocidos. Se agrega ruido y casos ambiguos a propósito para que las métricas no sean
artificialmente perfectas. Las decisiones de los analistas (feedback) se suman encima.
"""
from __future__ import annotations

import numpy as np

from .features import CANALES, CATEGORIAS, RIESGO_CATEGORIA

CAT_BAJO_RIESGO = ["SUPERMERCADO", "RESTAURANTE", "FARMACIA", "COMBUSTIBLE", "ROPA", "SERVICIOS"]
CAT_ALTO_RIESGO = ["TECNOLOGIA", "VIAJES", "CASINO"]


def _elegir(rng: np.random.Generator, opciones: list[str], pesos: list[float] | None = None) -> str:
    p = None if pesos is None else np.array(pesos) / np.sum(pesos)
    return str(rng.choice(opciones, p=p))


def _armar(rng, promedio, ratio, hora, canal, categoria, distancia, tx_hora, nuevo, internacional) -> dict:
    hora = int(hora) % 24
    return {
        "monto": round(max(promedio * ratio, 1.0), 2),
        "ratio_monto_promedio": round(ratio, 2),
        "hora": hora,
        "es_madrugada": hora < 6,
        "dia_semana": int(rng.integers(1, 8)),
        "canal": canal,
        "categoria_comercio": categoria,
        "riesgo_categoria": RIESGO_CATEGORIA[categoria],
        "distancia_ubicacion_habitual_km": round(float(distancia), 2),
        "transacciones_ultima_hora": int(tx_hora),
        "es_comercio_nuevo": bool(nuevo),
        "es_internacional": bool(internacional),
        "es_no_presencial": canal in ("ECOMMERCE", "APP_MOVIL"),
    }


def _normal(rng: np.random.Generator) -> dict:
    promedio = float(rng.lognormal(np.log(150), 0.6))
    # Monto: casi siempre cerca del promedio, a veces una compra grande legítima
    ratio = float(rng.lognormal(0, 0.35)) if rng.random() > 0.06 else float(rng.uniform(2, 6))
    hora = rng.integers(7, 23) if rng.random() > 0.04 else rng.integers(0, 6)
    canal = _elegir(rng, CANALES, [55, 5, 15, 25])
    if rng.random() < 0.08:
        categoria = _elegir(rng, CAT_ALTO_RIESGO + ["ENTRETENIMIENTO"], [4, 3, 1, 4])
    else:
        categoria = _elegir(rng, CAT_BAJO_RIESGO + ["ENTRETENIMIENTO"])
    viaje = rng.random()
    if viaje < 0.015:  # viaje al extranjero
        distancia, internacional = rng.uniform(2000, 9000), True
    elif viaje < 0.07:  # viaje nacional (Lima, Chiclayo...)
        distancia, internacional = rng.uniform(150, 1200), False
    else:
        distancia, internacional = rng.exponential(8), rng.random() < 0.03  # suscripciones extranjeras
    tx_hora = rng.poisson(0.4)
    nuevo = rng.random() < 0.2
    return _armar(rng, promedio, ratio, hora, canal, categoria, distancia, tx_hora, nuevo, internacional)


def _fraude(rng: np.random.Generator) -> dict:
    promedio = float(rng.lognormal(np.log(150), 0.6))
    patron = rng.random()
    if patron < 0.40:
        # Compra no presencial de alto valor (como el simulador): tarjeta robada en línea
        ratio = rng.uniform(3, 10)
        hora = rng.integers(0, 6) if rng.random() < 0.6 else rng.integers(6, 24)
        canal = _elegir(rng, ["ECOMMERCE", "APP_MOVIL"])
        internacional = rng.random() < 0.5
        categoria = _elegir(rng, CAT_ALTO_RIESGO + ["ENTRETENIMIENTO", "ROPA"], [4, 3, 2, 1, 1])
        distancia = rng.uniform(0, 40) if not internacional else rng.uniform(2000, 15000)
        tx_hora, nuevo = rng.poisson(1.2), rng.random() < 0.85
    elif patron < 0.60:
        # Prueba de tarjeta: muchos montos pequeños seguidos
        ratio = rng.uniform(0.02, 0.4)
        hora = rng.integers(0, 24)
        canal = "ECOMMERCE"
        internacional = rng.random() < 0.6
        categoria = _elegir(rng, ["SERVICIOS", "ENTRETENIMIENTO", "TECNOLOGIA"])
        distancia = rng.uniform(0, 30) if not internacional else rng.uniform(2000, 15000)
        tx_hora, nuevo = rng.integers(4, 15), True
    elif patron < 0.80:
        # Tarjeta clonada usada en otra ciudad / país de forma presencial
        ratio = rng.uniform(1.5, 7)
        hora = rng.integers(0, 24)
        canal = _elegir(rng, ["POS", "ATM"], [3, 2])
        internacional = rng.random() < 0.4
        categoria = _elegir(rng, CATEGORIAS)
        distancia = rng.uniform(300, 1500) if not internacional else rng.uniform(2000, 15000)
        tx_hora, nuevo = rng.poisson(2), rng.random() < 0.9
    else:
        # Robo de cuenta en la app: más sutil, parecido a una compra normal
        ratio = rng.uniform(1.2, 4)
        hora = rng.integers(0, 24)
        canal = "APP_MOVIL"
        internacional = rng.random() < 0.15
        categoria = _elegir(rng, ["TECNOLOGIA", "ROPA", "ENTRETENIMIENTO", "VIAJES"])
        distancia = rng.uniform(0, 900)
        tx_hora, nuevo = rng.integers(1, 5), rng.random() < 0.75
    return _armar(rng, promedio, ratio, hora, canal, categoria, distancia, tx_hora, nuevo, internacional)


def generar(n: int = 30_000, tasa_fraude: float = 0.10, fraude_no_reportado: float = 0.02,
            denuncia_falsa: float = 0.0005, semilla: int = 42) -> tuple[list[dict], np.ndarray]:
    """
    Devuelve (muestras, etiquetas) con ruido realista en las etiquetas:
    - fraude_no_reportado: fraudes que el cliente nunca reclamó (quedan como "normal")
    - denuncia_falsa: compras legítimas que el cliente desconoció (quedan como "fraude")
    """
    rng = np.random.default_rng(semilla)
    y = (rng.random(n) < tasa_fraude).astype(int)
    muestras = [_fraude(rng) if e else _normal(rng) for e in y]
    azar = rng.random(n)
    y = np.where((y == 1) & (azar < fraude_no_reportado), 0, y)
    y = np.where((y == 0) & (azar < denuncia_falsa), 1, y)
    return muestras, y
