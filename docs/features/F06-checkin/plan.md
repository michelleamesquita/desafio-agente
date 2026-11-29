# Plano — F06 Check-in

1. `service.js`: `attempt` com a ordem de decisão e atomicidade; primeiro commit.
2. `index.js`: serviço, painel em `managePanels`, rota `POST .../checkin`; linha em `features/index.js`.
3. Testes `test/checkin.test.js`: cada mensagem, ordem entre situações (cancelado vs. não confirmado vs. usado), normalização do código, dupla submissão, posse (outro organizador 404, participante 403, visitante 302).
4. Cross: ingressos `confirmed` por compra real via F03 (`...0001` e `...0002`), painel presente na página de gestão da F02.
