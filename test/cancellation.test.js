'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { startApp, futureLocal, sleep } = require('./helpers');

const CARD = (last) => `400000000000${last}`;
const GOOD = { buyerEmail: 'a@b.co', cardNumber: CARD('0001') };
const KEY = { 'x-api-key': 'catraca-partner-key-dev' };

const userId = (app, email) => app.db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
const orgA = (app) => userId(app, 'organizador.a@catraca.test');
const orgB = (app) => userId(app, 'organizador.b@catraca.test');

function createEvent(app, { orgId = orgA(app), capacity = 5, publish = true } = {}) {
  const { event } = app.services.events.create(orgId, {
    name: 'Show', location: 'Bar', startsAt: futureLocal(30), capacity: String(capacity), price: '100,00',
  });
  if (publish) app.services.events.publish(orgId, event.id);
  return event;
}

/** Insere um ingresso direto com o status desejado. */
let seq = 0;
function insertTicket(app, eventId, status) {
  seq += 1;
  const id = `tkt_c${seq}`;
  app.db
    .prepare(
      `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents, status, checked_in, created_at)
       VALUES (?, ?, ?, NULL, 'x@example.com', 'partner', 10000, ?, 0, ?)`,
    )
    .run(id, `CANC${String(seq).padStart(4, '0')}`, eventId, status, Date.now());
  return id;
}

const ticketStatus = (app, id) => app.db.prepare('SELECT status FROM tickets WHERE id = ?').get(id).status;
const eventRow = (app, id) => app.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
const snapshot = (app) => ({
  events: app.db.prepare('SELECT * FROM events ORDER BY id').all().map((r) => ({ ...r })),
  tickets: app.db.prepare('SELECT id, status FROM tickets ORDER BY id').all().map((r) => ({ ...r })),
});

test('F07-A2: cancel muda evento e ingressos (confirmed→refunded, pending→cancelled) e grava cancelled_at', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const ev = createEvent(app);
    const conf = insertTicket(app, ev.id, 'confirmed');
    const pend = insertTicket(app, ev.id, 'pending');
    const decl = insertTicket(app, ev.id, 'declined');

    const before = Date.now();
    assert.deepEqual(app.services.cancellation.cancel(orgA(app), ev.id), { ok: true });

    const row = eventRow(app, ev.id);
    assert.equal(row.status, 'cancelled');
    assert.ok(row.cancelled_at >= before && row.cancelled_at <= Date.now());
    assert.equal(ticketStatus(app, conf), 'refunded');
    assert.equal(ticketStatus(app, pend), 'cancelled');
    assert.equal(ticketStatus(app, decl), 'declined', 'recusado não é tocado');
  } finally {
    app.close();
  }
});

test('F07-A1: só evento publicado é cancelável (rascunho e repetição recusados sem alterar nada)', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const { cancellation } = app.services;
    const draft = createEvent(app, { publish: false });
    const t = insertTicket(app, draft.id, 'pending');
    let snap = snapshot(app);
    assert.deepEqual(cancellation.cancel(orgA(app), draft.id), { ok: false, error: 'not_cancellable' });
    assert.deepEqual(snapshot(app), snap);
    assert.equal(eventRow(app, draft.id).status, 'draft');
    assert.equal(ticketStatus(app, t), 'pending');

    const pub = createEvent(app);
    const conf = insertTicket(app, pub.id, 'confirmed');
    assert.equal(cancellation.cancel(orgA(app), pub.id).ok, true);
    snap = snapshot(app);
    assert.deepEqual(cancellation.cancel(orgA(app), pub.id), { ok: false, error: 'not_cancellable' });
    assert.deepEqual(snapshot(app), snap, 'repetir não altera cancelled_at nem ingressos');
    assert.equal(ticketStatus(app, conf), 'refunded');
  } finally {
    app.close();
  }
});

test('F07-A1: só o dono cancela (outro organizador, evento inexistente, argumentos inválidos → not_found)', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const { cancellation } = app.services;
    const ev = createEvent(app);
    const t = insertTicket(app, ev.id, 'pending');
    const snap = snapshot(app);
    assert.deepEqual(cancellation.cancel(orgB(app), ev.id), { ok: false, error: 'not_found' });
    assert.deepEqual(cancellation.cancel(orgA(app), 'evt_nao_existe'), { ok: false, error: 'not_found' });
    assert.deepEqual(cancellation.cancel(undefined, ev.id), { ok: false, error: 'not_found' });
    assert.deepEqual(cancellation.cancel(orgA(app), { toString: () => ev.id }), { ok: false, error: 'not_found' });
    assert.deepEqual(snapshot(app), snap);
    assert.equal(eventRow(app, ev.id).status, 'published');
    assert.equal(ticketStatus(app, t), 'pending');
  } finally {
    app.close();
  }
});

test('F07-A3/X-F07-F02-1: irreversível — editar e publicar recusados; nada volta de cancelled', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const { events, cancellation } = app.services;
    const ev = createEvent(app);
    cancellation.cancel(orgA(app), ev.id);

    const upd = events.update(orgA(app), ev.id, { name: 'Outro nome' });
    assert.equal(upd.ok, false);
    assert.ok(upd.errors.event);
    const pub = events.publish(orgA(app), ev.id);
    assert.equal(pub.ok, false);
    assert.ok(pub.errors.event);
    assert.equal(cancellation.cancel(orgA(app), ev.id).ok, false);

    const row = eventRow(app, ev.id);
    assert.equal(row.status, 'cancelled');
    assert.equal(row.name, 'Show');
    assert.equal(events.listPublished().some((e) => e.id === ev.id), false);
  } finally {
    app.close();
  }
});

test('F07-A4: availableSeats = 0 em evento cancelado e compra recusada (event_not_available)', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const ev = createEvent(app, { capacity: 5 });
    assert.equal(app.services.events.availableSeats(ev.id), 5);
    app.services.cancellation.cancel(orgA(app), ev.id);
    assert.equal(app.services.events.availableSeats(ev.id), 0);
    assert.deepEqual(
      app.services.purchasing.purchase({ eventId: ev.id, buyerEmail: 'a@b.co', cardNumber: CARD('0001'), channel: 'partner' }),
      { ok: false, error: 'event_not_available' },
    );
  } finally {
    app.close();
  }
});

test('X-F07-F03-1: resposta tardia do gateway (resolveDue) não muda ingressos já cancelled/refunded', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  try {
    const { purchasing, cancellation } = app.services;
    const ev = createEvent(app);
    const buy = (card) => purchasing.purchase({ eventId: ev.id, buyerEmail: 'a@b.co', cardNumber: card, channel: 'partner' }).ticket;
    const approved = buy(CARD('0003')); // aprova em 30-40 s
    const declined = buy(CARD('0004')); // recusa em 30-40 s
    const confirmed = buy(CARD('0001'));
    // confirma o 0001 "à força" (prazo vencido), sem deixar o 0003/0004 vencerem
    app.db.prepare('UPDATE tickets SET gateway_due_at = 0 WHERE id = ?').run(confirmed.id);
    assert.equal(purchasing.resolveDue(Date.now()), 1);
    assert.equal(purchasing.getTicket(confirmed.id).status, 'confirmed');

    assert.equal(cancellation.cancel(orgA(app), ev.id).ok, true);
    assert.equal(purchasing.getTicket(confirmed.id).status, 'refunded');
    assert.equal(purchasing.getTicket(approved.id).status, 'cancelled');
    assert.equal(purchasing.getTicket(declined.id).status, 'cancelled');

    // O gateway "responde" bem depois do prazo: nada muda.
    assert.equal(purchasing.resolveDue(Date.now() + 3600 * 1000), 0);
    assert.equal(purchasing.getTicket(confirmed.id).status, 'refunded');
    assert.equal(purchasing.getTicket(approved.id).status, 'cancelled');
    assert.equal(purchasing.getTicket(declined.id).status, 'cancelled');
  } finally {
    app.close();
  }
});

test('X-F07-F03-1: com o agendador real (escala curta), cancelar antes do prazo e esperar passar do prazo', async () => {
  const s = await startApp({ gatewayDelayScale: 0.03 }); // cartão 0003: 0,9-1,2 s; 0001: 60-150 ms
  try {
    const { purchasing, cancellation } = s.app.services;
    const ev = createEvent(s.app);
    const slow = purchasing.purchase({ eventId: ev.id, buyerEmail: 'a@b.co', cardNumber: CARD('0003'), channel: 'partner' }).ticket;
    const fast = purchasing.purchase({ eventId: ev.id, buyerEmail: 'a@b.co', cardNumber: CARD('0001'), channel: 'partner' }).ticket;

    const end = Date.now() + 3000;
    while (Date.now() < end && purchasing.getTicket(fast.id).status !== 'confirmed') await sleep(25);
    assert.equal(purchasing.getTicket(fast.id).status, 'confirmed');
    assert.equal(purchasing.getTicket(slow.id).status, 'pending');

    assert.equal(cancellation.cancel(orgA(s.app), ev.id).ok, true);
    assert.equal(purchasing.getTicket(fast.id).status, 'refunded');
    assert.equal(purchasing.getTicket(slow.id).status, 'cancelled');

    const due = s.app.db.prepare('SELECT gateway_due_at AS d FROM tickets WHERE id = ?').get(slow.id).d;
    await sleep(Math.max(0, due - Date.now()) + 800); // passa do prazo + vários ciclos do agendador (250 ms)
    assert.equal(purchasing.getTicket(slow.id).status, 'cancelled');
    assert.equal(purchasing.getTicket(fast.id).status, 'refunded');
  } finally {
    await s.close();
  }
});
