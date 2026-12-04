"""
Microservicio de IA para detección de fraude (FastAPI).

Lo consume el backend Spring Boot (ModeloIaClient / EntrenamientoClient):
  GET  /health      estado del servicio
  POST /predict     probabilidad de fraude + factores explicativos
  POST /train       reentrena con las decisiones de los analistas
  GET  /model/info  versión, métricas y umbrales del modelo activo

Los roles los controla el backend: solo ADMIN puede reentrenar y solo ANALISTA/SUPERVISOR
generan etiquetas. Este servicio solo acepta llamadas con la X-API-KEY interna.
"""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field

from . import config
from .modelo import EntrenamientoRechazado, Registro, predecir

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

registro = Registro()


@asynccontextmanager
async def ciclo_de_vida(_: FastAPI):
    await run_in_threadpool(registro.cargar_o_entrenar)
    yield


app = FastAPI(title="BBVA fraude-ml", version="1.0", lifespan=ciclo_de_vida)


def verificar_api_key(x_api_key: str | None = Header(default=None)) -> None:
    if x_api_key != config.API_KEY:
        raise HTTPException(status_code=401, detail="X-API-KEY inválida")


def modelo_activo():
    m = registro.activo
    if m is None:
        raise HTTPException(status_code=503, detail="Modelo no cargado todavía")
    return m


class Transaccion(BaseModel):
    """Variables de FeatureBuilder.java (se aceptan campos extra)."""
    model_config = ConfigDict(extra="allow")

    transaccion_id: str | None = None
    umbral_alerta: float = Field(default=config.UMBRAL_ALERTA, gt=0, lt=1)
    umbral_critico: float = Field(default=config.UMBRAL_CRITICO, gt=0, le=1)


class Entrenamiento(BaseModel):
    muestras: list[dict[str, Any]]


@app.get("/health")
def health():
    m = registro.activo
    return {"estado": "ok" if m else "cargando", "version_modelo": m.version if m else None}


@app.post("/predict", dependencies=[Depends(verificar_api_key)])
def predict(tx: Transaccion):
    inicio = time.perf_counter()
    m = modelo_activo()
    variables = tx.model_dump()
    critico = max(tx.umbral_critico, tx.umbral_alerta)
    r = predecir(m, variables, tx.umbral_alerta, critico)
    r["transaccion_id"] = tx.transaccion_id
    r["tiempo_ms"] = int((time.perf_counter() - inicio) * 1000)
    return r


@app.get("/model/info", dependencies=[Depends(verificar_api_key)])
def model_info():
    return modelo_activo().info()


@app.post("/train", dependencies=[Depends(verificar_api_key)])
async def train(cuerpo: Entrenamiento):
    validas = [s for s in cuerpo.muestras if isinstance(s.get("es_fraude"), bool)]
    if not validas:
        raise HTTPException(status_code=400, detail="No hay muestras con la etiqueta es_fraude")
    try:
        m = await run_in_threadpool(registro.reentrenar, validas)
    except EntrenamientoRechazado as e:
        raise HTTPException(status_code=422, detail={"mensaje": str(e), "metricas": e.metricas})
    met = m.metricas
    return {
        "version": m.version,
        "algoritmo": m.algoritmo,
        "precision": met["precision"],
        "recall": met["recall"],
        "f1_score": met["f1_score"],
        "auc_roc": met["auc_roc"],
        "accuracy": met["accuracy"],
        "muestras": m.muestras,
        "muestras_reales": m.muestras_reales,
        "umbral_alerta_probabilidad": round(m.umbral_alerta, 4),
        "metricas_casos_reales": m.metricas_reales,
    }
