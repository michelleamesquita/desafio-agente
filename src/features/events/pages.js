'use strict';
const { esc, layout } = require('../../core/html');
const { html, page } = require('../../core/http');
const { formatBRL } = require('../../core/money');
const { formatBr, toLocalInput } = require('../../core/dates');

const STATUS_LABEL = { draft: 'rascunho', published: 'publicado', cancelled: 'cancelado' };

function errorList(errors = {}) {
  const items = Object.values(errors).map((m) => `<li>${esc(m)}</li>`).join('');
  return items ? `<ul class="error" role="alert">${items}</ul>` : '';
}

function fieldError(errors, key) {
  return errors && errors[key] ? `<small class="error">${esc(errors[key])}</small>` : '';
}

/** Valores do formulario (evento existente ou entrada rejeitada) -> strings para os inputs. */
function formValues(v = {}) {
  const startsAt = typeof v.startsAt === 'number' ? toLocalInput(v.startsAt) : v.startsAt ?? '';
  let price = v.price ?? '';
  if (v.priceCents != null && v.price === undefined) price = (v.priceCents / 100).toFixed(2).replace('.', ',');
  return { name: v.name ?? '', location: v.location ?? '', startsAt, capacity: v.capacity ?? '', price };
}

function eventForm(action, values, errors, submitLabel) {
  const v = formValues(values);
  return `<form method="post" action="${esc(action)}">
<label>Nome <input name="name" required maxlength="120" value="${esc(v.name)}"> ${fieldError(errors, 'name')}</label>
<label>Data e hora de início <input name="startsAt" type="datetime-local" required value="${esc(v.startsAt)}"> ${fieldError(errors, 'startsAt')}</label>
<label>Local <input name="location" required maxlength="120" value="${esc(v.location)}"> ${fieldError(errors, 'location')}</label>
<label>Lotação <input name="capacity" type="number" min="1" step="1" required value="${esc(v.capacity)}"> ${fieldError(errors, 'capacity')}</label>
<label>Preço (R$) <input name="price" inputmode="decimal" required value="${esc(v.price)}"> ${fieldError(errors, 'price')}</label>
<button type="submit">${esc(submitLabel)}</button>
</form>`;
}

const notFoundPage = (user) => page(404, 'Evento não encontrado', 'Evento não encontrado.', user);

function listPage(ctx, events) {
  const rows = events
    .map(
      (e) => `<tr><td><a href="/organizer/events/${esc(e.id)}">${esc(e.name)}</a></td><td>${esc(formatBr(e.startsAt))}</td>
<td>${esc(e.location)}</td><td>${esc(formatBRL(e.priceCents))}</td><td>${e.capacity}</td><td>${esc(STATUS_LABEL[e.status])}</td></tr>`,
    )
    .join('');
  const table = events.length
    ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Local</th><th>Preço</th><th>Lotação</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p>Você ainda não tem eventos.</p>';
  return html(200, layout({ title: 'Meus eventos', user: ctx.user, body: `<p><a href="/organizer/events/new">Novo evento</a></p>${table}` }));
}

function newPage(ctx, { values = {}, errors = {}, status = 200 } = {}) {
  return html(status, layout({ title: 'Novo evento', user: ctx.user, body: `${errorList(errors)}${eventForm('/organizer/events/new', values, errors, 'Criar evento (rascunho)')}` }));
}

/** Pagina de gestao (R04): detalhes, edicao, publicar e os paineis das demais features. */
function managePage(ctx, event, { panels = [], state = {}, formValues: fv = null, errors = {}, status = 200 } = {}) {
  const e = event;
  const details = `<ul>
<li>Status: <strong data-field="status">${esc(STATUS_LABEL[e.status])}</strong></li>
<li>Início: ${esc(formatBr(e.startsAt))}</li><li>Local: ${esc(e.location)}</li>
<li>Lotação: ${e.capacity}</li><li>Preço: ${esc(formatBRL(e.priceCents))}</li></ul>`;
  const edit =
    e.status === 'cancelled'
      ? '<p><strong>Evento cancelado</strong>: não pode mais ser editado nem publicado.</p>'
      : `<h2>Editar evento</h2>${eventForm(`/organizer/events/${e.id}/edit`, fv || e, errors, 'Salvar alterações')}`;
  const publish =
    e.status === 'draft'
      ? `<form method="post" action="/organizer/events/${esc(e.id)}/publish"><button type="submit">Publicar evento</button></form>`
      : '';
  const panelHtml = panels.map((p) => `<section>${p}</section>`).join('\n');
  const body = `<p><a href="/organizer">← Meus eventos</a></p>${errorList(errors)}${details}${publish}${panelHtml}${edit}`;
  return html(status, layout({ title: e.name, user: ctx.user, body }));
}

module.exports = { listPage, newPage, managePage, notFoundPage, STATUS_LABEL };
