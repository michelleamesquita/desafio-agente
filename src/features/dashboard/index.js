'use strict';
const { esc } = require('../../core/html');
const { formatBRL } = require('../../core/money');
const { createService } = require('./service');

/** Metricas na ordem exibida: [chave data-metric, rotulo, formatador do valor]. */
const METRICS = [
  ['confirmed', 'Confirmados', (m) => m.confirmed],
  ['pending', 'Pendentes', (m) => m.pending],
  ['checkins', 'Check-ins', (m) => m.checkins],
  ['available', 'Vagas disponíveis', (m) => m.availableSeats],
  ['revenue', 'Receita', (m) => formatBRL(m.revenueCents)],
  ['refunded', 'Estornados', (m) => m.refunded],
];

/** Painel na pagina de gestao; recalculado a cada carga (R12). */
function renderPanel(dashboard) {
  return (ctx, event) => {
    const m = dashboard.compute(event.id);
    const items = METRICS.map(
      ([key, label, value]) => `<li data-metric="${key}"><span>${esc(label)}</span> <strong>${esc(String(value(m)))}</strong></li>`,
    ).join('\n');
    return `<h2>Painel de vendas</h2>
<ul data-panel="dashboard">
${items}
</ul>`;
  };
}

module.exports = {
  name: 'dashboard',
  register(app) {
    const dashboard = createService(app);
    app.services.dashboard = dashboard;
    if (!app.hooks.managePanels) app.hooks.managePanels = [];
    app.hooks.managePanels.push({ order: 10, render: renderPanel(dashboard) });
  },
};
