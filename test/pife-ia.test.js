'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../server/pife/engine');
const C = require('../server/pife/cards');
const BOT = require('../server/pife/bot');
const { PIFE_PHRASES } = require('../server/pife/phrases');
const { BOTS } = require('../server/ai/personalities');
const { seededRng } = require('../server/truco/cards');

const ids = (s) => s.split(' ');
const LEVELS = ['easy', 'normal', 'hard', 'pro'];

function apply(m, seat, d, rng) {
  const r = d.type === 'draw' ? P.draw(m, seat, d.from, rng) : d.type === 'discard' ? P.discard(m, seat, d.cardId) : P.knock(m, seat);
  assert.ok(r.ok, `${JSON.stringify(d)}: ${r.error}`);
}
/** Joga uma partida só com bots, cada um decidindo apenas com a própria visão. */
function playMatch(levels, seed, target = 1) {
  const rng = seededRng(seed);
  const m = P.createMatch({ n: levels.length, target, firstDealer: seed % levels.length });
  let steps = 0;
  while (m.phase !== 'matchOver') {
    if (m.phase !== 'playing') assert.ok(P.startHand(m, rng).ok);
    assert.ok(++steps < 6000, 'a partida não termina');
    const claimer = levels.map((_, i) => (m.hand.turn + i) % levels.length)
      .find((i) => { const d = BOT.decideClaim(P.getView(m, i), { difficulty: levels[i] }); return d && (apply(m, i, d, rng), true); });
    if (claimer !== undefined) continue;
    const s = m.hand.turn;
    apply(m, s, BOT.decide(P.getView(m, s), { difficulty: levels[s], rng }), rng);
  }
  return { winner: m.winnerTeam, steps };
}
/** Visão montada a partir de uma mão. */
function viewWith(cards, { step = 'discard', lixo = [], taken = null, others = [] } = {}) {
  const m = P.createMatch({ n: 2, firstDealer: 1 });
  P.startHand(m, seededRng(2));
  const h = m.hand;
  h.turn = 0; h.step = step; h.taken = taken; h.drawn = taken;
  h.lixo = lixo; h.lastDiscard = lixo.length ? { card: lixo.at(-1), seat: 1 } : null;
  h.cards[0] = cards;
  const used = new Set([...cards, ...lixo]);
  const rest = C.makeDeck().filter((c) => !used.has(c));
  h.cards[1] = others.length ? others : rest.splice(0, 9);
  h.monte = rest;
  h.origins = Object.fromEntries(C.makeDeck().map((c) => [c, 0]));
  return P.getView(m, 0);
}

test('bate sempre que pode, em todas as dificuldades', () => {
  const v = viewWith(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb Kpa'));
  for (const difficulty of LEVELS) assert.deepEqual(BOT.decide(v, { difficulty }), { type: 'knock' });
  const lixo = viewWith(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa'), { step: 'draw', lixo: ['Jcb'] });
  for (const difficulty of LEVELS) assert.deepEqual(BOT.decide(lixo, { difficulty }), { type: 'knock' });
});

test('pega do lixo a carta que fecha um jogo e deixa a que não serve', () => {
  const hand = ids('Aoa 2oa 5ea 5ca 9cb Tcb Kpa 7ea 3pa');
  for (const difficulty of LEVELS) {
    assert.deepEqual(BOT.decide(viewWith(hand, { step: 'draw', lixo: ['3oa'] }), { difficulty }), { type: 'draw', from: 'lixo' }, difficulty);
    assert.deepEqual(BOT.decide(viewWith(hand, { step: 'draw', lixo: ['Qob'] }), { difficulty }), { type: 'draw', from: 'monte' }, difficulty);
  }
});

test('não desmancha jogo pronto e nunca devolve a carta pega do lixo', () => {
  const hand = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa 7ea');
  for (const difficulty of ['normal', 'hard', 'pro']) {
    const d = BOT.decide(viewWith(hand), { difficulty, rng: (n) => n - 1 }); // sem a distração do Normal
    assert.ok(['Kpa', '7ea'].includes(d.cardId), `${difficulty} descartou ${d.cardId}`);
  }
  for (let i = 0; i < 40; i++) {
    const d = BOT.decide(viewWith(hand, { taken: 'Kpa' }), { difficulty: 'easy' });
    assert.notEqual(d.cardId, 'Kpa');
  }
});

test('Difícil conta as cartas que já saíram: não espera por carta morta', () => {
  // dois pares para o último jogo: 9-10 de copas (esperando 8 ou J) ou K-K (esperando K de outro naipe)
  const hand = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa Kea');
  const semCopas = viewWith(hand, { lixo: ids('8ca 8cb Jca Jcb 2pa') });
  const semReis = viewWith(hand, { lixo: ids('Koa Kob Kca Kcb 2pa') });
  for (const difficulty of ['hard', 'pro']) {
    assert.ok(['9cb', 'Tcb'].includes(BOT.decide(semCopas, { difficulty }).cardId), difficulty);
    assert.ok(['Kpa', 'Kea'].includes(BOT.decide(semReis, { difficulty }).cardId), difficulty);
  }
});

test('bater fora da vez: o Fácil só repara no lixo quando chega a vez dele', () => {
  const m = P.createMatch({ n: 3, firstDealer: 2 });
  P.startHand(m, seededRng(4));
  const h = m.hand;
  h.cards[2] = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa');
  h.lixo = ['Jcb']; h.lastDiscard = { card: 'Jcb', seat: 0 }; h.origins.Jcb = 0; h.turn = 1; h.step = 'draw';
  const v = P.getView(m, 2);
  assert.equal(BOT.decideClaim(v, { difficulty: 'easy' }), null);
  for (const difficulty of ['normal', 'hard', 'pro']) assert.deepEqual(BOT.decideClaim(v, { difficulty }), { type: 'knock' });
  assert.equal(BOT.decideClaim(P.getView(m, 1), { difficulty: 'pro' }), null);
});

test('partidas inteiras de 2 a 6 bots terminam, só com jogadas legais', () => {
  for (let n = 2; n <= 6; n++) {
    const levels = Array.from({ length: n }, (_, i) => LEVELS[(i + n) % 4]);
    playMatch(levels, 100 + n);
  }
  playMatch(['easy', 'easy'], 7);
});

test('Difícil ganha mais que Fácil', () => {
  let hard = 0;
  const N = 60;
  for (let i = 0; i < N; i++) {
    const levels = i % 2 ? ['hard', 'easy'] : ['easy', 'hard'];
    if (levels[playMatch(levels, 500 + i).winner] === 'hard') hard++;
  }
  assert.ok(hard >= N * 0.65, `Difícil venceu ${hard} de ${N}`);
});

test('todo bot tem falas de Pife, sem falar de truco', () => {
  for (const id of Object.keys(BOTS)) {
    for (const key of ['greet', 'took', 'winHand', 'winOut', 'loseHand', 'winMatch', 'loseMatch', 'idle']) {
      const lines = PIFE_PHRASES[id][key];
      assert.ok(Array.isArray(lines) && lines.length, `${id}.${key}`);
      for (const l of lines) {
        assert.ok(!/truco|manilha|vaza|\bvira\b|zap/i.test(l), `${id}.${key}: ${l}`);
        assert.ok(l.length <= 90, `${id}.${key}: fala comprida`);
      }
    }
  }
});
