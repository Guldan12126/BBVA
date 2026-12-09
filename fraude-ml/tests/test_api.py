import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app

CLAVE = {"X-API-KEY": config.API_KEY}

NORMAL = {
    "transaccion_id": "TX-1", "monto": 120.0, "ratio_monto_promedio": 0.9, "hora": 13,
    "es_madrugada": False, "dia_semana": 3, "canal": "POS", "categoria_comercio": "SUPERMERCADO",
    "riesgo_categoria": 0.05, "distancia_ubicacion_habitual_km": 3.2, "transacciones_ultima_hora": 0,
    "es_comercio_nuevo": False, "es_internacional": False, "es_no_presencial": False,
}
FRAUDE = {
    **NORMAL, "transaccion_id": "TX-2", "monto": 1100.0, "ratio_monto_promedio": 7.5, "hora": 3,
    "es_madrugada": True, "canal": "ECOMMERCE", "categoria_comercio": "TECNOLOGIA", "riesgo_categoria": 0.45,
    "distancia_ubicacion_habitual_km": 8500, "transacciones_ultima_hora": 3, "es_comercio_nuevo": True,
    "es_internacional": True, "es_no_presencial": True,
}


@pytest.fixture(scope="module")
def cliente():
    with TestClient(app) as c:  # entrena el modelo inicial al arrancar
        yield c


def test_health(cliente):
    r = cliente.get("/health")
    assert r.status_code == 200 and r.json()["estado"] == "ok"


def test_requiere_api_key(cliente):
    assert cliente.post("/predict", json=NORMAL).status_code == 401
    assert cliente.get("/model/info", headers={"X-API-KEY": "otra"}).status_code == 401


def test_compra_normal_riesgo_bajo(cliente):
    r = cliente.post("/predict", json=NORMAL, headers=CLAVE).json()
    assert r["transaccion_id"] == "TX-1"
    assert r["score"] < 0.40 and r["nivel_riesgo"] == "BAJO"


def test_fraude_evidente_bloqueado_con_factores(cliente):
    r = cliente.post("/predict", json={**FRAUDE, "umbral_alerta": 0.7, "umbral_critico": 0.9}, headers=CLAVE).json()
    assert r["score"] >= 0.90 and r["nivel_riesgo"] == "CRITICO"
    assert r["factores"], "debe explicar por qué"
    assert all(f["impacto"] > 0 for f in r["factores"])


def test_usa_xgboost(cliente):
    info = cliente.get("/model/info", headers=CLAVE).json()
    assert info["algoritmo"] == "XGBoost calibrado" and info["version"].startswith("xgb-")


def test_shap_suma_la_prediccion_de_xgboost(cliente):
    """Propiedad de SHAP: valor base + aportes = salida del modelo (log-odds)."""
    import xgboost as xgb
    from app.features import TIPOS_XGBOOST, matriz
    from app.main import registro
    m, x = registro.activo, matriz([NORMAL, FRAUDE])
    booster = m.estimador.calibrated_classifiers_[0].estimator.get_booster()
    datos = xgb.DMatrix(x, feature_types=TIPOS_XGBOOST, enable_categorical=True)
    base = booster.predict(datos, pred_contribs=True)[:, -1]
    assert base + m.valores_shap(x).sum(axis=1) == pytest.approx(booster.predict(datos, output_margin=True), abs=1e-3)


def test_factores_no_citan_valores_normales(cliente):
    tx = {**FRAUDE, "es_internacional": False, "es_comercio_nuevo": False, "hora": 14, "es_madrugada": False}
    nombres = {f["factor"] for f in cliente.post("/predict", json=tx, headers=CLAVE).json()["factores"]}
    assert nombres and not nombres & {"es_internacional", "es_comercio_nuevo", "hora"}


def test_score_respeta_umbrales_del_backend(cliente):
    info = cliente.get("/model/info", headers=CLAVE).json()
    from app.main import registro
    from app.modelo import a_score
    m = registro.activo
    assert a_score(info["umbral_alerta_probabilidad"], m, 0.6, 0.85) == pytest.approx(0.6, abs=1e-3)
    assert a_score(m.umbral_critico, m, 0.6, 0.85) == pytest.approx(0.85, abs=1e-3)


def test_modelo_cumple_meta_95(cliente):
    met = cliente.get("/model/info", headers=CLAVE).json()["metricas"]
    assert met["recall"] >= 0.95
    assert met["accuracy"] >= 0.95


def test_train_sin_etiquetas_rechazado(cliente):
    assert cliente.post("/train", json={"muestras": [NORMAL]}, headers=CLAVE).status_code == 400


def test_train_con_feedback_de_analistas(cliente):
    muestras = []
    for i in range(40):
        base = FRAUDE if i % 2 else NORMAL
        muestras.append({**base, "transaccion_id": f"FB-{i}", "es_fraude": bool(i % 2),
                         "rol_etiquetador": "SUPERVISOR" if i % 5 == 0 else "ANALISTA"})
    r = cliente.post("/train", json={"muestras": muestras}, headers=CLAVE)
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    assert cuerpo["muestras_reales"] == 40
    assert cuerpo["recall"] >= 0.95
    assert cliente.get("/health").json()["version_modelo"] == cuerpo["version"]
