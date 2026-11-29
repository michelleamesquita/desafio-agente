'use strict';

// Gateway de pagamento SIMULADO (unico modo; nenhuma chave real, nenhuma chamada externa).
// Resposta conforme o final do cartao (brief):
//   0001 aprova 2-5 s | 0002 recusa 2-5 s | 0003 aprova 30-40 s | 0004 recusa 30-40 s | outros recusa 2-5 s
const FAST = { min: 2000, max: 5000 };
const SLOW = { min: 30000, max: 40000 };

const BY_LAST4 = {
  '0001': { outcome: 'approved', ...FAST },
  '0002': { outcome: 'declined', ...FAST },
  '0003': { outcome: 'approved', ...SLOW },
  '0004': { outcome: 'declined', ...SLOW },
};
const DEFAULT = { outcome: 'declined', ...FAST };

/**
 * @param {string} cardNumber
 * @param {{scale?: number, random?: () => number}} [opts] scale multiplica o atraso (testes usam 0.01; padrao 1)
 * @returns {{outcome: 'approved'|'declined', delayMs: number}}
 */
function decide(cardNumber, { scale = 1, random = Math.random } = {}) {
  const rule = BY_LAST4[String(cardNumber).slice(-4)] || DEFAULT;
  const delay = rule.min + random() * (rule.max - rule.min);
  return { outcome: rule.outcome, delayMs: Math.round(delay * scale) };
}

function createGateway(config) {
  return { decide: (cardNumber) => decide(cardNumber, { scale: config.gatewayDelayScale }) };
}

module.exports = { decide, createGateway };
