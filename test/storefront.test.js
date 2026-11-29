'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, futureLocal, sleep } = require('./helpers');

const CARD = (last) => `400000000000${last}`;
const ORG_EMAIL = 'organizador.a@catraca.test';

function createEvent(app, { name = 'Show', capacity = 5, price = '100,00', location = 'Bar do Zé', publish = true } = {}) {
  const orgId = app.db.prepare('SELECT id FROM users WHERE email = ?').get(ORG_EMAIL).id;
  const { event } = app.services.events.create(orgId, { name, location, startsAt: futureLocal(30), capacity: String(capacity), price });
  if (publish) app.services.events.publish(orgId, event.id);
  return event;
}

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(50);
  }
  return false;
}

test('F04-A1: vitrine publica lista so publicados e nao cancelados, com nome, data, local, preco e vagas', async () => {
  const s = await startApp();
  try {
    const pub = createEvent(s.app, { name: 'Publicado <b>X</b>', capacity: 7, price: '1234,56' });
    createEvent(s.app, { name: 'Rascunho Secreto', publish: false });
    const cancelled = createEvent(s.app, { name: 'Cancelado Sumido' });
    s.app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(cancelled.id);

    const r = await s.client().get('/');
    assert.equal(r.status, 200);
    assert.match(r.text, /Publicado &lt;b&gt;X&lt;\/b&gt;/);
    assert.ok(!r.text.includes('<b>X</b>'), 'nome deve ser escapado');
    assert.match(r.text, /Bar do Zé/);
    assert.match(r.text, /R\$ 1\.234,56/);
    assert.match(r.text, /Vagas: 7/);
    assert.match(r.text, /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
    assert.ok(r.text.includes(`/events/${pub.id}`));
    assert.ok(!r.text.includes('Rascunho Secreto'));
    assert.ok(!r.text.includes('Cancelado Sumido'));
  } finally {
    await s.close();
  }
});

test('detalhe: evento publicado aparece; rascunho, cancelado e inexistente dao 404', async () => {
  const s = await startApp();
  try {
    const pub = createEvent(s.app, { name: 'Detalhe OK' });
    const draft = createEvent(s.app, { name: 'Rascunho', publish: false });
    const cancelled = createEvent(s.app, { name: 'Cancelado' });
    s.app.db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(cancelled.id);
    const c = s.client();
    const ok = await c.get(`/events/${pub.id}`);
    assert.equal(ok.status, 200);
    assert.match(ok.text, /Detalhe OK/);
    assert.match(ok.text, /name="cardNumber"/);
    for (const id of [draft.id, cancelled.id, 'evt_naoexiste']) {
      const r = await c.get(`/events/${id}`);
      assert.equal(r.status, 404, id);
      assert.ok(!r.text.includes('Rascunho') && !r.text.includes('Cancelado'));
    }
  } finally {
    await s.close();
  }
});

test('F04-A2: compra exige participante; visitante vai ao login, organizador recebe 403, participante vai a /my-tickets com pendente', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 3 });
    const visitor = await s.client().post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') });
    assert.equal(visitor.status, 302);
    assert.match(visitor.location, /^\/login\?next=/);
    assert.equal(decodeURIComponent(visitor.location.split('next=')[1]), `/events/${ev.id}`);

    const org = await s.loginAs('organizerA');
    assert.equal((await org.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') })).status, 403);
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);

    const p = await s.loginAs('participant');
    const t0 = Date.now();
    const buy = await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') });
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(buy.status, 302);
    assert.equal(buy.location, '/my-tickets');
    const mine = await p.get('/my-tickets');
    assert.match(mine.text, /pendente/);
    assert.match(mine.text, /Show/);
  } finally {
    await s.close();
  }
});

test('F04-A3 / X-F04-F03-1: pendente vira confirmado em /my-tickets; codigo de 8 caracteres; channel web com userId', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const p = await s.loginAs('participant');
    await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') });
    const first = await p.get('/my-tickets');
    assert.match(first.text, /pendente/);
    assert.ok(await waitFor(async () => /confirmado/.test((await p.get('/my-tickets')).text)));
    const html = (await p.get('/my-tickets')).text;
    assert.ok(!/pendente<\/td>/.test(html));
    const m = /<code>([A-Z2-9]{8})<\/code>/.exec(html);
    assert.ok(m, 'codigo de 8 caracteres');
    const ticket = s.app.services.purchasing.getTicketByCode(m[1]);
    assert.equal(ticket.channel, 'web');
    assert.equal(ticket.userId, s.app.db.prepare('SELECT id FROM users WHERE email = ?').get('participante@catraca.test').id);
    assert.equal(ticket.status, 'confirmed');
  } finally {
    await s.close();
  }
});

test('F04-A4 / X-F04-F03-1: pendente reduz vagas; recusa as devolve e o rotulo e recusado', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app, { capacity: 2 });
    const p = await s.loginAs('participant');
    assert.match((await p.get('/')).text, /Vagas: 2/);
    await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0002') });
    assert.match((await p.get('/')).text, /Vagas: 1/);
    assert.match((await p.get(`/events/${ev.id}`)).text, /Vagas: 1/);
    assert.ok(await waitFor(async () => /recusado/.test((await p.get('/my-tickets')).text)));
    assert.match((await p.get('/')).text, /Vagas: 2/);
  } finally {
    await s.close();
  }
});

test('F04-A5: esgotado (pendente ocupa vaga) mostra "Ingressos esgotados" na vitrine e no detalhe; compra devolve 409', async () => {
  const s = await startApp({ gatewayDelayScale: 1 }); // 0003: ~30 s, fica pendente durante o teste
  try {
    const ev = createEvent(s.app, { capacity: 1 });
    const p = await s.loginAs('participant');
    assert.equal((await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0003') })).status, 302);
    const home = await p.get('/');
    assert.match(home.text, /Ingressos esgotados/);
    assert.match(home.text, /Vagas: 0/);
    const detail = await p.get(`/events/${ev.id}`);
    assert.match(detail.text, /Ingressos esgotados/);
    assert.ok(!/name="cardNumber"/.test(detail.text));
    const again = await p.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0003') });
    assert.equal(again.status, 409);
    assert.match(again.text, /Ingressos esgotados/);
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 1);
  } finally {
    await s.close();
  }
});

test('F04-A6: cartao invalido da 422 com mensagem e nao cria ingresso', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const p = await s.loginAs('participant');
    for (const form of [{ cardNumber: '123' }, { cardNumber: '4000 0000 0000 0001' }, { cardNumber: 'abcdabcdabcdabcd' }, {}]) {
      const r = await p.post(`/events/${ev.id}/buy`, form);
      assert.equal(r.status, 422, JSON.stringify(form));
      assert.match(r.text, /Número do cartão inválido \(16 dígitos\)/);
      assert.match(r.text, /name="cardNumber"/);
    }
    const json = await p.postJson(`/events/${ev.id}/buy`, '{malformado');
    assert.equal(json.status, 422);
    assert.ok(!/<code>/.test((await p.get('/my-tickets')).text));
    assert.equal(s.app.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);
  } finally {
    await s.close();
  }
});

test('compra em evento nao publicado/inexistente responde 404', async () => {
  const s = await startApp();
  try {
    const draft = createEvent(s.app, { publish: false });
    const p = await s.loginAs('participant');
    assert.equal((await p.post(`/events/${draft.id}/buy`, { cardNumber: CARD('0001') })).status, 404);
    assert.equal((await p.post('/events/evt_naoexiste/buy', { cardNumber: CARD('0001') })).status, 404);
  } finally {
    await s.close();
  }
});

test('F04-A7: /my-tickets exige login de participante e isola ingressos entre participantes', async () => {
  const s = await startApp();
  try {
    const e1 = createEvent(s.app, { name: 'Evento do Seed' });
    const e2 = createEvent(s.app, { name: 'Evento da Nova' });
    const visitor = await s.client().get('/my-tickets');
    assert.equal(visitor.status, 302);
    assert.match(visitor.location, /^\/login/);
    assert.equal((await (await s.loginAs('organizerA')).get('/my-tickets')).status, 403);

    const seed = await s.loginAs('participant');
    const nova = s.client();
    const su = await nova.post('/signup', { name: 'Nova Pessoa', email: 'nova@example.com', password: 'senha-123' });
    assert.equal(su.status, 302);
    assert.equal((await seed.post(`/events/${e1.id}/buy`, { cardNumber: CARD('0001') })).status, 302);
    assert.equal((await nova.post(`/events/${e2.id}/buy`, { cardNumber: CARD('0001') })).status, 302);

    const a = (await seed.get('/my-tickets')).text;
    const b = (await nova.get('/my-tickets')).text;
    assert.match(a, /Evento do Seed/);
    assert.ok(!a.includes('Evento da Nova'));
    assert.match(b, /Evento da Nova/);
    assert.ok(!b.includes('Evento do Seed'));
    assert.equal((a.match(/<code>/g) || []).length, 1);
    assert.equal((b.match(/<code>/g) || []).length, 1);
  } finally {
    await s.close();
  }
});

test('/my-tickets: rotulos de todos os status e check-in a parte; dados escapados', async () => {
  const s = await startApp({ gatewayDelayScale: 1 });
  try {
    const ev = createEvent(s.app, { name: 'Ev <i>x</i>', capacity: 10 });
    const p = await s.loginAs('participant');
    const uid = s.app.db.prepare('SELECT id FROM users WHERE email = ?').get('participante@catraca.test').id;
    for (const status of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded']) {
      const r = s.app.services.purchasing.purchase({ eventId: ev.id, buyerEmail: 'participante@catraca.test', cardNumber: CARD('0003'), channel: 'web', userId: uid });
      s.app.db.prepare('UPDATE tickets SET status = ?, gateway_due_at = NULL WHERE id = ?').run(status, r.ticket.id);
      if (status === 'confirmed') s.app.db.prepare('UPDATE tickets SET checked_in = 1 WHERE id = ?').run(r.ticket.id);
    }
    const text = (await p.get('/my-tickets')).text;
    for (const label of ['pendente', 'confirmado', 'recusado', 'cancelado', 'estornado']) assert.match(text, new RegExp(label));
    assert.equal((text.match(/check-in realizado/g) || []).length, 1);
    assert.match(text, /Ev &lt;i&gt;x&lt;\/i&gt;/);
    assert.ok(!text.includes('<i>x</i>'));
    assert.match(text, /recarregue/i);
  } finally {
    await s.close();
  }
});

test('X-F04-F01-1: signup pela interface -> comprar -> ver em /my-tickets; participante da seed tambem loga', async () => {
  const s = await startApp();
  try {
    const ev = createEvent(s.app);
    const c = s.client();
    assert.equal((await c.post('/signup', { name: 'Maria', email: 'maria@example.com', password: 'segredo-1' })).status, 302);
    assert.equal((await c.post(`/events/${ev.id}/buy`, { cardNumber: CARD('0001') })).status, 302);
    assert.match((await c.get('/my-tickets')).text, /Show/);
    assert.match((await c.get('/')).text, /Maria/); // nav com o nome do usuario
    assert.equal((await (await s.loginAs('participant')).get('/my-tickets')).status, 200);
  } finally {
    await s.close();
  }
});

test('X-F04-F02-1: evento publicado pela interface da F02 aparece na vitrine com as vagas de availableSeats', async () => {
  const s = await startApp();
  try {
    const org = await s.loginAs('organizerA');
    const created = await org.post('/organizer/events/new', {
      name: 'Via Interface', location: 'Teatro', startsAt: futureLocal(10), capacity: '4', price: '50,00',
    });
    assert.equal(created.status, 302);
    const ev = s.app.db.prepare("SELECT id FROM events WHERE name = 'Via Interface'").get();
    const visitor = s.client();
    assert.ok(!(await visitor.get('/')).text.includes('Via Interface'));
    assert.equal((await org.post(`/organizer/events/${ev.id}/publish`, {})).status, 302);
    const home = (await visitor.get('/')).text;
    assert.match(home, /Via Interface/);
    assert.match(home, new RegExp(`Vagas: ${s.app.services.events.availableSeats(ev.id)}\\b`));
    assert.match(home, /Vagas: 4/);
  } finally {
    await s.close();
  }
});
