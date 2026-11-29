# Plano — F02 Eventos e vagas

1. `service.js`: mapeamento linha→objeto evento, validação, `create/update/publish/get/getOwned/listByOrganizer/listPublished/occupiedSeats/availableSeats`.
2. `pages.js`: lista `/organizer`, formulário novo, página de gestão, formulários de edição e publicar, mensagens de erro (422/404).
3. `index.js`: registra serviço `app.services.events`, array `app.hooks.managePanels = []` (se ausente), rotas com `requireRole('organizer')`; linha em `features/index.js`.
4. Testes `test/events.test.js`: validações (passado em create/update), draft/publish, `listPublished`, R03 (inserindo tickets `pending` direto no banco), `availableSeats` (cancelado = 0), R13 (2 organizadores), edição de `cancelled` rejeitada.
5. Teste HTTP: fluxo organizador A cria→publica; B recebe 404; participante 403; visitante 302.
