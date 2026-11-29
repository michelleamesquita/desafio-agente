#!/usr/bin/env node
'use strict';
// Fluxo do avaliador (passos 2 a 16 do brief) executado contra um produto JA em execucao, com os tempos reais do gateway.
// Uso: node scripts/evaluator-flow.js            (WEB/API/KEY por ambiente; padrao http://localhost:3000)
// Os passos 1 e 17 (subir, gates, derrubar) ficam em scripts/e2e.sh.
const WEB = process.env.WEB || 'http://localhost:3000';
const API = process.env.API || WEB;
const KEY = process.env.KEY || 'catraca-partner-key-dev';
const RUN = Date.now().toString(36);

let failures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(label, cond, detail = '') {
  if (cond) console.log(`  ok   ${label}`);
  else {
    failures++;
    console.log(`  FAIL ${label} ${detail}`);
  }
}
const step = (n, title) => console.log(`\n[passo ${n}] ${title}`);

class Browser {
  constructor() { this.cookies = {}; }
  async req(method, path, form) {
    const headers = {};
    const cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.cookie = cookie;
    let body;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(WEB + path, { method, headers, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const v = pair.slice(i + 1);
      if (!v || /max-age=0/i.test(c)) delete this.cookies[pair.slice(0, i)];
      else this.cookies[pair.slice(0, i)] = v;
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }
  get(p) { return this.req('GET', p); }
  post(p, f = {}) { return this.req('POST', p, f); }
  async login(email, password) {
    const r = await this.post('/login', { email, password });
    if (r.status !== 302) throw new Error(`login falhou: ${email} (${r.status})`);
    return this;
  }
}

async function api(method, path, { key = KEY, json, raw } = {}) {
  const headers = {};
  if (key !== null) headers['X-Api-Key'] = key;
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (raw !== undefined) { headers['Content-Type'] = 'application/json'; body = raw; }
  const res = await fetch(API + path, { method, headers, body });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* corpo nao JSON */ }
  return { status: res.status, data, text };
}

const futureInput = (days) => new Date(Date.now() + days * 86400000 - 3 * 3600000).toISOString().slice(0, 16);
const evForm = (name, cap, price, days = 30, startsAt = futureInput(days)) => ({ name, location: 'Bar do Teste', startsAt, capacity: String(cap), price });
const idFromLocation = (loc) => (loc || '').split('/').pop();
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function metric(html, key) {
  const i = html.indexOf(`data-metric="${key}"`);
  if (i < 0) return null;
  const end = html.indexOf('</li>', i);
  const text = strip(html.slice(i, end < 0 ? undefined : end)).replace(/^[^>]*>/, '').trim();
  return text.replace(/^(Confirmados|Pendentes|Check-ins|Vagas dispon[ií]veis|Receita|Estornados)\s*/i, '').trim();
}
async function panel(browser, id) {
  const r = await browser.get(`/organizer/events/${id}`);
  const m = {};
  for (const k of ['confirmed', 'pending', 'checkins', 'available', 'revenue', 'refunded']) m[k] = metric(r.text, k);
  return { page: r.text, status: r.status, m };
}
async function createPublish(browser, name, cap, price) {
  const c = await browser.post('/organizer/events/new', evForm(name, cap, price));
  const id = idFromLocation(c.location);
  const p = await browser.post(`/organizer/events/${id}/publish`);
  if (c.status !== 302 || p.status !== 302) throw new Error(`criar/publicar ${name} falhou (${c.status}/${p.status})`);
  return id;
}
const apiBuy = (eventId, card, email = `t${RUN}@example.com`) =>
  api('POST', `/api/partner/events/${eventId}/purchases`, { json: { buyerEmail: email, cardNumber: card } });
async function waitStatus(ticketId, wanted, ms) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = (await api('GET', `/api/partner/tickets/${ticketId}`)).data;
    if (last && last.status === wanted) return true;
    await sleep(500);
  }
  return false;
}
const eventsList = async () => (await api('GET', '/api/partner/events')).data || [];
const seatsOf = async (id) => (await eventsList()).find((e) => e.id === id)?.availableSeats;

async function main() {
  console.log(`WEB=${WEB} API=${API}`);
  const A = await new Browser().login('organizador.a@catraca.test', 'organizador-a-123');
  const B = await new Browser().login('organizador.b@catraca.test', 'organizador-b-123');

  step(2, 'A cria E1 (lotacao 2, R$ 100,00) sem publicar; fora da vitrine e da API');
  const n1 = `E1 ${RUN}`;
  const c1 = await A.post('/organizer/events/new', evForm(n1, 2, '100,00'));
  const E1 = idFromLocation(c1.location);
  check('E1 criado como rascunho', c1.status === 302 && E1.startsWith('evt_'), `status=${c1.status}`);
  check('vitrine nao mostra E1', !(await new Browser().get('/')).text.includes(n1));
  check('API nao lista E1', !(await eventsList()).some((e) => e.id === E1));

  step(3, 'data de ontem e rejeitada');
  const past = await A.post('/organizer/events/new', evForm(`Passado ${RUN}`, 2, '100,00', -1));
  check('criacao com data no passado rejeitada (422)', past.status === 422, `status=${past.status}`);

  step(4, 'publicar E1');
  check('publicar E1', (await A.post(`/organizer/events/${E1}/publish`)).status === 302);
  check('vitrine mostra E1', (await new Browser().get('/')).text.includes(n1));
  const listed = (await eventsList()).find((e) => e.id === E1);
  check('API lista E1 com availableSeats 2 e priceCents 10000', listed && listed.availableSeats === 2 && listed.priceCents === 10000, JSON.stringify(listed));

  step(5, 'participante novo compra E1 na vitrine (cartao ...0001)');
  const P = new Browser();
  const su = await P.post('/signup', { name: 'Participante Fluxo', email: `p${RUN}@example.com`, password: 'senha-fluxo-1' });
  check('signup pela interface', su.status === 302, `status=${su.status}`);
  const buy = await P.post(`/events/${E1}/buy`, { cardNumber: '4000000000000001' });
  check('compra na vitrine aceita (302)', buy.status === 302, `status=${buy.status}`);
  const rowOf = (html, name) => (html.split(/<tr[\s>]/i).find((r) => r.includes(name)) || '');
  let mt = rowOf((await P.get('/my-tickets')).text, n1);
  check('Meus ingressos: evento + pendente', mt.includes(n1) && /pendente/i.test(mt), strip(mt).slice(0, 120));
  const C1 = (mt.match(/\b[A-HJ-NP-Z2-9]{8}\b/) || [])[0];
  check('codigo do ingresso (C1) visivel', !!C1, strip(mt).slice(0, 120));
  let confirmed = false;
  for (let i = 0; i < 12 && !confirmed; i++) { await sleep(500); mt = rowOf((await P.get('/my-tickets')).text, n1); confirmed = /confirmado/i.test(mt); }
  check('confirmado em ate 5 s', confirmed, strip(mt).slice(0, 120));

  step(6, 'compra pela API com cartao ...0004 (recusa em 30-40 s)');
  const t6 = Date.now();
  const p6 = await apiBuy(E1, '4000000000000004', 't2@example.com');
  check('202 pending', p6.status === 202 && p6.data.status === 'pending', p6.text);
  const T2 = p6.data && p6.data.ticketId;
  const C2 = p6.data && p6.data.code;
  check('availableSeats 0', (await seatsOf(E1)) === 0);

  step(7, 'antes de 30 s: API 409 sold_out e vitrine "Ingressos esgotados"');
  const p7 = await apiBuy(E1, '4000000000000001');
  check('409 sold_out', p7.status === 409 && p7.data.error === 'sold_out', p7.text);
  check('vitrine exibe Ingressos esgotados', (await P.get(`/events/${E1}`)).text.includes('Ingressos esgotados') || (await P.get('/')).text.includes('Ingressos esgotados'));
  check('menos de 30 s desde o passo 6', Date.now() - t6 < 30000, `${Date.now() - t6} ms`);

  step(8, 'apos 45 s: T2 declined, vaga volta, nova compra confirma');
  await sleep(Math.max(0, 45000 - (Date.now() - t6)));
  check('T2 declined', (await api('GET', `/api/partner/tickets/${T2}`)).data.status === 'declined');
  check('availableSeats 1', (await seatsOf(E1)) === 1);
  const p8 = await apiBuy(E1, '4000000000000001');
  check('T3 aceito', p8.status === 202, p8.text);
  check('T3 confirmed em ate 5 s', await waitStatus(p8.data.ticketId, 'confirmed', 6000));

  step(9, 'A: reduzir lotacao rejeitado; preco 150 e lotacao 3 aceitos; T4; painel');
  const E1form = (cap, price) => evForm(n1, cap, price, 30, c1ForStart);
  const c1ForStart = futureInput(30);
  check('reduzir para 1 rejeitado', (await A.post(`/organizer/events/${E1}/edit`, E1form(1, '100,00'))).status === 422);
  check('preco 150 e lotacao 3 aceitos', (await A.post(`/organizer/events/${E1}/edit`, E1form(3, '150,00'))).status === 302);
  const p9 = await apiBuy(E1, '4000000000000001');
  check('T4 aceito e confirmado', p9.status === 202 && (await waitStatus(p9.data.ticketId, 'confirmed', 6000)));
  let pn = await panel(A, E1);
  check('painel E1: 3 / 0 / 0 / 0 / R$ 350,00 / 0', JSON.stringify([pn.m.confirmed, pn.m.pending, pn.m.checkins, pn.m.available, pn.m.revenue, pn.m.refunded]) === JSON.stringify(['3', '0', '0', '0', 'R$ 350,00', '0']), JSON.stringify(pn.m));

  step(10, 'check-in');
  const ci = async (browser, id, code) => strip((await browser.post(`/organizer/events/${id}/checkin`, { code })).text);
  check('C1 -> Entrada liberada', (await ci(A, E1, C1)).includes('Entrada liberada'));
  check('C1 de novo -> Ingresso já utilizado', (await ci(A, E1, C1)).includes('Ingresso já utilizado'));
  check('C2 -> Ingresso não confirmado', (await ci(A, E1, C2)).includes('Ingresso não confirmado'));
  check('ZZZZZZZZ -> Ingresso inválido para este evento', (await ci(A, E1, 'ZZZZZZZZ')).includes('Ingresso inválido para este evento'));
  pn = await panel(A, E1);
  check('painel mostra Check-ins 1', pn.m.checkins === '1', JSON.stringify(pn.m));
  const manageUrl = `/organizer/events/${E1}`;

  step(11, 'isolamento entre organizadores (R13) e C3 de outro evento');
  check('lista de B nao mostra E1', !(await B.get('/organizer')).text.includes(n1));
  const bView = await B.get(manageUrl);
  check('B abrindo a gestao de E1 nao ve dados', !bView.text.includes(n1) && !/Bar do Teste/.test(bView.text) && bView.status !== 200, `status=${bView.status}`);
  const n2 = `E2 ${RUN}`;
  const E2 = await createPublish(B, n2, 1, '20,00');
  const p11 = await apiBuy(E2, '4000000000000001');
  const C3 = p11.data && p11.data.code;
  check('compra de E2 pela API', p11.status === 202, p11.text);
  const partView = await (await new Browser().login('participante@catraca.test', 'participante-123')).get(manageUrl);
  check('participante da seed nao ve E1', !partView.text.includes(n1) && partView.status !== 200, `status=${partView.status}`);
  const anon = await new Browser().get(manageUrl);
  check('visitante nao ve E1', !anon.text.includes(n1) && anon.status !== 200, `status=${anon.status}`);
  check('A: C3 no check-in de E1 -> Ingresso inválido para este evento', (await ci(A, E1, C3)).includes('Ingresso inválido para este evento'));

  step(12, 'E3: T5 (0003) e T6 (0001); cancelar antes de 30 s');
  const n3 = `E3 ${RUN}`;
  const E3 = await createPublish(A, n3, 5, '50,00');
  const t12 = Date.now();
  const T5r = await apiBuy(E3, '4000000000000003');
  const T6r = await apiBuy(E3, '4000000000000001');
  check('T5 e T6 aceitos', T5r.status === 202 && T6r.status === 202, `${T5r.text} ${T6r.text}`);
  const T5 = T5r.data.ticketId; const T6 = T6r.data.ticketId; const C6 = T6r.data.code;
  check('T6 confirmed', await waitStatus(T6, 'confirmed', 7000));
  check('cancelamento antes de 30 s', Date.now() - t12 < 30000, `${Date.now() - t12} ms`);
  const canc = await A.post(`/organizer/events/${E3}/cancel`);
  check('cancelar E3', canc.status < 400, `status=${canc.status}`);

  step(13, 'E3 sai da vitrine e da API; T6 refunded, T5 cancelled em ate 10 s');
  check('vitrine sem E3', !(await new Browser().get('/')).text.includes(n3));
  check('API sem E3', !(await eventsList()).some((e) => e.id === E3));
  const p13 = await apiBuy(E3, '4000000000000001');
  check('compra em E3 -> 404 event_not_available', p13.status === 404 && p13.data.error === 'event_not_available', p13.text);
  check('T6 refunded', await waitStatus(T6, 'refunded', 10000));
  check('T5 cancelled', await waitStatus(T5, 'cancelled', 10000));
  const e3page = await A.get(`/organizer/events/${E3}`);
  check('gestao de E3 sem edicao', !e3page.text.includes(`/organizer/events/${E3}/edit`), `status=${e3page.status}`);

  step(14, 'apos 45 s: T5 segue cancelled; check-in e painel de E3');
  await sleep(Math.max(0, 45000 - (Date.now() - t12)));
  check('T5 continua cancelled', (await api('GET', `/api/partner/tickets/${T5}`)).data.status === 'cancelled');
  check('T6 continua refunded', (await api('GET', `/api/partner/tickets/${T6}`)).data.status === 'refunded');
  check('C6 -> Evento cancelado', (await ci(A, E3, C6)).includes('Evento cancelado') || (await A.get(`/organizer/events/${E3}`)).text.includes('Evento cancelado'));
  pn = await panel(A, E3);
  check('painel E3: 0 / 0 / 0 / 0 / R$ 0,00 / 1', JSON.stringify([pn.m.confirmed, pn.m.pending, pn.m.checkins, pn.m.available, pn.m.revenue, pn.m.refunded]) === JSON.stringify(['0', '0', '0', '0', 'R$ 0,00', '1']), JSON.stringify(pn.m));

  step(15, 'rajada: 30 compras simultaneas em E4 e E5 (lotacao 5)');
  for (const label of ['E4', 'E5']) {
    const id = await createPublish(A, `${label} ${RUN}`, 5, '10,00');
    const codes = await Promise.all(Array.from({ length: 30 }, (_, i) => apiBuy(id, '4000000000000001', `carga${i}@example.com`).then((r) => r.status)));
    const count = (s) => codes.filter((c) => c === s).length;
    check(`${label}: 5 x 202 e 25 x 409`, count(202) === 5 && count(409) === 25, JSON.stringify({ 202: count(202), 409: count(409), outros: codes.filter((c) => c !== 202 && c !== 409) }));
    let p;
    for (let i = 0; i < 20; i++) { p = await panel(A, id); if (p.m.confirmed === '5') break; await sleep(500); }
    check(`${label}: painel Confirmados 5 e Vagas 0`, p.m.confirmed === '5' && p.m.available === '0', JSON.stringify(p.m));
  }

  step(16, 'API: 401, 422 e 404');
  for (const [m, path] of [['GET', '/api/partner/events'], ['POST', `/api/partner/events/${E1}/purchases`], ['GET', `/api/partner/tickets/${T2}`]]) {
    for (const key of [null, 'chave-errada']) {
      const r = await api(m, path, { key, json: m === 'POST' ? { buyerEmail: 'a@b.co', cardNumber: '4000000000000001' } : undefined });
      check(`${m} ${path.replace(/evt_\w+|tkt_\w+/, ':id')} (${key === null ? 'sem chave' : 'chave errada'}) -> 401`, r.status === 401 && r.data && r.data.error === 'unauthorized', `${r.status} ${r.text}`);
    }
  }
  const bad = await api('POST', `/api/partner/events/${E1}/purchases`, { json: { buyerEmail: 'a@b.co', cardNumber: '123' } });
  check('cartao 123 -> 422 invalid_request', bad.status === 422 && bad.data.error === 'invalid_request', bad.text);
  const nf = await api('GET', '/api/partner/tickets/tkt_inexistente');
  check('ticket inexistente -> 404 ticket_not_found', nf.status === 404 && nf.data.error === 'ticket_not_found', nf.text);

  console.log(failures ? `\nFLUXO FALHOU: ${failures} verificacao(oes)` : '\nFLUXO OK: todas as verificacoes passaram');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
