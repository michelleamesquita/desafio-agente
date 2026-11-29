'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { formatBRL, parsePriceToCents } = require('../src/core/money');
const { ticketCode, newId, CODE_ALPHABET } = require('../src/core/ids');
const { Router, parseBody } = require('../src/core/http');
const { loadConfig } = require('../src/core/config');
const { esc } = require('../src/core/html');

test('formatBRL', () => {
  assert.equal(formatBRL(10000), 'R$ 100,00');
  assert.equal(formatBRL(35000), 'R$ 350,00');
  assert.equal(formatBRL(0), 'R$ 0,00');
  assert.equal(formatBRL(123456), 'R$ 1.234,56');
});

test('parsePriceToCents', () => {
  assert.equal(parsePriceToCents('100'), 10000);
  assert.equal(parsePriceToCents('100,5'), 10050);
  assert.equal(parsePriceToCents('150.00'), 15000);
  assert.equal(parsePriceToCents('R$ 1.234,56'), 123456);
  for (const bad of ['', 'abc', '1,234', '-5', '10.999']) assert.equal(parsePriceToCents(bad), null, bad);
});

test('ids e codigos', () => {
  assert.match(newId('evt'), /^evt_[0-9a-z]{8}$/);
  const code = ticketCode();
  assert.equal(code.length, 8);
  for (const ch of code) assert.ok(CODE_ALPHABET.includes(ch));
});

test('router: params, metodo e substituicao de rota igual', () => {
  const r = new Router();
  r.add('GET', '/a/:id', () => 1);
  r.add('GET', '/a/:id', () => 2);
  const m = r.match('GET', '/a/x%20y');
  assert.equal(m.handler(), 2);
  assert.equal(m.params.id, 'x y');
  assert.equal(r.match('POST', '/a/1').methodNotAllowed, true);
  assert.equal(r.match('GET', '/nada'), null);
});

test('parseBody: json, formulario e invalido', () => {
  assert.deepEqual(parseBody('{"a":1}', 'application/json'), { body: { a: 1 }, bodyInvalid: false });
  assert.deepEqual(parseBody('a=1&b=2', 'application/x-www-form-urlencoded').body, { a: '1', b: '2' });
  assert.equal(parseBody('{nao', 'application/json').bodyInvalid, true);
  assert.equal(parseBody('[1]', 'application/json').bodyInvalid, true);
});

test('config: padrao e o gateway simulado em escala 1, sem chave de pagamento', () => {
  const c = loadConfig({});
  assert.equal(c.gatewayMode, 'simulated');
  assert.equal(c.gatewayDelayScale, 1);
});

test('esc escapa HTML', () => {
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
});
