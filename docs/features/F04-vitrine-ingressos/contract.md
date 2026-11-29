# Contrato — F04 Vitrine e Meus ingressos

## Pré-requisitos de ambiente

- Node 24, `curl`. Servidor: `PORT=4014 DB_PATH=$(mktemp -d)/c.db GATEWAY_DELAY_SCALE=0.02 node src/server.js &`.
- Contas da seed no README. Eventos criados/publicados como organizador A pela interface (`/organizer/events/new`, `.../publish`) com `startsAt` futuro.
- Itens C03 e C09 usam o gateway **em tempo real** (`GATEWAY_DELAY_SCALE=1`) pelo menos uma vez.

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | Criar E1 (rascunho) e E2 (publicado) e cancelar E3 no banco; `curl localhost:4014/` sem cookie | HTML com E2 (nome, data, local, `R$`, vagas); sem E1 e sem E3 |
| C02 | Visitante `POST /events/<E2>/buy`; depois participante da seed com cartão `4000000000000001` | visitante → 302 `/login...`; participante → 302 `/my-tickets` imediatamente (< 1 s) com ingresso **pendente** |
| C03 | Com `GATEWAY_DELAY_SCALE=1`: comprar com `...0001`; `GET /my-tickets` imediatamente e depois de 5,5 s | primeiro "pendente", depois "confirmado"; a linha tem nome do evento e código de 8 caracteres |
| C04 | Lotação 2: comprar com `...0002` e olhar vagas na vitrine antes/depois da resposta | vagas 2 → 1 (pendente) → 2 (recusado após o gateway); ingresso "recusado" |
| C05 | Lotação 1, 1 compra pendente; `GET /` e `GET /events/<id>`; nova tentativa `POST /events/<id>/buy` | texto `Ingressos esgotados` no lugar da compra nas duas páginas; tentativa responde 409 contendo `Ingressos esgotados` |
| C06 | `POST /events/<id>/buy` com `cardNumber=123` | 422 com mensagem; nenhum ingresso novo em `/my-tickets` |
| C07 | `GET /my-tickets` sem cookie; com 2 participantes (seed e conta nova), cada um com 1 compra | visitante 302 `/login`; cada participante vê só o próprio ingresso |
| C08 | Cross F01: criar conta pela interface (`/signup`), comprar e ver em `/my-tickets`; login do participante da seed | ambos funcionam |
| C09 | Cross F02: publicar evento pela interface da F02 e recarregar `/`; vagas = `events.availableSeats` | aparece após publicar; número de vagas bate |
| C10 | Cross F03: compra com `...0001` e depois `...0002` (eventos distintos); `/my-tickets` após o gateway | rótulos `confirmado` e `recusado` corretos; compra visível via `purchasing.getTicket` com `channel='web'` e `userId` do comprador |
| C11 | `node --test test/storefront.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F04-A1 | C01 |
| F04-A2 | C02 |
| F04-A3 | C03 |
| F04-A4 | C04 |
| F04-A5 | C05 |
| F04-A6 | C06 |
| F04-A7 | C07 |
| X-F04-F01-1 | C08 |
| X-F04-F02-1 | C09 |
| X-F04-F03-1 | C10 |
| (testes automatizados) | C11 |
