# Spec — F08 Painel

Wave 5 (paralela com F07). Consome F02 (gestão, `availableSeats`, posse), F03 (status, preço pago), F04/F05 (canais de venda) e F06 (`checked_in`).

## Decisões técnicas

- `src/features/dashboard/{index,service}.js`; uma linha em `src/features/index.js`.
- **`dashboard.compute(eventId)`** → `{confirmed, pending, checkins, availableSeats, revenueCents, refunded}` com **uma** consulta agregada sobre `tickets` do evento:
  - `confirmed` = `status='confirmed'` (inclui os com check-in);
  - `pending` = `status='pending'`;
  - `checkins` = `status='confirmed' AND checked_in=1`;
  - `availableSeats` = `events.availableSeats(eventId)` (R05; 0 se cancelado);
  - `revenueCents` = `SUM(price_cents)` dos `confirmed` (preço congelado na compra, nunca o preço atual do evento);
  - `refunded` = `status='refunded'`.
  Vendas por vitrine (`web`) e API (`partner`) contam igual (sem filtro de canal).
- **Painel** (`managePanels`, `order: 10`): renderiza no HTML da gestão, com `data-metric` em cada valor para facilitar verificação:
  `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (`R$ 350,00`), `Estornados`.
  Layout: `<li data-metric="confirmed"><span>Confirmados</span> <strong>3</strong></li>` etc.
- O painel é calculado em cada carga da página (recarregar atualiza).
- Acesso: herda `requireRole('organizer')` e posse da página de gestão da F02; nada novo exposto.

## Critérios cobertos

F08-A1..A4, X-F08-F02-1, X-F08-F03-1, X-F08-F04-1, X-F08-F05-1, X-F08-F06-1.
