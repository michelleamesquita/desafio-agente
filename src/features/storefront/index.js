'use strict';
const { html, redirect, page, requireRole } = require('../../core/http');
const { storefrontPage, eventPage, myTicketsPage, CARD_ERROR } = require('./pages');

module.exports = {
  name: 'storefront',
  register(app) {
    const seats = (id) => app.services.events.availableSeats(id);

    /** Evento visivel ao publico (publicado e nao cancelado) ou null. */
    const publicEvent = (id) => {
      const event = app.services.events.get(id);
      return event && event.status === 'published' ? event : null;
    };

    const notFound = (ctx) => page(404, 'Não encontrado', 'Evento não encontrado.', ctx.user);

    // Substitui a home provisoria da F01 (mesma rota: a ultima registrada vence).
    app.router.add('GET', '/', (ctx) => {
      const { events } = app.services;
      const items = events.listPublished().map((event) => ({ event, available: events.availableSeats(event.id) }));
      return html(200, storefrontPage(ctx.user, items));
    });

    app.router.add('GET', '/events/:id', (ctx) => {
      const event = publicEvent(ctx.params.id);
      if (!event) return notFound(ctx);
      return html(200, eventPage(ctx.user, event, seats(event.id)));
    });

    app.router.add('POST', '/events/:id/buy', (ctx) => {
      const id = ctx.params.id;
      // Visitante volta para o detalhe do evento apos o login; organizador nao compra.
      if (!ctx.user) return redirect(`/login?next=${encodeURIComponent(`/events/${id}`)}`);
      if (ctx.user.role !== 'participant') {
        return page(403, 'Acesso negado', 'Apenas participantes podem comprar ingressos.', ctx.user);
      }
      const cardNumber = ctx.body && typeof ctx.body.cardNumber === 'string' ? ctx.body.cardNumber : '';
      const result = app.services.purchasing.purchase({
        eventId: id,
        buyerEmail: ctx.user.email,
        cardNumber,
        channel: 'web',
        userId: ctx.user.id,
      });
      if (result.ok) return redirect('/my-tickets');

      const event = publicEvent(id);
      if (result.error === 'event_not_available' || !event) return notFound(ctx);
      if (result.error === 'sold_out') return html(409, eventPage(ctx.user, event, 0)); // sold_out: nunca reexibe o formulário
      return html(422, eventPage(ctx.user, event, seats(id), { error: CARD_ERROR }));
    });

    app.router.add('GET', '/my-tickets', requireRole('participant', (ctx) => {
      const { purchasing } = app.services;
      return html(200, myTicketsPage(ctx.user, purchasing.listByUser(ctx.user.id), purchasing.statusLabel));
    }));
  },
};
