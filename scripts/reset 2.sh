#!/usr/bin/env bash
# Derruba tudo e apaga o volume de dados (banco zerado na proxima subida).
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans --volumes
