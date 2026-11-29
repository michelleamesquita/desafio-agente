'use strict';
const crypto = require('node:crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Id com prefixo + 8 caracteres base36 (ex.: evt_8f2k1x9q). */
function newId(prefix) {
  let s = '';
  for (let i = 0; i < 8; i++) s += crypto.randomInt(36).toString(36);
  return `${prefix}_${s}`;
}

/** Codigo de ingresso: 8 caracteres de um alfabeto sem ambiguidade. */
function ticketCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s;
}

module.exports = { newId, ticketCode, CODE_ALPHABET };
