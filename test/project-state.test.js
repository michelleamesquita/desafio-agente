'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('state/project-state.json e consistente com os artefatos', () => {
  const state = JSON.parse(fs.readFileSync(path.join(root, 'state/project-state.json'), 'utf8'));
  assert.equal(state.features.length, 8);
  for (const f of state.features) {
    if (f.latestReport) {
      assert.ok(fs.existsSync(path.join(root, f.latestReport)), `relatorio inexistente: ${f.latestReport}`);
    }
    if (f.status === 'done') assert.ok(f.latestReport, `${f.id} concluida sem relatorio`);
  }
  const dirs = fs.readdirSync(path.join(root, 'docs/features'));
  for (const f of state.features) {
    const dir = dirs.find((d) => d.startsWith(`${f.id}-`));
    assert.ok(dir, `pasta da feature ${f.id}`);
    for (const file of ['spec.md', 'plan.md', 'contract.md']) {
      assert.ok(fs.existsSync(path.join(root, 'docs/features', dir, file)), `${f.id}/${file}`);
    }
  }
});
