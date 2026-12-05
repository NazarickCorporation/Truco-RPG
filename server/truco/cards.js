'use strict';
/**
 * Baralho do Truco Paulista: 40 cartas (sem 8, 9, 10 e coringas).
 * Identificador de carta: "<valor><naipe>", ex.: "4p" (4 de paus), "Ac" (ás de copas).
 *   naipes: o = ouros, e = espadas, c = copas, p = paus
 */
const crypto = require('crypto');

// Ordem das cartas comuns, da mais fraca para a mais forte.
const RANKS = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
// Ordem de força das manilhas, da mais fraca para a mais forte (Zap = paus).
const SUITS = ['o', 'e', 'c', 'p'];
const SUIT_NAMES = { o: 'Ouros', e: 'Espadas', c: 'Copas', p: 'Paus' };
const RANK_NAMES = { 4: '4', 5: '5', 6: '6', 7: '7', Q: 'Dama', J: 'Valete', K: 'Rei', A: 'Ás', 2: '2', 3: '3' };
const MANILHA_NAMES = { p: 'Zap', c: 'Copas', e: 'Espadilha', o: 'Pica-fumo' };

/** Poder de uma carta coberta: perde para qualquer carta aberta. */
const COVERED_POWER = -1;

function parseCard(id) {
  if (typeof id !== 'string' || id.length !== 2) return null;
  const rank = id[0];
  const suit = id[1];
  if (!RANKS.includes(rank) || !SUITS.includes(suit)) return null;
  return { id, rank, suit };
}

function isValidCard(id) {
  return parseCard(id) !== null;
}

function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  return deck;
}

/** A manilha é o valor imediatamente seguinte ao da vira (sequência circular). */
function manilhaRankFor(viraId) {
  const vira = parseCard(viraId);
  if (!vira) throw new Error('vira inválida: ' + viraId);
  return RANKS[(RANKS.indexOf(vira.rank) + 1) % RANKS.length];
}

function isManilha(cardId, manilhaRank) {
  return cardId[0] === manilhaRank;
}

/**
 * Poder numérico da carta na mão atual.
 *  - cartas comuns: 0..9 (4 = 0 ... 3 = 9); naipe não importa (empatam)
 *  - manilhas: 10..13 (ouros, espadas, copas, paus/zap)
 */
function cardPower(cardId, manilhaRank) {
  const c = parseCard(cardId);
  if (!c) throw new Error('carta inválida: ' + cardId);
  if (c.rank === manilhaRank) return 10 + SUITS.indexOf(c.suit);
  return RANKS.indexOf(c.rank);
}

/** >0 se a > b, <0 se a < b, 0 se empatam. */
function compareCards(a, b, manilhaRank) {
  return cardPower(a, manilhaRank) - cardPower(b, manilhaRank);
}

/** Gerador seguro: inteiro em [0, n). */
function secureRandomInt(n) {
  return crypto.randomInt(n);
}

/** Fisher–Yates. `rng(n)` deve devolver um inteiro em [0, n). */
function shuffle(arr, rng = secureRandomInt) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Gerador determinístico (para testes e simulações da IA). */
function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return (n) => {
    // xorshift32
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s % n;
  };
}

function cardLabel(cardId, manilhaRank) {
  const c = parseCard(cardId);
  if (!c) return '?';
  const base = `${RANK_NAMES[c.rank]} de ${SUIT_NAMES[c.suit]}`;
  if (manilhaRank && c.rank === manilhaRank) return `${base} (${MANILHA_NAMES[c.suit]})`;
  return base;
}

module.exports = {
  RANKS, SUITS, SUIT_NAMES, RANK_NAMES, MANILHA_NAMES, COVERED_POWER,
  parseCard, isValidCard, makeDeck, manilhaRankFor, isManilha, cardPower, compareCards,
  shuffle, secureRandomInt, seededRng, cardLabel,
};
