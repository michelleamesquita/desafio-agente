'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { startApp, futureLocal, sleep } = require('./helpers');

const MSG = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  unconfirmed: 'Ingresso não confirmado',
  used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
};

const CARD = (last) => `400000000000${last}`;

function orgId(app, email = 'organizador.a@catraca.test') {
  return app.db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
}

function publishedEvent(app, { email, capacity = 20 } = {}) {
  const id = orgId(app, email);
  const { event } = app.services.events.create(id, { name: 'Show', location: 'Bar', startsAt: futureLocal(30), capacity: String(capacity), price: '50,00' });
  app.services.events.publish(id, event.id);
  return event;
}

/** Insere um ingresso direto no banco com o status desejado. */
let seq = 0;
function insertTicket(app, eventId, status, { checkedIn = 0, code } = {}) {
  seq += 1;
  const c = code || `T${String(seq).padStart(7, '0')}`;
  app.db
    .prepare(
      `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents, status, checked_in, created_at)
       VALUES (?, ?, ?, NULL, 'x@example.com', 'partner', 5000, ?, ?, ?)`,
    )
    .run(`tkt_test${seq}`, c, eventId, status, checkedIn, Date.now());
  return c;
}

const row = (app, code) => app.db.prepare('SELECT * FROM tickets WHERE code = ?').get(code);

async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(25);
  }
  return false;
}

test('F06-A1: cada mensagem exata pelo serviço (inválido, cancelado, não confirmado, já utilizado, liberada)', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = publishedEvent(app);
  const ok = insertTicket(app, ev.id, 'confirmed');
  const pend = insertTicket(app, ev.id, 'pending');
  const { checkin } = app.services;

  assert.deepEqual(checkin.attempt(ev.id, 'ZZZZZZZZ'), { result: 'invalid', message: MSG.invalid });
  assert.deepEqual(checkin.attempt(ev.id, pend), { result: 'unconfirmed', message: MSG.unconfirmed });
  assert.deepEqual(checkin.attempt(ev.id, ok), { result: 'ok', message: MSG.ok });
  assert.deepEqual(checkin.attempt(ev.id, ok), { result: 'used', message: MSG.used });
  app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
  assert.deepEqual(checkin.attempt(ev.id, ok), { result: 'cancelled', message: MSG.cancelled });
  app.close();
});

test('F06-A1: check-in preenche checked_in e checked_in_at uma única vez', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = publishedEvent(app);
  const code = insertTicket(app, ev.id, 'confirmed');
  assert.equal(row(app, code).checked_in, 0);
  assert.equal(row(app, code).checked_in_at, null);
  app.services.checkin.attempt(ev.id, code);
  const first = row(app, code);
  assert.equal(first.checked_in, 1);
  assert.ok(first.checked_in_at > 0);
  app.services.checkin.attempt(ev.id, code);
  assert.equal(row(app, code).checked_in_at, first.checked_in_at);
  assert.equal(row(app, code).status, 'confirmed');
  app.close();
});

test('F06-A1: ordem — inválido vence cancelado; cancelado vence não confirmado e já utilizado', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = publishedEvent(app);
  const other = publishedEvent(app);
  const pending = insertTicket(app, ev.id, 'pending');
  const used = insertTicket(app, ev.id, 'confirmed', { checkedIn: 1 });
  const otherCode = insertTicket(app, other.id, 'confirmed');
  const { checkin } = app.services;

  assert.equal(checkin.attempt(ev.id, pending).result, 'unconfirmed');
  assert.equal(checkin.attempt(ev.id, used).result, 'used');

  app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
  assert.equal(checkin.attempt(ev.id, pending).result, 'cancelled');
  assert.equal(checkin.attempt(ev.id, used).result, 'cancelled');
  assert.equal(checkin.attempt(ev.id, 'ZZZZZZZZ').result, 'invalid');
  assert.equal(checkin.attempt(ev.id, otherCode).result, 'invalid'); // outro evento (ativo) continua inválido
  app.close();
});

test('X-F06-F03-1: só confirmed libera; pending/declined/cancelled/refunded → não confirmado', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = publishedEvent(app);
  for (const status of ['pending', 'declined', 'cancelled', 'refunded']) {
    const code = insertTicket(app, ev.id, status);
    assert.equal(app.services.checkin.attempt(ev.id, code).message, MSG.unconfirmed, status);
    assert.equal(row(app, code).checked_in, 0, status);
  }
  app.close();
});

test('F06-A2: ingresso de outro evento e código inexistente são inválidos; código é normalizado', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const a = publishedEvent(app);
  const b = publishedEvent(app);
  const inB = insertTicket(app, b.id, 'confirmed');
  const inA = insertTicket(app, a.id, 'confirmed', { code: 'ABCD1234' });
  const { checkin } = app.services;

  assert.equal(checkin.attempt(a.id, inB).message, MSG.invalid);
  assert.equal(row(app, inB).checked_in, 0);
  assert.equal(checkin.attempt(a.id, '').message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, '   ').message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, undefined).message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, null).message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, 12345678).message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, ['ABCD1234']).message, MSG.invalid);
  assert.equal(checkin.attempt(a.id, 'X'.repeat(5000)).message, MSG.invalid);
  assert.equal(checkin.attempt('evt_inexistente', inA).message, MSG.invalid);
  assert.equal(row(app, 'ABCD1234').checked_in, 0);

  assert.equal(checkin.attempt(a.id, ' abcd1234 ').message, MSG.ok);
  assert.equal(row(app, 'ABCD1234').checked_in, 1);
  assert.equal(checkin.attempt(a.id, 'abcd1234').message, MSG.used);
  app.close();
});

test('F06-A3: 10 envios simultâneos pela HTTP liberam a entrada uma única vez', async () => {
  const s = await startApp();
  try {
    const ev = publishedEvent(s.app);
    const code = insertTicket(s.app, ev.id, 'confirmed');
    const org = await s.loginAs('organizerA');
    const rs = await Promise.all(Array.from({ length: 10 }, () => org.post(`/organizer/events/${ev.id}/checkin`, { code })));
    assert.ok(rs.every((r) => r.status === 200));
    const count = (m) => rs.filter((r) => r.text.includes(m)).length;
    assert.equal(count(MSG.ok), 1);
    assert.equal(count(MSG.used), 9);
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE checked_in = 1').get().n, 1);
  } finally {
    await s.close();
  }
});

test('F06-A3: dois processos/apps no mesmo arquivo liberam a entrada uma única vez (UPDATE condicional)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-f06-'));
  const dbPath = path.join(dir, 'c.db');
  const app1 = createApp({ dbPath, seed: true });
  const app2 = createApp({ dbPath, seed: true });
  try {
    const ev = publishedEvent(app1);
    const code = insertTicket(app1, ev.id, 'confirmed');
    const results = [];
    for (let i = 0; i < 6; i += 1) results.push((i % 2 ? app2 : app1).services.checkin.attempt(ev.id, code).result);
    assert.equal(results.filter((r) => r === 'ok').length, 1);
    assert.equal(results.filter((r) => r === 'used').length, 5);
  } finally {
    app1.close();
    app2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('F06-A4: posse e papel — outro organizador 404, participante 403, visitante 302; nada muda', async () => {
  const s = await startApp();
  try {
    const ev = publishedEvent(s.app);
    const code = insertTicket(s.app, ev.id, 'confirmed');
    const url = `/organizer/events/${ev.id}/checkin`;

    const b = await s.loginAs('organizerB');
    const rb = await b.post(url, { code });
    assert.equal(rb.status, 404);
    assert.ok(!rb.text.includes(MSG.ok));
    assert.ok(!rb.text.includes('Show'));

    const p = await s.loginAs('participant');
    assert.equal((await p.post(url, { code })).status, 403);

    const v = s.client();
    const rv = await v.post(url, { code });
    assert.equal(rv.status, 302);
    assert.match(rv.location, /^\/login/);

    assert.equal((await b.post('/organizer/events/evt_inexistente/checkin', { code })).status, 404);
    assert.equal(row(s.app, code).checked_in, 0);
  } finally {
    await s.close();
  }
});

test('X-F06-F02-1: a gestão mostra o formulário do evento certo e a mensagem após o check-in', async () => {
  const s = await startApp();
  try {
    const ev = publishedEvent(s.app);
    const ev2 = publishedEvent(s.app);
    const code = insertTicket(s.app, ev.id, 'confirmed');
    const org = await s.loginAs('organizerA');

    const page = await org.get(`/organizer/events/${ev.id}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`action="/organizer/events/${ev.id}/checkin"`));
    assert.ok(page.text.includes('name="code"'));
    assert.ok(!page.text.includes(`/organizer/events/${ev2.id}/checkin`));
    assert.ok(!page.text.includes(MSG.ok));

    const r1 = await org.post(`/organizer/events/${ev.id}/checkin`, { code: ` ${code.toLowerCase()} ` });
    assert.equal(r1.status, 200);
    assert.ok(r1.text.includes(MSG.ok));
    assert.ok(r1.text.includes(`action="/organizer/events/${ev.id}/checkin"`));
    const r2 = await org.post(`/organizer/events/${ev.id}/checkin`, { code });
    assert.ok(r2.text.includes(MSG.used));
    const r3 = await org.post(`/organizer/events/${ev.id}/checkin`, { code: 'ZZZZZZZZ' });
    assert.ok(r3.text.includes(MSG.invalid));
    const r4 = await org.postJson(`/organizer/events/${ev.id}/checkin`, { code: 123 });
    assert.ok(r4.text.includes(MSG.invalid));
    const r5 = await org.post(`/organizer/events/${ev.id}/checkin`, {});
    assert.ok(r5.text.includes(MSG.invalid));
  } finally {
    await s.close();
  }
});

test('F06-A1: evento cancelado — painel continua disponível e mostra "Evento cancelado"', async () => {
  const s = await startApp();
  try {
    const ev = publishedEvent(s.app);
    const code = insertTicket(s.app, ev.id, 'confirmed');
    s.app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
    const org = await s.loginAs('organizerA');
    assert.ok((await org.get(`/organizer/events/${ev.id}`)).text.includes(`/organizer/events/${ev.id}/checkin`));
    const r = await org.post(`/organizer/events/${ev.id}/checkin`, { code });
    assert.equal(r.status, 200);
    assert.ok(r.text.includes(MSG.cancelled));
    assert.equal(row(s.app, code).checked_in, 0);
  } finally {
    await s.close();
  }
});

test('X-F06-F03-1: compra real (cartão ...0001) — pendente não confirmado; depois confirmado libera e marca checkedIn', async () => {
  const app = createApp({ dbPath: ':memory:', gatewayDelayScale: 1, seed: true });
  try {
    const ev = publishedEvent(app);
    const r = app.services.purchasing.purchase({ eventId: ev.id, buyerEmail: 'ana@example.com', cardNumber: CARD('0001'), channel: 'partner' });
    assert.equal(r.ok, true);
    assert.equal(r.ticket.status, 'pending');
    assert.equal(app.services.checkin.attempt(ev.id, r.ticket.code).message, MSG.unconfirmed);
    assert.equal(app.services.purchasing.getTicket(r.ticket.id).checkedIn, false);

    // Simula o vencimento do gateway (sem esperar 2-5 s): aplica a decisão já gravada.
    app.db.prepare('UPDATE tickets SET gateway_due_at = 0 WHERE id = ?').run(r.ticket.id);
    app.services.purchasing.resolveDue(Date.now());
    assert.equal(app.services.purchasing.getTicket(r.ticket.id).status, 'confirmed');

    assert.equal(app.services.checkin.attempt(ev.id, r.ticket.code).message, MSG.ok);
    assert.equal(app.services.purchasing.getTicket(r.ticket.id).checkedIn, true);
    assert.equal(app.services.checkin.attempt(ev.id, r.ticket.code).message, MSG.used);
  } finally {
    app.close();
  }
});

test('X-F06-F03-1: compras reais com gateway rápido — aprovada (...0001) libera; recusada (...0002) não confirmado', async () => {
  const app = createApp({ dbPath: ':memory:', gatewayDelayScale: 0.02, seed: true });
  await app.start();
  try {
    const ev = publishedEvent(app);
    const buy = (card) => app.services.purchasing.purchase({ eventId: ev.id, buyerEmail: 'ana@example.com', cardNumber: card, channel: 'web' }).ticket;
    const approved = buy(CARD('0001'));
    const declined = buy(CARD('0002'));
    assert.ok(await waitFor(() => app.services.purchasing.getTicket(approved.id).status === 'confirmed' && app.services.purchasing.getTicket(declined.id).status === 'declined', 5000));

    assert.equal(app.services.checkin.attempt(ev.id, declined.code).message, MSG.unconfirmed);
    assert.equal(app.services.checkin.attempt(ev.id, approved.code).message, MSG.ok);
    assert.equal(app.services.purchasing.getTicket(approved.id).checkedIn, true);
    assert.equal(app.services.purchasing.getTicket(declined.id).checkedIn, false);
  } finally {
    app.close();
  }
});
