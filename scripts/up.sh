#!/usr/bin/env bash
# Sobe o produto (build + banco + seed) com um unico comando. Web e API: http://localhost:3000
set -euo pipefail
cd "$(dirname "$0")/.."

if ! docker info >/dev/null 2>&1; then
  echo "ERRO: o daemon do Docker nao esta ativo." >&2
  exit 1
fi

docker compose up -d --build --wait --remove-orphans

echo
echo "Catraca no ar:"
echo "  WEB (vitrine e area do organizador): http://localhost:3000"
echo "  API de parceiros:                    http://localhost:3000/api/partner  (X-Api-Key: catraca-partner-key-dev)"
echo "  Organizador A: organizador.a@catraca.test / organizador-a-123"
echo "  Organizador B: organizador.b@catraca.test / organizador-b-123"
echo "  Participante:  participante@catraca.test  / participante-123"
