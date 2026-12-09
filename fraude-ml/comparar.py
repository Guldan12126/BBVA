"""Compara XGBoost con las reglas estáticas (línea base) y con otros modelos, sobre los mismos datos.

Uso:  .venv/Scripts/python comparar.py
No guarda ni activa ningún modelo.
"""
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from app import config, sinteticos
from app.features import CATEGORICAS, COLUMNAS, matriz
from app.modelo import _nuevo_estimador, _umbral_alerta, evaluar, particionar

# Reglas iniciales del backend (DataInitializer.java): (columna, condición, peso)
REGLAS = [
    ("monto", lambda v: v > 5000, 0.20),
    ("ratio_monto_promedio", lambda v: v > 4, 0.30),
    ("distancia_ubicacion_habitual_km", lambda v: v > 500, 0.25),
    ("transacciones_ultima_hora", lambda v: v >= 4, 0.20),
    ("hora", lambda v: v < 5, 0.15),
    ("riesgo_categoria", lambda v: v >= 0.45, 0.15),
]


def puntaje_reglas(x: np.ndarray) -> np.ndarray:
    total = sum(peso * cond(x[:, COLUMNAS.index(col)]) for col, cond, peso in REGLAS)
    return np.minimum(total, 1.0)


def con_codificacion(modelo):
    cat = [COLUMNAS.index(c) for c in CATEGORICAS]
    num = [i for i in range(len(COLUMNAS)) if i not in cat]
    return make_pipeline(ColumnTransformer([("cat", OneHotEncoder(handle_unknown="ignore"), cat),
                                            ("num", StandardScaler(), num)]), modelo)


def main() -> None:
    muestras, y = sinteticos.generar(config.MUESTRAS_SINTETICAS, semilla=42)
    x = matriz(muestras)
    ent, val, pru = particionar(y, np.zeros(len(y), dtype=bool))

    reglas = puntaje_reglas(x[pru])
    resultados = {
        "Reglas: se cumple al menos una": evaluar(y[pru], reglas, 0.01),
        "Reglas: puntaje >= 0.70": evaluar(y[pru], reglas, 0.70 - 1e-9),
    }
    modelos = {
        "Regresión Logística": con_codificacion(LogisticRegression(max_iter=2000, class_weight="balanced")),
        # SVM no da probabilidades por sí solo: se calibra igual que XGBoost
        "SVM": con_codificacion(CalibratedClassifierCV(SVC(kernel="rbf", class_weight="balanced"),
                                                       method="sigmoid", cv=3, ensemble=False)),
        "KNN (15 vecinos)": con_codificacion(KNeighborsClassifier(n_neighbors=15, weights="distance")),
        "Árbol de Decisión": con_codificacion(DecisionTreeClassifier(max_depth=8, min_samples_leaf=20,
                                                                    class_weight="balanced", random_state=7)),
        "Random Forest": con_codificacion(RandomForestClassifier(n_estimators=300, min_samples_leaf=3,
                                                                 class_weight="balanced", n_jobs=-1, random_state=7)),
        "XGBoost": _nuevo_estimador(y[ent]),
    }
    for nombre, modelo in modelos.items():
        modelo.fit(x[ent], y[ent])
        # Mismo criterio para todos: el umbral se elige en validación para detectar >= 96 % de los fraudes
        umbral = _umbral_alerta(y[val], modelo.predict_proba(x[val])[:, 1], config.META_RECALL + config.MARGEN_RECALL)
        resultados[nombre] = evaluar(y[pru], modelo.predict_proba(x[pru])[:, 1], umbral)

    print(f"{len(pru)} transacciones sintéticas de prueba, {int(y[pru].sum())} fraudes\n")
    print(f"{'':<32}{'Recall':>8}{'Precisión':>11}{'F1':>8}{'AUC':>8}{'FP':>7}{'FN':>6}")
    for nombre, m in resultados.items():
        print(f"{nombre:<32}{m['recall']:>8.1%}{m['precision']:>11.1%}{m['f1_score']:>8.1%}{m['auc_roc']:>8.4f}"
              f"{m['falsos_positivos']:>7}{m['falsos_negativos']:>6}")
    base = resultados["Reglas: se cumple al menos una"]["falsos_positivos"]
    print(f"\nReducción de falsos positivos frente a la línea base (al menos una regla): "
          f"{1 - resultados['XGBoost']['falsos_positivos'] / base:.1%}")


if __name__ == "__main__":
    main()
