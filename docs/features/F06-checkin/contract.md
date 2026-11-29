# Contrato — F06 Check-in

## Pré-requisitos de ambiente

- Node 24, `curl`. Servidor: `PORT=4016 DB_PATH=$(mktemp -d)/c.db GATEWAY_DELAY_SCALE=0.02 node src/server.js &`.
- Login do organizador A e B (jar de cookies), participante da seed (README). Evento publicado pelo organizador A pela interface.
- Ingressos: compras reais via F03 (pela API de parceiros se F05 já estiver na branch; senão por `node -e` chamando `purchasing.purchase`).

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | Como A, `POST /organizer/events/<E>/checkin` com `code=<confirmado>`; de novo; com código de ingresso `declined`; com `ZZZZZZZZ` | respostas contêm, respectivamente: `Entrada liberada`; `Ingresso já utilizado`; `Ingresso não confirmado`; `Ingresso inválido para este evento` |
| C02 | Ingresso confirmado de **outro** evento do mesmo organizador; código em minúsculas com espaços (`" abcd1234 "`) de ingresso confirmado | primeiro: `Ingresso inválido para este evento`; segundo: normaliza e libera a entrada |
| C03 | 10 envios simultâneos do mesmo código confirmado (`xargs -P 10 curl`) | exatamente 1 `Entrada liberada` e 9 `Ingresso já utilizado`; `checked_in_at` preenchido uma vez |
| C04 | Como B (organizador de outro evento), participante e visitante: `POST /organizer/events/<E>/checkin` | 404 / 403 / 302; ingresso permanece `checked_in=0` |
| C05 | Ordem: evento com ingresso `pending`; ingresso `confirmed` já usado; marcar evento `cancelled` no banco; testar `code` de ingresso confirmado, de pendente e inexistente | com evento cancelado: ingresso do evento → `Evento cancelado` (vence "não confirmado"/"já utilizado"); inexistente → `Ingresso inválido para este evento` |
| C06 | Cross F03: ingresso criado por `purchase` com `...0001`: antes do gateway (escala 1, pendente) → `Ingresso não confirmado`; depois de confirmado → `Entrada liberada`; `getTicket().checkedIn===true`; os status `pending/declined/cancelled/refunded` (banco) → `Ingresso não confirmado` | conforme |
| C07 | Cross F02: `GET /organizer/events/<E>` como A contém formulário de check-in para `<E>` (`action` com o id certo) e, após check-in, a mensagem | presente |
| C08 | `node --test test/checkin.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F06-A1 | C01, C05 |
| F06-A2 | C02 |
| F06-A3 | C03 |
| F06-A4 | C04 |
| X-F06-F03-1 | C06 |
| X-F06-F02-1 | C07 |
| (testes automatizados) | C08 |
