'use strict';
// Habilidades dos bots: Persuasão, Falsificação, Jogar Cerveja, Telepatia,
// Substituição Total, várias habilidades por personagem e um teste de estresse.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(21);

test('quem tem o quê: bots com uma, duas ou três habilidades', () => {
  const ids = (b) => AB.abilitiesForBot(b).map((a) => a.id);
  assert.deepEqual(ids('dara'), ['pancada']);
  assert.deepEqual(ids('tovin'), ['manga']);
  assert.deepEqual(ids('brena'), ['cerveja']);
  assert.deepEqual(ids('oren'), ['persuasao', 'falsificacao']);
  assert.deepEqual(ids('dalia'), ['substituicao', 'telepatia', 'substituicao_total']);
  assert.deepEqual(ids('leni'), []);
  // os aventureiros continuam com uma cada
  assert.deepEqual(AB.abilitiesForAvatar('lupina').map((a) => a.id), ['pancada']);
  assert.deepEqual(AB.abilitiesForAvatar('cartomante').map((a) => a.id), ['manga']);
});

test('recargas independentes e no máximo uma habilidade por vaza', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'telepatia', {}, rng).ok);
  const r = AB.useAbility(m, 0, 'substituicao', {}, rng);
  assert.equal(r.ok, false);
  assert.match(r.error, /uma habilidade por vaza/);
  assert.equal(AB.readyIn(m, 0, 'telepatia'), 3);
  assert.equal(AB.readyIn(m, 0, 'substituicao'), 0, 'a outra continua pronta');
  // na vaza seguinte, a outra pode ser usada
  play(m, 0, '6o'); play(m, 1, '7c');
  m.hand.turn = 0;
  assert.ok(AB.useAbility(m, 0, 'substituicao', {}, rng).ok);
});

test('Persuasão: a carta mais forte do alvo sai virada, mesmo que ele escolha outra', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'persuasao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.events[0], { type: 'ability', ability: 'persuasao', seat: 0, handNo: m.handNo, target: 1 });
  const v1 = E.getView(m, 1);
  assert.deepEqual(v1.hand.persuaded, [1]);
  assert.equal(v1.hand.forcedCard, '3p', 'o alvo sabe qual carta vai sair');
  assert.equal(E.getView(m, 0).hand.forcedCard, null, 'quem persuadiu não sabe qual é');
  play(m, 0, '4c');
  assert.equal(E.legalActions(m, 1).cover, false);
  const p = E.playCard(m, 1, { cardId: '7c' });
  assert.ok(p.ok, p.error);
  assert.equal(p.events[0].covered, true);
  assert.equal(p.events[0].card, null, 'a carta virada não é revelada');
  assert.equal(p.events[0].persuaded, true);
  assert.deepEqual(m.hand.cards[1].sort(), ['7c', 'Qe'], 'o 3 de espadas foi gasto virado');
  assert.equal(m.hand.tricks[0].winnerTeam, 0, 'o 4 de paus vence a carta virada');
  assert.deepEqual(E.getView(m, 1).hand.persuaded, [], 'o efeito acaba depois da jogada');
});

test('Persuasão que sobra vale na mão seguinte', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'persuasao', {}, rng).ok);
  E.askBet(m, 0); E.respondBet(m, 1, 'run');
  E.startHand(m, rng);
  assert.deepEqual(E.getView(m, null).hand.persuaded, [1]);
});

test('Jogar Cerveja: a melhor carta do alvo some, sem ser revelada a ninguém', () => {
  const m = forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c'], ['5e', '6c', '7o'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  assert.equal(AB.useAbility(m, 0, 'cerveja', {}, rng).ok, false, 'em dupla precisa escolher o alvo');
  const r = AB.useAbility(m, 0, 'cerveja', { target: 1 }, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(m.hand.cards[1], ['Qe', '7c']);
  assert.ok(!JSON.stringify(r).includes('"3p"'), 'nem o evento nem os dados citam a carta');
  for (const s of [0, 2, 3, null]) assert.ok(!JSON.stringify(E.getView(m, s)).includes('"3p"'));
  assert.deepEqual(E.getView(m, null).hand.counts, [3, 2, 3, 3]);
  // a carta estragada não volta pela Carta na Manga
  assert.ok(!AB.remainingDeck(m).includes('3p'));
});

test('sem cartas numa vaza, o jogador passa sem valer nada', () => {
  const m = forcedHand({ cards: [['4c', 'Kc'], ['3p']], vira: '4o', mao: 0 });
  // segunda vaza simulada: cada um já jogou uma carta
  m.hand.tricks = [{ leader: 0, plays: [{ seat: 0, card: '6o', covered: false }, { seat: 1, card: '7c', covered: false }], winnerTeam: 1, winnerSeat: 1 },
    { leader: 0, plays: [], winnerTeam: null, winnerSeat: null }];
  m.hand.results = [1];
  m.hand.turn = 0;
  assert.ok(AB.useAbility(m, 0, 'cerveja', {}, rng).ok);
  assert.deepEqual(m.hand.cards[1], []);
  const r = E.playCard(m, 0, { cardId: 'Kc' });
  assert.ok(r.ok, r.error);
  const auto = r.events.find((e) => e.type === 'play' && e.seat === 1);
  assert.ok(auto && auto.empty && auto.covered, 'o assento 1 passou automaticamente');
  assert.equal(m.hand.tricks[1].winnerTeam, 0);
  assert.ok(r.events.some((e) => e.type === 'trick'));
});

test('Telepatia: visão violeta só para a Dália, e a IA usa o que leu', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'telepatia', {}, rng).ok);
  const v = E.getView(m, 0);
  assert.deepEqual(v.hand.vision, { seat: 1, cards: ['3p', 'Qe', '7c'], kind: 'telepatia' });
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 1, kind: 'telepatia' }]);
  const ctx = AI.buildContext(v);
  assert.deepEqual(ctx.hands[1], ['3p', 'Qe', '7c']);
  assert.equal(E.getView(m, 1).hand.vision, null);
});

test('Substituição Total: troca as mãos inteiras (mesmo número de cartas)', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'substituicao_total', {}, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(m.hand.cards, [['3p', 'Qe', '7c'], ['4c', 'Kc', '6o']]);
  assert.deepEqual(r.events[0], { type: 'ability', ability: 'substituicao_total', seat: 0, handNo: m.handNo, target: 1, count: 3 });
  // com quantidades diferentes não dá
  const m2 = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 1 });
  play(m2, 1, '7c');
  assert.match(AB.blockReason(m2, 0, 'substituicao_total'), /mesmo número/);
});

test('Falsificação: qualquer carta do baralho, marcada como falsa ao ser jogada', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'falsificacao', { cardId: '4c', toCard: '5p' }, rng);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.newCard, '5p');
  const p0 = E.playCard(m, 0, { cardId: '5p' });
  assert.equal(p0.events[0].forged, 'falsa');
  assert.equal(E.getView(m, 1).hand.tricks[0].plays[0].forged, 'falsa');
});

test('IA: cada habilidade dos bots gera uma escolha válida', () => {
  // mão fraca de propósito (vira 4 → manilha 5): 4, 6 e 6
  const m = forcedHand({ mode: '2v2', cards: [['4c', '6e', '6o'], ['3p', 'Qe', '7c'], ['5c', '6c', '7o'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  const view = E.getView(m, 0);
  for (const id of ['cerveja', 'persuasao', 'falsificacao', 'manga', 'pancada', 'telepatia', 'substituicao_total', 'substituicao']) {
    const st = AB.status(m, 0, id);
    assert.ok(st.usable, `${id}: ${st.reason}`);
    let d = null;
    for (let k = 0; k < 40 && !d; k++) d = AI.decideAbility(view, { difficulty: 'hard' }, [st]);
    assert.ok(d, `${id}: a IA difícil deveria usar com uma mão fraca`);
    assert.equal(d.ability, id);
    const copy = JSON.parse(JSON.stringify(m));
    const r = AB.useAbility(copy, 0, d.ability, d, rng);
    assert.ok(r.ok, `${id}: ${r.error}`);
  }
});

test('estresse: partidas inteiras com todas as habilidades, sem erros nem vazamentos', () => {
  const all = Object.keys(AB.ABILITIES);
  for (const mode of ['1v1', '2v2']) {
    for (let g = 0; g < 6; g++) {
      const r = C.seededRng(1000 + g);
      const m = E.createMatch({ mode });
      E.startHand(m, r);
      let steps = 0;
      while (m.phase !== 'matchOver' && steps++ < 4000) {
        if (m.phase === 'handOver') { E.startHand(m, r); continue; }
        const actors = E.pendingActors(m);
        assert.ok(actors, 'sempre há alguém para agir');
        const seat = actors.seats[0];
        const view = E.getView(m, seat);
        // nenhuma visão traz mão alheia, a não ser a visão da própria habilidade
        const others = m.hand.cards.map((c, i) => (i === seat || (view.hand.vision && view.hand.vision.seat === i) ? [] : c)).flat();
        const mineSet = new Set([...(view.hand.myCards || []), ...(view.hand.partnerCards || []), ...(view.hand.vision ? view.hand.vision.cards : [])]);
        for (const c of others) if (!mineSet.has(c)) assert.ok(!JSON.stringify(view.hand.myCards || []).includes(`"${c}"`));
        if (actors.kind === 'play' && Math.random() < 0.35) {
          const sts = all.map((id) => AB.status(m, seat, id)).filter((s) => s.usable);
          const d = AI.decideAbility(view, { difficulty: 'hard' }, sts);
          if (d) {
            const res = AB.useAbility(m, seat, d.ability, d, r);
            assert.ok(res.ok, `${d.ability}: ${res.error}`);
            continue;
          }
        }
        const d = AI.decide(view, { botId: 'oren', difficulty: 'easy', memory: { opp: {} } });
        let res;
        if (d.type === 'play') res = E.playCard(m, seat, d);
        else if (d.type === 'bet') res = E.askBet(m, seat);
        else if (d.type === 'respond') res = E.respondBet(m, seat, d.answer);
        else if (d.type === 'eleven') res = E.decideEleven(m, seat, d.choice);
        assert.ok(res && res.ok, `${d.type}: ${res && res.error}`);
        const counts = m.hand ? m.hand.cards.map((c) => c.length) : [];
        for (const n of counts) assert.ok(n >= 0 && n <= 3);
      }
      assert.equal(m.phase, 'matchOver', `${mode} partida ${g} terminou`);
    }
  }
});
