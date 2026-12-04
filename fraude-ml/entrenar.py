"""Entrena el modelo inicial desde la consola y muestra sus métricas.

Uso:  .venv/Scripts/python entrenar.py
"""
import json

from app.modelo import Registro, cumple_meta

if __name__ == "__main__":
    m = Registro().reentrenar([])
    ok, motivo = cumple_meta(m)
    print(json.dumps(m.info(), indent=2, ensure_ascii=False))
    print("\nMeta 95 % alcanzada" if ok else f"\nNo alcanza la meta: {motivo}")
