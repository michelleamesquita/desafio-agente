#!/usr/bin/env bash
# Fluxo do avaliador completo (passos 1 a 17 do brief), a partir do diretorio atual (use um clone limpo da main):
#   up -> fluxo (passos 2-16, tempo real) -> gates -> down -> nada responde -> up de novo -> seed ainda vale -> down
set -uo pipefail
cd "$(dirname "$0")/.."

fail() { echo "E2E FALHOU: $*" >&2; ./scripts/down.sh >/dev/null 2>&1; exit 1; }

echo "== passo 1: subir"
./scripts/up.sh || fail "up.sh"

echo "== passos 2-16: fluxo com os tempos reais do gateway"
node scripts/evaluator-flow.js || fail "fluxo do avaliador"

echo "== passo 17: gates"
./scripts/gates.sh || fail "gates"

echo "== passo 17: derrubar"
./scripts/down.sh || fail "down.sh"
if curl -s -m 3 -o /dev/null http://localhost:3000/health; then fail "a porta 3000 ainda responde"; fi
if [ -n "$(docker ps -q --filter label=com.docker.compose.project=catraca)" ]; then fail "ainda ha container do projeto"; fi
echo "nada responde na porta 3000 e nenhum container do projeto continua rodando"

echo "== passo 17: subir de novo (seed idempotente)"
./scripts/up.sh || fail "segundo up.sh"
code=$(curl -s -o /dev/null -w "%{http_code}" -d "email=organizador.a@catraca.test&password=organizador-a-123" http://localhost:3000/login)
[ "$code" = "302" ] || fail "login da seed apos re-subir devolveu $code"
./scripts/down.sh >/dev/null 2>&1
echo "E2E OK"
