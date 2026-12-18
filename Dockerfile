# Etapa 1: Compilar o frontend React com Vite
FROM node:22-slim AS frontend-builder
WORKDIR /frontend-react
COPY frontend-react/package*.json ./
RUN npm ci
COPY frontend-react/ ./
RUN npm run build

# Etapa 2: Backend Python + FastAPI servindo a API e o React compilado
FROM python:3.12-slim
WORKDIR /app

RUN pip install poetry && poetry config virtualenvs.create false

COPY pyproject.toml poetry.lock* /app/
RUN poetry install --no-root --no-interaction

COPY app /app/app
COPY --from=frontend-builder /frontend-react/dist /app/frontend-react/dist

ENV PORT=10000
EXPOSE 10000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
