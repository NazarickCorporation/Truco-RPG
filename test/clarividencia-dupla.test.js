'use strict';
// Clarividência em dupla: as cartas do adversário escolhido aparecem também para o parceiro de quem usou.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(57);
const four = (mao = 0) => forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao });
const leaks = (view, cards) => cards.filter((c) => JSON.stringify(view).includes(`"${c}"`));

test('dupla: quem usou e o parceiro veem a mão do alvo; os adversários e quem assiste, não', () => {
  const m = four();
  const r = AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng);
  assert.ok(r.ok, r.error);
  // o evento (público) diz quem é o parceiro que passa a ver, e nada sobre as cartas
  const ev = r.events.find((e) => e.type === 'ability');
  assert.equal(ev.target, 3);
  assert.equal(ev.ally, 2);
  assert.deepEqual(leaks(ev, ['Ap', 'Jo', 'Ko']), []);

  const own = E.getView(m, 0).hand;
  assert.deepEqual(own.vision, { seat: 3, cards: ['Ap', 'Jo', 'Ko'], origins: [3, 3, 3], kind: 'clarividencia' });
  assert.deepEqual(own.visions, [own.vision]);

  const ally = E.getView(m, 2).hand;
  assert.deepEqual(ally.visions, [{ seat: 3, cards: ['Ap', 'Jo', 'Ko'], origins: [3, 3, 3], kind: 'clarividencia', by: 0, shared: true }]);
  // o parceiro só ganha a mão do alvo: nem a do outro adversário, nem a do próprio parceiro
  assert.deepEqual(leaks(E.getView(m, 2), ['2o', 'Qe', '7c', '3p', 'Kc', '6o']), []);

  for (const seat of [1, 3, null]) {
    const v = E.getView(m, seat);
    assert.equal(v.hand.vision, null, `assento ${seat} não vê`);
    assert.equal(v.hand.visions, null);
  }
  // o adversário que não foi alvo não vê as cartas do parceiro dele; quem assiste não vê nenhuma
  assert.deepEqual(leaks(E.getView(m, 1), ['Ap', 'Jo', 'Ko']), []);
  assert.deepEqual(leaks(E.getView(m, null), ['Ap', 'Jo', 'Ko', '2o', 'Qe', '7c', '3p', 'Kc', '6o', '4e', '5e', '6e']), []);
  // todos sabem quem está vendo quem (olho verde no alvo), inclusive que o parceiro também vê
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 3, kind: 'clarividencia', ally: 2 }]);
});

test('dupla: a visão do parceiro acompanha as jogadas do alvo e acaba no fim da mão', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng).ok);
  play(m, 0, '6o'); play(m, 1, '7c'); play(m, 2, '4e'); play(m, 3, 'Jo');
  assert.deepEqual(E.getView(m, 2).hand.vision.cards, ['Ap', 'Ko']);
  assert.deepEqual(E.getView(m, 0).hand.vision.cards, ['Ap', 'Ko']);
  // termina a mão jogando tudo; na mão seguinte ninguém mais vê
  const no = m.hand.no;
  for (let guard = 0; guard < 12 && m.hand.no === no && m.phase === 'playing'; guard++) {
    const seat = m.hand.turn;
    play(m, seat, m.hand.cards[seat][0]);
  }
  if (m.phase !== 'matchOver' && m.hand.no === no) E.startHand(m, C.seededRng(3));
  assert.notEqual(m.hand.no, no, 'começou outra mão');
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
});

test('no 1 contra 1 nada muda: só quem usou vê, e o evento não cita parceiro', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'clarividencia', {}, rng);
  assert.ok(r.ok, r.error);
  assert.equal(r.events.find((e) => e.type === 'ability').ally, undefined);
  assert.deepEqual(E.getView(m, 0).hand.vision, { seat: 1, cards: ['2o', 'Qe', '7c'], origins: [1, 1, 1], kind: 'clarividencia' });
  assert.equal(E.getView(m, 1).hand.vision, null);
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 1, kind: 'clarividencia' }]);
});

test('a Telepatia da Dália continua só dela: o parceiro não vê', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'telepatia', { target: 3 }, rng).ok);
  assert.equal(E.getView(m, 0).hand.vision.kind, 'telepatia');
  assert.equal(E.getView(m, 2).hand.vision, null);
  assert.deepEqual(leaks(E.getView(m, 2), ['Ap', 'Jo', 'Ko']), []);
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 3, kind: 'telepatia' }]);
});

test('parceiro ofuscado não enxerga as cartas enquanto durar o clarão; na Mão de Ferro ninguém vê', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng).ok);
  m.blind[2] = true;
  assert.equal(E.getView(m, 2).hand.vision, null);
  assert.notEqual(E.getView(m, 0).hand.vision, null, 'quem usou continua vendo');
  delete m.blind[2];
  assert.equal(E.getView(m, 2).hand.vision.seat, 3);
  // quem usou ofuscado: ele deixa de ver, o parceiro (que enxerga) continua
  m.blind[0] = true;
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision.seat, 3);
  delete m.blind[0];
  m.hand.special = 'iron';
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
});

test('os dois da dupla com visão: cada um vê as duas mãos adversárias, sem repetir', () => {
  const m = four();
  // o assento 0 vê o 3 pela Clarividência; o parceiro (2) lê a mente do 1 pela Telepatia
  assert.ok(AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng).ok);
  m.hand.vision[2] = 1; m.hand.visionKind[2] = 'telepatia';
  const v2 = E.getView(m, 2).hand;
  assert.deepEqual(v2.visions.map((x) => [x.seat, x.kind, !!x.shared]), [[1, 'telepatia', false], [3, 'clarividencia', true]]);
  assert.equal(v2.vision.seat, 1, 'a visão principal é a própria');
  // quem usou a Clarividência não ganha a Telepatia do parceiro
  const v0 = E.getView(m, 0).hand;
  assert.deepEqual(v0.visions.map((x) => x.seat), [3]);
  // os dois olhando o mesmo alvo: aparece uma vez só, como visão própria
  m.hand.vision[2] = 3; m.hand.visionKind[2] = 'clarividencia';
  assert.deepEqual(E.getView(m, 2).hand.visions.map((x) => [x.seat, !!x.shared]), [[3, false]]);
});

test('IA: o bot parceiro usa as cartas que a Clarividência mostrou, e só essas', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng).ok);
  const ctx = AI.buildContext(E.getView(m, 2));
  assert.deepEqual(ctx.hands[3], ['Ap', 'Jo', 'Ko']);
  assert.equal(ctx.hands[1], null, 'a mão do outro adversário continua desconhecida');
  assert.equal(ctx.hands[0], null, 'a mão do parceiro também');
  // o adversário que é parceiro do alvo não ganha nada
  const ctx1 = AI.buildContext(E.getView(m, 1));
  assert.equal(ctx1.hands[3], null);
  assert.equal(ctx1.hands[0], null);
  // e o bot parceiro, na vez dele, decide normalmente em todas as dificuldades
  play(m, 0, '6o'); play(m, 1, '7c');
  const view = E.getView(m, 2);
  assert.equal(m.hand.turn, 2);
  for (const diff of ['easy', 'normal', 'hard', 'pro']) {
    const d = AI.decide(view, { difficulty: diff });
    assert.ok(d && typeof d === 'object', diff);
  }
});

test('Honestidade: com a Leni na mesa a visão compartilhada também some', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'clarividencia', { target: 3 }, rng).ok);
  AB.applyImmunity(m, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 2).hand.vision, null);
});
