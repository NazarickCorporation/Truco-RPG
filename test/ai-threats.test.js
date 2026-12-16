'use strict';
// IA: habilidades que os adversários ainda podem usar (o caso do Makoto), usos
// limitados e a dificuldade Profissional.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { DIFFICULTIES } = require('../server/ai/personalities');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(77);
const MOLDAR = [{ seat: 1, ability: 'moldar' }];

// Dália (0) leu a mente do Makoto (1). Manilha: Q (vira 7). Sem o Moldar ela ganha;
// com o Moldar ele transforma o 5 num Zap e vira o jogo.
function makotoHand() {
  const m = forcedHand({ cards: [['3c', 'Ko', 'Ao'], ['2c', '5e', '6o']], vira: '7o', mao: 0 });
  m.hand.vision = { 0: 1 };
  m.hand.visionKind = { 0: 'telepatia' };
  return m;
}

test('vendo as cartas do Makoto, a Dália desconfia do Moldar Sombras pronto', () => {
  const view = E.getView(makotoHand(), 0);
  assert.deepEqual(view.hand.vision.cards, ['2c', '5e', '6o']);
  const est = (threats, aware) => {
    const ctx = AI.buildContext(view, threats);
    ctx.aware = aware;
    return AI.winProbability(ctx, 600, {});
  };
  assert.ok(est([], 1) > 0.97, 'sem ameaça, a vitória é certa');
  assert.ok(est(MOLDAR, 1) < 0.1, 'com o Moldar pronto, não é');
  assert.ok(est(MOLDAR, 0) > 0.97, 'quem ignora a ameaça (o comportamento antigo) continua confiante');
});

test('Makoto pede truco: sem o Moldar a Dália aumenta; com o Moldar pronto ela nunca aumenta', () => {
  const m = makotoHand();
  play(m, 0, '3c');
  assert.ok(E.askBet(m, 1).ok);
  const view = E.getView(m, 0);
  assert.ok(view.legal.respond && view.legal.respond.raiseTo, 'pode aumentar');
  for (const difficulty of ['hard', 'pro']) {
    const count = (threats) => {
      const c = {};
      for (let i = 0; i < 12; i++) {
        const d = AI.decide(view, { botId: 'dalia', difficulty, memory: { opp: {} }, threats });
        c[d.answer] = (c[d.answer] || 0) + 1;
      }
      return c;
    };
    const naive = count([]);
    assert.ok((naive.raise || 0) >= 10, `${difficulty} sem ameaça aumenta: ${JSON.stringify(naive)}`);
    const wary = count(MOLDAR);
    assert.equal(wary.raise || 0, 0, `${difficulty} com o Moldar pronto não aumenta: ${JSON.stringify(wary)}`);
  }
});

test('a mesa só aponta ameaças que o adversário ainda pode usar nesta mão', () => {
  const m = forcedHand({ cards: [['3c', 'Ko', 'Ao'], ['2c', '5e', '6o']], vira: '7o', mao: 0 });
  assert.equal(AB.couldUseThisHand(m, 1, 'moldar'), true);
  // em recarga
  m.abilityReadyAt = { 1: { moldar: m.handNo + 2 } };
  assert.equal(AB.couldUseThisHand(m, 1, 'moldar'), false);
  // usos esgotados
  m.abilityUses = { 1: { pancada: 10 } };
  assert.equal(AB.couldUseThisHand(m, 1, 'pancada'), false);
  assert.equal(AB.couldUseThisHand(m, 1, 'manga'), true);
  // já usou nesta vaza e só tem a carta desta vaza
  const m2 = forcedHand({ cards: [['3c'], ['2c']], vira: '7o', mao: 0 });
  m2.hand.abilityTrick = { 1: { moldar: m2.hand.tricks.length - 1 } };
  assert.equal(AB.couldUseThisHand(m2, 1, 'moldar'), false);
  // Mão de Ferro e Leni na mesa
  const m3 = forcedHand({ cards: [['3c', 'Ko'], ['2c', '5e']], vira: '7o', mao: 0 });
  m3.hand.special = 'iron';
  assert.equal(AB.couldUseThisHand(m3, 1, 'moldar'), false);
  const m4 = forcedHand({ cards: [['3c', 'Ko'], ['2c', '5e']], vira: '7o', mao: 0 });
  AB.applyImmunity(m4, { 0: { passive: 'honestidade', name: 'Leni' } });
  assert.equal(AB.couldUseThisHand(m4, 1, 'moldar'), false);
});

test('outras ameaças também baixam a confiança: Cerveja, Persuasão, Falsificação e Substituição', () => {
  // o bot (0) tem Zap e 3; o adversário (1), cartas médias
  const m = forcedHand({ cards: [['4p', '3c', '6o'], ['Ke', 'Jc', 'Ao']], vira: '3o', mao: 0 });
  const view = E.getView(m, 0);
  const base = (() => { const c = AI.buildContext(view, []); c.aware = 1; return AI.winProbability(c, 800, {}); })();
  for (const ability of ['cerveja', 'persuasao', 'falsificacao', 'substituicao']) {
    const ctx = AI.buildContext(view, [{ seat: 1, ability }]);
    ctx.aware = 1;
    const p = AI.winProbability(ctx, 800, {});
    assert.ok(p < base - 0.05, `${ability}: ${p.toFixed(2)} deveria ser menor que ${base.toFixed(2)}`);
  }
  // ameaças do próprio time não contam
  const own = AI.buildContext(view, [{ seat: 0, ability: 'cerveja' }]);
  assert.deepEqual(own.threats, []);
});

test('usos limitados: o bot esperto guarda a Carta na Manga no começo e usa quando a mão vale mais', () => {
  const m = forcedHand({ cards: [['4c', '6e', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const st = () => AB.status(m, 0, 'manga');
  const tries = (diff) => { let n = 0; for (let i = 0; i < 20; i++) if (AI.decideAbility(E.getView(m, 0), { difficulty: diff }, [st()])) n++; return n; };
  assert.equal(st().usesLeft, 6);
  m.abilityUses = { 0: { manga: 5 } }; // resta 1 uso
  assert.equal(st().usesLeft, 1);
  assert.equal(tries('pro'), 0, '0 a 0, mão valendo 1: guarda');
  assert.equal(tries('hard'), 0);
  m.hand.value = 3;
  assert.equal(tries('pro'), 20, 'mão valendo 3: usa');
  m.hand.value = 1;
  m.score = [9, 7];
  assert.equal(tries('pro'), 20, 'fim de partida: usa');
  // já usou nesta vaza: repetir só se a mão vale mais ou a partida aperta
  m.score = [0, 0];
  m.abilityUses = { 0: { manga: 1 } };
  m.hand.abilityTrick = { 0: { manga: m.hand.tricks.length - 1 } };
  assert.equal(st().usedNow, true);
  assert.equal(tries('pro'), 0, 'acabou de usar, mão valendo 1: não repete');
  m.hand.value = 3;
  assert.equal(tries('pro'), 20, 'mão valendo 3: repete');
});

test('dificuldade Profissional: existe, joga partidas inteiras e decide jogadas válidas', () => {
  assert.equal(DIFFICULTIES.pro.label, 'Profissional');
  assert.equal(DIFFICULTIES.pro.threatAware, 1);
  assert.ok(DIFFICULTIES.pro.samples > DIFFICULTIES.hard.samples);
  for (const mode of ['1v1', '2v2']) {
    const r = C.seededRng(31);
    const m = E.createMatch({ mode });
    const mem = { opp: {} };
    E.startHand(m, r);
    let steps = 0;
    while (m.phase !== 'matchOver' && steps++ < 4000) {
      if (m.phase === 'handOver') { E.startHand(m, r); continue; }
      const seat = E.pendingActors(m).seats[0];
      const d = AI.decide(E.getView(m, seat), { botId: 'oren', difficulty: seat % 2 ? 'pro' : 'hard', memory: mem, threats: [] });
      let res;
      if (d.type === 'play') res = E.playCard(m, seat, d);
      else if (d.type === 'bet') res = E.askBet(m, seat);
      else if (d.type === 'respond') { res = E.respondBet(m, seat, d.answer); AI.observeResponse(mem, seat, d.answer); }
      else if (d.type === 'eleven') res = E.decideEleven(m, seat, d.choice);
      assert.ok(res && res.ok, `${d.type}: ${res && res.error}`);
    }
    assert.equal(m.phase, 'matchOver');
  }
  const mem = AI.observeResponse({ opp: {} }, 1, 'run');
  AI.observeResponse(mem, 1, 'accept');
  assert.deepEqual(mem.opp[1], { asks: 0, bluffs: 0, faced: 2, runs: 1 });
});
