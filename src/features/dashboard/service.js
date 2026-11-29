'use strict';

/** Painel de vendas (R12): metricas de um evento, contando todos os canais (web e partner). */
function createService(app) {
  const { db } = app;

  const stmt = db.prepare(
    `SELECT
       COALESCE(SUM(status = 'confirmed'), 0) AS confirmed,
       COALESCE(SUM(status = 'pending'), 0) AS pending,
       COALESCE(SUM(status = 'confirmed' AND checked_in = 1), 0) AS checkins,
       COALESCE(SUM(CASE WHEN status = 'confirmed' THEN price_cents ELSE 0 END), 0) AS revenue_cents,
       COALESCE(SUM(status = 'refunded'), 0) AS refunded
     FROM tickets WHERE event_id = ?`,
  );

  /** Uma consulta agregada sobre tickets; vagas vem de events.availableSeats (R05: 0 se cancelado). */
  function compute(eventId) {
    const id = String(eventId);
    const r = stmt.get(id);
    return {
      confirmed: Number(r.confirmed),
      pending: Number(r.pending),
      checkins: Number(r.checkins),
      availableSeats: app.services.events.availableSeats(id),
      revenueCents: Number(r.revenue_cents),
      refunded: Number(r.refunded),
    };
  }

  return { compute };
}

module.exports = { createService };
