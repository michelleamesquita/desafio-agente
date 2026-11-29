# Contrato — F03 Compra e gateway

## Pré-requisitos de ambiente

- Node 24. F03 não tem rotas HTTP: os itens usam scripts `node` descartáveis que importam `src/app.js`:
  `const {createApp}=require('./src/app'); const app=createApp({dbPath:'/tmp/f03.db', gatewayDelayScale:0.02, seed:true}); await app.start?.()`
  (use a assinatura real de `createApp` descrita em `docs/architecture.md`; o avaliador pode ler `src/app.js`).
- Para eventos de teste: `app.services.events.create/publish` com o organizador da seed (`organizador.a@catraca.test`).
- Itens de tempo real (C05) usam `gatewayDelayScale: 1`.

## Itens

| ID | Verificação | Esperado |
|---|---|---|
| C01 | `purchase` com cartão `4000000000000003` medindo o tempo da chamada | `ok:true`, `ticket.status==='pending'`, `availableSeats` diminui 1, tempo < 500 ms |
| C02 | `purchase` com cartão `123`, e-mail `abc`, `buyerEmail` ausente; contar linhas de `tickets` antes/depois | `invalid_request` nos 3; contagem de `tickets` inalterada |
| C03 | `purchase` em evento inexistente, rascunho, cancelado (status direto no banco) e esgotado; corpo inválido + evento inexistente | `event_not_available` ×3, `sold_out`, e `invalid_request` vence `event_not_available` |
| C04 | `node --test test/purchasing.concurrency.test.js`; e rodar o script de rajada (6 processos filho, 30 tentativas, lotação 5) 3 vezes em eventos novos | cada rodada: exatamente 5 `ok` e 25 `sold_out`; `occupiedSeats` final = 5 |
| C05 | `gateway.decide` para finais 0001/0002/0003/0004/9999 (1000 amostras com escala 1) | faixas: 0001 aprova 2000–5000 ms; 0002 recusa 2000–5000; 0003 aprova 30000–40000; 0004 recusa 30000–40000; 9999 recusa 2000–5000; escala padrão = 1 |
| C06 | Compra com 0001 (esperar ≤ 1 s com escala 0.02) e com 0002; `availableSeats` antes e depois | 0001 → `confirmed`, vaga continua ocupada; 0002 → `declined`, vaga volta |
| C07 | 200 compras em eventos grandes; checar unicidade e formato dos `code` | todos únicos, 8 caracteres do alfabeto definido |
| C08 | Comprar a R$ 100,00; mudar o preço do evento para R$ 150,00; comprar de novo | primeiro ingresso `priceCents=10000`, segundo `15000`; o primeiro não muda |
| C09 | Comprar com 0003 (escala 0.05 ⇒ ~1,5–2 s); fechar o app e abrir de novo o mesmo arquivo de banco antes do prazo; aguardar | após reabrir, o ingresso fica `confirmed` (retomado pelo agendador) |
| C10 | Ingresso `pending`; mudar para `cancelled` e `refunded` no banco; `resolveDue(Date.now()+60000)` | status permanecem `cancelled`/`refunded` |
| C11 | Cross F02: ciclo pendente→confirmado/recusado vs `availableSeats`; evento lotação 2 com 2 pendentes → `events.update` lotação 1 | `availableSeats` 1 após 1 pendente (lotação 2); update rejeitado com errors.capacity |
| C12 | Cross F02: `purchase` em evento publicado via `events.publish` funciona; rascunho e cancelado → `event_not_available` | conforme |
| C13 | Cross F01: iniciar `node src/server.js` com `DB_PATH` novo e `GATEWAY_DELAY_SCALE=0.02`; inserir pendente vencido diretamente no banco e esperar | o servidor (sem chamadas manuais) resolve o ticket; `app.close()` encerra o agendador (processo sai) |
| C14 | `node --test test/purchasing.test.js` | passa |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F03-A1 | C01 |
| F03-A2 | C02 |
| F03-A3 | C03 |
| F03-A4 | C04 |
| F03-A5 | C05 |
| F03-A6 | C06 |
| F03-A7 | C07 |
| F03-A8 | C08 |
| F03-A9 | C09 |
| F03-A10 | C10 |
| X-F03-F02-1 | C11 |
| X-F03-F02-2 | C12 |
| X-F03-F01-1 | C13 |
| (testes automatizados) | C14 |
