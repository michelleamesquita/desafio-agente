'use strict';
const { createApp } = require('../src/app');

/** Cliente HTTP minimo com cookie jar (sem seguir redirects). */
class Client {
  constructor(base) {
    this.base = base;
    this.cookies = {};
  }

  async request(method, path, { form, json, headers = {} } = {}) {
    const h = { ...headers };
    const cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) h.cookie = cookie;
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    } else if (json !== undefined) {
      h['content-type'] = 'application/json';
      body = typeof json === 'string' ? json : JSON.stringify(json);
    }
    const res = await fetch(this.base + path, { method, headers: h, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0/i.test(c)) delete this.cookies[name];
      else this.cookies[name] = value;
    }
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      location: res.headers.get('location'),
      text,
      json() { return JSON.parse(text); },
    };
  }

  get(path, opts) { return this.request('GET', path, opts); }
  post(path, form, opts = {}) { return this.request('POST', path, { form, ...opts }); }
  postJson(path, json, opts = {}) { return this.request('POST', path, { json, ...opts }); }

  async login(email, password) {
    const r = await this.post('/login', { email, password });
    if (r.status !== 302) throw new Error(`login falhou (${r.status}) para ${email}`);
    return this;
  }
}

const CREDENTIALS = {
  organizerA: ['organizador.a@catraca.test', 'organizador-a-123'],
  organizerB: ['organizador.b@catraca.test', 'organizador-b-123'],
  participant: ['participante@catraca.test', 'participante-123'],
};

/**
 * Sobe um app em memoria numa porta efemera, com gateway rapido (escala 0.02 por padrao).
 * Devolve { app, base, client(), loginAs(chave), close() }.
 */
async function startApp(overrides = {}) {
  const app = createApp({ dbPath: ':memory:', gatewayDelayScale: 0.02, seed: true, ...overrides });
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${app.port}`;
  return {
    app,
    base,
    client: () => new Client(base),
    async loginAs(key) {
      return new Client(base).login(...CREDENTIALS[key]);
    },
    close: () => app.close(),
  };
}

/** Data de inicio futura no formato do input datetime-local. */
function futureLocal(days = 30) {
  const d = new Date(Date.now() + days * 86400000 - 3 * 3600000); // exibicao em -03:00
  return d.toISOString().slice(0, 16);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { Client, CREDENTIALS, startApp, futureLocal, sleep };
