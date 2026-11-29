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

// ---------- painel na página de gestão (HTTP) ----------

test('C01/F08-A1: gestão de evento novo mostra os 6 rótulos exatos com 0,0,0,3,R$ 0,00,0', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 3, price: '100,00' });
    const org = await s.loginAs('organizerA');
    const r = await org.get(`/organizer/events/${ev.id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(metrics(r.text), {
      confirmed: { label: 'Confirmados', value: '0' },
      pending: { label: 'Pendentes', value: '0' },
      checkins: { label: 'Check-ins', value: '0' },
      available: { label: 'Vagas disponíveis', value: '3' },
      revenue: { label: 'Receita', value: 'R$ 0,00' },
      refunded: { label: 'Estornados', value: '0' },
    });
  } finally {
    await s.close();
  }
});

test('C02/F08-A1/A2: fluxo do avaliador — lotação 3, R$ 100,00, 2 compras, preço R$ 150,00 e lotação 3, 3ª compra ⇒ R$ 350,00', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 2, price: '100,00' });
    const org = await s.loginAs('organizerA');
    const part = await s.loginAs('participant');

    assert.equal((await part.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') })).status, 302);
    assert.equal((await partnerBuy(s, ev.id)).status, 202);

    const edit = await org.post(`/organizer/events/${ev.id}/edit`, {
      name: 'Show', location: 'Bar', startsAt: futureLocal(30), capacity: '3', price: '150,00',
    });
    assert.equal(edit.status, 302);

    assert.equal((await partnerBuy(s, ev.id)).status, 202);

    const done = await waitFor(async () => (values((await org.get(`/organizer/events/${ev.id}`)).text).confirmed === '3'));
    assert.ok(done, 'três confirmados após o gateway');
    const v = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.deepEqual(v, {
      confirmed: '3', pending: '0', checkins: '0', available: '0', revenue: 'R$ 350,00', refunded: '0',
    });
  } finally {
    await s.close();
  }
});

test('C03/F08-A3: check-in real pela F06 sobe Check-ins em 1 e Confirmados continua igual', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 3 });
    const org = await s.loginAs('organizerA');
    const codes = [insertTicket(s.app, ev.id, 'confirmed'), insertTicket(s.app, ev.id, 'confirmed'), insertTicket(s.app, ev.id, 'confirmed')];

    const r = await org.post(`/organizer/events/${ev.id}/checkin`, { code: codes[0] });
    assert.equal(r.status, 200);
    assert.match(r.text, /Entrada liberada/);
    // a propria resposta do check-in (re-renderiza a gestao) ja traz o painel atualizado
    assert.equal(values(r.text).checkins, '1');
    assert.equal(values(r.text).confirmed, '3');

    const v = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.equal(v.checkins, '1');
    assert.equal(v.confirmed, '3');
    assert.equal(v.revenue, 'R$ 300,00');

    // segunda tentativa do mesmo código não duplica
    await org.post(`/organizer/events/${ev.id}/checkin`, { code: codes[0] });
    assert.equal(values((await org.get(`/organizer/events/${ev.id}`)).text).checkins, '1');
  } finally {
    await s.close();
  }
});

test('C04/F08-A4: pendente em Pendentes e Vagas; refunded/cancelled fora da receita; evento cancelado ⇒ vagas 0', async () => {
  const s = await startApp({ gatewayDelayScale: 1 }); // gateway lento: o pendente permanece pendente
  try {
    const ev = createEvent(s.app, { capacity: 5, price: '100,00' });
    const org = await s.loginAs('organizerA');
    const part = await s.loginAs('participant');

    assert.equal((await part.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0003') })).status, 302);
    const c1 = insertTicket(s.app, ev.id, 'confirmed');
    const c2 = insertTicket(s.app, ev.id, 'confirmed');
    insertTicket(s.app, ev.id, 'confirmed');

    let v = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.deepEqual(v, { confirmed: '3', pending: '1', checkins: '0', available: '1', revenue: 'R$ 300,00', refunded: '0' });

    s.app.db.prepare("UPDATE tickets SET status = 'refunded' WHERE code = ?").run(c1);
    s.app.db.prepare("UPDATE tickets SET status = 'cancelled' WHERE code = ?").run(c2);
    v = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.deepEqual(v, { confirmed: '1', pending: '1', checkins: '0', available: '3', revenue: 'R$ 100,00', refunded: '1' });

    s.app.db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
    v = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.equal(v.available, '0');
    assert.equal(v.refunded, '1');
  } finally {
    await s.close();
  }
});

test('C06/X-F08-F03-1: pendente aparece em Pendentes e depois em Confirmados com a receita; mudar o preço não altera a receita', async () => {
  const s = await startApp({ gatewayDelayScale: 0.1 }); // aprovacao em ~0,2 a 0,5 s
  try {
    const ev = createEvent(s.app, { capacity: 4, price: '80,00' });
    const org = await s.loginAs('organizerA');
    const part = await s.loginAs('participant');

    assert.equal((await part.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') })).status, 302);
    const before = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.deepEqual(before, { confirmed: '0', pending: '1', checkins: '0', available: '3', revenue: 'R$ 0,00', refunded: '0' });

    assert.ok(await waitFor(async () => values((await org.get(`/organizer/events/${ev.id}`)).text).confirmed === '1'));
    s.app.db.prepare('UPDATE events SET price_cents = 20000 WHERE id = ?').run(ev.id);
    const after = values((await org.get(`/organizer/events/${ev.id}`)).text);
    assert.deepEqual(after, { confirmed: '1', pending: '0', checkins: '0', available: '3', revenue: 'R$ 80,00', refunded: '0' });
  } finally {
    await s.close();
  }
});

test('C07/C08: vendas da vitrine (web) e da API de parceiros contam igual no mesmo painel', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 5, price: '50,00' });
    const org = await s.loginAs('organizerA');
    const part = await s.loginAs('participant');

    assert.equal((await part.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') })).status, 302);
    assert.ok(await waitFor(async () => values((await org.get(`/organizer/events/${ev.id}`)).text).confirmed === '1'));
    assert.deepEqual(
      values((await org.get(`/organizer/events/${ev.id}`)).text),
      { confirmed: '1', pending: '0', checkins: '0', available: '4', revenue: 'R$ 50,00', refunded: '0' },
    );

    assert.equal((await partnerBuy(s, ev.id)).status, 202);
    assert.ok(await waitFor(async () => values((await org.get(`/organizer/events/${ev.id}`)).text).confirmed === '2'));
    assert.deepEqual(
      values((await org.get(`/organizer/events/${ev.id}`)).text),
      { confirmed: '2', pending: '0', checkins: '0', available: '3', revenue: 'R$ 100,00', refunded: '0' },
    );
    const channels = s.app.db.prepare('SELECT channel FROM tickets WHERE event_id = ? ORDER BY channel').all(ev.id).map((r) => r.channel);
    assert.deepEqual(channels, ['partner', 'web']);
  } finally {
    await s.close();
  }
});

test('C05/X-F08-F02-1: posse — dono vê o painel; outro organizador 404 sem números; participante 403; visitante 302', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 3 });
    insertTicket(s.app, ev.id, 'confirmed', { priceCents: 123400 });
    const path = `/organizer/events/${ev.id}`;

    const a = await s.loginAs('organizerA');
    const ok = await a.get(path);
    assert.equal(ok.status, 200);
    assert.equal(values(ok.text).revenue, 'R$ 1.234,00');

    const b = await (await s.loginAs('organizerB')).get(path);
    assert.equal(b.status, 404);
    assert.deepEqual(metrics(b.text), {});
    assert.ok(!b.text.includes('1.234,00'));
    assert.ok(!b.text.includes('data-metric'));

    assert.equal((await (await s.loginAs('participant')).get(path)).status, 403);

    const v = await s.client().get(path);
    assert.equal(v.status, 302);
    assert.match(v.location, /^\/login/);
    assert.ok(!v.text.includes('data-metric'));
  } finally {
    await s.close();
  }
});

test('painel convive com o painel de check-in na gestão (painel de vendas vem antes)', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const org = await s.loginAs('organizerA');
    const html = (await org.get(`/organizer/events/${ev.id}`)).text;
    const iDash = html.indexOf('data-metric="confirmed"');
    const iCheckin = html.indexOf('data-form="checkin"');
    assert.ok(iDash > 0 && iCheckin > iDash);
  } finally {
    await s.close();
  }
});
