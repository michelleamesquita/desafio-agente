# Catraca

MVP de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construído **em modo agente**:
brief → PRD → spec/plano/contrato por feature → implementação por agentes (com uma wave paralela) → avaliação por agentes independentes → fluxo do avaliador na `main`.

## Como rodar

Pré-requisitos: **Docker** (com Compose v2) e **Git**. Nenhuma outra dependência: o produto não usa pacotes npm.

```bash
git clone https://github.com/michelleamesquita/desafio-agente.git && cd desafio-agente

./scripts/up.sh      # sobe tudo (build, banco, seed) e imprime endereços e credenciais
./scripts/down.sh    # derruba tudo que a subida iniciou (containers e rede)
./scripts/gates.sh   # roda os gates: testes automatizados (node:test); falha se nenhum teste rodar
```

Extras: `./scripts/reset.sh` (derruba e apaga o volume de dados) · `./scripts/e2e.sh` (o Fluxo do avaliador completo, passos 1–17, com os tempos reais do gateway — leva cerca de 3 minutos).
Sem Docker, em dev: `PORT=3000 DB_PATH=./data/dev.db node src/server.js` (Node 24).

## Endereços

| | |
|---|---|
| `$WEB` (vitrine e área do organizador) | http://localhost:3000 |
| `$API` (API de parceiros: `/api/partner/*`) | http://localhost:3000 |

## Credenciais (seed idempotente, carregada em todo boot)

| Quem | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.test` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.test` | `organizador-b-123` |
| Participante | `participante@catraca.test` | `participante-123` |
| Chave de parceiro (`X-Api-Key`) | `catraca-partner-key-dev` | — |

O gateway de pagamento é **simulado** (modo padrão, nenhuma chave real): final `0001` aprova em 2–5 s, `0002` recusa em 2–5 s, `0003` aprova em 30–40 s, `0004` recusa em 30–40 s, qualquer outro final recusa em 2–5 s. Cartão com 16 dígitos, ex.: `4000000000000001`.

```bash
KEY=catraca-partner-key-dev; API=http://localhost:3000
curl -s -H "X-Api-Key: $KEY" $API/api/partner/events
```

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (features, dependências, grafo, waves, critérios de aceite e cross-feature, fora de escopo, cobertura de R01–R13) | [`docs/prd.md`](docs/prd.md) |
| Arquitetura e interfaces entre features | [`docs/architecture.md`](docs/architecture.md) |
| Estado do projeto (status e relatório mais recente por feature) | [`state/project-state.json`](state/project-state.json) |
| Porta de entrada dos agentes (comandos, regras, mapa) | [`AGENTS.md`](AGENTS.md) (e [`CLAUDE.md`](CLAUDE.md), que aponta para ele) |
| Relatório do Fluxo do avaliador na `main` | [`docs/reports/`](docs/reports/) |
| Harness | [`scripts/`](scripts), [`Dockerfile`](Dockerfile), [`docker-compose.yml`](docker-compose.yml), seed em [`src/features/access/seed.js`](src/features/access/seed.js) |

Cada feature tem `spec.md`, `plan.md`, `contract.md` e `reports/` (relatórios de avaliação, um arquivo novo por avaliação):

| ID | Feature | Wave | Pasta | PR |
|---|---|---|---|---|
| F01 | Plataforma e acesso | 1 | [`docs/features/F01-plataforma-acesso`](docs/features/F01-plataforma-acesso) | [#1](https://github.com/michelleamesquita/desafio-agente/pull/1) |
| F02 | Eventos e vagas | 2 | [`docs/features/F02-eventos-vagas`](docs/features/F02-eventos-vagas) | [#2](https://github.com/michelleamesquita/desafio-agente/pull/2) |
| F03 | Compra e gateway | 3 | [`docs/features/F03-compra-gateway`](docs/features/F03-compra-gateway) | [#3](https://github.com/michelleamesquita/desafio-agente/pull/3) |
| F04 | Vitrine e Meus ingressos | 4 (paralela) | [`docs/features/F04-vitrine-ingressos`](docs/features/F04-vitrine-ingressos) | [#4](https://github.com/michelleamesquita/desafio-agente/pull/4) |
| F05 | API de parceiros | 4 (paralela) | [`docs/features/F05-api-parceiros`](docs/features/F05-api-parceiros) | [#5](https://github.com/michelleamesquita/desafio-agente/pull/5) |
| F06 | Check-in | 4 (paralela) | [`docs/features/F06-checkin`](docs/features/F06-checkin) | [#6](https://github.com/michelleamesquita/desafio-agente/pull/6) |
| F07 | Cancelamento | 5 (paralela) | [`docs/features/F07-cancelamento`](docs/features/F07-cancelamento) | [#7](https://github.com/michelleamesquita/desafio-agente/pull/7) |
| F08 | Painel | 5 (paralela) | [`docs/features/F08-painel`](docs/features/F08-painel) | [#8](https://github.com/michelleamesquita/desafio-agente/pull/8) |

### PRs das waves paralelas

Duas waves foram implementadas em paralelo, cada feature por um agente diferente, em **worktrees e branches separados**, integradas por PR (merge commit, para a lista de commits ficar visível nos PRs). Os conflitos de merge em `src/features/index.js` (todas as features acrescentam uma linha ali) foram reais e resolvidos mantendo todas as linhas.

| Wave | PR | Primeiro commit do PR | Último commit do PR |
|---|---|---|---|
| 4 | [#4 F04](https://github.com/michelleamesquita/desafio-agente/pull/4) | `436f6fe` 09:48:40 | `14fea68` 10:02:53 |
| 4 | [#5 F05](https://github.com/michelleamesquita/desafio-agente/pull/5) | `538cfea` 09:48:45 | `e75443d` 10:06:49 |
| 4 | [#6 F06](https://github.com/michelleamesquita/desafio-agente/pull/6) | `d0c5c29` 09:48:44 | `13134ba` 10:02:58 |
| 5 | [#7 F07](https://github.com/michelleamesquita/desafio-agente/pull/7) | `8771b33` 10:08:05 | `20e5dc8` 10:17:28 |
| 5 | [#8 F08](https://github.com/michelleamesquita/desafio-agente/pull/8) | `598a53a` 10:08:25 | `1e086ca` 10:17:28 |

(horários de 29/11/2026, -03:00). O primeiro commit de cada PR de uma wave é anterior ao último commit dos outros PRs da mesma wave.

## Decisões

**Stack e por quê.** Node 24 puro, **sem dependências npm**, `node:http` + `node:sqlite` (SQLite embutido) + `node:test`, HTML renderizado no servidor, tudo num container `node:24-alpine` com um volume para o arquivo do banco. A máquina do avaliador só tem Docker, Git e Node: sem `npm install`, sem build, sem serviço de banco para subir/derrubar, e a subida é um `docker compose up --build --wait` que só termina quando o `/health` responde. A seed é idempotente (`ON CONFLICT DO NOTHING`), então derrubar e subir de novo funciona sempre. Web e API compartilham a porta 3000.

**Como R07 foi garantida sob concorrência.** A compra é *uma* transação SQLite `BEGIN IMMEDIATE` que (1) lê o evento, (2) conta os ingressos `pending`+`confirmed` e (3) insere o novo ingresso. O SQLite tem um único escritor por vez, então duas compras nunca contam e inserem "em paralelo" — nem no mesmo processo, nem em processos distintos sobre o mesmo arquivo. A prova está em `test/purchasing.concurrency.test.js`: **6 processos Node distintos** abrem o mesmo arquivo de banco e, depois de uma barreira de tempo, disparam 30 tentativas em evento de lotação 5, em 3 rodadas — sempre exatamente 5 ok e 25 `sold_out`. Na ponta HTTP, `test/partner-api.test.js` faz 30 `fetch` simultâneos (duas rodadas), e `scripts/evaluator-flow.js` repete a rajada do passo 15 do brief (E4 e E5). Os avaliadores independentes ainda rodaram a rajada literal com `xargs -P 30` várias vezes.

**Como a resposta assíncrona do gateway foi implementada.** A compra responde na hora com o ingresso `pending` (já ocupando vaga). O gateway simulado **decide no momento da compra** o resultado e o atraso (`gateway_outcome` e `gateway_due_at`, gravados no banco). Um agendador (`setInterval` de 250 ms, iniciado no boot) aplica as respostas vencidas com `UPDATE ... SET status = ? WHERE id = ? AND status = 'pending'`. Consequências: (a) um reinício do servidor não perde pendentes (o agendador os retoma pelo `gateway_due_at`); (b) como só toca ingresso ainda `pending`, **o cancelamento do evento vence qualquer resposta tardia**: o cancelamento (uma transação) já terá movido confirmados para `refunded` e pendentes para `cancelled`, e o gateway não reescreve nada; (c) recusa libera a vaga automaticamente, pois vaga ocupada = `pending` + `confirmed`. `GATEWAY_DELAY_SCALE` (padrão `1`) só é alterada nos testes automatizados; o modo padrão segue a lista do brief.

**Como a avaliação foi isolada do implementador.** Cada feature foi avaliada contra o seu `contract.md` por um **subagente novo, de contexto vazio** (outra sessão do Cursor, sem acesso ao histórico do implementador), que cria um worktree descartável do commit avaliado, executa cada item do contrato (curl, scripts, testes, tempos reais) e escreve um relatório novo, com data, commit avaliado, ferramenta, modelo e veredito por item com evidência. Relatórios nunca são editados: reprovou ⇒ correção ⇒ **novo** relatório (F01 teve 2 avaliações, a 1ª reprovada em 3 itens; F05 teve 3 relatórios — dois avaliadores independentes na 1ª rodada, um deles com o item C07 bloqueado porque a vitrine ainda não existia na branch, o contrato foi ajustado e uma reavaliação aprovou). Nas waves paralelas, implementadores e avaliadores também são agentes diferentes. O fluxo completo do avaliador foi rodado por outro agente a partir de um clone limpo da `main` (ver [`docs/reports/`](docs/reports/)). O `state/project-state.json` aponta, por feature, para o relatório mais recente (conferido por teste automatizado: o caminho precisa existir).

## Regras do brief → onde estão

R01–R05: F02 · R05–R09: F03/F04/F05 · R10: F06 · R11: F07 (+ F03 `resolveDue`) · R12: F08 · R13: F01 (guarda por papel) + F02 (posse). A rastreabilidade completa (cada regra em pelo menos um critério) está no fim de [`docs/prd.md`](docs/prd.md).

## Layout do código

```
src/server.js · src/app.js          boot e composição
src/core/                           http (router, guardas), html, db (esquema), money, dates, ids, config
src/features/<nome>/                access, events, purchasing, storefront, partner-api, checkin, cancellation, dashboard
test/                               node:test (uma suíte por feature + concorrência multiprocesso + estado do projeto)
scripts/                            up, down, gates, reset, e2e, evaluator-flow, set-state
```
