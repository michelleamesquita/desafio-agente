'use strict';
const { esc, layout } = require('./html');

const MAX_BODY = 100 * 1024;

// ---- respostas -------------------------------------------------------------
function html(status, body, headers = {}) {
  return { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }, body };
}
function json(status, obj, headers = {}) {
  return { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers }, body: JSON.stringify(obj) };
}
function redirect(location, status = 302, headers = {}) {
  return { status, headers: { location, ...headers }, body: '' };
}
/** Acrescenta um Set-Cookie a uma resposta. */
function withCookie(response, cookie) {
  const prev = response.headers['set-cookie'];
  response.headers['set-cookie'] = prev ? [].concat(prev, cookie) : [cookie];
  return response;
}

/** Pagina simples de erro/mensagem (nunca inclui dados de eventos). */
function page(status, title, message, user = null) {
  return html(status, layout({ title, user, body: `<p>${esc(message)}</p>` }));
}

// ---- roteador --------------------------------------------------------------
class Router {
  constructor() {
    this.routes = [];
  }

  /** Registra uma rota. Rota igual (metodo + padrao) ja existente e substituida: vence a ultima registrada. */
  add(method, pattern, handler) {
    const names = [];
    const source = pattern
      .split('/')
      .map((seg) => {
        if (seg.startsWith(':')) {
          names.push(seg.slice(1));
          return '([^/]+)';
        }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    const route = { method: method.toUpperCase(), pattern, regex: new RegExp(`^${source}/?$`), names, handler };
    const i = this.routes.findIndex((r) => r.method === route.method && r.pattern === pattern);
    if (i >= 0) this.routes[i] = route;
    else this.routes.push(route);
  }

  /** @returns {{handler, params}|{methodNotAllowed:true}|null} */
  match(method, path) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.regex.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params = {};
      r.names.forEach((n, i) => {
        try { params[n] = decodeURIComponent(m[i + 1]); } catch { params[n] = m[i + 1]; }
      });
      return { handler: r.handler, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }
}

// ---- guarda de acesso ------------------------------------------------------
/**
 * Visitante -> 302 /login; usuario de outro papel -> 403 (sem dados); papel certo -> handler.
 */
function requireRole(role, handler) {
  return async (ctx) => {
    if (!ctx.user) return redirect(`/login?next=${encodeURIComponent(ctx.path)}`);
    if (ctx.user.role !== role) {
      return page(403, 'Acesso negado', 'Você não tem permissão para acessar esta área.', ctx.user);
    }
    return handler(ctx);
  };
}

// ---- corpo da requisicao ---------------------------------------------------
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** @returns {{body: object|null, bodyInvalid: boolean}} body e sempre objeto simples quando valido. */
function parseBody(raw, contentType = '') {
  if (!raw) return { body: {}, bodyInvalid: false };
  const ct = contentType.toLowerCase();
  const tryJson = () => {
    try {
      const v = JSON.parse(raw);
      return v && typeof v === 'object' && !Array.isArray(v) ? { body: v, bodyInvalid: false } : { body: null, bodyInvalid: true };
    } catch {
      return { body: null, bodyInvalid: true };
    }
  };
  if (ct.includes('json')) return tryJson();
  if (ct.includes('x-www-form-urlencoded')) {
    if (raw.trimStart().startsWith('{')) return tryJson(); // curl -d '{"a":1}' sem -H
    const body = {};
    for (const [k, v] of new URLSearchParams(raw)) if (!(k in body)) body[k] = v;
    return { body, bodyInvalid: false };
  }
  return tryJson();
}

module.exports = { html, json, redirect, withCookie, page, Router, requireRole, readBody, parseBody, MAX_BODY };
