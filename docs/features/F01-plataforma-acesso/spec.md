# Spec — F01 Plataforma e acesso

Wave 1. Provê a base sobre a qual todas as outras features se registram. Consome: nada.

## Decisões técnicas

- Estrutura, config e interfaces: `docs/architecture.md` (fonte de verdade). A F01 implementa `src/core/*`, `src/app.js`,
  `src/server.js`, `src/features/index.js` e `src/features/access`.
- **Router próprio** (`core/http`): padrões com `:param`, corpo JSON ou `application/x-www-form-urlencoded` (limite 100 KB),
  helpers `html/json/redirect`, `requireRole`. Handlers que lançam erro viram 500 sem vazar stack.
- **Banco**: `node:sqlite` `DatabaseSync`; esquema de `docs/architecture.md` criado de forma idempotente
  (`CREATE TABLE IF NOT EXISTS`) no `createApp`. `app.tx(fn)` = `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`. `PRAGMA foreign_keys=ON`, `busy_timeout=5000`.
- **Senhas**: `crypto.scrypt` com salt aleatório (`salt:hash` em hex), comparação `timingSafeEqual`. Mínimo 6 caracteres.
- **Sessão**: cookie `catraca_sid` = `userId.expiraEmMs.hmacSha256`, `HttpOnly; SameSite=Lax; Path=/`, 7 dias. Sem tabela de sessão
  (estado zero no servidor; sobrevive a reinício). Logout limpa o cookie.
- **Seed** (`access/seed.js`, idempotente por `INSERT ... ON CONFLICT(email) DO NOTHING`):
  organizador A `organizador.a@catraca.test` / `organizador-a-123`, organizador B `organizador.b@catraca.test` / `organizador-b-123`,
  participante `participante@catraca.test` / `participante-123`. Roda no boot se `SEED != 0`.
- **Layout** (`core/html.js`): `layout({title, user, body})` com navegação (Vitrine, Meus ingressos, Área do organizador, Entrar/Sair), `esc()` para escapar tudo.
- **Harness**: `Dockerfile` (`node:24-alpine`, `COPY`, `CMD node src/server.js`), `docker-compose.yml` (serviço `web`, porta 3000, volume nomeado `catraca-data` em `/data`, healthcheck em `/health`),
  `scripts/up.sh` (`docker compose up -d --build --wait` e imprime endereços/credenciais), `scripts/down.sh` (`docker compose down --remove-orphans`),
  `scripts/gates.sh` (roda `node --test` dentro de container `node:24-alpine` com o repositório montado; sem Docker usa o Node local; falha se algum teste falhar).
  `down.sh` não remove o volume de dados (a seed idempotente prova o re-subir); `scripts/reset.sh` remove também o volume.
- `AGENTS.md` (porta de entrada) e `CLAUDE.md` (aponta para AGENTS.md).

## Critérios cobertos

F01-A1..A8, e é a base de X-F02-F01-*, X-F03-F01-1, X-F04-F01-1.
