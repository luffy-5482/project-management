FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Create non-root user for runtime security.
RUN addgroup --system app && adduser --system --ingroup app app

COPY requirements.txt requirements-dev.txt ./
RUN pip install --upgrade pip && pip install -r requirements-dev.txt

COPY alembic.ini pytest.ini ./
COPY alembic ./alembic
COPY app ./app
COPY tests ./tests

RUN mkdir -p /app/uploads && chown -R app:app /app
USER app

EXPOSE 8000

# Run Alembic baseline migrations and idempotent admin seed before starting Uvicorn.
CMD ["sh", "-c", "alembic upgrade head && python -m app.core.seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
