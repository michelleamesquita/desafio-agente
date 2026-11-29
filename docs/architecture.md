# Arquitetura compartilhada

Documento de referência para todas as specs. Ele fixa as **interfaces entre features**: é o que
permite que features implementadas em paralelo se encontrem sem surpresa.

## Stack

- **Node.js 24 (LTS) sem dependências npm.** `node:http`, `node:sqlite` (SQLite embutido), `node:crypto`, `node:test`.
  Nada de `npm install`: o clone sobe sem rede de pacotes e sem build.
- **SQLite** (arquivo em `DB_PATH`, padrão `/data/catraca.db` no container). Um único processo Node
  é dono do banco; as transações usam `BEGIN IMMEDIATE`.
- **Docker Compose** para subir (`scripts/up.sh`), derrubar (`scripts/down.sh`) e rodar gates (`scripts/gates.sh`).
- HTML renderizado no servidor (formulários simples, sem JS obrigatório). A API de parceiros é JSON.

## Configuração (variáveis de ambiente)

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | porta única de web **e** API (`$WEB` = `$API` = `http://localhost:3000`) |
| `DB_PATH` | `/data/catraca.db` | arquivo SQLite (`:memory:` nos testes) |
| `GATEWAY_MODE` | `simulated` | único modo implementado; nenhuma chave real |
| `GATEWAY_DELAY_SCALE` | `1` | multiplica os atrasos do gateway (testes usam `0.01`); **o modo padrão segue o brief** |
| `PARTNER_API_KEY` | `catraca-partner-key-dev` | chave de parceiro |
| `SESSION_SECRET` | constante de desenvolvimento | assinatura do cookie de sessão |
| `SEED` | `1` | roda a seed (idempotente) no boot |

## Estrutura

```
src/server.js            boot: config -> createApp -> seed -> listen
src/app.js               createApp(config): db, router, services, hooks, ciclo de vida
src/core/                http (router/helpers), html (layout/escape), db (schema), money, ids, config
src/features/index.js    lista ordenada dos módulos de feature (um por linha)
src/features/<nome>/     index.js (register) + arquivos da feature
test/<nome>.test.js      testes da feature (node:test)
```

### Contrato de módulo de feature

```js
module.exports = { name: 'events', register(app) { /* rotas, serviços, hooks */ } };
```

`app` expõe:

- `app.config`, `app.db` (`DatabaseSync`), `app.tx(fn)` (transação síncrona `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`);
- `app.router.add(method, pattern, handler)` — padrões como `/organizer/events/:id`;
- `app.services` — registro de serviços (`app.services.events = {...}`);
- `app.hooks.managePanels` — array de `{ order, render(ctx, event, state) -> html }` para a página de gestão;
- `app.onStart` / `app.onStop` — arrays de funções (ex.: o agendador do gateway);
- `app.start()` (roda `onStart`, idempotente), `app.handle(req, res)`, `app.listen(port, host)` (chama `start`; `port` 0 = efêmera, lida em `app.port`), `app.close()` (roda `onStop`, fecha servidor e banco);
- `createApp(overrides)` aceita as chaves de `core/config.js` (`dbPath`, `gatewayDelayScale`, `partnerApiKey`, `seed`, ...) por cima do ambiente;
- `ctx.body` é sempre um objeto (JSON ou formulário) ou `null` com `ctx.bodyInvalid === true` quando o JSON é malformado;
- `router.add` com método+padrão repetido **substitui** a rota anterior (a última registrada vence; ex.: a vitrine da F04 substitui a home provisória da F01);
- `test/helpers.js`: `startApp(overrides)` (app em memória, porta efêmera, gateway ×0.02), `Client` com cookie jar, `futureLocal(days)`.

`src/features/index.js` lista os módulos na ordem de registro. **Cada feature adiciona uma linha nesse arquivo**
(é o ponto onde merges paralelos podem conflitar; a resolução é manter todas as linhas).

### Handlers

`handler(ctx)` (pode ser `async`) devolve `html(status, body)`, `json(status, obj)` ou `redirect(location)` (de `core/http`).
`ctx` tem `req`, `method`, `path`, `params`, `query`, `body` (JSON ou formulário já parseado), `user`
(`null` ou `{ id, name, email, role }`), `app`. Guarda de acesso: `requireRole(role, handler)` (de `core/http`),
que redireciona o visitante para `/login` (302) e responde 403 ao usuário de outro papel.

## Modelo de dados (fixado pela F01)

```sql
users(id TEXT PK, name TEXT, email TEXT UNIQUE COLLATE NOCASE, password_hash TEXT,
      role TEXT CHECK(role IN ('participant','organizer')), created_at INTEGER)
events(id TEXT PK, organizer_id TEXT REFERENCES users(id), name TEXT, location TEXT,
       starts_at INTEGER /* epoch ms */, capacity INTEGER, price_cents INTEGER,
       status TEXT CHECK(status IN ('draft','published','cancelled')) DEFAULT 'draft',
       created_at INTEGER, cancelled_at INTEGER)
tickets(id TEXT PK, code TEXT UNIQUE, event_id TEXT REFERENCES events(id), user_id TEXT NULL,
        buyer_email TEXT, channel TEXT CHECK(channel IN ('web','partner')),
        price_cents INTEGER /* preço pago, congelado na compra */,
        status TEXT CHECK(status IN ('pending','confirmed','declined','cancelled','refunded')),
        checked_in INTEGER DEFAULT 0, checked_in_at INTEGER,
        gateway_outcome TEXT /* 'approved'|'declined' */, gateway_due_at INTEGER /* epoch ms */,
        created_at INTEGER)
INDEX tickets(event_id, status), tickets(user_id), tickets(status, gateway_due_at)
```

IDs: `evt_` / `tkt_` / `usr_` + 8 caracteres base36. Código de ingresso: 8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
Datas: `starts_at` em epoch ms; formulários usam `datetime-local` interpretado em `-03:00`; a API devolve ISO 8601 com `-03:00`.
Helpers: `core/dates.js` (`toIsoBr`, `formatBr`, `toLocalInput`, `parseDateTime`), `core/money.js` (`formatBRL`, `parsePriceToCents`).
Dinheiro: sempre inteiro em centavos; exibição `R$ 1.234,56` (espaço comum).

## Serviços (interfaces entre features)

Objeto **evento**: `{ id, organizerId, name, location, startsAt, capacity, priceCents, status, createdAt, cancelledAt }`.
Objeto **ingresso**: `{ id, code, eventId, userId, buyerEmail, channel, priceCents, status, checkedIn, createdAt }`.

| Serviço | Provido por | Assinaturas |
|---|---|---|
| `events` | F02 | `create(orgId, input)`, `update(orgId, id, input)`, `publish(orgId, id)` → `{ok:true,event}` \| `{ok:false,errors:{campo:msg}}`; `get(id)`, `getOwned(orgId, id)`, `listByOrganizer(orgId)`, `listPublished()`, `occupiedSeats(id)`, `availableSeats(id)`, `renderManagePage(ctx, event, state)` |
| `purchasing` | F03 | `purchase({eventId, buyerEmail, cardNumber, channel, userId})` → `{ok:true,ticket}` \| `{ok:false,error:'invalid_request'\|'event_not_available'\|'sold_out'}`; `getTicket(id)`, `getTicketByCode(code)`, `listByUser(userId)`, `resolveDue(nowMs)`, `statusLabel(status)`, `gateway.decide(cardNumber)` |
| `checkin` | F06 | `attempt(eventId, code)` → `{result:'ok'\|'invalid'\|'cancelled'\|'unconfirmed'\|'used', message}` |
| `cancellation` | F07 | `cancel(orgId, eventId)` → `{ok:true}` \| `{ok:false,error}` |
| `dashboard` | F08 | `compute(eventId)` → `{confirmed, pending, checkins, availableSeats, revenueCents, refunded}` |

Rótulos de status: `pending` pendente · `confirmed` confirmado · `declined` recusado · `cancelled` cancelado · `refunded` estornado.
`checkedIn` é campo à parte, nunca um status.

## Rotas

| Rota | Feature |
|---|---|
| `GET /health`, `GET/POST /signup`, `GET/POST /login`, `POST /logout` | F01 |
| `GET /organizer`, `GET/POST /organizer/events/new`, `GET /organizer/events/:id`, `POST /organizer/events/:id/edit`, `POST /organizer/events/:id/publish` | F02 |
| `GET /`, `GET /events/:id`, `POST /events/:id/buy`, `GET /my-tickets` | F04 |
| `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` | F05 |
| `POST /organizer/events/:id/checkin` | F06 |
| `POST /organizer/events/:id/cancel` | F07 |

## Concorrência (R07) e gateway assíncrono (R08/R11)

- A compra roda em **uma transação `BEGIN IMMEDIATE`** que conta as vagas ocupadas e insere o ingresso. O SQLite serializa
  escritores, então nem processos concorrentes ultrapassam a lotação. A prova é um teste com vários processos filho.
- A resposta do gateway é **decidida na compra** (`gateway_outcome` + `gateway_due_at`, persistidos). Um agendador
  (`setInterval`, 250 ms) chama `resolveDue(now)`, que faz
  `UPDATE ... SET status = :novo WHERE id = :id AND status = 'pending'`.
  Como só toca ingressos ainda `pending`, o cancelamento do evento vence qualquer resposta tardia, e um restart do
  servidor não perde pendentes (o agendador os retoma pelo `gateway_due_at`).

## Processo de entrega

PRD → spec/plano/contrato por feature → implementação por agente em branch/worktree → PR → avaliação por agente de contexto
separado (relatório novo e imutável em `docs/features/<F>/reports/`) → correção e reavaliação se reprovar → merge.
O estado vive em `state/project-state.json`.
