'use strict';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapa qualquer valor para HTML. Todo dado dinamico passa por aqui. */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

function nav(user) {
  const links = ['<a href="/">Vitrine</a>'];
  if (user && user.role === 'participant') links.push('<a href="/my-tickets">Meus ingressos</a>');
  if (user && user.role === 'organizer') links.push('<a href="/organizer">Área do organizador</a>');
  if (user) {
    links.push(
      `<form method="post" action="/logout" style="display:inline"><span>${esc(user.name)}</span> <button type="submit">Sair</button></form>`,
    );
  } else {
    links.push('<a href="/login">Entrar</a>', '<a href="/signup">Criar conta</a>');
  }
  return `<nav>${links.join(' | ')}</nav>`;
}

/** Layout unico das paginas. `body` ja deve estar escapado/seguro. */
function layout({ title, user = null, body }) {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Catraca</title>
<style>body{font-family:system-ui,sans-serif;max-width:60rem;margin:1rem auto;padding:0 1rem}nav{padding:.5rem 0;border-bottom:1px solid #ccc;margin-bottom:1rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3rem .6rem;text-align:left}.error{color:#a00}.ok{color:#060}label{display:block;margin:.5rem 0}</style>
</head><body>${nav(user)}<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

module.exports = { esc, layout };
