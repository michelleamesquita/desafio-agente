# Spec — F07 Cancelamento

Wave 5 (paralela com F08). Consome F02 (`getOwned`, bloqueio de edição, gestão), F03 (tickets, `resolveDue` só em `pending`), F04 (vitrine) e F05 (API).

## Decisões técnicas

- `src/features/cancellation/{index,service}.js`; uma linha em `src/features/index.js`.
- **`cancellation.cancel(orgId, eventId)`** em **uma `app.tx`**: `events.getOwned` (não dono → `{ok:false,error:'not_found'}`); só `published` é cancelável (`draft`/`cancelled` → `{ok:false,error:'not_cancellable'}`);
  `UPDATE events SET status='cancelled', cancelled_at=now`; `UPDATE tickets SET status='refunded' WHERE event_id=? AND status='confirmed'`; `UPDATE tickets SET status='cancelled' WHERE event_id=? AND status='pending'`.
  Tudo é **imediato** (muito abaixo dos 10 s exigidos) e atômico: não há janela em que uma compra nova entre entre o cancelamento e a transição, pois `purchase` (F03) rejeita evento `cancelled`.
- **Respostas tardias**: nada a fazer — `resolveDue` (F03) só atualiza `WHERE status='pending'`, então tickets já `cancelled` não voltam. Esta feature cobre isso com teste, não com código novo.
- **Irreversível**: nenhuma rota/serviço troca `cancelled` por outro status; F02 já rejeita `update`/`publish` em `cancelled`.
- **Painel de gestão** (`managePanels`, `order: 90`): botão "Cancelar evento" com confirmação (`POST /organizer/events/:id/cancel`) visível só em `published`; em `cancelled` mostra "Evento cancelado". Rota com `requireRole('organizer')`; dono → 302 de volta à gestão; não dono → 404.
- Vitrine (F04) e API (F05) já filtram `listPublished()` e `purchase` devolve `event_not_available`; esta feature só prova a integração.

## Critérios cobertos

F07-A1..A4, X-F07-F02-1, X-F07-F03-1, X-F07-F04-1, X-F07-F05-1.
