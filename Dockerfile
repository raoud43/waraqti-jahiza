# Render free tier: built React + FastAPI, ONNX inference only (no torch).
FROM node:20-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ ./app/
COPY models/ ./models/
COPY reports/*.json ./reports/
RUN cat models/trocr/encoder.onnx.part-* > models/trocr/encoder.onnx && cat models/trocr/decoder.onnx.part-* > models/trocr/decoder.onnx && rm models/trocr/*.part-*
COPY --from=frontend /build/dist ./frontend/dist
ENV PORT=10000
EXPOSE 10000
CMD ["python", "app/server.py"]
