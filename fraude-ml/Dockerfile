FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY entrenar.py .
# Modelos y feedback acumulado en un volumen para no perderlos al reiniciar
VOLUME ["/app/modelos", "/app/datos"]
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
