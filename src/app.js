'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { loadConfig } = require('./core/config');
const { openDb, makeTx } = require('./core/db');
const { Router, html, page, readBody, parseBody } = require('./core/http');
const { layout, esc } = require('./core/html');
const features = require('./features');

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
};

/**
 * Monta a aplicacao. `overrides` sobrescreve o ambiente (ver core/config.js), ex.:
 *   createApp({ dbPath: ':memory:', gatewayDelayScale: 0.02, seed: true })
 */
function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  if (config.dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(config.dbPath)), { recursive: true });
  const db = openDb(config.dbPath);

  const app = {
    config,
    db,
    tx: makeTx(db),
    router: new Router(),
    services: {},
    hooks: { managePanels: [] },
    onStart: [],
    onStop: [],
    auth: { getUser: () => null }, // substituido pela feature de acesso
    server: null,
    port: null,
    started: false,
    closed: false,
  };

  for (const feature of features) feature.register(app);

  /** Inicia os ciclos de vida (ex.: agendador do gateway). Idempotente. */
  app.start = () => {
    if (app.started) return app;
    app.started = true;
    for (const fn of app.onStart) fn();
    return app;
  };

  app.handle = async (req, res) => {
    let response;
    try {
      const url = new URL(req.url, 'http://localhost');
      const method = req.method.toUpperCase();
      const matched = app.router.match(method, url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname);
      const user = app.auth.getUser(req);
      if (!matched) {
        response = page(404, 'Não encontrado', 'Página não encontrada.', user);
      } else if (matched.methodNotAllowed) {
        response = page(405, 'Método não permitido', 'Método não permitido.', user);
      } else {
        const raw = method === 'GET' || method === 'HEAD' ? '' : await readBody(req);
        const { body, bodyInvalid } = parseBody(raw, req.headers['content-type'] || '');
        const ctx = {
          app,
          req,
          method,
          path: url.pathname,
          params: matched.params,
          query: Object.fromEntries(url.searchParams),
          body,
          bodyInvalid,
          user,
        };
        response = await matched.handler(ctx);
      }
    } catch (err) {
      if (err && err.status === 413) {
        response = page(413, 'Requisição grande demais', 'O corpo da requisição excede o limite.');
      } else {
        console.error('erro nao tratado:', err);
        response = html(500, layout({ title: 'Erro', body: '<p>Erro interno.</p>' }));
      }
    }
    res.writeHead(response.status, { ...SECURITY_HEADERS, ...response.headers });
    res.end(req.method === 'HEAD' ? undefined : response.body);
  };

  /** Inicia o ciclo de vida e escuta; `port` 0 escolhe uma porta livre (app.port). */
  app.listen = (port = config.port, host = '0.0.0.0') =>
    new Promise((resolve, reject) => {
      app.start();
      const server = http.createServer((req, res) => {
        app.handle(req, res).catch((e) => {
          console.error(e);
          res.destroy();
        });
      });
      server.once('error', reject);
      server.listen(port, host, () => {
        app.server = server;
        app.port = server.address().port;
        resolve(server);
      });
    });

  app.close = async () => {
    if (app.closed) return;
    app.closed = true;
    for (const fn of app.onStop) fn();
    if (app.server) {
      await new Promise((resolve) => {
        app.server.close(resolve);
        app.server.closeAllConnections?.();
      });
    }
    db.close();
  };

  return app;
}

module.exports = { createApp, esc };
