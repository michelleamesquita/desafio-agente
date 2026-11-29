'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { startApp, futureLocal, sleep } = require('./helpers');

const CARD = (last) => `400000000000${last}`;
const KEY = 'catraca-partner-key-dev';

const userId = (app, email) => app.db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
const orgA = (app) => userId(app, 'organizador.a@catraca.test');

function createEvent(app, { capacity = 3, price = '100,00', publish = true, email = 'organizador.a@catraca.test' } = {}) {
  const id = userId(app, email);
  const { event } = app.services.events.create(id, { name: 'Show', location: 'Bar', startsAt: futureLocal(30), capacity: String(capacity), price });
  if (publish) app.services.events.publish(id, event.id);
  return event;
}

let seq = 0;
/** Insere um ingresso direto no banco (status, preco pago e check-in escolhidos). */
function insertTicket(app, eventId, status, { priceCents = 10000, checkedIn = 0, channel = 'web' } = {}) {
  seq += 1;
  app.db
    .prepare(
      `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents, status, checked_in, created_at)
       VALUES (?, ?, ?, NULL, 'x@example.com', ?, ?, ?, ?, ?)`,
    )
    .run(`tkt_dash${seq}`, `D${String(seq).padStart(7, '0')}`, eventId, channel, priceCents, status, checkedIn, Date.now());
  return `D${String(seq).padStart(7, '0')}`;
}

/** Le os valores do painel da pagina de gestao: { confirmed: '3', revenue: 'R$ 350,00', ... }. */
function metrics(html) {
  const out = {};
  const re = /<li data-metric="([a-z]+)"><span>([^<]*)<\/span> <strong>([^<]*)<\/strong><\/li>/g;
  let m;
  while ((m = re.exec(html))) out[m[1]] = { label: m[2], value: m[3] };
  return out;
}
const values = (html) => Object.fromEntries(Object.entries(metrics(html)).map(([k, v]) => [k, v.value]));

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(25);
  }
  return null;
}

const partnerBuy = (s, eventId, card = CARD('0001')) =>
  s.client().request('POST', `/api/partner/events/${eventId}/purchases`, {
    headers: { 'x-api-key': KEY },
    json: { buyerEmail: 'parceiro@example.com', cardNumber: card },
  });

// ---------- serviço: casos de borda ----------

test('compute: evento sem ingressos → zeros e vagas = lotação', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 7 });
  assert.deepEqual(app.services.dashboard.compute(ev.id), {
    confirmed: 0, pending: 0, checkins: 0, availableSeats: 7, revenueCents: 0, refunded: 0,
  });
  app.close();
});

test('compute: evento inexistente → zeros, sem lançar', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  assert.deepEqual(app.services.dashboard.compute('evt_naoexiste'), {
    confirmed: 0, pending: 0, checkins: 0, availableSeats: 0, revenueCents: 0, refunded: 0,
  });
  app.close();
});

test('compute: pendentes contam em Pendentes e ocupam vaga, mas não somam receita', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 5 });
  insertTicket(app, ev.id, 'pending');
  insertTicket(app, ev.id, 'pending');
  insertTicket(app, ev.id, 'confirmed');
  assert.deepEqual(app.services.dashboard.compute(ev.id), {
    confirmed: 1, pending: 2, checkins: 0, availableSeats: 2, revenueCents: 10000, refunded: 0,
  });
  app.close();
});

test('compute: check-in não reduz Confirmados nem a receita', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 5 });
  insertTicket(app, ev.id, 'confirmed', { checkedIn: 1 });
  insertTicket(app, ev.id, 'confirmed');
  const m = app.services.dashboard.compute(ev.id);
  assert.equal(m.confirmed, 2);
  assert.equal(m.checkins, 1);
  assert.equal(m.revenueCents, 20000);
  app.close();
});

test('compute: refunded/cancelled/declined não somam receita; só refunded conta em Estornados e só pending/confirmed ocupam vaga', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 10 });
  insertTicket(app, ev.id, 'confirmed', { priceCents: 5000 });
  insertTicket(app, ev.id, 'refunded', { priceCents: 5000 });
  insertTicket(app, ev.id, 'cancelled', { priceCents: 5000 });
  insertTicket(app, ev.id, 'declined', { priceCents: 5000 });
  // check-in marcado em ingresso que nao e confirmado nao conta em Check-ins
  insertTicket(app, ev.id, 'refunded', { priceCents: 5000, checkedIn: 1 });
  assert.deepEqual(app.services.dashboard.compute(ev.id), {
    confirmed: 1, pending: 0, checkins: 0, availableSeats: 9, revenueCents: 5000, refunded: 2,
  });
  app.close();
});

test('compute: evento cancelado → vagas 0; demais números preservados', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 4 });
  insertTicket(app, ev.id, 'confirmed');
  app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
  const m = app.services.dashboard.compute(ev.id);
  assert.equal(m.availableSeats, 0);
  assert.equal(m.confirmed, 1);
  app.close();
});

test('compute: ingressos de outro evento não entram na conta', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const a = createEvent(app);
  const b = createEvent(app);
  insertTicket(app, b.id, 'confirmed');
  insertTicket(app, b.id, 'pending');
  assert.equal(app.services.dashboard.compute(a.id).confirmed, 0);
  assert.equal(app.services.dashboard.compute(a.id).pending, 0);
  assert.equal(app.services.dashboard.compute(a.id).revenueCents, 0);
  app.close();
});

test('compute: receita usa o preço pago congelado, não o preço atual do evento', () => {
  const app = createApp({ dbPath: ':memory:', seed: true });
  const ev = createEvent(app, { capacity: 5, price: '100,00' });
  insertTicket(app, ev.id, 'confirmed', { priceCents: 10000 });
  app.db.prepare('UPDATE events SET price_cents = 99999 WHERE id = ?').run(ev.id);
  assert.equal(app.services.dashboard.compute(ev.id).revenueCents, 10000);
  app.close();
});
