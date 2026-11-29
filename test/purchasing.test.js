'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { decide } = require('../src/features/purchasing/gateway');
const { futureLocal, sleep } = require('./helpers');
const { CODE_ALPHABET } = require('../src/core/ids');

const CARD = (last) => `400000000000${last}`;

function makeApp(over = {}) {
  return createApp({ dbPath: ':memory:', gatewayDelayScale: 0.02, seed: true, ...over });
}

function publishedEvent(app, { capacity = 5, price = '100,00', orgEmail = 'organizador.a@catraca.test' } = {}) {
  const orgId = app.db.prepare('SELECT id FROM users WHERE email = ?').get(orgEmail).id;
  const { event } = app.services.events.create(orgId, { name: 'Show', location: 'Bar', startsAt: futureLocal(30), capacity: String(capacity), price });
  app.services.events.publish(orgId, event.id);
  return { event, orgId };
}

const buy = (app, eventId, card = CARD('0001'), extra = {}) =>
  app.services.purchasing.purchase({ eventId, buyerEmail: 'ana@example.com', cardNumber: card, channel: 'partner', ...extra });

async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(50);
  }
  return false;
}

test('R06: compra nasce pendente, ocupa vaga e responde sem esperar o gateway (cartao 0003)', () => {
  const app = makeApp({ gatewayDelayScale: 1 });
  const { event } = publishedEvent(app, { capacity: 2 });
  const t0 = Date.now();
  const r = buy(app, event.id, CARD('0003'));
  assert.ok(Date.now() - t0 < 500);
  assert.equal(r.ok, true);
  assert.equal(r.ticket.status, 'pending');
  assert.equal(r.ticket.checkedIn, false);
  assert.equal(app.services.events.availableSeats(event.id), 1);
  app.close();
});

test('R06: entrada invalida nao cria ingresso', () => {
  const app = makeApp();
  const { event } = publishedEvent(app);
  const p = app.services.purchasing;
  const bad = [
    { eventId: event.id, buyerEmail: 'a@b.co', cardNumber: '123', channel: 'partner' },
    { eventId: event.id, buyerEmail: 'a@b.co', cardNumber: '40000000000000011', channel: 'partner' },
    { eventId: event.id, buyerEmail: 'a@b.co', cardNumber: '4000 0000 0000 0001', channel: 'partner' },
    { eventId: event.id, buyerEmail: 'abc', cardNumber: CARD('0001'), channel: 'partner' },
    { eventId: event.id, cardNumber: CARD('0001'), channel: 'partner' },
    { eventId: event.id, buyerEmail: 'a@b.co', channel: 'partner' },
    { buyerEmail: 'a@b.co', cardNumber: CARD('0001'), channel: 'partner' },
  ];
  for (const input of bad) assert.deepEqual(p.purchase(input), { ok: false, error: 'invalid_request' }, JSON.stringify(input));
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);
  app.close();
});

test('R02/R07: event_not_available e sold_out, nessa ordem de verificacao', () => {
  const app = makeApp();
  const { event, orgId } = publishedEvent(app, { capacity: 1 });
  const draft = app.services.events.create(orgId, { name: 'R', location: 'L', startsAt: futureLocal(5), capacity: '3', price: '10' }).event;
  const cancelled = publishedEvent(app).event;
  app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(cancelled.id);
  assert.equal(buy(app, 'evt_nao_existe').error, 'event_not_available');
  assert.equal(buy(app, draft.id).error, 'event_not_available');
  assert.equal(buy(app, cancelled.id).error, 'event_not_available');
  assert.equal(buy(app, event.id).ok, true);
  assert.equal(buy(app, event.id).error, 'sold_out');
  // corpo invalido vence evento inexistente
  assert.equal(buy(app, 'evt_nao_existe', '123').error, 'invalid_request');
  app.close();
});

test('gateway: faixas por final do cartao e escala padrao 1', () => {
  const ranges = { '0001': ['approved', 2000, 5000], '0002': ['declined', 2000, 5000], '0003': ['approved', 30000, 40000], '0004': ['declined', 30000, 40000], '9999': ['declined', 2000, 5000], '0000': ['declined', 2000, 5000] };
  for (const [last, [outcome, min, max]] of Object.entries(ranges)) {
    for (let i = 0; i < 300; i++) {
      const d = decide(CARD(last));
      assert.equal(d.outcome, outcome, last);
      assert.ok(d.delayMs >= min && d.delayMs <= max, `${last}: ${d.delayMs}`);
    }
    assert.equal(decide(CARD(last), { random: () => 0 }).delayMs, min);
    assert.equal(decide(CARD(last), { random: () => 1 }).delayMs, max);
  }
  assert.equal(decide(CARD('0003'), { scale: 0.01, random: () => 0 }).delayMs, 300);
  assert.equal(createApp({ dbPath: ':memory:' }).config.gatewayDelayScale, 1);
});

test('R08: aprovado -> confirmed (mantem vaga); recusado -> declined (libera vaga)', async () => {
  const app = makeApp();
  const { event } = publishedEvent(app, { capacity: 2 });
  app.start();
  const ok = buy(app, event.id, CARD('0001')).ticket;
  const no = buy(app, event.id, CARD('0002')).ticket;
  assert.equal(app.services.events.availableSeats(event.id), 0);
  const p = app.services.purchasing;
  assert.ok(await waitFor(() => p.getTicket(ok.id).status === 'confirmed' && p.getTicket(no.id).status === 'declined'), 'gateway nao respondeu');
  assert.equal(app.services.events.availableSeats(event.id), 1);
  assert.equal(p.statusLabel('confirmed'), 'confirmado');
  assert.equal(p.statusLabel('declined'), 'recusado');
  assert.equal(p.statusLabel('refunded'), 'estornado');
  await app.close();
});

test('R09: codigos unicos de 8 caracteres do alfabeto', () => {
  const app = makeApp();
  const { event } = publishedEvent(app, { capacity: 300 });
  const codes = new Set();
  for (let i = 0; i < 300; i++) {
    const { ticket } = buy(app, event.id);
    assert.match(ticket.code, /^[A-Z2-9]{8}$/);
    for (const ch of ticket.code) assert.ok(CODE_ALPHABET.includes(ch));
    codes.add(ticket.code);
  }
  assert.equal(codes.size, 300);
  app.close();
});

test('R03/R12: preco pago e congelado na compra', () => {
  const app = makeApp();
  const { event, orgId } = publishedEvent(app, { capacity: 3, price: '100,00' });
  const first = buy(app, event.id).ticket;
  assert.equal(app.services.events.update(orgId, event.id, { price: '150,00' }).ok, true);
  const second = buy(app, event.id).ticket;
  assert.equal(first.priceCents, 10000);
  assert.equal(second.priceCents, 15000);
  assert.equal(app.services.purchasing.getTicket(first.id).priceCents, 10000);
  app.close();
});

test('X-F03-F02: pendente ocupa vaga e impede reduzir a lotacao (R03/R05)', () => {
  const app = makeApp();
  const { event, orgId } = publishedEvent(app, { capacity: 2 });
  buy(app, event.id, CARD('0003'));
  buy(app, event.id, CARD('0003'));
  const r = app.services.events.update(orgId, event.id, { capacity: '1' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.capacity);
  assert.equal(app.services.events.update(orgId, event.id, { capacity: '3' }).ok, true);
  app.close();
});

test('R08: pendente sobrevive a reinicio (retomado por gateway_due_at)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-f03-'));
  const dbPath = path.join(dir, 'c.db');
  let app = makeApp({ dbPath, gatewayDelayScale: 0.05 }); // 0003 => 1,5 a 2 s
  const { event } = publishedEvent(app);
  const t = buy(app, event.id, CARD('0003')).ticket;
  await app.close(); // "servidor caiu" antes da resposta
  app = makeApp({ dbPath, gatewayDelayScale: 0.05 });
  assert.equal(app.services.purchasing.getTicket(t.id).status, 'pending');
  app.start();
  assert.ok(await waitFor(() => app.services.purchasing.getTicket(t.id).status === 'confirmed', 4000), 'nao foi retomado');
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('R11 base: resposta do gateway so altera ingresso pending', () => {
  const app = makeApp();
  const { event } = publishedEvent(app, { capacity: 4 });
  const p = app.services.purchasing;
  const ids = ['cancelled', 'refunded', 'declined', 'confirmed'].map((status) => {
    const { ticket } = buy(app, event.id, CARD('0001'));
    app.db.prepare('UPDATE tickets SET status = ? WHERE id = ?').run(status, ticket.id);
    return [ticket.id, status];
  });
  const changed = p.resolveDue(Date.now() + 60000);
  assert.equal(changed, 0);
  for (const [id, status] of ids) assert.equal(p.getTicket(id).status, status);
  app.close();
});

test('listByUser: so os ingressos do usuario, com nome do evento', () => {
  const app = makeApp();
  const { event } = publishedEvent(app);
  const uid = app.db.prepare("SELECT id FROM users WHERE role='participant'").get().id;
  buy(app, event.id, CARD('0001'), { channel: 'web', userId: uid });
  buy(app, event.id);
  const list = app.services.purchasing.listByUser(uid);
  assert.equal(list.length, 1);
  assert.equal(list[0].eventName, 'Show');
  assert.equal(list[0].channel, 'web');
  app.close();
});

test('X-F03-F01: agendador sobe com app.start/listen e para no close', async () => {
  const app = makeApp();
  const { event } = publishedEvent(app);
  await app.listen(0, '127.0.0.1');
  const t = buy(app, event.id, CARD('0001')).ticket;
  assert.ok(await waitFor(() => app.services.purchasing.getTicket(t.id).status === 'confirmed'));
  await app.close();
});
