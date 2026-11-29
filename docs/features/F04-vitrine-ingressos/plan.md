# Plano — F04 Vitrine e Meus ingressos

1. `pages.js`: vitrine, detalhe, formulário de compra, mensagens (esgotado/cartão inválido), "Meus ingressos".
2. `index.js`: rotas e guardas (`requireRole('participant')` onde couber), linha em `features/index.js`. Primeiro commit logo após o esqueleto (rota `/` funcionando).
3. Testes `test/storefront.test.js` (servidor em porta efêmera, `gatewayDelayScale 0.02`): vitrine só publicados, compra exige login, ciclo pendente→confirmado em `/my-tickets`, recusa devolve vaga, esgotado, cartão inválido, isolamento de ingressos entre participantes.
4. Teste cross com F01/F02/F03 (signup pela interface → compra → vê ingresso).
