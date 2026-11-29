# Spec — F05 API de parceiros

Wave 4 (paralela com F04 e F06). Consome F02 (`listPublished`, `availableSeats`, `get`) e F03 (`purchase`, `getTicket`).

## Decisões técnicas

- `src/features/partner-api/{index,routes}.js`; uma linha em `src/features/index.js`.
- **Autenticação**: toda rota `/api/partner/*` verifica `X-Api-Key === config.partnerApiKey` (comparação em tempo constante). Ausente/ inválida → `401 {"error":"unauthorized"}` — **antes** de qualquer outra validação, inclusive em rotas de ticket e corpo inválido.
- `GET /api/partner/events` → 200, array de `{id, name, startsAt (ISO com -03:00), priceCents, availableSeats}` só de `listPublished()`.
- `POST /api/partner/events/:eventId/purchases`: corpo JSON `{buyerEmail, cardNumber}`; JSON malformado ou não objeto → `422 invalid_request`.
  Delega a `purchasing.purchase({channel:'partner', userId:null, ...})`, que já aplica a ordem 422 → 404 → 409. Sucesso → `202 {ticketId, code, status:"pending"}`.
- `GET /api/partner/tickets/:ticketId` → `200 {ticketId, code, eventId, status, checkedIn}` de qualquer canal; inexistente → `404 {"error":"ticket_not_found"}`.
- Respostas `Content-Type: application/json`. Erro interno → 500 `{"error":"internal"}`. Rotas `/api/partner/*` inexistentes → 404 `{"error":"not_found"}` (após a chave).
- Sem estado próprio; toda concorrência é da transação de F03. O teste de rajada usa HTTP real (30 requisições paralelas).

## Critérios cobertos

F05-A1..A6, X-F05-F03-1, X-F05-F02-1.
