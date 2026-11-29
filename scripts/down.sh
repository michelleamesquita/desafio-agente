#!/usr/bin/env bash
# Derruba tudo que a subida iniciou (containers e rede). Os dados (volume) sao mantidos; use scripts/reset.sh para apagar.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans
