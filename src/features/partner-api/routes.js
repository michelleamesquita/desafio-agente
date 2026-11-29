'use strict';
const crypto = require('node:crypto');
const { json } = require('../../core/http');
const { toIsoBr } = require('../../core/dates');

const BASE = '/api/partner';

/** Comparacao em tempo constante (compara digests, entao tamanhos diferentes tambem nao vazam). */
function sameKey(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Envolve um handler com a guarda de chave (X-Api-Key) e o tratamento de erro interno.
 * A chave e verificada ANTES de qualquer outra validacao (corpo, evento, ticket).
 */
function guarded(app, handler) {
  return async (ctx) => {
    if (!sameKey(ctx.req.headers['x-api-key'], app.config.partnerApiKey)) {
      return json(401, { error: 'unauthorized' });
    }
    try {
      return await handler(ctx);
    } catch (err) {
      console.error('api de parceiros:', err);
      return json(500, { error: 'internal' });
    }
  };
}

function registerRoutes(app) {
  const { services } = app;
  const route = (method, pattern, handler) => app.router.add(method, `${BASE}${pattern}`, guarded(app, handler));

  // GET /api/partner/events -> eventos publicados (listPublished ja exclui rascunho e cancelado)
  route('GET', '/events', () => {
    const list = services.events.listPublished().map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: toIsoBr(e.startsAt),
      priceCents: e.priceCents,
      availableSeats: services.events.availableSeats(e.id),
    }));
    return json(200, list);
  });

  // GET /api/partner/tickets/:ticketId -> ingresso de qualquer canal de venda
  route('GET', '/tickets/:ticketId', (ctx) => {
    const t = services.purchasing.getTicket(ctx.params.ticketId);
    if (!t) return json(404, { error: 'ticket_not_found' });
    return json(200, { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedIn });
  });

  // POST /api/partner/events/:eventId/purchases -> 202 | 422 | 404 | 409
  // A ordem 422 -> 404 -> 409 e aplicada por purchasing.purchase (corpo invalido vence evento inexistente).
  route('POST', '/events/:eventId/purchases', (ctx) => {
    if (ctx.bodyInvalid || !ctx.body || typeof ctx.body !== 'object') return json(422, { error: 'invalid_request' });
    const { buyerEmail, cardNumber } = ctx.body;
    const r = services.purchasing.purchase({
      eventId: ctx.params.eventId,
      buyerEmail,
      cardNumber,
      channel: 'partner',
      userId: null,
    });
    if (r.ok) return json(202, { ticketId: r.ticket.id, code: r.ticket.code, status: 'pending' });
    const status = { invalid_request: 422, event_not_available: 404, sold_out: 409 }[r.error] || 500;
    return json(status, { error: status === 500 ? 'internal' : r.error });
  });

  // Qualquer outra rota sob /api/partner (apos a chave) -> 404 not_found.
  // Registradas por ultimo: o roteador usa a primeira rota que casa.
  const notFound = () => json(404, { error: 'not_found' });
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    let pattern = '';
    for (const seg of ['a', 'b', 'c', 'd']) {
      pattern += `/:${seg}`;
      route(method, pattern, notFound);
    }
  }
}

module.exports = { registerRoutes };
