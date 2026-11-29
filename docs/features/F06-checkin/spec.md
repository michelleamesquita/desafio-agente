# Spec — F06 Check-in

Wave 4 (paralela com F04 e F05). Consome F02 (`getOwned`, `renderManagePage`, `managePanels`) e F03 (`getTicketByCode`, status).

## Decisões técnicas

- `src/features/checkin/{index,service}.js`; uma linha em `src/features/index.js`.
- **`checkin.attempt(eventId, rawCode)`** (síncrono, em `app.tx`): `code = String(rawCode).trim().toUpperCase()`; busca o ingresso por `code`.
  Ordem de decisão (primeira verdadeira vence):
  1. ingresso inexistente **ou** `ticket.event_id !== eventId` → `invalid` / `Ingresso inválido para este evento`;
  2. evento `cancelled` → `cancelled` / `Evento cancelado`;
  3. `status !== 'confirmed'` → `unconfirmed` / `Ingresso não confirmado`;
  4. `checked_in = 1` → `used` / `Ingresso já utilizado`;
  5. senão `UPDATE tickets SET checked_in=1, checked_in_at=? WHERE id=? AND checked_in=0 AND status='confirmed'`; se alterou 1 linha → `ok` / `Entrada liberada`, se 0 (corrida) → `used`.
- **Painel** (`app.hooks.managePanels.push({order: 20, render})`): formulário `POST /organizer/events/:id/checkin` com campo `code`, e mostra `state.checkin.message` quando houver. O campo **continua disponível** em evento cancelado (a mensagem vem da lista).
- **Rota**: `POST /organizer/events/:id/checkin` com `requireRole('organizer')`; `events.getOwned(user.id, id)` → `null` ⇒ 404 genérico (nada muda). Resposta: `events.renderManagePage(ctx, event, {checkin:{result, message}})` com 200.
- Mensagens exatas, com acentos, como no brief.

## Critérios cobertos

F06-A1..A4, X-F06-F03-1, X-F06-F02-1.
