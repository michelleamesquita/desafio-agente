'use strict';

function createService(app) {
  const { db } = app;

  /**
   * Cancelamento de evento (R11), irreversivel. Tudo em UMA transacao (BEGIN IMMEDIATE):
   * evento publicado do dono -> cancelled (+ cancelled_at); confirmados -> refunded; pendentes -> cancelled.
   * Rascunho e evento ja cancelado sao recusados sem alterar nada; declined/cancelled/refunded nao sao tocados.
   * Resposta tardia do gateway nao reverte nada: resolveDue (F03) so atualiza WHERE status = 'pending'.
   * @returns {{ok:true}|{ok:false,error:'not_found'|'not_cancellable'}}
   */
  function cancel(orgId, eventId) {
    if (typeof orgId !== 'string' || typeof eventId !== 'string' || !orgId || !eventId) return { ok: false, error: 'not_found' };
    return app.tx(() => {
      const event = app.services.events.getOwned(orgId, eventId);
      if (!event) return { ok: false, error: 'not_found' };
      if (event.status !== 'published') return { ok: false, error: 'not_cancellable' };

      const now = Date.now();
      const changed = db
        .prepare("UPDATE events SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'published'")
        .run(now, event.id).changes;
      if (changed !== 1) return { ok: false, error: 'not_cancellable' };
      db.prepare("UPDATE tickets SET status = 'refunded' WHERE event_id = ? AND status = 'confirmed'").run(event.id);
      db.prepare("UPDATE tickets SET status = 'cancelled' WHERE event_id = ? AND status = 'pending'").run(event.id);
      return { ok: true };
    });
  }

  return { cancel };
}

module.exports = { createService };
