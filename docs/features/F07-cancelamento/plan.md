# Plano — F07 Cancelamento

1. `service.js`: transação de cancelamento; primeiro commit.
2. `index.js`: serviço, painel/botão, rota `POST .../cancel`; linha em `features/index.js`.
3. Testes `test/cancellation.test.js`: transições de status, só `published`, dono, irreversibilidade, resposta tardia do gateway (escala curta + espera), `availableSeats`=0.
4. Testes cross HTTP: vitrine, API (`404 event_not_available`), gestão sem edição.
