import os
import tempfile

# Antes de importar app: carpetas temporales y menos datos para que los tests sean rápidos
_tmp = tempfile.mkdtemp(prefix="fraude-ml-test-")
os.environ["CARPETA_MODELOS"] = os.path.join(_tmp, "modelos")
os.environ["CARPETA_DATOS"] = os.path.join(_tmp, "datos")
os.environ["MUESTRAS_SINTETICAS"] = "12000"
