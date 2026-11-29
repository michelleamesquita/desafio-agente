'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');
const { requireRole, html } = require('../src/core/http');

test('health responde 200', async () => {
  const t = await startApp();
  try {
    const r = await t.client().get('/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json(), { status: 'ok' });
  } finally { await t.close(); }
});

test('seed cria 2 organizadores e 1 participante e e idempotente', async () => {
  const t = await startApp();
  try {
    const { runSeed } = require('../src/features/access/seed');
    runSeed(t.app.db);
    runSeed(t.app.db);
    const rows = t.app.db.prepare('SELECT role, COUNT(*) AS n FROM users GROUP BY role ORDER BY role').all();
    assert.deepEqual(rows.map((r) => [r.role, r.n]), [['organizer', 2], ['participant', 1]]);
  } finally { await t.close(); }
});

test('signup, login, logout e e-mail repetido', async () => {
  const t = await startApp();
  try {
    const c = t.client();
    const bad = await c.post('/signup', { name: 'Ana', email: 'nao-e-email', password: 'segredo1' });
    assert.equal(bad.status, 422);
    const ok = await c.post('/signup', { name: 'Ana', email: 'ana@x.test', password: 'segredo1' });
    assert.equal(ok.status, 302);
    assert.ok(c.cookies.catraca_sid, 'cookie de sessao definido');
    assert.match((await c.get('/')).text, /Ana/);
    const out = await c.post('/logout', {});
    assert.equal(out.status, 302);
    assert.equal(c.cookies.catraca_sid, undefined);
    const dup = await t.client().post('/signup', { name: 'Outra', email: 'ANA@x.test', password: 'segredo1' });
    assert.equal(dup.status, 409);
    assert.match(dup.text, /E-mail já cadastrado/);
    assert.equal(t.app.db.prepare("SELECT COUNT(*) AS n FROM users WHERE email='ana@x.test'").get().n, 1);
    const c2 = t.client();
    assert.equal((await c2.post('/login', { email: 'ana@x.test', password: 'errada' })).status, 401);
    assert.equal((await c2.post('/login', { email: 'ana@x.test', password: 'segredo1' })).status, 302);
  } finally { await t.close(); }
});

test('login redireciona por papel e ignora next externo', async () => {
  const t = await startApp();
  try {
    const org = await t.client().post('/login', { email: 'organizador.a@catraca.test', password: 'organizador-a-123' });
    assert.equal(org.location, '/organizer');
    const evil = await t.client().post('/login', { email: 'participante@catraca.test', password: 'participante-123', next: '//evil.test' });
    assert.equal(evil.location, '/');
  } finally { await t.close(); }
});

test('requireRole: visitante 302 /login, participante 403, organizador 200 (R13)', async () => {
  const t = await startApp();
  try {
    t.app.router.add('GET', '/organizer/__probe', requireRole('organizer', () => html(200, 'dentro')));
    const visitor = await t.client().get('/organizer/__probe');
    assert.equal(visitor.status, 302);
    assert.match(visitor.location, /^\/login/);
    assert.equal((await (await t.loginAs('participant')).get('/organizer/__probe')).status, 403);
    const org = await (await t.loginAs('organizerA')).get('/organizer/__probe');
    assert.equal(org.status, 200);
    assert.equal(org.text, 'dentro');
  } finally { await t.close(); }
});

test('cookie adulterado nao autentica', async () => {
  const t = await startApp();
  try {
    const c = await t.loginAs('participant');
    c.cookies.catraca_sid = c.cookies.catraca_sid.replace(/.$/, (x) => (x === 'a' ? 'b' : 'a'));
    assert.doesNotMatch((await c.get('/')).text, /Participante Seed/);
  } finally { await t.close(); }
});

test('/organizer (placeholder da F01): visitante 302, participante 403, organizador 200', async () => {
  const t = await startApp();
  try {
    const v = await t.client().get('/organizer');
    assert.equal(v.status, 302);
    assert.equal((await (await t.loginAs('participant')).get('/organizer')).status, 403);
    assert.equal((await (await t.loginAs('organizerB')).get('/organizer')).status, 200);
  } finally { await t.close(); }
});
