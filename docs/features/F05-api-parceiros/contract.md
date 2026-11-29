# Contrato — F05 API de parceiros

## Pré-requisitos de ambiente

- Node 24, `curl`, `xargs`. Servidor: `PORT=4015 DB_PATH=$(mktemp -d)/c.db GATEWAY_DELAY_SCALE=0.02 node src/server.js &`; `API=http://localhost:4015`; `KEY=catraca-partner-key-dev` (README).
- Eventos criados e publicados como organizador A pela interface (`/organizer/events/new` + `publish`).
- Itens da rajada (C06) usam `GATEWAY_DELAY_SCALE=1`.

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | `curl -si -H "X-Api-Key: $KEY" $API/api/partner/events`; compra `POST .../purchases` (`{"buyerEmail":"a@b.co","cardNumber":"4000000000000001"}`); `GET .../tickets/<id>` | listagem 200 JSON array com exatamente `id,name,startsAt,priceCents,availableSeats`; `startsAt` termina em `-03:00`; compra `202` `{ticketId,code,status:"pending"}`; consulta `200` com `ticketId,code,eventId,status,checkedIn` |
| C02 | As 3 rotas sem cabeçalho e com `X-Api-Key: errada` (inclui POST com corpo inválido e GET de ticket inexistente) | 6 respostas `401` `{"error":"unauthorized"}` |
| C03 | Compras: cartão `123`; e-mail `x`; corpo sem campos; evento inexistente (cartão válido); rascunho; cancelado (banco); esgotado; `GET tickets/tkt_inexistente`; corpo inválido + evento inexistente | `422 invalid_request` ×3; `404 event_not_available` ×3; `409 sold_out`; `404 ticket_not_found`; o último combina → `422` (ordem 422→404→409) |
| C04 | Criar rascunho, publicado, publicado+cancelado; listar | só o publicado não cancelado; `availableSeats` = lotação − (pendentes+confirmados); `priceCents` = preço em centavos |
| C05 | Resposta da compra (C01) | `code` com 8 caracteres e único entre compras; `status:"pending"` |
| C06 | Evento novo lotação 5; `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST ... \| sort \| uniq -c`; repetir em outro evento novo (2 rodadas; a 2ª rodada fora dos testes automatizados) | `5 202` e `25 409` em cada rodada |
| C07 | Cross F03: ticket de compra da API com `...0001` → `GET ticket` pending→confirmed; com `...0002` → declined e `availableSeats` volta; ticket de **outro canal** consultado pela API: criado com `app.services.purchasing.purchase({channel:'web', userId, ...})` sobre o mesmo banco (a vitrine é a F04, que pode não existir na branch avaliada; se existir no commit avaliado, comprar também pela vitrine com cookie de participante) | status e `checkedIn:false` corretos; ingresso `web` visível na API com o mesmo formato |
| C08 | Cross F02: evento criado/publicado pela F02 aparece; rascunho não; ao esgotar, `availableSeats` 0 e igual a `events.availableSeats` | conforme |
| C09 | `node --test test/partner-api.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F05-A1 | C01 |
| F05-A2 | C02 |
| F05-A3 | C03 |
| F05-A4 | C04 |
| F05-A5 | C05, C01 |
| F05-A6 | C06 |
| X-F05-F03-1 | C07 |
| X-F05-F02-1 | C08 |
| (testes automatizados) | C09 |
