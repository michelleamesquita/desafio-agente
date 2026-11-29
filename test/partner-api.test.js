'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CODE_ALPHABET } = require('../src/core/ids');
const { startApp, futureLocal, sleep } = require('./helpers');

const KEY = 'catraca-partner-key-dev';
const AUTH = { 'x-api-key': KEY };
const CARD = (last) => `400000000000${last}`;
const GOOD = { buyerEmail: 'a@b.co', cardNumber: CARD('0001') };

const organizerId = (app) => app.db.prepare("SELECT id FROM users WHERE email = 'organizador.a@catraca.test'").get().id;

function createEvent(app, { capacity = 5, price = '100,00', publish = true, name = 'Show' } = {}) {
  const orgId = organizerId(app);
  const { event } = app.services.events.create(orgId, { name, location: 'Bar', startsAt: futureLocal(30), capacity: String(capacity), price });
  if (publish) app.services.events.publish(orgId, event.id);
  return event;
}

const api = (s, method, path, { headers = AUTH, json, raw } = {}) =>
  s.client().request(method, `/api/partner${path}`, { headers, json: raw !== undefined ? raw : json });

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(30);
  }
  return null;
}

test('C01/C05: listagem, compra 202 e consulta do ingresso', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 3, price: '12,34' });

    const list = await api(s, 'GET', '/events');
    assert.equal(list.status, 200);
    assert.match(list.headers.get('content-type'), /application\/json/);
    const arr = list.json();
    assert.ok(Array.isArray(arr));
    const item = arr.find((e) => e.id === ev.id);
    assert.deepEqual(Object.keys(item).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    assert.match(item.startsAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    assert.equal(item.priceCents, 1234);
    assert.equal(item.availableSeats, 3);

    const buy = await api(s, 'POST', `/events/${ev.id}/purchases`, { json: GOOD });
    assert.equal(buy.status, 202);
    const b = buy.json();
    assert.deepEqual(Object.keys(b).sort(), ['code', 'status', 'ticketId']);
    assert.equal(b.status, 'pending');
    assert.match(b.ticketId, /^tkt_[a-z0-9]{8}$/);
    assert.equal(b.code.length, 8);
    assert.ok([...b.code].every((c) => CODE_ALPHABET.includes(c)));

    const got = await api(s, 'GET', `/tickets/${b.ticketId}`);
    assert.equal(got.status, 200);
    assert.deepEqual(got.json(), { ticketId: b.ticketId, code: b.code, eventId: ev.id, status: 'pending', checkedIn: false });
    assert.equal((await api(s, 'GET', '/events')).json().find((e) => e.id === ev.id).availableSeats, 2);
  } finally {
    await s.close();
  }
});

test('C05: codigos de compras distintas sao unicos', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 20 });
    const codes = new Set();
    for (let i = 0; i < 15; i++) {
      const r = await api(s, 'POST', `/events/${ev.id}/purchases`, { json: GOOD });
      assert.equal(r.status, 202);
      codes.add(r.json().code);
    }
    assert.equal(codes.size, 15);
  } finally {
    await s.close();
  }
});

test('C02: as tres rotas exigem X-Api-Key (401 antes de qualquer validacao)', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const cases = [
      ['GET', '/events', undefined],
      ['POST', `/events/${ev.id}/purchases`, GOOD],
      ['GET', '/tickets/tkt_inexistente', undefined],
      ['POST', '/events/evt_nao_existe/purchases', undefined], // corpo invalido + evento inexistente
    ];
    for (const headers of [{}, { 'x-api-key': 'errada' }, { 'x-api-key': '' }]) {
      for (const [method, path, json] of cases) {
        const r = await api(s, method, path, { headers, json });
        assert.equal(r.status, 401, `${method} ${path}`);
        assert.deepEqual(r.json(), { error: 'unauthorized' });
      }
    }
    const malformed = await api(s, 'POST', `/events/${ev.id}/purchases`, { headers: {}, raw: '{nao-e-json' });
    assert.equal(malformed.status, 401);
    // rota inexistente: 401 sem chave, 404 not_found com chave
    assert.equal((await api(s, 'GET', '/nada', { headers: {} })).status, 401);
    const nf = await api(s, 'GET', '/nada');
    assert.equal(nf.status, 404);
    assert.deepEqual(nf.json(), { error: 'not_found' });
    // nenhuma compra foi criada
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);
  } finally {
    await s.close();
  }
});

test('C02: a chave vem da configuracao (partnerApiKey)', async () => {
  const s = await startApp({ partnerApiKey: 'outra-chave' });
  try {
    assert.equal((await api(s, 'GET', '/events', { headers: AUTH })).status, 401);
    assert.equal((await api(s, 'GET', '/events', { headers: { 'x-api-key': 'outra-chave' } })).status, 200);
  } finally {
    await s.close();
  }
});

test('C03: erros de compra na ordem 422 -> 404 -> 409', async () => {
  const s = await startApp();
  try {
    const { app } = s;
    const ev = createEvent(app, { capacity: 1 });
    const draft = createEvent(app, { publish: false });
    const cancelled = createEvent(app);
    app.db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run(Date.now(), cancelled.id);
    const buy = (id, json, raw) => api(s, 'POST', `/events/${id}/purchases`, { json, raw });
    const expectErr = (r, status, error) => {
      assert.equal(r.status, status);
      assert.deepEqual(r.json(), { error });
    };

    expectErr(await buy(ev.id, { buyerEmail: 'a@b.co', cardNumber: '123' }), 422, 'invalid_request');
    expectErr(await buy(ev.id, { buyerEmail: 'a@b.co', cardNumber: '40000000000000011' }), 422, 'invalid_request');
    expectErr(await buy(ev.id, { buyerEmail: 'x', cardNumber: CARD('0001') }), 422, 'invalid_request');
    expectErr(await buy(ev.id, {}), 422, 'invalid_request');
    expectErr(await buy(ev.id, undefined), 422, 'invalid_request');
    expectErr(await buy(ev.id, { buyerEmail: 5, cardNumber: 4000000000000001 }), 422, 'invalid_request');
    expectErr(await buy(ev.id, undefined, '{quebrado'), 422, 'invalid_request');
    expectErr(await buy(ev.id, undefined, '[1,2]'), 422, 'invalid_request');

    expectErr(await buy('evt_nao_existe', GOOD), 404, 'event_not_available');
    expectErr(await buy(draft.id, GOOD), 404, 'event_not_available');
    expectErr(await buy(cancelled.id, GOOD), 404, 'event_not_available');
    // corpo invalido + evento inexistente -> 422
    expectErr(await buy('evt_nao_existe', { buyerEmail: 'a@b.co', cardNumber: '123' }), 422, 'invalid_request');
    expectErr(await buy('evt_nao_existe', undefined, '{quebrado'), 422, 'invalid_request');

    assert.equal((await buy(ev.id, GOOD)).status, 202);
    expectErr(await buy(ev.id, GOOD), 409, 'sold_out');

    expectErr(await api(s, 'GET', '/tickets/tkt_inexistente'), 404, 'ticket_not_found');
    assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 1);
  } finally {
    await s.close();
  }
});

test('C04/C08: so eventos publicados e nao cancelados; availableSeats = lotacao - (pendentes+confirmados)', async () => {
  const s = await startApp();
  try {
    const { app } = s;
    // evento criado e publicado pela interface do organizador (F02)
    const org = await s.loginAs('organizerA');
    const created = await org.post('/organizer/events/new', {
      name: 'Via UI', location: 'Sala 1', startsAt: futureLocal(10), capacity: '2', price: '50,00',
    });
    assert.equal(created.status, 302);
    const uiId = created.location.split('/').pop();
    const draftList = (await api(s, 'GET', '/events')).json();
    assert.ok(!draftList.some((e) => e.id === uiId), 'rascunho nao aparece');
    assert.equal((await org.post(`/organizer/events/${uiId}/publish`, {})).status, 302);

    const draft = createEvent(app, { publish: false, name: 'Rascunho' });
    const cancelled = createEvent(app, { name: 'Cancelado' });
    app.db.prepare("UPDATE events SET status='cancelled', cancelled_at=? WHERE id=?").run(Date.now(), cancelled.id);

    const list = (await api(s, 'GET', '/events')).json();
    const ids = list.map((e) => e.id);
    assert.ok(ids.includes(uiId));
    assert.ok(!ids.includes(draft.id));
    assert.ok(!ids.includes(cancelled.id));
    const ui = list.find((e) => e.id === uiId);
    assert.equal(ui.priceCents, 5000);
    assert.equal(ui.availableSeats, 2);

    // esgotar: availableSeats 0 e igual a events.availableSeats
    for (let i = 0; i < 2; i++) assert.equal((await api(s, 'POST', `/events/${uiId}/purchases`, { json: GOOD })).status, 202);
    const after = (await api(s, 'GET', '/events')).json().find((e) => e.id === uiId);
    assert.equal(after.availableSeats, 0);
    assert.equal(after.availableSeats, app.services.events.availableSeats(uiId));
    assert.equal((await api(s, 'POST', `/events/${uiId}/purchases`, { json: GOOD })).status, 409);
  } finally {
    await s.close();
  }
});

test('C07: cross F03 - gateway confirma (0001) / recusa (0002) e devolve a vaga', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 2 });
    const ok = (await api(s, 'POST', `/events/${ev.id}/purchases`, { json: { ...GOOD, cardNumber: CARD('0001') } })).json();
    const ko = (await api(s, 'POST', `/events/${ev.id}/purchases`, { json: { ...GOOD, cardNumber: CARD('0002') } })).json();
    const status = async (id) => (await api(s, 'GET', `/tickets/${id}`)).json();
    assert.equal((await status(ok.ticketId)).status, 'pending');
    assert.ok(await waitFor(async () => (await status(ok.ticketId)).status === 'confirmed'), 'confirmed');
    assert.ok(await waitFor(async () => (await status(ko.ticketId)).status === 'declined'), 'declined');
    assert.equal((await status(ok.ticketId)).checkedIn, false);
    assert.equal((await status(ko.ticketId)).checkedIn, false);
    const item = (await api(s, 'GET', '/events')).json().find((e) => e.id === ev.id);
    assert.equal(item.availableSeats, 1);
  } finally {
    await s.close();
  }
});

test('C07: ingresso de outro canal (web) e consultavel pela API; checkedIn reflete o banco', async () => {
  const s = await startApp();
  try {
    const { app } = s;
    const ev = createEvent(app, { capacity: 3 });
    const userId = app.db.prepare("SELECT id FROM users WHERE role = 'participant' LIMIT 1").get().id;
    const r = app.services.purchasing.purchase({
      eventId: ev.id, buyerEmail: 'web@example.com', cardNumber: CARD('0001'), channel: 'web', userId,
    });
    assert.equal(r.ok, true);
    const t = r.ticket;
    const got = await api(s, 'GET', `/tickets/${t.id}`);
    assert.equal(got.status, 200);
    assert.deepEqual(got.json(), { ticketId: t.id, code: t.code, eventId: ev.id, status: 'pending', checkedIn: false });
    assert.ok(await waitFor(async () => (await api(s, 'GET', `/tickets/${t.id}`)).json().status === 'confirmed'));
    app.db.prepare('UPDATE tickets SET checked_in = 1, checked_in_at = ? WHERE id = ?').run(Date.now(), t.id);
    assert.equal((await api(s, 'GET', `/tickets/${t.id}`)).json().checkedIn, true);
    // a vaga do ingresso web conta na listagem
    assert.equal((await api(s, 'GET', '/events')).json().find((e) => e.id === ev.id).availableSeats, 2);
  } finally {
    await s.close();
  }
});

test('C06/F05-A6: rajada de 30 compras paralelas em lotacao 5 => exatamente 5x202 e 25x409 (2 rodadas)', async () => {
  const s = await startApp();
  try {
    for (let round = 1; round <= 2; round++) {
      const ev = createEvent(s.app, { capacity: 5, name: `Rajada ${round}` });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          fetch(`${s.base}/api/partner/events/${ev.id}/purchases`, {
            method: 'POST',
            headers: { ...AUTH, 'content-type': 'application/json' },
            body: JSON.stringify({ buyerEmail: `p${i}@example.com`, cardNumber: CARD('0001') }),
          }).then(async (res) => ({ status: res.status, body: await res.json() })),
        ),
      );
      const count = (code) => responses.filter((r) => r.status === code).length;
      assert.equal(count(202), 5, `rodada ${round}: 202`);
      assert.equal(count(409), 25, `rodada ${round}: 409`);
      assert.equal(responses.length, 30);
      for (const r of responses) if (r.status === 409) assert.deepEqual(r.body, { error: 'sold_out' });
      const codes = responses.filter((r) => r.status === 202).map((r) => r.body.code);
      assert.equal(new Set(codes).size, 5);
      const occupied = s.app.db
        .prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')")
        .get(ev.id).n;
      assert.equal(occupied, 5);
      assert.equal(s.app.services.events.availableSeats(ev.id), 0);
    }
  } finally {
    await s.close();
  }
});
