FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV BOOYA_STATIC_EXPORT=1 NEXT_PUBLIC_API_BASE_URL=/api/v1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api.py database.py schema.sql ./
COPY --from=frontend /app/out ./out
USER 65534:65534
CMD ["sh", "-c", "exec uvicorn api:app --host 0.0.0.0 --port \"${PORT:-10000}\""]
