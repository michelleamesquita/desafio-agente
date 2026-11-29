'use strict';
const { html } = require('../../core/http');
const { storefrontPage } = require('./pages');

module.exports = {
  name: 'storefront',
  register(app) {
    // Substitui a home provisoria da F01 (mesma rota: a ultima registrada vence).
    app.router.add('GET', '/', (ctx) => {
      const { events } = app.services;
      const items = events.listPublished().map((event) => ({ event, available: events.availableSeats(event.id) }));
      return html(200, storefrontPage(ctx.user, items));
    });
  },
};
