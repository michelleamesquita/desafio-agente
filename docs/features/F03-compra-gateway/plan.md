# Plano — F03 Compra e gateway

1. `gateway.js`: `decide`, faixas por final, escala; testes das faixas.
2. `service.js`: validação, `purchase` transacional, códigos únicos, preço congelado, consultas, `statusLabel`.
3. `scheduler.js` + `resolveDue`; ligar em `index.js` (`app.onStart/onStop`); linha em `features/index.js`.
4. Testes `test/purchasing.test.js`: pendente imediata, validações sem criar ingresso, ordem de erros, `availableSeats` ao longo do ciclo, recusa libera vaga, preço congelado, restart (fechar e reabrir o mesmo arquivo), `resolveDue` não toca status ≠ pending, códigos únicos.
5. Teste de concorrência com processos filho (`test/purchasing.concurrency.test.js`): ≥ 2 rodadas, lotação 5, 30 tentativas ⇒ 5 ok / 25 `sold_out`.
