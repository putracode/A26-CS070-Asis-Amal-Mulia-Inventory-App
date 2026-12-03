FROM python:3.11-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    CHATBOT_DB_PATH=/data/chatbot_sessions.db
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/ai-service
COPY ai-service/requirements.txt ./
RUN pip install -r requirements.txt
COPY data-science/processed /app/data-science/processed
COPY ai-service/ ./
RUN mkdir -p /data
EXPOSE 8000

FROM base AS dev
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

FROM base AS prod
RUN useradd --create-home --uid 1000 app && chown app /data
USER app
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
