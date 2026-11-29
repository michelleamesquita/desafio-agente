'use strict';
const { newId } = require('../../core/ids');
const { esc, layout } = require('../../core/html');
const { html, json, redirect, withCookie, requireRole } = require('../../core/http');
const { hashPassword, verifyPassword } = require('./passwords');
const { COOKIE, createToken, verifyToken, readCookie, setCookie, clearCookie } = require('./session');
const { runSeed } = require('./seed');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

function safeNext(next) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : null;
}

function homeFor(user) {
  return user.role === 'organizer' ? '/organizer' : '/';
}

function formPage(kind, { user = null, error = '', values = {}, next = '' } = {}) {
  const isSignup = kind === 'signup';
  const body = `${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/${kind}">
${next ? `<input type="hidden" name="next" value="${esc(next)}">` : ''}
${isSignup ? `<label>Nome <input name="name" required maxlength="80" value="${esc(values.name)}"></label>` : ''}
<label>E-mail <input name="email" type="email" required maxlength="254" value="${esc(values.email)}"></label>
<label>Senha <input name="password" type="password" required minlength="6" maxlength="200"></label>
<button type="submit">${isSignup ? 'Criar conta' : 'Entrar'}</button>
</form>
<p>${isSignup ? 'Já tem conta? <a href="/login">Entrar</a>' : 'Novo por aqui? <a href="/signup">Criar conta</a>'}</p>`;
  return layout({ title: isSignup ? 'Criar conta' : 'Entrar', user, body });
}

module.exports = {
  name: 'access',
  register(app) {
    const { db, config } = app;

    app.auth.getUser = (req) => {
      const userId = verifyToken(config.sessionSecret, readCookie(req, COOKIE));
      if (!userId) return null;
      const row = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(userId);
      return row ? { id: row.id, name: row.name, email: row.email, role: row.role } : null;
    };

    const loginResponse = (user, location) => withCookie(redirect(location), setCookie(createToken(config.sessionSecret, user.id)));

    app.router.add('GET', '/health', () => json(200, { status: 'ok' }));

    // Pagina inicial provisoria; a feature de vitrine (F04) a substitui registrando GET /.
    app.router.add('GET', '/', (ctx) =>
      html(200, layout({ title: 'Catraca', user: ctx.user, body: '<p>Ingressos para eventos pequenos.</p>' })),
    );

    // Area do organizador provisoria (guarda por papel, R13); a F02 a substitui pela lista de eventos.
    app.router.add('GET', '/organizer', requireRole('organizer', (ctx) =>
      html(200, layout({ title: 'Área do organizador', user: ctx.user, body: '<p>Seus eventos aparecerão aqui.</p>' })),
    ));

    app.router.add('GET', '/signup', (ctx) =>
      ctx.user ? redirect(homeFor(ctx.user)) : html(200, formPage('signup', { user: ctx.user })),
    );

    app.router.add('POST', '/signup', (ctx) => {
      const b = ctx.body || {};
      const name = String(b.name ?? '').trim();
      const email = String(b.email ?? '').trim().toLowerCase();
      const password = String(b.password ?? '');
      const values = { name, email };
      let error = '';
      if (!name || name.length > 80) error = 'Informe seu nome (até 80 caracteres).';
      else if (!EMAIL_RE.test(email) || email.length > 254) error = 'Informe um e-mail válido.';
      else if (password.length < 6 || password.length > 200) error = 'A senha deve ter entre 6 e 200 caracteres.';
      if (error) return html(422, formPage('signup', { user: ctx.user, error, values }));
      const id = newId('usr');
      try {
        db.prepare('INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, name, email, hashPassword(password), 'participant', Date.now());
      } catch (err) {
        if (/UNIQUE/i.test(String(err.message))) {
          return html(409, formPage('signup', { user: ctx.user, error: 'E-mail já cadastrado.', values }));
        }
        throw err;
      }
      return loginResponse({ id }, safeNext(b.next) || '/');
    });

    app.router.add('GET', '/login', (ctx) =>
      ctx.user ? redirect(homeFor(ctx.user)) : html(200, formPage('login', { user: ctx.user, next: safeNext(ctx.query.next) || '' })),
    );

    app.router.add('POST', '/login', (ctx) => {
      const b = ctx.body || {};
      const email = String(b.email ?? '').trim().toLowerCase();
      const password = String(b.password ?? '');
      const next = safeNext(b.next);
      const row = db.prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?').get(email);
      const ok = verifyPassword(password, row ? row.password_hash : DUMMY_HASH) && row;
      if (!ok) {
        return html(401, formPage('login', { error: 'E-mail ou senha inválidos.', values: { email }, next: next || '' }));
      }
      return loginResponse(row, next || homeFor(row));
    });

    app.router.add('POST', '/logout', () => withCookie(redirect('/'), clearCookie()));

    runSeedIfEnabled(app);
  },
};

function runSeedIfEnabled(app) {
  if (app.config.seed) runSeed(app.db);
}
