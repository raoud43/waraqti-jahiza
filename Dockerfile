# Render free tier: built React + FastAPI, ONNX inference (no torch).
FROM node:20-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ ./app/
COPY models/best.onnx ./models/best.onnx
COPY samples/ ./samples/
COPY --from=frontend /build/dist ./frontend/dist
ENV PORT=10000
EXPOSE 10000
CMD ["python", "app/server.py"]
