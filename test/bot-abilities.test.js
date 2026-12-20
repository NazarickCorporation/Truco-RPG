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
  assert.deepEqual(ids('dara'), ['martelada']);
  assert.deepEqual(ids('tovin'), ['manga']);
  assert.deepEqual(ids('brena'), ['cerveja', 'molhar_vira']);
  assert.deepEqual(ids('oren'), ['persuasao', 'falsificacao']);
  assert.deepEqual(ids('dalia'), ['substituicao', 'telepatia', 'substituicao_total']);
  assert.deepEqual(ids('leni'), []);
  // a Luci e o Kennay ganharam uma segunda habilidade, que os bots não têm
  assert.deepEqual(AB.abilitiesForAvatar('lupina').map((a) => a.id), ['pancada', 'comer_vira']);
  assert.deepEqual(AB.abilitiesForAvatar('cartomante').map((a) => a.id), ['manga', 'maos_fantasmas']);
  // os personagens jogáveis também sentam como bots, com as habilidades deles
  for (const av of AB.AVATAR_IDS) assert.deepEqual(ids(av), AB.abilitiesForAvatar(av).map((a) => a.id), av);
});

test('recargas independentes; na mesma vez, várias habilidades diferentes; as de usos, repetidas', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  // Dália: lê a mente e, na mesma vez, faz a Substituição e a Substituição Total
  assert.ok(AB.useAbility(m, 0, 'telepatia', {}, rng).ok);
  const r = AB.useAbility(m, 0, 'substituicao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.ok(AB.useAbility(m, 0, 'substituicao_total', {}, rng).ok);
  assert.equal(AB.readyIn(m, 0, 'telepatia'), 3);
  assert.equal(AB.readyIn(m, 0, 'substituicao'), 4);
  assert.equal(AB.readyIn(m, 0, 'substituicao_total'), 6);
  assert.equal(m.hand.turn, 0, 'usar habilidades não gasta a vez');
  // a mesma habilidade de recarga não se repete na vaza
  const again0 = AB.useAbility(m, 0, 'telepatia', {}, rng);
  assert.equal(again0.ok, false);
  // as de usos por partida: quantas vezes quiser, na mesma vaza, até acabarem
  const m2 = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  for (let k = 0; k < 15; k++) {
    const st = AB.status(m2, 0, 'martelada');
    assert.equal(st.usesLeft, 15 - k);
    assert.equal(st.usable, true, `Martelada ${k + 1}: ${st.reason}`);
    assert.equal(st.usedNow, k > 0);
    const r2 = AB.useAbility(m2, 0, 'martelada', {}, rng);
    assert.ok(r2.ok);
    assert.equal(r2.events[0].damage, k + 1, 'cada Martelada racha a mesa mais um pouco');
    assert.equal(E.getView(m2, 1).hand.tableDamage, k + 1);
  }
  const over = AB.useAbility(m2, 0, 'martelada', {}, rng);
  assert.equal(over.ok, false);
  assert.match(over.error, /os 15 usos desta partida já foram gastos/);
  // Carta na Manga várias vezes seguidas na mesma vaza (até 6; a mão pode ficar tão boa
  // que não sobra carta mais forte no monte, e aí o uso não é gasto)
  const m3 = forcedHand({ cards: [['4c', '5e', '6o'], ['3p', 'Qe', '7c']], vira: 'Ko', mao: 0 });
  let done = 0;
  for (let k = 0; k < 6; k++) {
    const pw = (c) => C.cardPower(c, m3.hand.manilhaRank);
    const weakest = m3.hand.cards[0].slice().sort((a, b) => pw(a) - pw(b))[0];
    const g = AB.useAbility(m3, 0, 'manga', { cardId: weakest }, rng);
    if (!g.ok) { assert.match(g.error, /mais forte/); break; }
    assert.ok(pw(g.data.newCard) > pw(weakest));
    done++;
  }
  assert.ok(done >= 3, `usou ${done} vezes seguidas`);
  assert.equal(AB.usesLeft(m3, 0, 'manga'), 6 - done);
  assert.equal(m3.hand.turn, 0, 'continua sendo a vez dele');
  // esgotados os 6 usos, acabou até a próxima partida
  const m4 = forcedHand({ cards: [['4c', '5e', '6o'], ['3p', 'Qe', '7c']], vira: 'Ko', mao: 0 });
  m4.abilityUses = { 0: { manga: 6 } };
  const end = AB.useAbility(m4, 0, 'manga', { cardId: '4c' }, rng);
  assert.equal(end.ok, false);
  assert.match(end.error, /os 6 usos desta partida já foram gastos/);
});

test('IA da Dália encadeia: Telepatia e, sabendo as cartas, Substituição só se compensar', () => {
  // ela: 4, 6, 6 (fracas); ele: 3 de espadas e cartas médias → a troca compensa
  const m = forcedHand({ cards: [['4c', '6e', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const sts = () => ['telepatia', 'substituicao'].map((id) => AB.status(m, 0, id)).filter((s) => s.usable);
  const first = AI.decideAbility(E.getView(m, 0), { difficulty: 'hard' }, sts());
  assert.equal(first.ability, 'telepatia');
  assert.ok(AB.useAbility(m, 0, first.ability, first, rng).ok);
  const second = AI.decideAbility(E.getView(m, 0), { difficulty: 'hard' }, sts());
  assert.deepEqual(second, { ability: 'substituicao', target: 1 });
  const r = AB.useAbility(m, 0, 'substituicao', second, rng);
  assert.ok(r.ok && r.data.swapped);
  assert.ok(m.hand.cards[0].includes('3p'), 'ficou com o 3 de espadas');
  // quando a mente lida mostra que não há nada melhor, ela não desperdiça a Substituição
  const m3 = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4c', '6e', '5o']], vira: '7o', mao: 0 });
  m3.hand.vision = { 0: 1 }; m3.hand.visionKind = { 0: 'telepatia' };
  const st = AB.status(m3, 0, 'substituicao');
  for (let k = 0; k < 20; k++) assert.equal(AI.decideAbility(E.getView(m3, 0), { difficulty: 'hard' }, [st]), null);
});

test('Persuasão: a carta mais forte do alvo sai virada, mesmo que ele escolha outra', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'persuasao', {}, rng);
  assert.ok(r.ok, r.error);
  // sem escolher a opção, a de sempre (a carta forte virada); o evento diz qual foi
  assert.deepEqual(r.events[0], { type: 'ability', ability: 'persuasao', seat: 0, handNo: m.handNo, target: 1, order: 'virar' });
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
  assert.deepEqual(v.hand.vision, { seat: 1, cards: ['3p', 'Qe', '7c'], origins: [1, 1, 1], kind: 'telepatia' });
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
  assert.deepEqual(r.events[0], { type: 'ability', ability: 'substituicao_total', seat: 0, handNo: m.handNo, target: 1, count: 3, skins: { gave: [0, 0, 0], got: [1, 1, 1] } });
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
  m.hand.value = 3; // mão valendo mais: hora de gastar até as habilidades de uso limitado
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
        // Mãos Fantasmas e Extração Sombria dão cartas extras (até 7 e 9 cartas na mão)
        const counts = m.hand ? m.hand.cards.map((c) => c.length) : [];
        for (const n of counts) assert.ok(n >= 0 && n <= 9);
      }
      assert.equal(m.phase, 'matchOver', `${mode} partida ${g} terminou`);
    }
  }
});
