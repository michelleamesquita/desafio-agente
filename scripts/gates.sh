#!/usr/bin/env bash
# Gates do projeto: testes automatizados (node:test) + checagem de estado. Sai com codigo != 0 se algo falhar.
# Usa um container node:24-alpine quando o Docker esta ativo; senao, o Node local (>= 24).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${GATES_LOCAL:-}" ] || ! docker info >/dev/null 2>&1; then
  echo "[gates] Node local: $(node -v)"
  node --disable-warning=ExperimentalWarning --test "test/**/*.test.js"
else
  echo "[gates] container node:24-alpine"
  docker run --rm -v "$PWD":/app -w /app node:24-alpine \
    node --disable-warning=ExperimentalWarning --test "test/**/*.test.js"
fi
echo "[gates] OK"
