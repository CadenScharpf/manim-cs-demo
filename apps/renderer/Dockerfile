# syntax=docker/dockerfile:1
FROM ghcr.io/astral-sh/uv:0.11.25 AS uv

FROM python:3.12-slim-bookworm AS base
COPY --from=uv /uv /usr/local/bin/uv
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg fonts-dejavu-core gcc git libcairo2-dev libpango1.0-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS dependencies
COPY apps/renderer/pyproject.toml apps/renderer/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then \
        cat /etc/ssl/certs/ca-certificates.crt /run/secrets/build_ca >/tmp/build-ca.crt; \
        export GIT_SSL_CAINFO=/tmp/build-ca.crt SSL_CERT_FILE=/tmp/build-ca.crt; \
    fi && uv sync --locked --no-dev --no-install-project && rm -f /tmp/build-ca.crt

FROM base AS runtime
ENV PATH=/app/.venv/bin:$PATH
RUN groupadd --gid 10001 renderer && useradd --uid 10001 --gid 10001 --create-home renderer \
    && mkdir -p /media/jobs /media/published && chown -R renderer:renderer /media \
    && chmod 755 /media /media/published && chmod 700 /media/jobs
COPY --from=dependencies /app/.venv /app/.venv
COPY packages/contracts/render-v1.json /app/contract.json
COPY apps/web/src/renderer-revision.json /app/renderer-revision.json
COPY apps/renderer/renderer /app/renderer
USER renderer
CMD ["python", "-m", "renderer.worker"]

FROM dependencies AS test
COPY apps/renderer/renderer /app/renderer
COPY apps/renderer/tests /app/tests
COPY packages/contracts/render-v1.json /app/contract.json
COPY packages/contracts/fixtures.json /app/fixtures.json
RUN --mount=type=cache,target=/root/.cache/uv --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then \
        cat /etc/ssl/certs/ca-certificates.crt /run/secrets/build_ca >/tmp/build-ca.crt; \
        export GIT_SSL_CAINFO=/tmp/build-ca.crt SSL_CERT_FILE=/tmp/build-ca.crt; \
    fi && uv sync --locked --no-install-project && rm -f /tmp/build-ca.crt
CMD ["uv", "run", "--no-sync", "python", "-m", "pytest", "-q"]
