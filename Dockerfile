# Imagem base oficial do Python leve
FROM python:3.12-slim

# Define diretório de trabalho
WORKDIR /app

# Instala o Poetry
RUN pip install poetry

# Configura o Poetry para não criar ambiente virtual dentro do container (usa o do sistema)
RUN poetry config virtualenvs.create false

# Copia os arquivos de dependências
COPY pyproject.toml poetry.lock* /app/

# Instala as dependências sem dependências de desenvolvimento
RUN poetry install --no-root --no-interaction

# Copia o código da aplicação
COPY app /app/app
COPY frontend /app/frontend

# Porta que a API expõe
EXPOSE 8000

# Comando para rodar a aplicação
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]