'use strict';
// Sentinela Espectral (Meia Noite): mostra a ele e ao parceiro as cartas de todos os adversários.
// (Substituiu a Clarividência, que saiu do jogo.)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const SENT = require('../server/ai/sentinel');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(57);
const four = (mao = 0) => forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao });
const leaks = (view, cards) => cards.filter((c) => JSON.stringify(view).includes(`"${c}"`));
const seen = (v) => (v.hand.visions || []).map((x) => [x.seat, x.kind, x.by ?? null, x.cards.join(' ')]);

test('dupla: Meia Noite e o parceiro veem as mãos dos dois adversários; os adversários e quem assiste, não', () => {
  const m = four();
  const r = AB.useAbility(m, 0, 'sentinela', {}, rng);
  assert.ok(r.ok, r.error);
  // o evento público não leva carta nenhuma
  assert.deepEqual(leaks(r.events, ['2o', 'Qe', '7c', 'Ap', 'Jo', 'Ko']), []);
  assert.deepEqual(seen(E.getView(m, 0)), [[1, 'sentinela', null, '2o Qe 7c'], [3, 'sentinela', null, 'Ap Jo Ko']]);
  assert.deepEqual(seen(E.getView(m, 2)), [[1, 'sentinela', 0, '2o Qe 7c'], [3, 'sentinela', 0, 'Ap Jo Ko']]);
  assert.equal(E.getView(m, 2).hand.visions[0].shared, true);
  // o parceiro não ganha a mão de Meia Noite, nem Meia Noite a do parceiro
  assert.deepEqual(leaks(E.getView(m, 2), ['3p', 'Kc', '6o']), []);
  assert.deepEqual(leaks(E.getView(m, 0), ['4e', '5e', '6e']), []);
  for (const seat of [1, 3, null]) {
    const v = E.getView(m, seat);
    assert.equal(v.hand.vision, null, `assento ${seat} não vê`);
    assert.equal(v.hand.visions, null);
  }
  assert.deepEqual(leaks(E.getView(m, 1), ['3p', 'Kc', '6o', '4e', '5e', '6e', 'Ap', 'Jo', 'Ko']), []);
  assert.deepEqual(leaks(E.getView(m, null), ['3p', 'Kc', '6o', '2o', 'Qe', '7c', '4e', '5e', '6e', 'Ap', 'Jo', 'Ko']), []);
  // todos sabem quem está vendo quem (olho sobre os adversários), inclusive que o parceiro também vê
  assert.deepEqual(E.getView(m, null).hand.watching, [
    { by: 0, target: 1, kind: 'sentinela', ally: 2 },
    { by: 0, target: 3, kind: 'sentinela', ally: 2 },
  ]);
});

test('as cartas mostradas acompanham as jogadas e somem no fim da mão', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  play(m, 0, '6o'); play(m, 1, '7c'); play(m, 2, '4e'); play(m, 3, 'Jo');
  assert.deepEqual(seen(E.getView(m, 2)).map((x) => x[3]), ['2o Qe', 'Ap Ko']);
  const no = m.hand.no;
  for (let g = 0; g < 12 && m.hand.no === no && m.phase === 'playing'; g++) play(m, m.hand.turn, m.hand.cards[m.hand.turn][0]);
  if (m.phase !== 'matchOver' && m.hand.no === no) E.startHand(m, C.seededRng(3));
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
  assert.deepEqual(E.getView(m, 0).hand.sentinels, []);
});

test('1 contra 1: mostra a mão do único adversário; o evento não cita parceiro', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  assert.deepEqual(seen(E.getView(m, 0)), [[1, 'sentinela', null, '2o Qe 7c']]);
  assert.equal(E.getView(m, 1).hand.vision, null);
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 1, kind: 'sentinela' }]);
});

test('ofuscado não enxerga as cartas enquanto durar o clarão; na Mão de Ferro ninguém vê', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  m.blind[2] = true;
  assert.equal(E.getView(m, 2).hand.vision, null);
  assert.notEqual(E.getView(m, 0).hand.vision, null, 'quem invocou continua vendo');
  delete m.blind[2];
  m.blind[0] = true;
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.visions.length, 2, 'o parceiro (que enxerga) continua vendo');
  delete m.blind[0];
  m.hand.special = 'iron';
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
});

test('Telepatia e Sentinela juntas: cada mão aparece uma vez só', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  m.hand.vision[2] = 1; m.hand.visionKind[2] = 'telepatia';
  const v2 = E.getView(m, 2).hand;
  assert.deepEqual(v2.visions.map((x) => [x.seat, x.kind]), [[1, 'telepatia'], [3, 'sentinela']]);
  assert.equal(v2.vision.seat, 1, 'a visão principal é a própria');
});

test('IA: o bot parceiro usa as cartas que a Sentinela mostrou, e só as dos adversários', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  const ctx = AI.buildContext(E.getView(m, 2));
  assert.deepEqual(ctx.hands[1], ['2o', 'Qe', '7c']);
  assert.deepEqual(ctx.hands[3], ['Ap', 'Jo', 'Ko']);
  assert.equal(ctx.hands[0], null, 'a mão do parceiro continua desconhecida');
  const ctx1 = AI.buildContext(E.getView(m, 1));
  assert.equal(ctx1.hands[0], null);
  assert.equal(ctx1.hands[3], null);
  play(m, 0, '6o'); play(m, 1, '7c');
  const view = E.getView(m, 2);
  for (const diff of ['easy', 'normal', 'hard', 'pro']) assert.ok(AI.decide(view, { difficulty: diff }), diff);
});

test('Honestidade: com a Leni na mesa a sentinela some, e as cartas também', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  AB.applyImmunity(m, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
  assert.deepEqual(E.getView(m, 0).hand.sentinels, []);
});

test('comemora quando a vitória é certa e grita quando a mão está perdida (só para a dupla)', () => {
  const win = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(win, 0, 'sentinela', {}, rng).ok);
  SENT.refresh(win);
  assert.deepEqual(E.getView(win, 0).hand.sentinel, { by: 0, alert: false, cheer: true, screams: 0, cheers: 1 });
  assert.equal(E.getView(win, 1).hand.sentinel, null);
  assert.ok(!JSON.stringify(E.getView(win, 1)).includes('cheer'));
  // comemorou uma vez; não repete enquanto continuar ganha
  SENT.refresh(win);
  assert.equal(E.getView(win, 0).hand.sentinel.cheers, 1);
  const lose = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(lose, 0, 'sentinela', {}, rng).ok);
  assert.deepEqual(SENT.refresh(lose), [0]);
  assert.deepEqual(E.getView(lose, 0).hand.sentinel, { by: 0, alert: true, cheer: false, screams: 1, cheers: 0 });
  // mão aberta (dá para ganhar e dá para perder): quieta
  const open = forcedHand({ cards: [['3p', '5c', '6o'], ['2p', 'Kc', '4o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(open, 0, 'sentinela', {}, rng).ok);
  SENT.refresh(open);
  const st = E.getView(open, 0).hand.sentinel;
  assert.equal(st.alert, false);
  assert.equal(st.cheer, SENT.analyze(open, 0).winRate === 1);
});

test('a análise considera Moldar Sombras e Extração Sombria do Makoto', () => {
  // Meia Noite abre com o 3 e ganha a primeira; na segunda, abre com o 2. Sem habilidades, ganha a mão.
  const m = forcedHand({ cards: [['3p', '2c', '4o'], ['4c', '5c', '6o']], vira: '7o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '4c');
  play(m, 0, '2c');
  assert.equal(SENT.analyze(m, 0, []).lossRate, 0);
  // com a Extração Sombria, o Makoto pode copiar o 3 da mesa, vencer a segunda e a terceira
  const ex = SENT.analyze(m, 0, [{ seat: 1, ability: 'extracao', uses: 6 }]);
  assert.ok(ex.lossRate > 0.3, `extração: ${ex.lossRate}`);
  // com o Moldar Sombras, ele transforma uma carta em Zap e vira as duas últimas
  const mo = SENT.analyze(m, 0, [{ seat: 1, ability: 'moldar', uses: 1 }]);
  assert.ok(mo.lossRate >= SENT.ALERT_AT, `moldar: ${mo.lossRate}`);
});
