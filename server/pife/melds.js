'use strict';
/**
 * Jogos do Pife: trincas e sequências de três cartas, a divisão de uma mão em três jogos e a
 * distância até bater. Tudo por busca exata: a mão tem no máximo 10 cartas.
 */
const { RANKS, SUITS } = require('./cards');

const HAND = 9;
const GROUPS = 3;
const rankOf = (id) => RANKS.indexOf(id[0]);
const suitOf = (id) => id[1];
const ACE_HIGH = RANKS.length; // o ás também vem depois do rei

function isTrinca(cards) {
  return cards.length === 3 && cards.every((c) => c[0] === cards[0][0]) && new Set(cards.map(suitOf)).size === 3;
}

/** Posições da sequência (0 = ás, 13 = ás depois do rei), ou null se não for sequência. */
function runOrder(cards) {
  if (cards.length !== 3 || !cards.every((c) => suitOf(c) === suitOf(cards[0]))) return null;
  for (const ace of [0, ACE_HIGH]) {
    const at = (id) => (id[0] === 'A' ? ace : rankOf(id));
    const sorted = cards.slice().sort((a, b) => at(a) - at(b));
    if (at(sorted[1]) === at(sorted[0]) + 1 && at(sorted[2]) === at(sorted[1]) + 1) return sorted;
  }
  return null;
}

const isSequencia = (cards) => runOrder(cards) !== null;
const isMeld = (cards) => isTrinca(cards) || isSequencia(cards);

/** De quantas maneiras (tipos de carta) um par vira jogo; 0 = o par não serve para nada. */
function pairOuts(a, b) {
  if (a[0] === b[0]) return suitOf(a) === suitOf(b) ? 0 : 2;
  if (suitOf(a) !== suitOf(b)) return 0;
  let outs = 0;
  for (const ace of [0, ACE_HIGH]) {
    if (ace && a[0] !== 'A' && b[0] !== 'A') continue; // sem ás, uma leitura só
    const at = (id) => (id[0] === 'A' ? ace : rankOf(id));
    const lo = Math.min(at(a), at(b)), gap = Math.abs(at(a) - at(b));
    if (gap === 2) outs += 1;
    else if (gap === 1) outs += (lo > 0 ? 1 : 0) + (lo + 2 <= ACE_HIGH ? 1 : 0);
  }
  return outs;
}

// pairOuts de todos os pares de tipos, calculado uma vez: a IA faz essa conta milhares de vezes por jogada
const KINDS = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
const code = (id) => SUITS.indexOf(id[1]) * RANKS.length + RANKS.indexOf(id[0]);
const PAIR_OUTS = KINDS.map((a) => KINDS.map((b) => pairOuts(a, b)));

function combos(cards) {
  const melds = [], pairs = [];
  const rows = cards.map((c) => PAIR_OUTS[code(c)]), codes = cards.map(code);
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const outs = rows[i][codes[j]];
      if (!outs) continue; // todo jogo contém só pares que combinam
      pairs.push({ mask: (1 << i) | (1 << j), size: 2, outs });
      for (let k = j + 1; k < cards.length; k++) {
        if (rows[i][codes[k]] && rows[j][codes[k]] && isMeld([cards[i], cards[j], cards[k]])) melds.push({ mask: (1 << i) | (1 << j) | (1 << k), size: 3, outs: 0 });
      }
    }
  }
  return { melds, pairs };
}

/**
 * Melhor leitura da mão: até três grupos (jogos prontos, depois pares que podem virar jogo).
 * `distance` = quantas cartas ainda precisam ser trocadas para bater (0 = os três jogos prontos).
 */
function bestGroups(cards) {
  const { melds, pairs } = combos(cards);
  const all = melds.concat(pairs);
  let best = { covered: -1, melds: -1, outs: -1, picked: [] };
  const walk = (from, used, picked, covered, nMelds, outs) => {
    // grupo que ficou vazio aproveita uma carta solta
    const total = covered + (GROUPS - picked.length);
    if (total > best.covered || (total === best.covered && (nMelds > best.melds || (nMelds === best.melds && outs > best.outs)))) {
      best = { covered: total, melds: nMelds, outs, picked: picked.slice() };
    }
    if (picked.length === GROUPS) return;
    for (let i = from; i < all.length; i++) {
      const g = all[i];
      if (used & g.mask) continue;
      picked.push(g);
      walk(i + 1, used | g.mask, picked, covered + g.size, nMelds + (g.size === 3 ? 1 : 0), outs + g.outs);
      picked.pop();
    }
  };
  walk(0, 0, [], 0, 0, 0);
  return best;
}

const take = (cards, mask) => cards.filter((_, i) => mask & (1 << i));

function distance(cards) {
  return HAND - bestGroups(cards).covered;
}

function sortMeld(cards) {
  return runOrder(cards) || cards.slice().sort((a, b) => SUITS.indexOf(a[1]) - SUITS.indexOf(b[1]));
}

function analyze(cards) {
  const best = bestGroups(cards);
  const used = best.picked.reduce((m, g) => m | g.mask, 0);
  return {
    distance: HAND - best.covered,
    outs: best.outs,
    melds: best.picked.filter((g) => g.size === 3).map((g) => sortMeld(take(cards, g.mask))),
    partials: best.picked.filter((g) => g.size === 2).map((g) => sortPair(take(cards, g.mask))),
    rest: cards.filter((_, i) => !(used & (1 << i))),
  };
}

/** Divide exatamente 9 cartas em três jogos, ou null. */
function partition(cards) {
  if (cards.length !== HAND) return null;
  const { melds } = combos(cards);
  const full = (1 << HAND) - 1;
  const walk = (used, picked) => {
    if (used === full) return picked;
    const first = ~used & (used + 1); // a primeira carta livre tem de entrar em algum jogo
    for (const g of melds) {
      if (!(g.mask & first) || (g.mask & used)) continue;
      const r = walk(used | g.mask, [...picked, g]);
      if (r) return r;
    }
    return null;
  };
  const found = walk(0, []);
  return found && found.map((g) => sortMeld(take(cards, g.mask)));
}

/** Das 10 cartas, 9 formam os três jogos e uma sobra. `mustUse`: carta que tem de estar num jogo. */
function findWin(ten, mustUse = null) {
  if (ten.length !== HAND + 1) return null;
  for (let i = ten.length - 1; i >= 0; i--) {
    if (ten[i] === mustUse) continue;
    const melds = partition(ten.filter((_, j) => j !== i));
    if (melds) return { melds, discard: ten[i] };
  }
  return null;
}

const bySuitRank = (a, b) => SUITS.indexOf(a[1]) - SUITS.indexOf(b[1]) || rankOf(a) - rankOf(b);

function sortPair(cards) {
  const [a, b] = cards.slice().sort(bySuitRank);
  const aceHigh = a[0] === 'A' && suitOf(a) === suitOf(b) && rankOf(b) >= RANKS.indexOf('Q');
  return aceHigh ? [b, a] : [a, b];
}

/** Mão arrumada: jogos prontos, pares que podem virar jogo e as soltas por naipe. */
function arrange(cards) {
  const a = analyze(cards);
  return [...a.melds.flat(), ...a.partials.flat(), ...a.rest.slice().sort(bySuitRank)];
}

module.exports = { isTrinca, isSequencia, isMeld, pairOuts, partition, findWin, analyze, distance, arrange };
