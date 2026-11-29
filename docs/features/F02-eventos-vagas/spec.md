# Spec — F02 Eventos e vagas

Wave 2. Consome F01 (`requireRole`, `layout`, esquema, `app.tx`). Provê `app.services.events` e a página de gestão com ganchos.

## Decisões técnicas

- `src/features/events/{index,service,pages}.js`. Linha nova em `src/features/index.js`.
- **Validação** (`service.validate`): `name`, `location` não vazios (≤ 120 chars); `capacity` inteiro ≥ 1; `price` em reais com vírgula ou ponto
  (`"100,00"`/`"100.5"`) → `priceCents` inteiro > 0 (rejeita ≤ 0, NaN, mais de 2 casas); `startsAt` de `datetime-local` + `-03:00`, deve ser `> Date.now()`
  na criação **e** na edição. Erros: `{ok:false, errors:{campo:mensagem}}` e a página responde **422** reexibindo o formulário.
- **Estado**: `create` → `draft`. `publish` só de `draft` → `published`. `update` rejeita `cancelled` com `errors.event = 'Evento cancelado não pode ser editado'`; `publish` rejeita `cancelled` e `published`.
- **R03**: `update` roda em `app.tx`; se `capacity < occupiedSeats(id)` → `errors.capacity`. Mudança de preço altera só `events.price_cents` (ingressos congelam o preço — F03).
- **Vagas (R05)**: `occupiedSeats` = `COUNT(*)` de tickets `pending|confirmed`; `availableSeats` = `0` se `cancelled`, senão `max(0, capacity - occupied)`.
- **Posse (R13)**: `getOwned(orgId, id)` devolve `null` para evento de outro; as rotas respondem 404 com página genérica sem nome/números do evento. Todas as rotas `/organizer*` embrulhadas em `requireRole('organizer')`.
- **Página de gestão** `GET /organizer/events/:id`: cabeçalho (nome, data, local, lotação, preço, status), formulário de edição (oculto se `cancelled`, com aviso "Evento cancelado"),
  botão Publicar (só `draft`), depois `app.hooks.managePanels` ordenados por `order`, cada um chamado como `render(ctx, event, state)`.
  `renderManagePage(ctx, event, state = {})` é reutilizável por outras features (ex.: F06 reexibe a página com o resultado do check-in).
- Lista `/organizer`: tabela dos eventos do organizador com link para a gestão, e botão "Novo evento".
- Datas exibidas em `dd/mm/aaaa hh:mm`.

## Critérios cobertos

F02-A1..A8, X-F02-F01-1, X-F02-F01-2; base de X-F03-F02-*, X-F04-F02-1, X-F05-F02-1, X-F06-F02-1, X-F07-F02-1, X-F08-F02-1.
