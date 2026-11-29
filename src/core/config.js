'use strict';

function num(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Configuracao a partir do ambiente; `overrides` (usado nos testes) vence o ambiente. */
function loadConfig(overrides = {}) {
  const env = process.env;
  return {
    port: num(env.PORT, 3000),
    dbPath: env.DB_PATH || '/data/catraca.db',
    gatewayMode: env.GATEWAY_MODE || 'simulated', // unico modo: nenhuma chave real
    gatewayDelayScale: num(env.GATEWAY_DELAY_SCALE, 1),
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-partner-key-dev',
    sessionSecret: env.SESSION_SECRET || 'catraca-dev-secret-change-me',
    seed: env.SEED !== '0',
    ...overrides,
  };
}

module.exports = { loadConfig };
