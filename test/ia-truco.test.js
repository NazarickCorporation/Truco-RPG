'use strict';
// IA difícil/profissional contra um "pedidor compulsivo" (pede truco em toda mão).
// Antes os bots corriam de quase todo pedido quando o adversário tinha habilidades de ataque,
// e perdiam de 12 a 0 só correndo. Agora contam com quantas vezes o adversário de fato usa
// as habilidades e com o quanto ele pede (quem pede sempre está blefando muitas vezes).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AI = require('../server/ai/bot');

const THREATS = {
  none: [],
  elsa: [{ seat: 0, ability: 'gota_fogo', uses: 2 }, { seat: 0, ability: 'relampago', uses: 2 }, { seat: 0, ability: 'fluxo_gelo', uses: 2 }],
  kennay: [{ seat: 0, ability: 'manga', uses: 4 }, { seat: 0, ability: 'maos_fantasmas', uses: 4 }],
  makoto: [{ seat: 0, ability: 'moldar', uses: 1 }, { seat: 0, ability: 'extracao', uses: 6 }],
};

function against(difficulty, threatKind, games) {
  let spamWins = 0; let runs = 0; let faced = 0;
  for (let g = 0; g < games; g++) {
    const m = E.createMatch({ mode: '1v1' });
    const rng = C.seededRng(900 + g);
    const memory = {};
    let askers = [];
    for (let guard = 0; m.phase !== 'matchOver' && guard < 3000; guard++) {
      if (m.phase === 'idle' || m.phase === 'handOver') { E.startHand(m, rng); askers = []; continue; }
      const h = m.hand;
      const seat = m.phase === 'eleven' ? [0, 1].find((s) => E.teamOf(s) === h.elevenTeam)
        : h.pending ? [0, 1].find((s) => E.teamOf(s) === h.pending.toTeam) : h.turn;
      const view = E.getView(m, seat);
      let d;
      if (seat === 0) {
        d = view.legal.bet && !h.pending ? { type: 'bet' } : AI.decide(view, { botId: 'oren', difficulty: 'normal', memory: {}, noBet: true });
      } else {
        const rate = 1.4 / (Math.max(0, m.handNo - 1) + 2); // o pedidor nunca gasta as habilidades
        d = AI.decide(view, { botId: 'oren', difficulty, memory, threats: THREATS[threatKind].map((t) => ({ ...t, rate })) });
      }
      let r;
      if (d.type === 'bet') { r = E.askBet(m, seat); if (r.ok) askers.push(seat); }
      else if (d.type === 'respond') {
        r = E.respondBet(m, seat, d.answer);
        if (r.ok) { AI.observeResponse(memory, seat, d.answer); if (seat === 1) { faced += 1; if (d.answer === 'run') runs += 1; } }
      } else if (d.type === 'eleven') r = E.decideEleven(m, seat, d.choice);
      else r = E.playCard(m, seat, d.cardId ? { cardId: d.cardId, covered: !!d.covered } : { index: d.index, covered: !!d.covered });
      assert.ok(r && r.ok, r && r.error);
      if (r.events.some((e) => e.type === 'handEnd')) AI.observeHand(memory, E.getView(m, null), askers);
    }
    if (m.score[0] > m.score[1]) spamWins += 1;
  }
  return { spamWins, runRate: runs / Math.max(1, faced) };
}

for (const difficulty of ['hard', 'pro']) {
  for (const threat of ['none', 'elsa', 'kennay', 'makoto']) {
    test(`${difficulty} contra pedidor compulsivo (ameaça: ${threat}): não corre de tudo e ganha a maioria`, () => {
      const { spamWins, runRate } = against(difficulty, threat, 10);
      assert.ok(runRate < 0.7, `correu de ${(runRate * 100).toFixed(0)}% dos pedidos`);
      assert.ok(spamWins <= 5, `o pedidor venceu ${spamWins}/10`);
    });
  }
}

test('leitura de blefe: quem pede em quase toda mão tem pedidos pouco confiáveis', () => {
  const view = { n: 2, seat: 1 };
  const many = { opp: { 0: { hands: 20, askedHands: 19 } } };
  const few = { opp: { 0: { hands: 20, askedHands: 5 } } };
  assert.ok(AI.impliedBluffRate(many, view, 0) > 0.5);
  assert.equal(AI.impliedBluffRate(few, view, 0), 0);
  assert.equal(AI.impliedBluffRate({ opp: { 0: { hands: 2, askedHands: 2 } } }, view, 0), 0, 'pouca amostra: não conclui nada');
});
