'use strict';
// R07: vagas ocupadas nunca passam da lotacao sob compras simultaneas.
// Prova: varios PROCESSOS distintos abrem o mesmo arquivo SQLite e disparam compras ao mesmo tempo (barreira de inicio).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createApp } = require('../src/app');
const { futureLocal } = require('./helpers');

const WORKER = path.join(__dirname, 'fixtures', 'purchase-worker.js');

function runWorker(dbPath, eventId, attempts, startAt) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', WORKER, dbPath, eventId, String(attempts), String(startAt)]);
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`worker ${code}: ${err}`))));
  });
}

test('R07: 6 processos x 5 tentativas (30) em lotacao 5 => exatamente 5 ok e 25 sold_out, em 3 rodadas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catraca-f03c-'));
  const dbPath = path.join(dir, 'c.db');
  const app = createApp({ dbPath, seed: true, gatewayDelayScale: 0.02 });
  const orgId = app.db.prepare("SELECT id FROM users WHERE role='organizer' LIMIT 1").get().id;
  try {
    for (let round = 1; round <= 3; round++) {
      const { event } = app.services.events.create(orgId, { name: `Carga ${round}`, location: 'Bar', startsAt: futureLocal(30), capacity: '5', price: '10' });
      app.services.events.publish(orgId, event.id);
      const startAt = Date.now() + 1500;
      const results = await Promise.all(Array.from({ length: 6 }, () => runWorker(dbPath, event.id, 5, startAt)));
      const ok = results.reduce((n, r) => n + r.ok, 0);
      const soldOut = results.reduce((n, r) => n + r.sold_out, 0);
      const other = results.reduce((n, r) => n + r.other, 0);
      assert.deepEqual({ ok, soldOut, other }, { ok: 5, soldOut: 25, other: 0 }, `rodada ${round}`);
      assert.equal(app.services.events.occupiedSeats(event.id), 5);
      assert.equal(app.services.events.availableSeats(event.id), 0);
    }
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
