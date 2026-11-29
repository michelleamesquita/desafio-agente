# Contrato — F07 Cancelamento

## Pré-requisitos de ambiente

- Node 24, `curl`. Servidor: `PORT=4017 DB_PATH=$(mktemp -d)/c.db node src/server.js &` **sem** `GATEWAY_DELAY_SCALE` (tempo real) para C03/C04; `GATEWAY_DELAY_SCALE=0.02` nos demais.
- `API=http://localhost:4017`, `KEY=catraca-partner-key-dev`; organizadores A/B e participante da seed (README).
- Evento E3 (lotação 5) publicado por A; compras pela API: `T5` com cartão `4000000000000003` (aprova em 30–40 s) e `T6` com `4000000000000001`.

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | Como A, cancelar rascunho (via `POST /organizer/events/<id>/cancel`), cancelar publicado, cancelar de novo; como B cancelar o evento de A | rascunho e repetição → recusados (4xx, sem mudança); publicado → 302; B → 404 e evento de A segue `published` |
| C02 | Com `T6` já `confirmed` (≈ 5 s) e `T5` `pending`: cancelar E3 e medir `GET /api/partner/tickets/$T6` e `$T5` | em < 10 s (na prática imediato): `T6=refunded`, `T5=cancelled` |
| C03 | Esperar 45 s depois da compra de `T5`; consultar de novo | `T5` continua `cancelled`, `T6` continua `refunded` |
| C04 | Tentar editar (`POST .../edit`), publicar (`POST .../publish`) e cancelar de novo o E3 cancelado; abrir a gestão | todos recusados; gestão sem formulário de edição e com "Evento cancelado" |
| C05 | `availableSeats` de E3 cancelado (`events.availableSeats`) e compra pela API | `0`; compra → 404 `event_not_available` |
| C06 | Cross F02: ver C04 (edição bloqueada, `events.update/publish` com erro) | conforme |
| C07 | Cross F03: C02+C03 com tickets criados por `purchasing`; gateway responde depois e não sobrescreve | conforme |
| C08 | Cross F04: `GET /` não lista E3; `GET /events/<E3>` sem opção de compra | conforme |
| C09 | Cross F05: `GET /api/partner/events` não lista E3; `POST purchases` → `404 {"error":"event_not_available"}` | conforme |
| C10 | `node --test test/cancellation.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F07-A1 | C01 |
| F07-A2 | C02, C03 |
| F07-A3 | C04 |
| F07-A4 | C05 |
| X-F07-F02-1 | C06 |
| X-F07-F03-1 | C07 |
| X-F07-F04-1 | C08 |
| X-F07-F05-1 | C09 |
| (testes automatizados) | C10 |
