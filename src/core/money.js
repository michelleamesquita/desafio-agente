'use strict';

/** 10000 -> "R$ 100,00"; 123456 -> "R$ 1.234,56" (espaco comum). */
function formatBRL(cents) {
  const n = Math.trunc(Number(cents) || 0);
  const abs = Math.abs(n);
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const c = String(abs % 100).padStart(2, '0');
  return `${n < 0 ? '-' : ''}R$ ${reais},${c}`;
}

/**
 * Converte "100", "100,5", "100.50", "R$ 1.234,56" em centavos inteiros.
 * Devolve null se nao for um valor monetario valido (no maximo 2 casas).
 */
function parsePriceToCents(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    input = String(input);
  }
  if (typeof input !== 'string') return null;
  let s = input.trim().replace(/^R\$\s*/i, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0);
}

module.exports = { formatBRL, parsePriceToCents };
