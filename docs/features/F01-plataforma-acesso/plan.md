# Plano — F01 Plataforma e acesso

1. **Núcleo**: `core/config`, `core/ids`, `core/money`, `core/db` (esquema + `tx`), `core/html`, `core/http` (router, parse, `requireRole`).
2. **App e servidor**: `app.js` (`createApp`, ciclo de vida, `handle`), `features/index.js`, `server.js`, `GET /health`.
3. **Acesso**: senha/sessão, `/signup`, `/login`, `/logout`, seed idempotente, usuário em `ctx.user`.
4. **Testes** (`test/access.test.js`, `test/core.test.js`): signup/login/logout, duplicado, guarda por papel (302/403/200), seed 2x, `/health`.
5. **Harness**: `Dockerfile`, `docker-compose.yml`, `scripts/{up,down,gates,reset}.sh`, `package.json` (`npm test`), `.dockerignore`.
6. **Docs de entrada**: `AGENTS.md`, `CLAUDE.md`, README (seção como rodar).
7. Rodar gates e subir/derrubar/subir.
