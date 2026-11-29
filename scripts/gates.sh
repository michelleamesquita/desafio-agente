#!/usr/bin/env bash
# Gates do projeto: testes automatizados (node:test) + checagem de estado. Sai com codigo != 0 se algo falhar
# ou se NENHUM teste for executado. Usa container node:24-alpine quando o Docker esta ativo e consegue montar
# o repositorio; senao, o Node local (>= 24).
set -uo pipefail
cd "$(dirname "$0")/.."

CMD=(node --disable-warning=ExperimentalWarning --test "test/**/*.test.js")
OUT="$(mktemp)"
trap 'rm -f "$OUT"' EXIT

use_docker=0
if [ -z "${GATES_LOCAL:-}" ] && docker info >/dev/null 2>&1; then
  # o bind mount precisa enxergar o repositorio (ex.: /tmp pode nao ser compartilhado no macOS)
  if docker run --rm -v "$PWD":/app -w /app node:24-alpine test -f /app/test/helpers.js >/dev/null 2>&1; then
    use_docker=1
  fi
fi

if [ "$use_docker" = 1 ]; then
  echo "[gates] container node:24-alpine"
  docker run --rm -v "$PWD":/app -w /app node:24-alpine "${CMD[@]}" 2>&1 | tee "$OUT"
else
  echo "[gates] Node local: $(node -v)"
  "${CMD[@]}" 2>&1 | tee "$OUT"
fi
status=${PIPESTATUS[0]}

if [ "$status" -ne 0 ]; then echo "[gates] FALHOU (codigo $status)" >&2; exit "$status"; fi
if ! grep -Eq '^ℹ tests [1-9][0-9]*' "$OUT"; then echo "[gates] FALHOU: nenhum teste foi executado" >&2; exit 1; fi
echo "[gates] OK"
