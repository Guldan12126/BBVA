"""Configuración por variables de entorno."""
import os
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent

API_KEY = os.getenv("IA_API_KEY", "clave-interna-bbva-ml")  # igual que app.ia.api-key del backend
CARPETA_MODELOS = Path(os.getenv("CARPETA_MODELOS", RAIZ / "modelos"))
CARPETA_DATOS = Path(os.getenv("CARPETA_DATOS", RAIZ / "datos"))

MUESTRAS_SINTETICAS = int(os.getenv("MUESTRAS_SINTETICAS", "30000"))

# Meta del proyecto: detectar al menos el 95 % de los fraudes
META_RECALL = float(os.getenv("META_RECALL", "0.95"))
META_ACCURACY = float(os.getenv("META_ACCURACY", "0.95"))
META_RECALL_REAL = float(os.getenv("META_RECALL_REAL", "0.90"))  # sobre decisiones de analistas
MARGEN_RECALL = float(os.getenv("MARGEN_RECALL", "0.01"))  # se apunta a 96 % en validación para asegurar 95 %
PRECISION_BLOQUEO = float(os.getenv("PRECISION_BLOQUEO", "0.97"))  # bloqueo automático solo si es casi seguro

# Valores por defecto si el backend no envía sus umbrales
UMBRAL_ALERTA = 0.70
UMBRAL_CRITICO = 0.90
