'use strict';
// Versos das cartas: cada carta guarda de quem era na distribuição e leva esse
// verso junto quando muda de mão (Pancada, Substituição, Substituição Total).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(41);
const four = () => forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c'], ['5e', '5o', 'Jc'], ['2p', '6c', 'Ae']], vira: '4o', mao: 0 });
const dealtBy = (m) => Object.fromEntries(m.hand.cards.flatMap((cs, s) => cs.map((c) => [c, s])));

test('na distribuição, cada carta tem o verso de quem a recebeu', () => {
  const m = E.createMatch({ mode: '2v2' });
  E.startHand(m, C.seededRng(2));
  const v = E.getView(m, 1);
  assert.deepEqual(v.hand.myOrigins, [1, 1, 1]);
  assert.deepEqual(v.hand.skins, [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]]);
  // a jogada leva o verso para a mesa (mesmo coberta, o verso aparece)
  const seat = m.hand.turn;
  const r = E.playCard(m, seat, { index: 0 });
  assert.equal(r.events[0].origin, seat);
  assert.equal(E.getView(m, 0).hand.tricks[0].plays[0].origin, seat);
});

test('Pancada: as cartas se misturam e cada uma leva o verso de quem era a dona', () => {
  for (let k = 0; k < 20; k++) {
    const m = four();
    const owner = dealtBy(m);
    const r = AB.useAbility(m, 0, 'pancada', {}, C.seededRng(100 + k));
    assert.ok(r.ok, r.error);
    for (let s = 0; s < 4; s++) {
      for (const c of m.hand.cards[s]) assert.equal(E.originOf(m.hand, s, c), owner[c], `${c} mantém o verso`);
      const v = E.getView(m, s);
      assert.deepEqual(v.hand.myOrigins, v.hand.myCards.map((c) => owner[c]));
    }
    // o evento diz os versos de cada mão antes e depois (públicos), nunca as cartas
    const ev = r.events[0];
    assert.deepEqual(ev.skins.before, [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]]);
    assert.deepEqual(ev.skins.after, E.handSkins(m.hand));
    assert.ok(!/"[2-7QJKA][oecp]"/.test(JSON.stringify(ev)));
    const all = ev.skins.after.flat().sort();
    assert.deepEqual(all, [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3], 'nenhum verso some nem duplica');
  }
  // numa segunda Pancada, os versos continuam acompanhando as cartas
  const m = four();
  const owner = dealtBy(m);
  assert.ok(AB.useAbility(m, 0, 'pancada', {}, C.seededRng(7)).ok);
  play(m, 0, m.hand.cards[0][0]);
  m.hand.turn = 1;
  m.abilityReadyAt = {};
  assert.ok(AB.useAbility(m, 1, 'pancada', {}, C.seededRng(8)).ok);
  for (let s = 0; s < 4; s++) for (const c of m.hand.cards[s]) assert.equal(E.originOf(m.hand, s, c), owner[c]);
});

test('carta que veio de outra mão vai para a mesa com o verso original', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'substituicao', {}, rng);
  assert.ok(r.ok && r.data.swapped);
  assert.deepEqual(r.events[0].skins, { gave: 0, got: 1 });
  assert.deepEqual(E.getView(m, 0).hand.myOrigins, m.hand.cards[0].map((c) => (c === '3p' ? 1 : 0)));
  assert.deepEqual(E.getView(m, 1).hand.skins, [[0, 0, 1], [0, 1, 1]]);
  const p = E.playCard(m, 0, { cardId: '3p' });
  assert.equal(p.events[0].origin, 1, 'o 3 de espadas era do adversário: verso dele na mesa');
  const p2 = E.playCard(m, 1, { cardId: '4c' });
  assert.equal(p2.events[0].origin, 0);
});

test('Substituição Total: as mãos trocam de dono com os versos; Moldar mantém o verso; Manga traz o do dono', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'substituicao_total', {}, rng);
  assert.ok(r.ok);
  assert.deepEqual(r.events[0].skins, { gave: [0, 0, 0], got: [1, 1, 1] });
  assert.deepEqual(E.getView(m, 0).hand.myOrigins, [1, 1, 1]);
  assert.deepEqual(E.getView(m, 1).hand.myOrigins, [0, 0, 0]);
  // a carta moldada é a mesma carta física: continua com o verso de antes
  assert.ok(AB.useAbility(m, 0, 'moldar', { cardId: '7c', toCard: '5p' }, rng).ok);
  assert.equal(E.originOf(m.hand, 0, '5p'), 1);
  // Carta na Manga: a carta nova sai da manga de quem usou
  m.hand.abilityTrick = {};
  const g = AB.useAbility(m, 0, 'manga', { cardId: 'Qe' }, rng);
  assert.ok(g.ok, g.error);
  assert.equal(E.originOf(m.hand, 0, g.data.newCard), 0);
  // Cerveja: a carta estragada sai do jogo junto com o verso
  m.hand.turn = 0;
  m.hand.abilityTrick = {};
  assert.ok(AB.useAbility(m, 0, 'cerveja', {}, rng).ok);
  assert.deepEqual(E.handSkins(m.hand)[1].length, 2);
});

test('partida salva antes dos versos: cada carta assume o verso de quem a tem', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  delete m.hand.origin;
  const v = E.getView(m, 0);
  assert.deepEqual(v.hand.myOrigins, [0, 0, 0]);
  assert.deepEqual(v.hand.skins, [[0, 0, 0], [1, 1, 1]]);
  assert.ok(AB.useAbility(m, 0, 'pancada', {}, rng).ok);
  assert.deepEqual(E.handSkins(m.hand).flat().sort(), [0, 0, 0, 1, 1, 1]);
});
