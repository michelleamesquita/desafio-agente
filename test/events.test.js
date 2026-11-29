'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, futureLocal } = require('./helpers');
const { newId, ticketCode } = require('../src/core/ids');

const valid = (over = {}) => ({ name: 'Jazz no Porão', location: 'Bar do Porão', startsAt: futureLocal(30), capacity: '2', price: '100,00', ...over });

function orgId(app, email = 'organizador.a@catraca.test') {
  return app.db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
}

function insertTicket(app, eventId, status, price = 10000) {
  app.db.prepare(
    `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents, status, created_at)
     VALUES (?, ?, ?, NULL, 'x@y.test', 'partner', ?, ?, ?)`,
  ).run(newId('tkt'), ticketCode(), eventId, price, status, Date.now());
}

test('R01: cria evento valido como rascunho e rejeita campos invalidos', async () => {
  const t = await startApp();
  try {
    const a = await t.loginAs('organizerA');
    const ok = await a.post('/organizer/events/new', valid());
    assert.equal(ok.status, 302);
    assert.match(ok.location, /^\/organizer\/events\/evt_/);
    const ev = t.app.services.events.get(ok.location.split('/').pop());
    assert.equal(ev.status, 'draft');
    assert.equal(ev.priceCents, 10000);
    assert.equal(ev.capacity, 2);
    const before = t.app.db.prepare('SELECT COUNT(*) AS n FROM events').get().n;
    const yesterday = futureLocal(-1);
    for (const bad of [
      { capacity: '0' }, { capacity: '1.5' }, { capacity: 'abc' }, { price: '0' }, { price: '-3' }, { price: 'x' },
      { name: '  ' }, { location: '' }, { startsAt: yesterday }, { startsAt: 'lixo' },
    ]) {
      const r = await a.post('/organizer/events/new', valid(bad));
      assert.equal(r.status, 422, JSON.stringify(bad));
      assert.match(r.text, /role="alert"/);
    }
    assert.equal(t.app.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, before);
  } finally { await t.close(); }
});

test('R01: edicao tambem rejeita data no passado', async () => {
  const t = await startApp();
  try {
    const a = await t.loginAs('organizerA');
    const { event } = t.app.services.events.create(orgId(t.app), valid());
    const r = await a.post(`/organizer/events/${event.id}/edit`, valid({ startsAt: futureLocal(-1) }));
    assert.equal(r.status, 422);
    assert.equal(t.app.services.events.get(event.id).startsAt, event.startsAt);
  } finally { await t.close(); }
});

test('R02: rascunho fora de listPublished; publicar so o dono; cancelado fora', async () => {
  const t = await startApp();
  try {
    const svc = t.app.services.events;
    const { event } = svc.create(orgId(t.app), valid());
    assert.deepEqual(svc.listPublished(), []);
    const b = await t.loginAs('organizerB');
    assert.equal((await b.post(`/organizer/events/${event.id}/publish`, {})).status, 404);
    assert.equal(svc.get(event.id).status, 'draft');
    const a = await t.loginAs('organizerA');
    assert.equal((await a.post(`/organizer/events/${event.id}/publish`, {})).status, 302);
    assert.equal(svc.get(event.id).status, 'published');
    assert.equal(svc.listPublished().length, 1);
    assert.equal((await a.post(`/organizer/events/${event.id}/publish`, {})).status, 422);
    t.app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(event.id);
    assert.equal(svc.listPublished().length, 0);
  } finally { await t.close(); }
});

test('R03: reduzir lotacao abaixo das ocupadas e rejeitado, aumentar e aceito; preco novo nao muda ingressos', async () => {
  const t = await startApp();
  try {
    const svc = t.app.services.events;
    const id = orgId(t.app);
    const { event } = svc.create(id, valid());
    insertTicket(t.app, event.id, 'pending');
    insertTicket(t.app, event.id, 'confirmed');
    const a = await t.loginAs('organizerA');
    const low = await a.post(`/organizer/events/${event.id}/edit`, valid({ capacity: '1' }));
    assert.equal(low.status, 422);
    assert.match(low.text, /vagas ocupadas/);
    assert.equal(svc.get(event.id).capacity, 2);
    assert.equal((await a.post(`/organizer/events/${event.id}/edit`, valid({ capacity: '2' }))).status, 302);
    const up = await a.post(`/organizer/events/${event.id}/edit`, valid({ capacity: '3', price: '150,00' }));
    assert.equal(up.status, 302);
    const after = svc.get(event.id);
    assert.equal(after.capacity, 3);
    assert.equal(after.priceCents, 15000);
    const prices = t.app.db.prepare('SELECT DISTINCT price_cents AS p FROM tickets WHERE event_id=?').all(event.id);
    assert.deepEqual(prices.map((r) => r.p), [10000]);
  } finally { await t.close(); }
});

test('R05: ocupadas = pendentes + confirmados; disponiveis = lotacao - ocupadas; cancelado = 0', async () => {
  const t = await startApp();
  try {
    const svc = t.app.services.events;
    const { event } = svc.create(orgId(t.app), valid({ capacity: '3' }));
    assert.equal(svc.availableSeats(event.id), 3);
    insertTicket(t.app, event.id, 'pending');
    assert.equal(svc.availableSeats(event.id), 2);
    insertTicket(t.app, event.id, 'confirmed');
    assert.equal(svc.occupiedSeats(event.id), 2);
    insertTicket(t.app, event.id, 'declined');
    insertTicket(t.app, event.id, 'cancelled');
    insertTicket(t.app, event.id, 'refunded');
    assert.equal(svc.availableSeats(event.id), 1);
    t.app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(event.id);
    assert.equal(svc.availableSeats(event.id), 0);
    assert.equal(svc.availableSeats('evt_inexistente'), 0);
  } finally { await t.close(); }
});

test('R04: pagina de gestao com URL propria renderiza paineis registrados (ordenados)', async () => {
  const t = await startApp();
  try {
    t.app.hooks.managePanels.push({ order: 20, render: (ctx, e) => `<p>painel-B ${e.id}</p>` });
    t.app.hooks.managePanels.push({ order: 10, render: () => '<p>painel-A</p>' });
    const { event } = t.app.services.events.create(orgId(t.app), valid());
    const a = await t.loginAs('organizerA');
    const r = await a.get(`/organizer/events/${event.id}`);
    assert.equal(r.status, 200);
    assert.match(r.text, /Publicar evento/);
    assert.match(r.text, new RegExp(`action="/organizer/events/${event.id}/edit"`));
    assert.ok(r.text.indexOf('painel-A') > 0 && r.text.indexOf('painel-A') < r.text.indexOf('painel-B'));
  } finally { await t.close(); }
});

test('R13: organizador ve so os proprios eventos; acesso direto ao de outro = 404 sem dados', async () => {
  const t = await startApp();
  try {
    const { event } = t.app.services.events.create(orgId(t.app), valid({ name: 'Segredo da A', location: 'Local Secreto' }));
    const b = await t.loginAs('organizerB');
    const list = await b.get('/organizer');
    assert.equal(list.status, 200);
    assert.doesNotMatch(list.text, /Segredo da A/);
    for (const r of [
      await b.get(`/organizer/events/${event.id}`),
      await b.post(`/organizer/events/${event.id}/edit`, valid({ name: 'Hackeado' })),
      await b.post(`/organizer/events/${event.id}/publish`, {}),
    ]) {
      assert.equal(r.status, 404);
      assert.doesNotMatch(r.text, /Segredo da A|Local Secreto/);
    }
    assert.equal(t.app.services.events.get(event.id).name, 'Segredo da A');
    const a = await t.loginAs('organizerA');
    assert.match((await a.get('/organizer')).text, /Segredo da A/);
  } finally { await t.close(); }
});

test('R11 base: evento cancelado nao edita nem publica e a gestao nao oferece edicao', async () => {
  const t = await startApp();
  try {
    const svc = t.app.services.events;
    const id = orgId(t.app);
    const { event } = svc.create(id, valid());
    t.app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(event.id);
    assert.equal(svc.update(id, event.id, valid({ name: 'x' })).ok, false);
    assert.equal(svc.publish(id, event.id).ok, false);
    const a = await t.loginAs('organizerA');
    assert.equal((await a.post(`/organizer/events/${event.id}/edit`, valid({ name: 'x' }))).status, 422);
    assert.equal((await a.post(`/organizer/events/${event.id}/publish`, {})).status, 422);
    const page = await a.get(`/organizer/events/${event.id}`);
    assert.match(page.text, /Evento cancelado/);
    assert.doesNotMatch(page.text, /\/edit"/);
    assert.doesNotMatch(page.text, /Publicar evento/);
  } finally { await t.close(); }
});

test('acesso: visitante 302, participante 403 nas rotas de gestao', async () => {
  const t = await startApp();
  try {
    const { event } = t.app.services.events.create(orgId(t.app), valid());
    const p = await t.loginAs('participant');
    for (const path of ['/organizer', '/organizer/events/new', `/organizer/events/${event.id}`]) {
      const v = await t.client().get(path);
      assert.equal(v.status, 302, path);
      assert.match(v.location, /^\/login/);
      assert.equal((await p.get(path)).status, 403, path);
    }
    assert.equal((await p.post(`/organizer/events/${event.id}/publish`, {})).status, 403);
  } finally { await t.close(); }
});

test('evento sobrevive a fechar e reabrir o banco (arquivo)', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-f02-'));
  const dbPath = path.join(dir, 'c.db');
  let t = await startApp({ dbPath });
  const { event } = t.app.services.events.create(orgId(t.app), valid());
  await t.close();
  t = await startApp({ dbPath });
  try {
    assert.equal(t.app.services.events.get(event.id).name, 'Jazz no Porão');
    assert.equal(t.app.db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 3);
  } finally { await t.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
