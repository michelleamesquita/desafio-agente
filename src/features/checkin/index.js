'use strict';
const { esc } = require('../../core/html');
const { page, requireRole } = require('../../core/http');
const { createService } = require('./service');

/** Painel de check-in na pagina de gestao (R04/R10): formulario + resultado da ultima tentativa. */
function renderPanel(ctx, event, state = {}) {
  const c = state.checkin;
  const feedback = c
    ? `<p role="status" class="${c.result === 'ok' ? 'ok' : 'error'}" data-checkin-result="${esc(c.result)}">${esc(c.message)}</p>`
    : '';
  return `<h2>Check-in</h2>
<form method="post" action="/organizer/events/${esc(event.id)}/checkin" data-form="checkin">
<label>Código do ingresso <input name="code" required maxlength="32" autocomplete="off"></label>
<button type="submit">Fazer check-in</button>
</form>${feedback}`;
}

module.exports = {
  name: 'checkin',
  register(app) {
    const checkin = createService(app);
    app.services.checkin = checkin;
    if (!app.hooks.managePanels) app.hooks.managePanels = [];
    app.hooks.managePanels.push({ order: 20, render: renderPanel });

    app.router.add('POST', '/organizer/events/:id/checkin', requireRole('organizer', (ctx) => {
      const { events } = app.services;
      const event = events.getOwned(ctx.user.id, ctx.params.id);
      if (!event) return notFound(ctx);
      const { result, message } = checkin.attempt(event.id, (ctx.body || {}).code);
      return events.renderManagePage(ctx, event, { checkin: { result, message } });
    }));
  },
};

function notFound(ctx) {
  return page(404, 'Evento não encontrado', 'Evento não encontrado.', ctx.user);
}
