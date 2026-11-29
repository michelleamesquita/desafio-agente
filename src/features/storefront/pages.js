'use strict';
const { esc, layout } = require('../../core/html');
const { formatBRL } = require('../../core/money');
const { formatBr } = require('../../core/dates');

const SOLD_OUT = 'Ingressos esgotados';
const CARD_ERROR = 'Número do cartão inválido (16 dígitos)';

/** Bloco de compra: formulario com cartao, ou o texto de esgotado quando nao ha vagas. */
function buyBlock(event, available, { error = '' } = {}) {
  if (available <= 0) return `<p class="error"><strong>${SOLD_OUT}</strong></p>`;
  return `${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/events/${esc(encodeURIComponent(event.id))}/buy">
<label>Número do cartão (16 dígitos, sem espaços)
<input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" minlength="16" required autocomplete="off"></label>
<button type="submit">Comprar ingresso</button>
</form>
<p><small>Cartões de teste: final 0001 aprova (2 a 5 s); final 0002 recusa (2 a 5 s); final 0003 aprova (30 a 40 s); final 0004 recusa (30 a 40 s). Ex.: 4000000000000001.</small></p>`;
}

function eventSummary(event, available) {
  return `<ul>
<li>Data: ${esc(formatBr(event.startsAt))}</li>
<li>Local: ${esc(event.location)}</li>
<li>Preço: ${esc(formatBRL(event.priceCents))}</li>
<li>Vagas: ${esc(available)}</li>
</ul>`;
}

/** Vitrine publica. `items` = [{ event, available }]. */
function storefrontPage(user, items) {
  const body = items.length
    ? items
        .map(({ event, available }) => `<section>
<h2><a href="/events/${esc(encodeURIComponent(event.id))}">${esc(event.name)}</a></h2>
${eventSummary(event, available)}
${available <= 0 ? `<p class="error"><strong>${SOLD_OUT}</strong></p>` : `<p><a href="/events/${esc(encodeURIComponent(event.id))}">Comprar ingresso</a></p>`}
</section>`)
        .join('\n')
    : '<p>Nenhum evento disponível no momento.</p>';
  return layout({ title: 'Eventos', user, body });
}

/** Detalhe publico do evento com o bloco de compra. */
function eventPage(user, event, available, opts = {}) {
  const body = `${eventSummary(event, available)}
${buyBlock(event, available, opts)}
<p><a href="/">Voltar à vitrine</a></p>`;
  return layout({ title: event.name, user, body });
}

/** "Meus ingressos": evento, status (rotulo) e codigo; check-in aparece a parte. */
function myTicketsPage(user, tickets, statusLabel) {
  const rows = tickets
    .map((t) => `<tr>
<td><a href="/events/${esc(encodeURIComponent(t.eventId))}">${esc(t.eventName)}</a></td>
<td>${esc(statusLabel(t.status))}${t.checkedIn ? ' <small>(check-in realizado)</small>' : ''}</td>
<td><code>${esc(t.code)}</code></td>
</tr>`)
    .join('\n');
  const body = tickets.length
    ? `<table><thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead><tbody>
${rows}
</tbody></table>`
    : '<p>Você ainda não comprou ingressos. <a href="/">Ver eventos</a></p>';
  return layout({
    title: 'Meus ingressos',
    user,
    body: `${body}\n<p><small>Dica: recarregue a página para ver o status atualizado.</small></p>`,
  });
}

module.exports = { SOLD_OUT, CARD_ERROR, buyBlock, eventSummary, storefrontPage, eventPage, myTicketsPage };
