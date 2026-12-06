'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

function runMatch(mode, cfgFor, seed) {
  const m = E.createMatch({ mode });
  const rng = C.seededRng(seed);
  let steps = 0;
  while (m.phase !== 'matchOver' && steps++ < 4000) {
    if (m.phase === 'idle' || m.phase === 'handOver') { E.startHand(m, rng); continue; }
    const act = E.pendingActors(m);
    const seat = act.seats[0];
    const view = E.getView(m, seat);
    const d = AI.decide(view, cfgFor(seat));
    assert.ok(d, 'bot sem decisão');
    let r;
    if (d.type === 'play') r = E.playCard(m, seat, d);
    else if (d.type === 'bet') r = E.askBet(m, seat);
    else if (d.type === 'respond') r = E.respondBet(m, seat, d.answer);
    else if (d.type === 'eleven') r = E.decideEleven(m, seat, d.choice);
    assert.ok(r && r.ok, `ação ilegal do bot: ${JSON.stringify(d)} → ${r && r.error}`);
  }
  assert.equal(m.phase, 'matchOver');
  return m;
}

test('bots jogam partidas completas apenas com ações legais (todas as dificuldades)', () => {
  const diffs = ['easy', 'normal', 'hard'];
  const bots = ['brena', 'tovin', 'oren', 'leni', 'dalia', 'dara'];
  for (let i = 0; i < 9; i++) {
    const mode = i % 2 ? '2v2' : '1v1';
    runMatch(mode, (s) => ({ botId: bots[(s + i) % 3], difficulty: diffs[(s + i) % 3], memory: {} }), 100 + i);
  }
});

test('IA não é aleatória: vence com a menor carta suficiente e economiza quando o parceiro ganha', () => {
  // 1v1, bot é o último a jogar: adversário jogou K; bot tem 4, A, 3 → deve jogar A
  const m = forcedHand({ cards: [['Kc', '5o', '6o'], ['4p', 'Ae', '3c']], vira: 'Qo', mao: 0 });
  play(m, 0, 'Kc');
  for (const difficulty of ['normal', 'hard']) {
    const d = AI.decide(E.getView(m, 1), { botId: 'leni', difficulty, noBet: true });
    assert.equal(d.type, 'play');
    assert.equal(d.cardId, 'Ae', difficulty);
  }
  // 2v2: parceiro (assento 0) ganha com Zap; bot no assento 2 descarta a menor
  const m2 = forcedHand({ mode: '2v2', cards: [['Jp', '4c', '6o'], ['3o', '5c', '6c'], ['3p', '2e', '4e'], ['Ko', '7e', 'Ap']], vira: 'Qe', mao: 0 });
  play(m2, 0, 'Jp'); play(m2, 1, '3o');
  const d2 = AI.decide(E.getView(m2, 2), { botId: 'leni', difficulty: 'normal', noBet: true });
  assert.equal(d2.cardId, '4e');
});

test('IA responde ao TRUCO de acordo com a força da mão', () => {
  let strongAccept = 0;
  let weakRun = 0;
  const N = 30;
  for (let i = 0; i < N; i++) {
    // forte: Zap + Copas + 3
    const a = forcedHand({ cards: [['4o', '5o', '6o'], ['Jp', 'Jc', '3e']], vira: 'Qo', mao: 0 });
    E.askBet(a, 0);
    const da = AI.decide(E.getView(a, 1), { botId: 'leni', difficulty: 'hard' });
    if (da.answer !== 'run') strongAccept++;
    // fraca: 4, 5, 6 sem manilha
    const b = forcedHand({ cards: [['Jp', 'Jc', '3e'], ['4o', '5c', '6e']], vira: 'Qo', mao: 0 });
    E.askBet(b, 0);
    const db = AI.decide(E.getView(b, 1), { botId: 'leni', difficulty: 'hard' });
    if (db.answer === 'run') weakRun++;
  }
  assert.ok(strongAccept >= N * 0.95, `aceitou com mão forte ${strongAccept}/${N}`);
  assert.ok(weakRun >= N * 0.8, `correu com mão fraca ${weakRun}/${N}`);
});

test('IA nunca recebe cartas ocultas: decisão depende só da visão do assento', () => {
  const m = forcedHand({ cards: [['Kc', '5o', '6o'], ['4p', 'Ae', '3c']], vira: 'Qo', mao: 0 });
  const v = E.getView(m, 0);
  const json = JSON.stringify(v);
  for (const c of m.hand.cards[1]) assert.ok(!json.includes(`"${c}"`));
  const ctx = AI.buildContext(v);
  for (const c of m.hand.cards[1]) assert.ok(ctx.unknown.includes(c), 'cartas do adversário são desconhecidas');
});

test('Difícil vence o Fácil na maioria das partidas (sementes fixas, reprodutível)', () => {
  // Math.random com semente fixa para o teste ser determinístico
  const orig = Math.random;
  let a = 20261204;
  Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try {
    let hardWins = 0;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const hardSeat = i % 2;
      const m = runMatch('1v1', (s) => ({ botId: 'leni', difficulty: s === hardSeat ? 'hard' : 'easy', memory: {} }), 500 + i);
      if (m.winnerTeam === hardSeat) hardWins++;
    }
    if (process.env.SHOW_AI) console.log(`difícil venceu ${hardWins}/${N}`);
    assert.ok(hardWins > N / 2, `difícil venceu ${hardWins}/${N}`);
  } finally {
    Math.random = orig;
  }
});
