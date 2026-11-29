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

// ---- HTTP: rota, gestão e cross com F04/F05 ----

const cancelPost = (client, id) => client.post(`/organizer/events/${id}/cancel`, {});

test('C01 (HTTP): rascunho e repetição → 4xx sem mudança; publicado → 302; outro organizador → 404 genérico', async () => {
  const s = await startApp();
  try {
    const a = await s.loginAs('organizerA');
    const b = await s.loginAs('organizerB');
    const draft = createEvent(s.app, { publish: false });
    const pub = createEvent(s.app);
    const conf = insertTicket(s.app, pub.id, 'confirmed');

    const r1 = await cancelPost(a, draft.id);
    assert.ok(r1.status >= 400 && r1.status < 500, `rascunho: ${r1.status}`);
    assert.equal(eventRow(s.app, draft.id).status, 'draft');

    const rb = await cancelPost(b, pub.id);
    assert.equal(rb.status, 404);
    assert.doesNotMatch(rb.text, /Show|Bar/);
    assert.equal(eventRow(s.app, pub.id).status, 'published');
    assert.equal(ticketStatus(s.app, conf), 'confirmed');

    const ok = await cancelPost(a, pub.id);
    assert.equal(ok.status, 302);
    assert.equal(ok.location, `/organizer/events/${pub.id}`);
    assert.equal(eventRow(s.app, pub.id).status, 'cancelled');
    assert.equal(ticketStatus(s.app, conf), 'refunded');
    const cancelledAt = eventRow(s.app, pub.id).cancelled_at;

    const again = await cancelPost(a, pub.id);
    assert.ok(again.status >= 400 && again.status < 500, `repetição: ${again.status}`);
    assert.equal(eventRow(s.app, pub.id).cancelled_at, cancelledAt);

    const missing = await cancelPost(a, 'evt_nao_existe');
    assert.equal(missing.status, 404);
  } finally {
    await s.close();
  }
});

test('rota exige organizador: visitante → /login (302), participante → 403; nada muda', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const anon = await cancelPost(s.client(), ev.id);
    assert.equal(anon.status, 302);
    assert.match(anon.location, /^\/login/);
    const p = await cancelPost(await s.loginAs('participant'), ev.id);
    assert.equal(p.status, 403);
    assert.equal(eventRow(s.app, ev.id).status, 'published');
  } finally {
    await s.close();
  }
});

test('C04 (HTTP): gestão tem botão só se publicado; cancelado sem formulário de edição, com "Evento cancelado"; edit/publish recusados', async () => {
  const s = await startApp();
  try {
    const a = await s.loginAs('organizerA');
    const draft = createEvent(s.app, { publish: false });
    const ev = createEvent(s.app);

    const dPage = await a.get(`/organizer/events/${draft.id}`);
    assert.doesNotMatch(dPage.text, /Cancelar evento/);

    const before = await a.get(`/organizer/events/${ev.id}`);
    assert.match(before.text, /Cancelar evento/);
    assert.match(before.text, new RegExp(`action="/organizer/events/${ev.id}/cancel"`));
    assert.match(before.text, new RegExp(`action="/organizer/events/${ev.id}/edit"`));

    assert.equal((await cancelPost(a, ev.id)).status, 302);

    const after = await a.get(`/organizer/events/${ev.id}`);
    assert.equal(after.status, 200);
    assert.match(after.text, /Evento cancelado/);
    assert.doesNotMatch(after.text, /Cancelar evento/);
    assert.doesNotMatch(after.text, /\/edit"/, 'sem formulário de edição');
    assert.doesNotMatch(after.text, /\/publish"/);

    const edit = await a.post(`/organizer/events/${ev.id}/edit`, { name: 'Novo', location: 'Y', startsAt: futureLocal(10), capacity: '9', price: '10,00' });
    assert.ok(edit.status >= 400 && edit.status < 500, `edit: ${edit.status}`);
    const pub = await a.post(`/organizer/events/${ev.id}/publish`, {});
    assert.ok(pub.status >= 400 && pub.status < 500, `publish: ${pub.status}`);
    assert.equal(eventRow(s.app, ev.id).status, 'cancelled');
    assert.equal(eventRow(s.app, ev.id).name, 'Show');

    const again = await cancelPost(a, ev.id);
    assert.ok(again.status >= 400 && again.status < 500);
    assert.match(again.text, /já está cancelado/);
  } finally {
    await s.close();
  }
});

test('C08 (F04): vitrine não lista o evento cancelado e /events/:id não oferece compra', async () => {
  const s = await startApp();
  try {
    const a = await s.loginAs('organizerA');
    const ev = createEvent(s.app);
    const keep = createEvent(s.app);
    s.app.db.prepare("UPDATE events SET name = 'Evento Mantido' WHERE id = ?").run(keep.id);
    s.app.db.prepare("UPDATE events SET name = 'Evento Cancelado X' WHERE id = ?").run(ev.id);

    const home1 = await s.client().get('/');
    assert.match(home1.text, /Evento Cancelado X/);
    await cancelPost(a, ev.id);

    const home2 = await s.client().get('/');
    assert.doesNotMatch(home2.text, /Evento Cancelado X/);
    assert.match(home2.text, /Evento Mantido/);

    const detail = await s.client().get(`/events/${ev.id}`);
    assert.equal(detail.status, 404);
    assert.doesNotMatch(detail.text, /Comprar ingresso|cardNumber/);

    const p = await s.loginAs('participant');
    const buy = await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') });
    assert.equal(buy.status, 404);
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE event_id = ?').get(ev.id).n, 0);
  } finally {
    await s.close();
  }
});

test('C09 (F05): API não lista o evento cancelado e POST purchases → 404 {"error":"event_not_available"}', async () => {
  const s = await startApp();
  try {
    const a = await s.loginAs('organizerA');
    const ev = createEvent(s.app);
    const api = (method, path, json) => s.client().request(method, `/api/partner${path}`, { headers: KEY, json });

    assert.ok((await api('GET', '/events')).json().some((e) => e.id === ev.id));
    const t5 = (await api('POST', `/events/${ev.id}/purchases`, { ...GOOD, cardNumber: CARD('0003') })).json();
    const t6 = (await api('POST', `/events/${ev.id}/purchases`, GOOD)).json();
    assert.ok(t5.ticketId && t6.ticketId);

    assert.equal((await cancelPost(a, ev.id)).status, 302);

    assert.equal((await api('GET', '/events')).json().some((e) => e.id === ev.id), false);
    const buy = await api('POST', `/events/${ev.id}/purchases`, GOOD);
    assert.equal(buy.status, 404);
    assert.deepEqual(buy.json(), { error: 'event_not_available' });
    assert.equal(s.app.services.events.availableSeats(ev.id), 0);

    // C02: imediato; C07: a resposta tardia (cartão 0001, escala 0.02 → ≤100 ms) não sobrescreve
    await sleep(400);
    assert.equal((await api('GET', `/tickets/${t5.ticketId}`)).json().status, 'cancelled');
    assert.equal((await api('GET', `/tickets/${t6.ticketId}`)).json().status, 'cancelled');
  } finally {
    await s.close();
  }
});

test('C02 (API): confirmado vira refunded e pendente vira cancelled imediatamente', async () => {
  const s = await startApp();
  try {
    const a = await s.loginAs('organizerA');
    const ev = createEvent(s.app);
    const api = (method, path, json) => s.client().request(method, `/api/partner${path}`, { headers: KEY, json });
    const t6 = (await api('POST', `/events/${ev.id}/purchases`, GOOD)).json();
    const t5 = (await api('POST', `/events/${ev.id}/purchases`, { ...GOOD, cardNumber: CARD('0003') })).json();

    const end = Date.now() + 3000;
    while (Date.now() < end && (await api('GET', `/tickets/${t6.ticketId}`)).json().status !== 'confirmed') await sleep(25);
    assert.equal((await api('GET', `/tickets/${t6.ticketId}`)).json().status, 'confirmed');
    assert.equal((await api('GET', `/tickets/${t5.ticketId}`)).json().status, 'pending');

    const t0 = Date.now();
    assert.equal((await cancelPost(a, ev.id)).status, 302);
    assert.equal((await api('GET', `/tickets/${t6.ticketId}`)).json().status, 'refunded');
    assert.equal((await api('GET', `/tickets/${t5.ticketId}`)).json().status, 'cancelled');
    assert.ok(Date.now() - t0 < 10000);
  } finally {
    await s.close();
  }
});
