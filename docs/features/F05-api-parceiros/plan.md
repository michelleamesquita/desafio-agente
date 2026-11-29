# Plano — F05 API de parceiros

1. `routes.js`: guarda de chave, `GET events`, `GET tickets/:id`; primeiro commit.
2. `POST purchases` com mapeamento de erros e `202`.
3. `index.js` + linha em `features/index.js`.
4. Testes `test/partner-api.test.js` (HTTP real): contrato, 401 nas 3 rotas, ordem de erros, rajada de 30 (`Promise.all` de `fetch`) em 2 eventos novos ⇒ 5×202 e 25×409.
5. Cross: ingresso comprado via API é consultável, vira `confirmed`; ingresso criado direto via `purchasing` (canal web) é consultável pela API.
