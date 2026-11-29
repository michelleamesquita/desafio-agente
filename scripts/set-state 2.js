#!/usr/bin/env node
'use strict';
// Atualiza state/project-state.json.
// Uso: node scripts/set-state.js F01 done docs/features/F01-.../reports/arquivo.md [PR_URL]
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'state', 'project-state.json');
const [id, status, report, pr] = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const feature = state.features.find((x) => x.id === id);
if (!feature) throw new Error(`feature desconhecida: ${id}`);
feature.status = status;
if (report) feature.latestReport = report;
if (pr) feature.pr = pr;
state.updatedAt = new Date().toISOString().slice(0, 10);
fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n');
