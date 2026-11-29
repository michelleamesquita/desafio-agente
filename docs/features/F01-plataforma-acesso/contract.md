# Contrato — F01 Plataforma e acesso

## Pré-requisitos de ambiente

- Linux/macOS com Git, Docker (daemon ativo) e Node 24. Clone limpo (ou worktree) do commit avaliado.
- Itens marcados *(sem Docker)* usam `PORT=4011 DB_PATH=$(mktemp -d)/c.db node src/server.js &` e `curl` em `http://localhost:4011`.
- Itens que dependem de Docker só podem ser reprovados/aprovados com o daemon ativo; se estiver inativo, o item é `BLOQUEADO` (não aprovado).

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | `./scripts/up.sh` em clone limpo; depois `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health` e `curl -s http://localhost:3000/` | script termina com código 0; `/health` 200; `/` responde 200 (HTML) |
| C02 | Após C01, login com as 3 contas da seed (POST `/login`, ver README); `./scripts/down.sh`; `curl http://localhost:3000/health`; `docker ps -q --filter label=com.docker.compose.project=catraca` e `docker compose ps -q`; `./scripts/up.sh` de novo; login de novo | após down: conexão recusada e nenhum container; 2º up sem erro; logins continuam 302 para a área certa |
| C03 | `./scripts/gates.sh; echo $?` (clone em qualquer pasta, inclusive fora de `$HOME`/`/tmp`); depois quebrar um teste de propósito e rodar de novo | testes executados (`ℹ tests N` com N > 0), `[gates] OK` e código 0; com teste quebrado, código ≠ 0; se nenhum teste rodar, o script falha |
| C04 | `grep -R -i -E "api[_-]?key|secret" src/features/purchasing 2>/dev/null` e subir sem nenhuma variável de ambiente de pagamento; `docker compose config` | nenhum requisito de chave de pagamento; `GATEWAY_MODE` padrão `simulated` em `src/core/config.js` |
| C05 | Rodar a seed duas vezes (reiniciar o servidor com o mesmo `DB_PATH`) e `sqlite`/script: `node -e` contando `users` por papel | 2 organizadores + 1 participante exatos, sem duplicar e sem erro |
| C06 | `curl -i -c jar -d "name=Ana&email=ana@x.test&password=segredo1" localhost:4011/signup`; login com a conta; `POST /logout`; repetir signup com o mesmo e-mail | signup 302 e cookie `catraca_sid`; login 302; logout limpa cookie; e-mail repetido responde 4xx com mensagem e não cria 2ª conta |
| C07 | `curl -i localhost:4011/organizer` (visitante); com cookie de participante; com cookie de organizador (login da seed) | 302 → `/login`; 403 (sem dados); 200 (a rota é um placeholder da F01 até a F02 substituí-la); login do organizador leva a `/organizer` com 200 |
| C08 | Ler `AGENTS.md` e `CLAUDE.md` | `AGENTS.md` cita `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh` e o mapa dos artefatos; `CLAUDE.md` aponta para `AGENTS.md` |
| C09 | `npm test` na raiz (Node 24) | todos os testes passam (contagem > 0, 0 falhas) |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F01-A1 | C01 |
| F01-A2 | C02 |
| F01-A3 | C03, C09 |
| F01-A4 | C04 |
| F01-A5 | C05 |
| F01-A6 | C06 |
| F01-A7 | C07 |
| F01-A8 | C08 |
