'use strict';
const { redirect, requireRole } = require('../../core/http');
const { createService } = require('./service');
const pages = require('./pages');

module.exports = {
  name: 'events',
  register(app) {
    const events = createService(app);
    app.services.events = events;
    if (!app.hooks.managePanels) app.hooks.managePanels = [];

    /** Renderiza a gestao do evento com os paineis registrados; `state` e repassado a cada painel. */
    events.renderManagePage = (ctx, event, state = {}, opts = {}) => {
      const fresh = events.get(event.id) || event;
      const panels = [...app.hooks.managePanels]
        .sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
        .map((p) => p.render(ctx, fresh, state));
      return pages.managePage(ctx, fresh, { panels, state, ...opts });
    };

    const organizer = (handler) => requireRole('organizer', handler);

    app.router.add('GET', '/organizer', organizer((ctx) => pages.listPage(ctx, events.listByOrganizer(ctx.user.id))));
    app.router.add('GET', '/organizer/events/new', organizer((ctx) => pages.newPage(ctx)));
    app.router.add('POST', '/organizer/events/new', organizer((ctx) => {
      const r = events.create(ctx.user.id, ctx.body || {});
      if (!r.ok) return pages.newPage(ctx, { values: ctx.body || {}, errors: r.errors, status: 422 });
      return redirect(`/organizer/events/${r.event.id}`);
    }));

    app.router.add('GET', '/organizer/events/:id', organizer((ctx) => {
      const event = events.getOwned(ctx.user.id, ctx.params.id);
      return event ? events.renderManagePage(ctx, event) : pages.notFoundPage(ctx.user);
    }));

    app.router.add('POST', '/organizer/events/:id/edit', organizer((ctx) => {
      const r = events.update(ctx.user.id, ctx.params.id, ctx.body || {});
      if (r.notFound) return pages.notFoundPage(ctx.user);
      if (!r.ok) {
        const event = events.getOwned(ctx.user.id, ctx.params.id);
        return events.renderManagePage(ctx, event, {}, { formValues: ctx.body || {}, errors: r.errors, status: 422 });
      }
      return redirect(`/organizer/events/${r.event.id}`);
    }));

    app.router.add('POST', '/organizer/events/:id/publish', organizer((ctx) => {
      const r = events.publish(ctx.user.id, ctx.params.id);
      if (r.notFound) return pages.notFoundPage(ctx.user);
      if (!r.ok) {
        const event = events.getOwned(ctx.user.id, ctx.params.id);
        return events.renderManagePage(ctx, event, {}, { errors: r.errors, status: 422 });
      }
      return redirect(`/organizer/events/${r.event.id}`);
    }));
  },
};
