"""
Entrenamiento, evaluación, persistencia y predicción del modelo de fraude.

Algoritmo: XGBoost con balanceo de clases y probabilidades calibradas (sigmoid).
Cada predicción se explica con valores SHAP (TreeSHAP exacto, incluido en XGBoost).
Tras entrenar se eligen dos umbrales sobre un
conjunto de validación:
  - umbral de alerta: el más alto que todavía detecta >= META_RECALL de los fraudes
  - umbral crítico: el más bajo con precisión >= PRECISION_BLOQUEO (bloqueo automático)
Las métricas finales se miden en un conjunto de prueba que el modelo nunca vio.
"""
from __future__ import annotations

import json
import logging
import threading
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping

import joblib
import numpy as np
import xgboost as xgb
from sklearn.calibration import CalibratedClassifierCV
from sklearn.inspection import permutation_importance
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, precision_score,
                             recall_score, roc_auc_score)
from sklearn.model_selection import train_test_split

from . import config, sinteticos
from .features import (COLUMNAS, GRUPOS_FACTORES, TIPOS_XGBOOST, describir, es_atipico, matriz,
                       vectorizar)

log = logging.getLogger("fraude-ml")

ALGORITMO = "XGBoost calibrado"
PESO_POR_ROL = {"SUPERVISOR": 3.0, "ANALISTA": 2.0}  # las etiquetas reales pesan más que las sintéticas
PESO_SIN_ROL = 2.0


class EntrenamientoRechazado(Exception):
    """El modelo nuevo no alcanzó la meta: se mantiene el modelo activo."""

    def __init__(self, mensaje: str, metricas: dict):
        super().__init__(mensaje)
        self.metricas = metricas


@dataclass
class ModeloEntrenado:
    version: str
    estimador: Any
    umbral_alerta: float  # en probabilidad (0-1)
    umbral_critico: float
    metricas: dict
    importancias: dict
    fecha: str
    muestras: int
    muestras_reales: int
    muestras_reales_prueba: int = 0
    algoritmo: str = ALGORITMO
    metricas_reales: dict | None = field(default=None)

    def probabilidades(self, x: np.ndarray) -> np.ndarray:
        return self.estimador.predict_proba(x)[:, 1]

    def valores_shap(self, x: np.ndarray) -> np.ndarray:
        """Aporte de cada variable (log-odds) a la predicción de XGBoost, sin el valor base."""
        # Con ensemble=False hay un solo XGBoost detrás de la calibración
        booster = self.estimador.calibrated_classifiers_[0].estimator.get_booster()
        datos = xgb.DMatrix(x, feature_types=TIPOS_XGBOOST, enable_categorical=True)
        return booster.predict(datos, pred_contribs=True)[:, :-1]

    def info(self) -> dict:
        return {
            "version": self.version,
            "algoritmo": self.algoritmo,
            "fecha_entrenamiento": self.fecha,
            "muestras": self.muestras,
            "muestras_reales": self.muestras_reales,
            "muestras_reales_prueba": getattr(self, "muestras_reales_prueba", 0),
            "umbral_alerta_probabilidad": round(self.umbral_alerta, 4),
            "umbral_critico_probabilidad": round(self.umbral_critico, 4),
            "meta_recall": config.META_RECALL,
            "metricas": self.metricas,
            "metricas_casos_reales": self.metricas_reales,
            "importancia_variables": self.importancias,
            "variables": COLUMNAS,
        }


# ---------- Entrenamiento ----------

def _nuevo_estimador(y: np.ndarray):
    base = xgb.XGBClassifier(
        n_estimators=300,
        learning_rate=0.08,
        max_depth=5,
        min_child_weight=5,
        subsample=0.9,
        colsample_bytree=0.9,
        reg_lambda=1.0,
        scale_pos_weight=float((y == 0).sum() / max((y == 1).sum(), 1)),  # balanceo de clases
        tree_method="hist",
        enable_categorical=True,
        feature_types=TIPOS_XGBOOST,
        eval_metric="logloss",
        random_state=7,
    )
    # La calibración corrige la probabilidad que el balanceo infla. ensemble=False deja un único
    # XGBoost, de modo que SHAP explica exactamente el modelo que predice.
    return CalibratedClassifierCV(base, method="sigmoid", cv=3, ensemble=False)


def _umbral_alerta(y: np.ndarray, p: np.ndarray, meta: float) -> float:
    """Mayor umbral con recall >= meta (más alto = menos falsas alarmas para los analistas)."""
    p_fraudes = np.sort(p[y == 1])
    if len(p_fraudes) == 0:
        return 0.5
    # Se deja pasar como máximo (1 - meta) de los fraudes por debajo del umbral
    k = int(np.floor((1 - meta) * len(p_fraudes)))
    return float(max(p_fraudes[k] - 1e-6, 1e-4))


def _umbral_critico(y: np.ndarray, p: np.ndarray, minimo: float, precision_meta: float) -> float:
    """Menor umbral (>= minimo) cuya precisión es >= precision_meta: bloquear solo si es casi seguro."""
    for t in np.unique(np.round(p[p >= minimo], 4)):
        marcados = p >= t
        if marcados.sum() < 50:  # muy pocos casos: la precisión medida no es confiable
            break
        if y[marcados].mean() >= precision_meta:
            return float(t)
    return float(max(minimo, 0.97))


def evaluar(y: np.ndarray, p: np.ndarray, umbral: float) -> dict:
    pred = (p >= umbral).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {
        "accuracy": round(float(accuracy_score(y, pred)), 4),
        "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y, pred, zero_division=0)), 4),
        "auc_roc": round(float(roc_auc_score(y, p)), 4) if len(np.unique(y)) > 1 else None,
        "verdaderos_positivos": int(tp),
        "falsos_positivos": int(fp),
        "falsos_negativos": int(fn),
        "verdaderos_negativos": int(tn),
        "muestras_prueba": int(len(y)),
    }


def _importancias(estimador, x: np.ndarray, y: np.ndarray) -> dict:
    n = min(len(y), 3000)
    r = permutation_importance(estimador, x[:n], y[:n], scoring="roc_auc", n_repeats=3, random_state=0)
    imp = {c: round(float(max(v, 0)), 4) for c, v in zip(COLUMNAS, r.importances_mean)}
    return dict(sorted(imp.items(), key=lambda kv: kv[1], reverse=True))


def particionar(y: np.ndarray, origen_real: np.ndarray, semilla: int = 42):
    """Índices de entrenamiento (60 %), validación (20 %) y prueba (20 %)."""
    idx = np.arange(len(y))
    estrato = y * 2 + origen_real  # intenta repartir fraude/no fraude y real/sintético
    # Con poco feedback real, algunos estratos tienen una sola fila y sklearn no puede
    # dividirlos en train/validación/prueba. En ese caso conserva la proporción de clases.
    if np.bincount(estrato).min() < 5:
        estrato = y
    idx_ent, idx_resto = train_test_split(idx, test_size=0.4, stratify=estrato, random_state=semilla)
    idx_val, idx_prueba = train_test_split(idx_resto, test_size=0.5, stratify=estrato[idx_resto],
                                           random_state=semilla)
    return idx_ent, idx_val, idx_prueba


def entrenar(feedback: list[Mapping[str, Any]] | None = None, semilla: int = 42) -> ModeloEntrenado:
    """Entrena con datos sintéticos + decisiones reales de los analistas (feedback)."""
    feedback = feedback or []
    muestras, y_sint = sinteticos.generar(config.MUESTRAS_SINTETICAS, semilla=semilla)
    x = matriz(muestras)
    y = y_sint
    pesos = np.ones(len(y))
    origen_real = np.zeros(len(y), dtype=bool)

    if feedback:
        x_fb = matriz(feedback)
        y_fb = np.array([1 if f.get("es_fraude") else 0 for f in feedback])
        w_fb = np.array([PESO_POR_ROL.get(str(f.get("rol_etiquetador", "")).upper(), PESO_SIN_ROL)
                         for f in feedback])
        x = np.vstack([x, x_fb])
        y = np.concatenate([y, y_fb])
        pesos = np.concatenate([pesos, w_fb])
        origen_real = np.concatenate([origen_real, np.ones(len(y_fb), dtype=bool)])

    idx_ent, idx_val, idx_prueba = particionar(y, origen_real, semilla)

    estimador = _nuevo_estimador(y[idx_ent])
    estimador.fit(x[idx_ent], y[idx_ent], sample_weight=pesos[idx_ent])

    p_val = estimador.predict_proba(x[idx_val])[:, 1]
    u_alerta = _umbral_alerta(y[idx_val], p_val, config.META_RECALL + config.MARGEN_RECALL)
    u_critico = _umbral_critico(y[idx_val], p_val, u_alerta, config.PRECISION_BLOQUEO)

    p_prueba = estimador.predict_proba(x[idx_prueba])[:, 1]
    metricas = evaluar(y[idx_prueba], p_prueba, u_alerta)
    metricas["precision_bloqueo"] = round(float(
        precision_score(y[idx_prueba], (p_prueba >= u_critico).astype(int), zero_division=0)), 4)

    metricas_reales = None
    reales_prueba = origen_real[idx_prueba]
    if reales_prueba.sum() >= 10 and len(np.unique(y[idx_prueba][reales_prueba])) > 1:
        metricas_reales = evaluar(y[idx_prueba][reales_prueba], p_prueba[reales_prueba], u_alerta)

    return ModeloEntrenado(
        version="xgb-" + datetime.now().strftime("%Y%m%d-%H%M%S-%f"),
        estimador=estimador,
        umbral_alerta=u_alerta,
        umbral_critico=u_critico,
        metricas=metricas,
        importancias=_importancias(estimador, x[idx_prueba], y[idx_prueba]),
        fecha=datetime.now().isoformat(timespec="seconds"),
        muestras=int(len(y)),
        muestras_reales=int(origen_real.sum()),
        muestras_reales_prueba=int(origen_real[idx_prueba].sum()),
        metricas_reales=metricas_reales,
    )


def cumple_meta(m: ModeloEntrenado) -> tuple[bool, str]:
    problemas = []
    if m.metricas["recall"] < config.META_RECALL:
        problemas.append(f"recall {m.metricas['recall']:.2%} < {config.META_RECALL:.0%}")
    if m.metricas["accuracy"] < config.META_ACCURACY:
        problemas.append(f"accuracy {m.metricas['accuracy']:.2%} < {config.META_ACCURACY:.0%}")
    if m.metricas_reales and m.metricas_reales["recall"] < config.META_RECALL_REAL:
        problemas.append(f"recall en casos reales {m.metricas_reales['recall']:.2%} "
                         f"< {config.META_RECALL_REAL:.0%}")
    return (not problemas, "; ".join(problemas))


# ---------- Predicción ----------

def a_score(p: float, m: ModeloEntrenado, umbral_alerta: float, umbral_critico: float) -> float:
    """
    Convierte la probabilidad en el score que usa el backend, de forma que:
    probabilidad = umbral de alerta del modelo  ->  score = UMBRAL_ALERTA del backend
    probabilidad = umbral crítico del modelo    ->  score = UMBRAL_CRITICO del backend
    Así los parámetros del backend siguen funcionando y la meta de recall se respeta.
    """
    puntos_p = [0.0, m.umbral_alerta, m.umbral_critico, 1.0]
    puntos_s = [0.0, umbral_alerta, umbral_critico, 1.0]
    if m.umbral_critico <= m.umbral_alerta:
        puntos_p, puntos_s = [0.0, m.umbral_alerta, 1.0], [0.0, umbral_alerta, 1.0]
    return float(np.interp(p, puntos_p, puntos_s))


def nivel_riesgo(score: float, umbral_alerta: float, umbral_critico: float) -> str:
    """Igual que NivelRiesgo.desdeScore en Java."""
    if score >= umbral_critico:
        return "CRITICO"
    if score >= umbral_alerta:
        return "ALTO"
    if score >= 0.40:
        return "MEDIO"
    return "BAJO"


def _factores(shap: np.ndarray, p: float, variables: Mapping[str, Any]) -> list[dict]:
    """
    Suma los valores SHAP de las variables de cada factor y reparte la probabilidad entre los que
    suben el riesgo, para que el impacto quede en la misma escala 0-1 que las reglas del backend.
    """
    aportes = {nombre: float(sum(shap[COLUMNAS.index(c)] for c in columnas))
               for nombre, columnas in GRUPOS_FACTORES.items()}
    total = sum(a for a in aportes.values() if a > 0)
    factores = []
    for nombre, aporte in aportes.items():
        # SHAP también puede dar un aporte positivo a un valor normal: no se muestra como motivo
        if aporte <= 0 or not es_atipico(nombre, variables):
            continue
        impacto = p * aporte / total
        if impacto > 0.01:
            factores.append({"factor": nombre, "descripcion": describir(nombre, variables),
                             "impacto": round(impacto, 4)})
    return sorted(factores, key=lambda f: f["impacto"], reverse=True)


def predecir(m: ModeloEntrenado, variables: Mapping[str, Any], umbral_alerta: float,
             umbral_critico: float, max_factores: int = 5) -> dict:
    x = np.array([vectorizar(variables)], dtype=float)
    p = float(m.probabilidades(x)[0])
    factores = _factores(m.valores_shap(x)[0], p, variables)
    score = round(a_score(p, m, umbral_alerta, umbral_critico), 4)
    return {
        "score": score,
        "probabilidad": round(p, 4),
        "nivel_riesgo": nivel_riesgo(score, umbral_alerta, umbral_critico),
        "version_modelo": m.version,
        "factores": factores[:max_factores],
    }


# ---------- Persistencia ----------

class Registro:
    """Guarda los modelos en disco y mantiene el activo en memoria (seguro entre hilos)."""

    def __init__(self, carpeta: Path = config.CARPETA_MODELOS, datos: Path = config.CARPETA_DATOS):
        self.carpeta = carpeta
        self.archivo_feedback = datos / "feedback.jsonl"
        self.carpeta.mkdir(parents=True, exist_ok=True)
        datos.mkdir(parents=True, exist_ok=True)
        self._activo: ModeloEntrenado | None = None
        self._lock = threading.Lock()
        self._entrenando = threading.Lock()

    @property
    def activo(self) -> ModeloEntrenado | None:
        return self._activo

    def cargar_o_entrenar(self) -> ModeloEntrenado:
        puntero = self.carpeta / "activo.txt"
        if puntero.exists():
            ruta = self.carpeta / f"{puntero.read_text().strip()}.joblib"
            if ruta.exists():
                guardado = joblib.load(ruta)
                if guardado.algoritmo == ALGORITMO:
                    self._activo = guardado
                    log.info("Modelo %s cargado", guardado.version)
                    return guardado
                log.info("El modelo %s usa otro algoritmo (%s): se reemplaza", guardado.version, guardado.algoritmo)
        log.info("Entrenando el modelo inicial (datos sintéticos + feedback histórico)...")
        return self.reentrenar([])

    def activar(self, m: ModeloEntrenado) -> None:
        destino = self.carpeta / f"{m.version}.joblib"
        temporal = destino.with_suffix(".joblib.tmp")
        joblib.dump(m, temporal)
        temporal.replace(destino)
        puntero = self.carpeta / "activo.txt"
        temporal_puntero = self.carpeta / "activo.txt.tmp"
        temporal_puntero.write_text(m.version, encoding="utf-8")
        temporal_puntero.replace(puntero)
        with self._lock:
            self._activo = m
        log.info("Modelo %s activo: %s", m.version, json.dumps(m.metricas))

    def _guardar_feedback(self, feedback: list[dict]) -> None:
        temporal = self.archivo_feedback.with_suffix(".jsonl.tmp")
        contenido = "".join(json.dumps(m, ensure_ascii=False) + "\n" for m in feedback)
        temporal.write_text(contenido, encoding="utf-8")
        temporal.replace(self.archivo_feedback)

    # El backend envía solo feedback pendiente; el histórico aceptado vive aquí.
    def feedback_historico(self) -> list[dict]:
        if not self.archivo_feedback.exists():
            return []
        por_tx: dict[str, dict] = {}
        for linea in self.archivo_feedback.read_text(encoding="utf-8").splitlines():
            if linea.strip():
                f = json.loads(linea)
                por_tx[str(f.get("transaccion_id"))] = f  # la última decisión manda
        return list(por_tx.values())

    @staticmethod
    def _combinar_feedback(historico: list[dict], nuevas: list[dict]) -> list[dict]:
        """La última etiqueta por transacción prevalece, sin persistir aún candidatos."""
        por_tx: dict[str, dict] = {}
        sin_id: list[dict] = []
        for muestra in [*historico, *nuevas]:
            tx_id = muestra.get("transaccion_id")
            if tx_id is None:
                sin_id.append(muestra)
            else:
                por_tx[str(tx_id)] = muestra
        return [*por_tx.values(), *sin_id]

    def reentrenar(self, nuevas: list[dict]) -> ModeloEntrenado:
        if not self._entrenando.acquire(blocking=False):
            raise EntrenamientoRechazado("Ya hay un entrenamiento en curso", {})
        try:
            historico = self.feedback_historico()
            feedback = self._combinar_feedback(historico, nuevas)
            candidato = entrenar(feedback)
            ok, motivo = cumple_meta(candidato)
            if not ok and self._activo is not None:
                raise EntrenamientoRechazado(
                    f"El nuevo modelo no alcanza la meta ({motivo}). Se mantiene {self._activo.version}",
                    candidato.metricas)
            if not ok:
                log.warning("El modelo inicial no alcanza la meta (%s); se activa igual para no quedar sin modelo",
                            motivo)
            self.activar(candidato)
            # Solo etiquetas incluidas en un modelo activado pasan al histórico durable.
            if nuevas:
                self._guardar_feedback(feedback)
            return candidato
        finally:
            self._entrenando.release()
