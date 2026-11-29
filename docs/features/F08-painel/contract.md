# Contrato — F08 Painel

## Pré-requisitos de ambiente

- Node 24, `curl`. Servidor: `PORT=4018 DB_PATH=$(mktemp -d)/c.db GATEWAY_DELAY_SCALE=0.02 node src/server.js &`; `API=http://localhost:4018`; `KEY=catraca-partner-key-dev`.
- Organizadores A/B e participante da seed (README). Eventos criados pela interface. Os valores do painel são lidos de `GET /organizer/events/<id>` (atributos `data-metric`).

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | Evento novo lotação 3, R$ 100,00, publicado; abrir a gestão | rótulos `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados` presentes; valores `0,0,0,3,R$ 0,00,0` |
| C02 | Cenário do fluxo: comprar (web `...0001`) e (API `...0001`) a R$ 100,00; mudar preço para R$ 150,00; comprar (API `...0001`); esperar confirmação | `Confirmados 3`, `Pendentes 0`, `Receita R$ 350,00`, `Vagas disponíveis 0` (lotação 3), `Estornados 0` |
| C03 | Check-in de 1 ingresso confirmado (via F06 se presente na branch, senão `UPDATE tickets SET checked_in=1` no banco) | `Check-ins 1` e `Confirmados` continua 3 |
| C04 | Com ingresso `pending` (cartão `...0003`, escala 1): ver Pendentes e Vagas; marcar 1 confirmado como `refunded` e 1 como `cancelled` no banco; evento `cancelled` no banco | `Pendentes 1`; `Estornados` conta só `refunded`; `refunded`/`cancelled` não somam em Receita; Vagas 0 em evento cancelado |
| C05 | Cross F02: `GET` da gestão por A mostra o painel; B (outro) → 404 sem números; participante 403; visitante 302 | conforme |
| C06 | Cross F03: antes do gateway responder (escala 1) o ingresso aparece em `Pendentes` e depois em `Confirmados` com a receita; preço atual diferente do pago não altera receita | conforme |
| C07 | Cross F04: compra na vitrine por participante aumenta Confirmados | conforme |
| C08 | Cross F05: compra pela API aumenta os mesmos números | conforme |
| C09 | Cross F06: check-in real feito pela interface de check-in (se F06 estiver na base de avaliação) aumenta Check-ins em 1 | conforme |
| C10 | `node --test test/dashboard.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F08-A1 | C01, C02 |
| F08-A2 | C02, C06 |
| F08-A3 | C03 |
| F08-A4 | C04 |
| X-F08-F02-1 | C05 |
| X-F08-F03-1 | C06 |
| X-F08-F04-1 | C07 |
| X-F08-F05-1 | C08 |
| X-F08-F06-1 | C09 |
| (testes automatizados) | C10 |
