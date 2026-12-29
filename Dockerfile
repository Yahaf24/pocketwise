# How a host such as Railway installs and starts PocketWise: the pages and the accounts server together.
# Settings it needs: DATABASE_URL (secret, only in the host's settings) and TRUST_PROXY=1 when behind the host's proxy.
# Pre-deploy Command, in Railway's settings: python -m app.migrate   (adds new tables before a new version starts)
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend backend
COPY frontend frontend
WORKDIR /app/backend
USER nobody
CMD exec gunicorn "app:create_app()" --bind "0.0.0.0:${PORT:-8000}" --workers 1 --threads 8
