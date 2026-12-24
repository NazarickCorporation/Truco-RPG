'use strict';
/**
 * Chat das mesas: limpeza de texto, anti-spam e mensagens rápidas.
 */
const crypto = require('crypto');

const MAX_LEN = 180;
const QUICK_MESSAGES = {
  truco: 'TRUCO!',
  corre: 'Corre!',
  quero: 'Quero ver!',
  boa: 'Boa jogada!',
  sorte: 'Essa foi sorte!',
  bora: 'Bora!',
  haha: 'HAHAHA!',
};
const QUICK_MESSAGES_PIFE = {
  quase: 'Tá quase!',
  larga: 'Larga logo essa carta!',
  era: 'Era essa que eu queria!',
  boa: 'Boa jogada!',
  sorte: 'Essa foi sorte!',
  bora: 'Bora!',
  haha: 'HAHAHA!',
};

/** Remove caracteres de controle, comprime espaços e repetições exageradas. */
function sanitizeText(raw, max = MAX_LEN) {
  if (typeof raw !== 'string') return '';
  let s = raw.normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/(.)\1{5,}/gu, '$1$1$1$1$1'); // "aaaaaaaaa" → "aaaaa"
  if ([...s].length > max) s = [...s].slice(0, max).join('') + '…';
  return s;
}

/** Nome de jogador: 2–16 caracteres visíveis, sem símbolos estranhos. */
function sanitizeName(raw) {
  const s = sanitizeText(raw, 40).replace(/[<>{}[\]\\`"]/g, '').trim();
  const chars = [...s];
  if (chars.length < 2) return null;
  return chars.slice(0, 16).join('');
}

class SpamGuard {
  constructor({ capacity = 5, refillPerSec = 0.5, repeatWindowMs = 20000 } = {}) {
    this.capacity = capacity;
    this.refill = refillPerSec;
    this.repeatWindowMs = repeatWindowMs;
    this.state = new Map();
  }
  /** @returns {null|string} motivo da recusa, ou null se permitido */
  check(playerId, text, now = Date.now()) {
    let st = this.state.get(playerId);
    if (!st) { st = { tokens: this.capacity, last: now, recent: [] }; this.state.set(playerId, st); }
    st.tokens = Math.min(this.capacity, st.tokens + ((now - st.last) / 1000) * this.refill);
    st.last = now;
    if (st.tokens < 1) return 'Calma, aventureiro! Muitas mensagens seguidas.';
    const norm = text.toLowerCase();
    st.recent = st.recent.filter((r) => now - r.t < this.repeatWindowMs);
    if (st.recent.filter((r) => r.text === norm).length >= 2) return 'Mensagem repetida.';
    const letters = text.replace(/[^\p{L}]/gu, '');
    if (letters.length > 24 && letters === letters.toUpperCase() && !Object.values(QUICK_MESSAGES).includes(text)) {
      return 'Sem gritar tanto na taverna!';
    }
    st.tokens -= 1;
    st.recent.push({ t: now, text: norm });
    return null;
  }
}

function makeMessage({ from, name, text, kind = 'user' }) {
  return { id: crypto.randomBytes(6).toString('hex'), from, name, text, kind, ts: Date.now() };
}

module.exports = { QUICK_MESSAGES, QUICK_MESSAGES_PIFE, MAX_LEN, sanitizeText, sanitizeName, SpamGuard, makeMessage };
