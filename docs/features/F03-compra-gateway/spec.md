# Spec — F03 Compra e gateway

Wave 3. Consome F01 (banco, `app.tx`, `onStart/onStop`) e F02 (`events.get`, `occupiedSeats`, `availableSeats`). Provê `app.services.purchasing`.
Não tem rotas HTTP: F04 (vitrine) e F05 (API) são os canais.

## Decisões técnicas

- `src/features/purchasing/{index,service,gateway,scheduler}.js`.
- **`purchase(input)`**, nesta ordem:
  1. validação (`invalid_request`): `eventId` string, `buyerEmail` com forma `x@y.z` (≤ 254), `cardNumber` string de exatamente 16 dígitos, `channel` ∈ `web|partner`;
  2. dentro de **uma** `app.tx` (`BEGIN IMMEDIATE`): lê o evento; se não existe, `draft` ou `cancelled` → `event_not_available`;
     `occupied >= capacity` → `sold_out`; senão insere o ingresso `pending` com `price_cents` do evento naquele instante, `code` único (retry em colisão do índice UNIQUE),
     `gateway_outcome` e `gateway_due_at = now + delay` vindos de `gateway.decide(cardNumber)`;
  3. retorna imediatamente `{ok:true, ticket}` (nunca espera o gateway).
- **Gateway simulado** (`gateway.js`): `decide(card)` → `{outcome:'approved'|'declined', delayMs}`: final `0001` aprova 2–5 s, `0002` recusa 2–5 s, `0003` aprova 30–40 s,
  `0004` recusa 30–40 s, outros recusa 2–5 s; `delayMs` aleatório uniforme na faixa × `config.gatewayDelayScale` (padrão 1). Nenhuma chamada externa nem chave.
- **Agendador** (`scheduler.js`): `app.onStart.push(start)`: `setInterval(() => resolveDue(Date.now()), 250)` (com `unref`), `app.onStop` limpa. `resolveDue` seleciona `pending` com `gateway_due_at <= now`
  e aplica `UPDATE tickets SET status=? WHERE id=? AND status='pending'` (`approved`→`confirmed`, `declined`→`declined`), cada um idempotente. Reiniciar o servidor retoma tudo pelo banco.
- **Concorrência (R07)**: contagem + inserção na mesma transação `IMMEDIATE`; o SQLite serializa escritores entre processos (`busy_timeout`). Prova: teste com `child_process` (6 processos × ~5 tentativas) no mesmo arquivo de banco.
- **Consultas**: `getTicket(id)`, `getTicketByCode(code)`, `listByUser(userId)` (junta nome do evento e ordena do mais novo), `statusLabel(status)`. Objeto ingresso conforme `docs/architecture.md`, `checkedIn` booleano.
- Código: 8 chars do alfabeto sem ambiguidade, `crypto.randomInt`.

## Critérios cobertos

F03-A1..A10, X-F03-F02-1/2, X-F03-F01-1; base de X-F04-F03-1, X-F05-F03-1, X-F06-F03-1, X-F07-F03-1, X-F08-F03-1.
