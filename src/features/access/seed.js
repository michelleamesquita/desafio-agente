'use strict';
const { newId } = require('../../core/ids');
const { hashPassword } = require('./passwords');

const SEED_USERS = [
  { name: 'Organizador A', email: 'organizador.a@catraca.test', password: 'organizador-a-123', role: 'organizer' },
  { name: 'Organizador B', email: 'organizador.b@catraca.test', password: 'organizador-b-123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.test', password: 'participante-123', role: 'participant' },
];

/** Idempotente: pode rodar a cada boot sem erro nem duplicar. */
function runSeed(db) {
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');
  const insert = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING',
  );
  for (const u of SEED_USERS) {
    if (exists.get(u.email)) continue; // evita recalcular o hash
    insert.run(newId('usr'), u.name, u.email, hashPassword(u.password), u.role, Date.now());
  }
}

module.exports = { runSeed, SEED_USERS };
