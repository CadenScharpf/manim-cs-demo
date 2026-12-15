#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
compose=(docker compose -f docker-compose.yml -f docker-compose.dev.yml)
"${compose[@]}" up -d --build gateway web renderer
if (($# == 0)); then set -- bash; fi
exec "${compose[@]}" exec web "$@"
