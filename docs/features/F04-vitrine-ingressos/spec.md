# Spec — F04 Vitrine e Meus ingressos

Wave 4 (paralela com F05 e F06). Consome F01 (sessão, layout, login), F02 (`listPublished`, `get`, `availableSeats`) e F03 (`purchase`, `listByUser`, `statusLabel`).

## Decisões técnicas

- `src/features/storefront/{index,pages}.js`; uma linha em `src/features/index.js`. Não altera arquivos de outras features (exceto a linha de registro).
- `GET /` (público): para cada `events.listPublished()` mostra nome, data, local, preço (`R$ 100,00`), vagas e link para `/events/:id`.
  Se `availableSeats === 0`, mostra o texto **`Ingressos esgotados`** no lugar do formulário/botão de compra.
- `GET /events/:id`: detalhe público de evento publicado e não cancelado (senão 404 genérico); formulário `POST /events/:id/buy` com `cardNumber` (ou texto "Ingressos esgotados" se 0 vagas).
- `POST /events/:id/buy`: exige usuário `participant` (visitante → 302 `/login?next=/events/:id`; organizador → 403). Chama `purchasing.purchase({channel:'web', userId, buyerEmail: user.email, ...})`.
  `ok` → 302 `/my-tickets`; `sold_out` → 409 com página contendo `Ingressos esgotados`; `event_not_available` → 404; `invalid_request` → 422 reexibindo o formulário com "Número do cartão inválido (16 dígitos)".
- `GET /my-tickets`: `requireRole('participant')`; tabela com **evento, status (rótulo: pendente/confirmado/recusado/cancelado/estornado) e código** de cada ingresso do usuário; `checkedIn` aparece como texto "check-in realizado" à parte.
  Inclui dica "recarregue para ver o status atualizado".
- Cartão: o campo aceita só dígitos (sem espaços); mostra dicas de cartões de teste (final 0001 etc.).

## Critérios cobertos

F04-A1..A7, X-F04-F01-1, X-F04-F02-1, X-F04-F03-1.
