'use strict';
/**
 * Cartas do Pife: dois baralhos completos (104 cartas), sem curinga.
 * Id: `<valor><naipe><cópia>`, ex.: `Tca` = 10 de copas da cópia "a". As duas primeiras letras têm o
 * mesmo formato das cartas do Truco (valor e naipe), então o desenho é o mesmo.
 */
const { SUIT_NAMES } = require('../truco/cards');

const RANKS = 'A23456789TJQK';
const SUITS = 'oecp';
const COPIES = 'ab';
const RANK_NAMES = { A: 'Ás', T: '10', J: 'Valete', Q: 'Dama', K: 'Rei' };

function makeDeck() {
  const deck = [];
  for (const c of COPIES) for (const s of SUITS) for (const r of RANKS) deck.push(r + s + c);
  return deck;
}

function isValidCard(id) {
  return typeof id === 'string' && id.length === 3 && RANKS.includes(id[0]) && SUITS.includes(id[1]) && COPIES.includes(id[2]);
}

function parseCard(id) {
  return isValidCard(id) ? { rank: id[0], suit: id[1], copy: id[2] } : null;
}

/** Valor e naipe, sem a cópia: duas cartas idênticas têm o mesmo `kind`. */
const kind = (id) => id.slice(0, 2);

function cardLabel(id) {
  const c = parseCard(id);
  return c ? `${RANK_NAMES[c.rank] || c.rank} de ${SUIT_NAMES[c.suit]}` : '?';
}

module.exports = { RANKS, SUITS, COPIES, makeDeck, isValidCard, parseCard, kind, cardLabel };
