'use strict';
// Todas as datas do produto usam -03:00 (fora de escopo: fuso sofisticado).
const OFFSET_MS = -3 * 3600 * 1000;

const p2 = (n) => String(n).padStart(2, '0');

function parts(ms) {
  const d = new Date(ms + OFFSET_MS); // "relogio" de -03:00 lido em UTC
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

/** 1764594000000 -> "2026-12-05T21:00:00-03:00" (formato da API de parceiros). */
function toIsoBr(ms) {
  const t = parts(ms);
  return `${t.y}-${p2(t.mo)}-${p2(t.d)}T${p2(t.h)}:${p2(t.mi)}:${p2(t.s)}-03:00`;
}

/** "05/12/2026 21:00" */
function formatBr(ms) {
  const t = parts(ms);
  return `${p2(t.d)}/${p2(t.mo)}/${t.y} ${p2(t.h)}:${p2(t.mi)}`;
}

/** Valor para <input type="datetime-local">: "2026-12-05T21:00" */
function toLocalInput(ms) {
  const t = parts(ms);
  return `${t.y}-${p2(t.mo)}-${p2(t.d)}T${p2(t.h)}:${p2(t.mi)}`;
}

/**
 * Aceita "AAAA-MM-DDTHH:MM[:SS]" (interpretado em -03:00), ISO com offset/Z, ou epoch ms (number).
 * Devolve epoch ms ou null.
 */
function parseDateTime(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  let iso = null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) iso = `${s}:00-03:00`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) iso = `${s}-03:00`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) iso = s;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

module.exports = { toIsoBr, formatBr, toLocalInput, parseDateTime };
