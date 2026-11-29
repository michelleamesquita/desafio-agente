'use strict';

const MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  unconfirmed: 'Ingresso não confirmado',
  used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
};

const reply = (result) => ({ result, message: MESSAGES[result] });

/** Codigo digitado -> forma canonica (trim + maiusculas). Entrada nao textual vira vazio. */
function normalizeCode(raw) {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function createService(app) {
  const { db } = app;

  /**
   * Tentativa de check-in (R10). Primeira situacao verdadeira vence:
   * invalido -> evento cancelado -> nao confirmado -> ja utilizado -> entrada liberada.
   * Roda em app.tx e a marcacao e um UPDATE condicional: dois envios do mesmo codigo liberam uma unica vez.
   */
  function attempt(eventId, rawCode) {
    const code = normalizeCode(rawCode);
    return app.tx(() => {
      const ticket = code ? db.prepare('SELECT id, event_id, status, checked_in FROM tickets WHERE code = ?').get(code) : null;
      if (!ticket || ticket.event_id !== eventId) return reply('invalid');

      const event = db.prepare('SELECT status FROM events WHERE id = ?').get(ticket.event_id);
      if (!event) return reply('invalid');
      if (event.status === 'cancelled') return reply('cancelled');
      if (ticket.status !== 'confirmed') return reply('unconfirmed');
      if (ticket.checked_in === 1) return reply('used');

      const changed = db
        .prepare("UPDATE tickets SET checked_in = 1, checked_in_at = ? WHERE id = ? AND checked_in = 0 AND status = 'confirmed'")
        .run(Date.now(), ticket.id).changes;
      return reply(changed === 1 ? 'ok' : 'used');
    });
  }

  return { attempt, normalizeCode, MESSAGES };
}

module.exports = { createService, MESSAGES, normalizeCode };
