'use strict';
const { newId } = require('../../core/ids');
const { parsePriceToCents } = require('../../core/money');
const { parseDateTime } = require('../../core/dates');

const MAX_TEXT = 120;

function toEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    location: row.location,
    startsAt: row.starts_at,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at,
  };
}

/**
 * Valida os campos de um evento (R01). `base` (evento existente) preenche campos ausentes na edicao.
 * @returns {{errors: object, values: object}}
 */
function validate(input = {}, base = null, now = Date.now()) {
  const errors = {};
  const pick = (k, fallback) => (input[k] === undefined || input[k] === null ? fallback : input[k]);

  const name = String(pick('name', base ? base.name : '')).trim();
  if (!name) errors.name = 'Informe o nome do evento.';
  else if (name.length > MAX_TEXT) errors.name = `O nome deve ter até ${MAX_TEXT} caracteres.`;

  const location = String(pick('location', base ? base.location : '')).trim();
  if (!location) errors.location = 'Informe o local.';
  else if (location.length > MAX_TEXT) errors.location = `O local deve ter até ${MAX_TEXT} caracteres.`;

  const startsAtRaw = pick('startsAt', base ? base.startsAt : undefined);
  const startsAt = startsAtRaw === undefined ? null : parseDateTime(startsAtRaw);
  if (startsAt === null) errors.startsAt = 'Informe uma data e hora de início válidas.';
  else if (startsAt <= now) errors.startsAt = 'A data de início precisa estar no futuro.';

  const capRaw = pick('capacity', base ? base.capacity : undefined);
  const capStr = capRaw === undefined ? '' : String(capRaw).trim();
  const capacity = /^\d{1,7}$/.test(capStr) ? Number(capStr) : null;
  if (capacity === null || capacity < 1) errors.capacity = 'A lotação deve ser um número inteiro de pelo menos 1.';

  let priceCents = null;
  if (input.priceCents !== undefined && input.price === undefined) {
    priceCents = Number.isInteger(input.priceCents) ? input.priceCents : null;
  } else if (input.price !== undefined) {
    priceCents = parsePriceToCents(input.price);
  } else if (base) {
    priceCents = base.priceCents;
  }
  if (priceCents === null || priceCents <= 0) errors.price = 'O preço deve ser maior que zero (ex.: 100,00).';

  return { errors, values: { name, location, startsAt, capacity, priceCents } };
}

function createService(app) {
  const { db } = app;

  const get = (id) => toEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(String(id)));
  const getOwned = (organizerId, id) =>
    toEvent(db.prepare('SELECT * FROM events WHERE id = ? AND organizer_id = ?').get(String(id), String(organizerId)));

  /** R05: vagas ocupadas = pendentes + confirmados. */
  const occupiedSeats = (eventId) =>
    db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE event_id = ? AND status IN ('pending','confirmed')").get(String(eventId)).n;

  /** R05: lotacao - ocupadas; zero em evento cancelado. */
  const availableSeats = (eventId) => {
    const e = get(eventId);
    if (!e || e.status === 'cancelled') return 0;
    return Math.max(0, e.capacity - occupiedSeats(eventId));
  };

  function create(organizerId, input) {
    const { errors, values } = validate(input, null);
    if (Object.keys(errors).length) return { ok: false, errors, values };
    const id = newId('evt');
    db.prepare(
      `INSERT INTO events (id, organizer_id, name, location, starts_at, capacity, price_cents, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    ).run(id, organizerId, values.name, values.location, values.startsAt, values.capacity, values.priceCents, Date.now());
    return { ok: true, event: get(id) };
  }

  function update(organizerId, eventId, input) {
    return app.tx(() => {
      const current = getOwned(organizerId, eventId);
      if (!current) return { ok: false, notFound: true, errors: { event: 'Evento não encontrado.' } };
      if (current.status === 'cancelled') {
        return { ok: false, errors: { event: 'Evento cancelado não pode ser editado.' }, values: current };
      }
      const { errors, values } = validate(input, current);
      if (!errors.capacity && values.capacity < occupiedSeats(eventId)) {
        errors.capacity = `A lotação não pode ser menor que as vagas ocupadas (${occupiedSeats(eventId)}).`;
      }
      if (Object.keys(errors).length) return { ok: false, errors, values };
      db.prepare('UPDATE events SET name = ?, location = ?, starts_at = ?, capacity = ?, price_cents = ? WHERE id = ?')
        .run(values.name, values.location, values.startsAt, values.capacity, values.priceCents, eventId);
      return { ok: true, event: get(eventId) };
    });
  }

  function publish(organizerId, eventId) {
    return app.tx(() => {
      const current = getOwned(organizerId, eventId);
      if (!current) return { ok: false, notFound: true, errors: { event: 'Evento não encontrado.' } };
      if (current.status === 'cancelled') return { ok: false, errors: { event: 'Evento cancelado não pode ser publicado.' } };
      if (current.status === 'published') return { ok: false, errors: { event: 'O evento já está publicado.' } };
      db.prepare("UPDATE events SET status = 'published' WHERE id = ? AND status = 'draft'").run(eventId);
      return { ok: true, event: get(eventId) };
    });
  }

  const listByOrganizer = (organizerId) =>
    db.prepare('SELECT * FROM events WHERE organizer_id = ? ORDER BY starts_at ASC, created_at ASC').all(String(organizerId)).map(toEvent);

  /** R02: so publicado e nao cancelado. */
  const listPublished = () =>
    db.prepare("SELECT * FROM events WHERE status = 'published' ORDER BY starts_at ASC, created_at ASC").all().map(toEvent);

  return { create, update, publish, get, getOwned, listByOrganizer, listPublished, occupiedSeats, availableSeats, validate };
}

module.exports = { createService, validate, toEvent };
