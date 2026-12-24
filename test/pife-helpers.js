'use strict';
/** Apoio dos testes de habilidades do Pife: rodada montada à mão e contagem das cartas. */
const assert = require('node:assert/strict');
const P = require('../server/pife/engine');
const C = require('../server/pife/cards');
const { seededRng } = require('../server/truco/cards');

const ids = (s) => s.split(' ');
const QUASE = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa'); // a uma carta: 8 ou J de copas
const RUIM = ids('2ea 4pa 6ca 8oa Tea Qpa Kca 9ea 7pb');
const RUIM2 = ids('2pb 4eb 6oa 8pb Tpb Qob Keb 7ca 3ea');
const RUIM3 = ids('Aea 3pa 5eb 7ob 9pa Jea Kob 4ca 2cb');

function start(n = 2, opts = {}) {
  const m = P.createMatch({ n, target: 3, firstDealer: n - 1, ...opts });
  assert.ok(P.startHand(m, seededRng(5)).ok);
  return m;
}
/** `top`: próximas cartas do monte (a primeira sai primeiro). `lixo`: a última é a de cima. */
function rig(hands, { top = [], lixo = [], lastSeat = null, turn = 0, step = 'draw' } = {}) {
  const m = start(hands.length);
  const h = m.hand;
  h.cards = hands.map((c) => c.slice());
  h.lixo = lixo.slice();
  const used = new Set([...hands.flat(), ...top, ...lixo]);
  assert.equal(used.size, hands.flat().length + top.length + lixo.length, 'cartas repetidas no teste');
  h.monte = [...C.makeDeck().filter((c) => !used.has(c)), ...top.slice().reverse()];
  h.origins = {};
  hands.forEach((cs, s) => cs.forEach((c) => { h.origins[c] = s; }));
  lixo.forEach((c) => { h.origins[c] = lastSeat ?? 0; });
  h.lastDiscard = lixo.length && lastSeat !== null ? { card: lixo.at(-1), seat: lastSeat } : null;
  h.turn = turn; h.step = step;
  return m;
}
/** Todas as cartas da rodada, com as moldadas de volta ao que eram. */
function allCards(m) {
  const { fx } = m.hand;
  return [...m.hand.cards.flat(), ...m.hand.monte, ...m.hand.lixo, ...fx.gone, ...(fx.peek && fx.peek.from === 'monte' ? fx.peek.cards : [])]
    .map((c) => (fx.forged[c] ? fx.forged[c].was : c)).sort();
}
const FULL = C.makeDeck().sort();
const whole = (m) => assert.deepEqual(allCards(m), FULL, 'as 104 cartas têm de estar em algum lugar, uma vez cada');
const good = (r) => { assert.ok(r.ok, r.error); return r; };
const bad = (r, re) => { assert.equal(r.ok, false, 'devia ter sido recusado'); assert.match(r.error, re); };

module.exports = { P, C, ids, QUASE, RUIM, RUIM2, RUIM3, start, rig, allCards, whole, good, bad, seededRng };
