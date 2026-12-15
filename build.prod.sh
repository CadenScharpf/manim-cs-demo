#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
compose=(docker compose --env-file "${MANIMCS_ENV_FILE:-.env}" -f docker-compose.yml)
if [[ ${1:-} == --ingress ]]; then
  compose+=(-f docker-compose.ingress.yml)
  shift
fi
exec "${compose[@]}" up -d --build --wait "$@"
