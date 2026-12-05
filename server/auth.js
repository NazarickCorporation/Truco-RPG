'use strict';
/**
 * Autenticação do Mestre e utilidades de senha.
 * - Senhas guardadas apenas como hash scrypt (formato: scrypt$N$r$p$salt$hash).
 * - Comparação em tempo constante.
 * - Limite de tentativas por endereço IP.
 * - Sessões do Mestre por token aleatório (o servidor guarda só o SHA-256 do token).
 */
const crypto = require('crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  try {
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(password, salt, expected.length, { N: +N, r: +r, p: +p, maxmem: 256 * 1024 * 1024 });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

class LoginLimiter {
  constructor({ maxFailures = 5, windowMs = 10 * 60 * 1000, lockMs = 10 * 60 * 1000 } = {}) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.lockMs = lockMs;
    this.map = new Map();
  }
  check(key, now = Date.now()) {
    const e = this.map.get(key);
    if (e && e.lockedUntil > now) return { allowed: false, retryInMs: e.lockedUntil - now };
    return { allowed: true };
  }
  fail(key, now = Date.now()) {
    let e = this.map.get(key);
    if (!e || now - e.first > this.windowMs) e = { first: now, count: 0, lockedUntil: 0 };
    e.count += 1;
    if (e.count >= this.maxFailures) e.lockedUntil = now + this.lockMs;
    this.map.set(key, e);
  }
  success(key) {
    this.map.delete(key);
  }
}

class MasterAuth {
  /**
   * @param {object} o
   * @param {() => string} o.getHash  devolve o hash atual da senha do Mestre
   * @param {(hash:string) => void} o.setHash  persiste um novo hash
   */
  constructor({ getHash, setHash, sessionTtlMs = 12 * 60 * 60 * 1000 }) {
    this.getHash = getHash;
    this.setHash = setHash;
    this.sessionTtlMs = sessionTtlMs;
    this.sessions = new Map(); // sha256(token) -> expiresAt
    this.limiter = new LoginLimiter();
  }

  login(password, ip = 'unknown') {
    const lim = this.limiter.check(ip);
    if (!lim.allowed) return { ok: false, error: `Muitas tentativas. Tente novamente em ${Math.ceil(lim.retryInMs / 60000)} min.` };
    if (!verifyPassword(String(password || ''), this.getHash())) {
      this.limiter.fail(ip);
      return { ok: false, error: 'Senha incorreta.' };
    }
    this.limiter.success(ip);
    const token = randomToken();
    this.sessions.set(sha256(token), Date.now() + this.sessionTtlMs);
    return { ok: true, token };
  }

  validate(token) {
    if (typeof token !== 'string' || token.length < 20) return false;
    const k = sha256(token);
    const exp = this.sessions.get(k);
    if (!exp) return false;
    if (exp < Date.now()) { this.sessions.delete(k); return false; }
    return true;
  }

  logout(token) {
    if (typeof token === 'string') this.sessions.delete(sha256(token));
  }

  changePassword(current, next) {
    if (!verifyPassword(String(current || ''), this.getHash())) return { ok: false, error: 'Senha atual incorreta.' };
    if (typeof next !== 'string' || next.length < 10) return { ok: false, error: 'A nova senha precisa de pelo menos 10 caracteres.' };
    this.setHash(hashPassword(next));
    this.sessions.clear(); // derruba sessões antigas
    return { ok: true };
  }

  exportSessions() {
    return [...this.sessions.entries()];
  }

  importSessions(list) {
    const now = Date.now();
    for (const [k, exp] of list || []) if (exp > now) this.sessions.set(k, exp);
  }
}

module.exports = { hashPassword, verifyPassword, randomToken, sha256, LoginLimiter, MasterAuth };
