'use strict';
// Processo filho do teste de concorrencia: abre o MESMO arquivo SQLite e tenta `attempts` compras.
// Uso: node purchase-worker.js <dbPath> <eventId> <attempts> <startAtMs>
const { createApp } = require('../../src/app');

const [dbPath, eventId, attempts, startAt] = process.argv.slice(2);
const app = createApp({ dbPath, seed: false });
const wait = Number(startAt) - Date.now();

setTimeout(() => {
  const counts = { ok: 0, sold_out: 0, other: 0 };
  for (let i = 0; i < Number(attempts); i++) {
    const r = app.services.purchasing.purchase({
      eventId,
      buyerEmail: `carga${process.pid}-${i}@example.com`,
      cardNumber: '4000000000000001',
      channel: 'partner',
    });
    if (r.ok) counts.ok++;
    else if (r.error === 'sold_out') counts.sold_out++;
    else counts.other++;
  }
  process.stdout.write(JSON.stringify(counts));
  app.close().then(() => process.exit(0));
}, Math.max(0, wait));
