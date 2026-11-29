'use strict';
const { esc } = require('../../core/html');
const { page, redirect, requireRole } = require('../../core/http');
const { createService } = require('./service');

/** Painel de cancelamento na gestao (R11): botao so em evento publicado; cancelado mostra o aviso. */
function renderPanel(ctx, event) {
  if (event.status === 'published') {
    return `<h2>Cancelar evento</h2>
<form method="post" action="/organizer/events/${esc(event.id)}/cancel" data-form="cancel" onsubmit="return confirm('Cancelar o evento? Esta ação é irreversível: confirmados serão estornados e pendentes cancelados.')">
<button type="submit">Cancelar evento</button>
</form>`;
  }
  if (event.status === 'cancelled') return '<p data-event-cancelled><strong>Evento cancelado</strong></p>';
  return '';
}

const MESSAGES = {
  draft: 'Só é possível cancelar um evento publicado.',
  cancelled: 'O evento já está cancelado.',
};

module.exports = {
  name: 'cancellation',
  register(app) {
    const cancellation = createService(app);
    app.services.cancellation = cancellation;
    if (!app.hooks.managePanels) app.hooks.managePanels = [];
    app.hooks.managePanels.push({ order: 90, render: renderPanel });

    app.router.add('POST', '/organizer/events/:id/cancel', requireRole('organizer', (ctx) => {
      const { events } = app.services;
      const event = events.getOwned(ctx.user.id, ctx.params.id);
      if (!event) return notFound(ctx);
      const r = cancellation.cancel(ctx.user.id, event.id);
      if (r.error === 'not_found') return notFound(ctx);
      if (!r.ok) {
        const current = events.getOwned(ctx.user.id, event.id) || event;
        const message = MESSAGES[current.status] || 'O evento não pode ser cancelado.';
        return events.renderManagePage(ctx, current, {}, { errors: { event: message }, status: 409 });
      }
      return redirect(`/organizer/events/${event.id}`);
    }));
  },
};

function notFound(ctx) {
  return page(404, 'Evento não encontrado', 'Evento não encontrado.', ctx.user);
}
