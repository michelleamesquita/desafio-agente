'use strict';
const crypto = require('node:crypto');

const COOKIE = 'catraca_sid';
const TTL_MS = 7 * 24 * 3600 * 1000;

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

/** Token stateless: userId.expiraEmMs.hmac */
function createToken(secret, userId, now = Date.now()) {
  const payload = `${userId}.${now + TTL_MS}`;
  return `${payload}.${sign(secret, payload)}`;
}

function verifyToken(secret, token, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [userId, exp, mac] = parts;
  const expected = sign(secret, `${userId}.${exp}`);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (!(Number(exp) > now)) return null;
  return userId;
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const setCookie = (token) => `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_MS / 1000}`;
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

module.exports = { COOKIE, createToken, verifyToken, readCookie, setCookie, clearCookie };
