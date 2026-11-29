'use strict';
const { newId, ticketCode } = require('../../core/ids');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CARD_RE = /^\d{16}$/;

const STATUS_LABELS = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

function toTicket(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    eventId: row.event_id,
    userId: row.user_id,
    buyerEmail: row.buyer_email,
    channel: row.channel,
    priceCents: row.price_cents,
    status: row.status,
    checkedIn: row.checked_in === 1,
    createdAt: row.created_at,
  };
}

function createService(app, gateway) {
  const { db } = app;

  const getTicket = (id) => toTicket(db.prepare('SELECT * FROM tickets WHERE id = ?').get(String(id)));
  const getTicketByCode = (code) => toTicket(db.prepare('SELECT * FROM tickets WHERE code = ?').get(String(code)));

  function validInput({ eventId, buyerEmail, cardNumber, channel }) {
    return (
      typeof eventId === 'string' && eventId.length > 0 &&
      typeof buyerEmail === 'string' && buyerEmail.length <= 254 && EMAIL_RE.test(buyerEmail) &&
      typeof cardNumber === 'string' && CARD_RE.test(cardNumber) &&
      (channel === 'web' || channel === 'partner')
    );
  }

  /**
   * Compra de UM ingresso (R06). Ordem de erros: invalid_request -> event_not_available -> sold_out.
   * Contagem de vagas e insercao na MESMA transacao BEGIN IMMEDIATE (R07).
   * Nunca espera o gateway: a decisao fica gravada (gateway_outcome / gateway_due_at) e o agendador a aplica.
   */
  function purchase(input = {}) {
    const { eventId, buyerEmail, cardNumber, channel = 'web', userId = null } = input;
    if (!validInput({ eventId, buyerEmail, cardNumber, channel })) return { ok: false, error: 'invalid_request' };

    const ticketId = app.tx(() => {
      const ev = db.prepare('SELECT status, capacity, price_cents FROM events WHERE id = ?').get(eventId);
      if (!ev || ev.status !== 'published') return { error: 'event_not_available' };
      const occupied = db
        .prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')")
        .get(eventId).n;
      if (occupied >= ev.capacity) return { error: 'sold_out' };

      let code = ticketCode();
      while (db.prepare('SELECT 1 FROM tickets WHERE code = ?').get(code)) code = ticketCode();
      const decision = gateway.decide(cardNumber);
      const now = Date.now();
      const id = newId('tkt');
      db.prepare(
        `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents, status,
                              checked_in, gateway_outcome, gateway_due_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
      ).run(id, code, eventId, userId, buyerEmail, channel, ev.price_cents, decision.outcome, now + decision.delayMs, now);
      return { id };
    });
    if (ticketId.error) return { ok: false, error: ticketId.error };
    return { ok: true, ticket: getTicket(ticketId.id) };
  }

  /**
   * Aplica as respostas do gateway vencidas. So toca ingresso ainda `pending` (R08/R11):
   * se o evento foi cancelado antes, o ingresso ja nao e pending e nada muda.
   */
  function resolveDue(nowMs = Date.now()) {
    return app.tx(() => {
      const due = db
        .prepare("SELECT id, gateway_outcome FROM tickets WHERE status = 'pending' AND gateway_due_at IS NOT NULL AND gateway_due_at <= ?")
        .all(nowMs);
      const update = db.prepare("UPDATE tickets SET status = ? WHERE id = ? AND status = 'pending'");
      let changed = 0;
      for (const t of due) {
        changed += Number(update.run(t.gateway_outcome === 'approved' ? 'confirmed' : 'declined', t.id).changes);
      }
      return changed;
    });
  }

  /** Ingressos do participante (mais novos primeiro), com o nome do evento. */
  function listByUser(userId) {
    return db
      .prepare(
        `SELECT t.*, e.name AS event_name FROM tickets t JOIN events e ON e.id = t.event_id
         WHERE t.user_id = ? ORDER BY t.created_at DESC, t.rowid DESC`,
      )
      .all(String(userId))
      .map((row) => ({ ...toTicket(row), eventName: row.event_name }));
  }

  const statusLabel = (status) => STATUS_LABELS[status] || status;

  return { purchase, getTicket, getTicketByCode, listByUser, resolveDue, statusLabel, gateway };
}

module.exports = { createService, STATUS_LABELS };
