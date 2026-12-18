'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(11);

test('catálogo: habilidades de cada personagem, com recarga ou com usos por partida', () => {
  // a Clarividência saiu: a Sentinela Espectral passou a mostrar as cartas dos adversários
  assert.equal(AB.ABILITIES.clarividencia, undefined);
  assert.deepEqual(AB.abilitiesForAvatar('elfo').map((a) => a.id), ['sentinela', 'marca', 'espelho']);
  assert.equal(AB.abilityForAvatar('elfo').id, 'sentinela');
  assert.equal(AB.abilityForAvatar('guerreiro').id, 'reflexao');
  assert.equal(AB.abilityForAvatar('lupina').id, 'pancada');
  assert.equal(AB.abilityForAvatar('cartomante').id, 'manga');
  assert.equal(AB.abilityForAvatar('brena'), null);
  for (const a of AB.list()) {
    if (a.uses) assert.ok(a.cooldown === null && a.uses >= 2 && a.uses <= 15, a.id);
    else assert.ok(a.cooldown >= 1 && a.cooldown <= 6, a.id);
  }
  // as que dependem de sorte trocaram a recarga por usos (o Kennay tem um número próprio na Manga)
  assert.equal(AB.ABILITIES.pancada.uses, 6);
  assert.deepEqual(AB.ABILITIES.pancada.bots, [], 'a Dara agora tem a Martelada');
  assert.equal(AB.ABILITIES.martelada.uses, 15);
  assert.deepEqual(AB.ABILITIES.martelada.bots, ['dara']);
  assert.equal(AB.ABILITIES.manga.uses, 6);
  assert.deepEqual(AB.ABILITIES.manga.usesFor, { cartomante: 4 });
  assert.equal(AB.ABILITIES.reflexao.cooldown, 1);
  assert.equal(AB.ABILITIES.comer_vira.cooldown, 3);
  assert.equal(AB.ABILITIES.molhar_vira.cooldown, 3);
  assert.deepEqual(AB.ABILITIES.molhar_vira.bots, ['brena']);
});

test('Telepatia: só quem usou vê as cartas do alvo, que seguem atualizadas', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'telepatia', {}, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.events, [{ type: 'ability', ability: 'telepatia', seat: 0, target: 1, handNo: m.handNo }]);
  let v0 = E.getView(m, 0);
  assert.deepEqual(v0.hand.vision, { seat: 1, cards: ['2o', 'Qe', '7c'], origins: [1, 1, 1], kind: 'telepatia' });
  // o alvo e os espectadores não recebem nada além do aviso público
  assert.equal(E.getView(m, 1).hand.vision, null);
  assert.equal(E.getView(m, null).hand.vision, null);
  assert.deepEqual(E.getView(m, null).hand.watching, [{ by: 0, target: 1, kind: 'telepatia' }]);
  play(m, 0, '6o');
  play(m, 1, 'Qe');
  v0 = E.getView(m, 0);
  assert.deepEqual(v0.hand.vision.cards, ['2o', '7c']);
  // recarga: 3 mãos
  assert.equal(AB.readyIn(m, 0, 'telepatia'), 3);
  assert.match(AB.useAbility(m, 0, 'telepatia', {}, rng).error || '', /recarrega|vez|vendo/);
});

test('Telepatia em dupla exige escolher UM adversário e não é dividida com o parceiro', () => {
  const m = forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  let r = AB.useAbility(m, 0, 'telepatia', {}, rng);
  assert.equal(r.ok, false);
  r = AB.useAbility(m, 0, 'telepatia', { target: 2 }, rng);
  assert.equal(r.ok, false, 'parceiro não é alvo');
  r = AB.useAbility(m, 0, 'telepatia', { target: 3 }, rng);
  assert.ok(r.ok, r.error);
  const v = E.getView(m, 0);
  assert.deepEqual(v.hand.vision, { seat: 3, cards: ['Ap', 'Jo', 'Ko'], origins: [3, 3, 3], kind: 'telepatia' });
  assert.equal(E.getView(m, 2).hand.vision, null, 'a Telepatia é só de quem leu a mente');
  // os adversários não veem nada
  assert.equal(E.getView(m, 1).hand.vision, null);
  assert.equal(E.getView(m, 3).hand.vision, null);
  const json = JSON.stringify(v);
  for (const c of ['2o', 'Qe', '7c']) assert.ok(!json.includes(`"${c}"`), `vazou carta do outro adversário: ${c}`);
});

test('habilidade só na própria vez, sem pedido pendente e fora da Mão de Ferro', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.match(AB.useAbility(m, 1, 'reflexao', {}, rng).error, /sua vez/);
  E.askBet(m, 0);
  assert.match(AB.useAbility(m, 0, 'reflexao', {}, rng).error, /Responda/);
  const iron = forcedHand({ score: [11, 11], cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(iron.hand.special, 'iron');
  assert.match(AB.useAbility(iron, 0, 'pancada', {}, rng).error, /Ferro/);
});

test('Reflexão: alvo joga às cegas na próxima jogada e depois volta a enxergar', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = AB.useAbility(m, 0, 'reflexao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.equal(r.events[0].target, 1);
  const v1 = E.getView(m, 1);
  assert.equal(v1.hand.blind, true);
  assert.equal(v1.hand.myCards, null, 'ofuscado não vê as próprias cartas');
  assert.deepEqual(E.getView(m, 0).hand.blinded, [1]);
  play(m, 0, '6o');
  // não pode escolher pelo id nem cobrir
  assert.match(E.playCard(m, 1, { cardId: '2o' }).error, /ofuscado/);
  assert.equal(E.legalActions(m, 1).cover, false);
  const before = m.hand.cards[1].slice();
  const ev = E.playCard(m, 1, { index: 1 });
  assert.ok(ev.ok, ev.error);
  assert.equal(ev.events[0].blind, true);
  assert.equal(ev.events[0].card, before[1], 'a carta jogada é revelada normalmente');
  assert.equal(E.getView(m, 1).hand.blind, false);
  assert.equal(E.getView(m, 1).hand.myCards.length, 2);
});

test('Reflexão que sobra vale para a próxima mão', () => {
  const m = forcedHand({ cards: [['3p'], ['2o']], vira: '4o', mao: 1 });
  m.hand.tricks[0].plays = [];
  // o alvo (1) já jogou a última carta? não: aqui ele joga depois — forçamos que a mão termine antes
  play(m, 1, '2o');
  assert.ok(AB.useAbility(m, 0, 'reflexao', {}, rng).ok === false, 'alvo sem cartas não pode ser ofuscado');
  const m2 = forcedHand({ cards: [['3p', '4c'], ['2o', '5c']], vira: '4o', mao: 0 });
  m2.hand.results = [0];
  m2.hand.tricks = [{ leader: 0, plays: [{ seat: 0, card: 'Ac', covered: false }, { seat: 1, card: '5e', covered: false }], winnerTeam: 0, winnerSeat: 0 },
    { leader: 0, plays: [], winnerTeam: null, winnerSeat: null }];
  assert.ok(AB.useAbility(m2, 0, 'reflexao', {}, rng).ok);
  play(m2, 0, '3p');
  // o alvo continua ofuscado nesta vaza (ainda não jogou)
  assert.equal(E.getView(m2, 1).hand.myCards, null);
  const r = E.playCard(m2, 1, { index: 0 });
  assert.ok(r.ok);
  if (m2.phase === 'handOver') {
    // a luz já passou porque ele jogou
    E.startHand(m2, rng);
    assert.equal(E.getView(m2, 1).hand.blind, false);
  }
  // agora um caso em que a mão acaba antes da jogada do alvo
  const m3 = forcedHand({ cards: [['3p', '4c'], ['2o', '5c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m3, 0, 'reflexao', {}, rng).ok);
  E.askBet(m3, 0);
  E.respondBet(m3, 1, 'run');
  assert.equal(m3.phase, 'handOver');
  E.startHand(m3, rng);
  const v = E.getView(m3, 1);
  assert.equal(v.hand.blind, true, 'continua ofuscado na mão seguinte');
  assert.equal(v.hand.myCards, null);
});

test('Pancada: embaralha todas as mãos mantendo quantidades e o conjunto de cartas', () => {
  const cards = [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']];
  const m = forcedHand({ mode: '2v2', cards, vira: '4o', mao: 0 });
  play(m, 0, '6o');
  m.hand.turn = 1;
  const before = m.hand.cards.flat().sort();
  const r = AB.useAbility(m, 1, 'pancada', {}, C.seededRng(5));
  assert.ok(r.ok, r.error);
  assert.deepEqual(m.hand.cards.map((c) => c.length), [2, 3, 3, 3]);
  assert.deepEqual(m.hand.cards.flat().sort(), before);
  assert.notDeepEqual(m.hand.cards, [['3p', 'Kc'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']]);
  // evento público não carrega cartas
  assert.ok(!/"[2-7QJKA][oecp]"/.test(JSON.stringify(r.events)));
  assert.equal(AB.readyIn(m, 1, 'pancada'), 0, 'sem recarga');
  assert.equal(AB.usesLeft(m, 1, 'pancada'), 5, 'gastou 1 dos 6 usos');
});

test('Carta na Manga: carta nova sempre mais forte, vinda do monte', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const m = forcedHand({ cards: [['4p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
    const mr = m.hand.manilhaRank;
    const r = AB.useAbility(m, 0, 'manga', { cardId: 'Kc' }, C.seededRng(seed));
    assert.ok(r.ok, r.error);
    const { newCard, oldCard, index } = r.data;
    assert.equal(oldCard, 'Kc');
    assert.equal(m.hand.cards[0][index], newCard);
    assert.ok(C.cardPower(newCard, mr) > C.cardPower('Kc', mr), `${newCard} não é melhor que Kc`);
    assert.ok(![...m.hand.cards[1], '4o', '4p', '6o'].includes(newCard), 'carta já estava em jogo');
    assert.equal(r.events[0].newCard, undefined, 'evento público não revela a carta');
  }
  // força sorteada: aparecem tanto cartas comuns quanto manilhas
  const seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
    seen.add(C.cardPower(AB.useAbility(m, 0, 'manga', { cardId: '4c' }, C.seededRng(seed)).data.newCard, m.hand.manilhaRank));
  }
  assert.ok(seen.size >= 8, `pouca variedade de força: ${[...seen]}`);
  // o Zap não tem como melhorar
  const z = forcedHand({ cards: [['5p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.match(AB.useAbility(z, 0, 'manga', { cardId: '5p' }, rng).error, /mais forte/);
  assert.equal(AB.readyIn(z, 0, 'manga'), 0, 'falha não consome a recarga');
});

test('recarga conta em mãos e a habilidade volta a ficar pronta', () => {
  const m = E.createMatch({ mode: '1v1' });
  E.startHand(m, C.seededRng(3));
  m.hand.turn = 0;
  assert.ok(AB.useAbility(m, 0, 'telepatia', {}, rng).ok);
  for (let k = AB.ABILITIES.telepatia.cooldown; k >= 1; k--) {
    assert.equal(AB.readyIn(m, 0, 'telepatia'), k);
    assert.equal(AB.status(m, 0, 'telepatia').usable, false);
    m.phase = 'handOver';
    E.startHand(m, C.seededRng(k));
    m.hand.turn = 0;
  }
  assert.equal(AB.readyIn(m, 0, 'telepatia'), 0);
  assert.equal(AB.status(m, 0, 'telepatia').usable, true);
});

test('Pancada e Carta na Manga: sem recarga, com usos por partida', () => {
  for (const id of ['pancada', 'manga']) {
    const m = E.createMatch({ mode: '1v1' });
    E.startHand(m, C.seededRng(8));
    const total = AB.ABILITIES[id].uses;
    for (let k = 0; k < total; k++) {
      m.hand.turn = 0;
      const st = AB.status(m, 0, id);
      assert.equal(st.usable, true, `${id} uso ${k + 1}: ${st.reason}`);
      assert.equal(st.usesLeft, total - k);
      assert.equal(st.readyIn, 0);
      const mine = m.hand.cards[0];
      const pw = (c) => C.cardPower(c, m.hand.manilhaRank);
      const weakest = mine.slice().sort((a, b) => pw(a) - pw(b))[0];
      assert.ok(AB.useAbility(m, 0, id, { cardId: weakest }, rng).ok);
      // na mesma mão (outra vaza) ou na seguinte: sem esperar recarga
      m.phase = 'handOver';
      E.startHand(m, C.seededRng(20 + k));
    }
    m.hand.turn = 0;
    const st = AB.status(m, 0, id);
    assert.equal(st.usable, false);
    assert.equal(st.usesLeft, 0);
    assert.match(st.reason, new RegExp(`os ${total} usos desta partida já foram gastos`));
    // partida nova, usos novos
    const m2 = E.createMatch({ mode: '1v1' });
    E.startHand(m2, C.seededRng(9));
    assert.equal(AB.usesLeft(m2, 0, id), total);
  }
});

test('bot ofuscado joga uma carta válida sem conhecê-la', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'reflexao', {}, rng).ok);
  play(m, 0, '6o');
  m.hand.betsAllowed = false; // força a decisão de jogada
  const view = E.getView(m, 1);
  const d = AI.decide(view, { botId: 'leni', difficulty: 'hard', memory: { opp: {} } });
  assert.equal(d.type, 'play');
  assert.equal(d.cardId, undefined);
  assert.ok(E.playCard(m, 1, d).ok);
});

test('ofuscado também perde a visão das cartas alheias enquanto durar o clarão', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  assert.equal(E.getView(m, 0).hand.vision.seat, 1);
  play(m, 0, '6o');
  assert.ok(AB.useAbility(m, 1, 'reflexao', {}, rng).ok);
  assert.equal(E.getView(m, 0).hand.vision, null);
  assert.equal(E.getView(m, 0).hand.myCards, null);
  play(m, 1, 'Qe');
  // seat 0 ganhou a vaza? joga às cegas e depois volta a ver tudo
  const turn = m.hand.turn;
  if (turn === 0) {
    assert.ok(E.playCard(m, 0, { index: 0 }).ok);
    assert.notEqual(E.getView(m, 0).hand.vision, null);
  }
});

// ------------------------------------------------------------- Substituição
test('Substituição: pior carta da Dália pela melhor do adversário, sem vazar cartas', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
  // vira 4 → manilha 5; pior da Dália: 4c (0); melhor do alvo: 3p (9)
  assert.equal(AB.abilityForBot('dalia').id, 'substituicao');
  assert.equal(AB.abilityForBot('leni'), null);
  const r = AB.useAbility(m, 0, 'substituicao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(m.hand.cards[0].slice().sort(), ['3p', '6o', 'Kc']);
  assert.deepEqual(m.hand.cards[1].slice().sort(), ['4c', '7c', 'Qe']);
  assert.equal(r.data.gave, '4c');
  assert.equal(r.data.got, '3p');
  // o evento diz só os versos que mudaram de mão (públicos), nunca as cartas
  assert.deepEqual(r.events, [{ type: 'ability', ability: 'substituicao', seat: 0, target: 1, swapped: true, skins: { gave: 0, got: 1 }, handNo: m.handNo }]);
  assert.equal(AB.readyIn(m, 0, 'substituicao'), AB.ABILITIES.substituicao.cooldown);
});

test('Substituição: se o adversário não tem nada melhor, nada muda e a recarga é gasta', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ac'], ['4c', '6e', '7c']], vira: '4o', mao: 0 });
  const before = JSON.stringify(m.hand.cards);
  const r = AB.useAbility(m, 0, 'substituicao', {}, rng);
  assert.ok(r.ok);
  assert.equal(r.events[0].swapped, false);
  assert.equal(JSON.stringify(m.hand.cards), before);
  assert.ok(AB.readyIn(m, 0, 'substituicao') > 0);
});

test('Substituição em dupla: exige escolher um adversário e nunca o parceiro', () => {
  const m = forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['5e', '5c', '5o'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  assert.equal(AB.useAbility(m, 0, 'substituicao', {}, rng).ok, false);
  assert.equal(AB.useAbility(m, 0, 'substituicao', { target: 2 }, rng).ok, false);
  const r = AB.useAbility(m, 0, 'substituicao', { target: 3 }, rng);
  assert.ok(r.ok, r.error);
  assert.ok(m.hand.cards[0].includes('Ap'));
  assert.ok(m.hand.cards[3].includes('4c'));
  assert.deepEqual(m.hand.cards[2], ['5e', '5c', '5o'], 'parceiro intocado');
});

test('IA da Dália: decide só com a própria visão e escolhe um alvo válido', () => {
  const m = forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['5e', '6c', '7o'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  const view = E.getView(m, 0);
  const json = JSON.stringify(view);
  for (const c of ['2o', 'Qe', '7c', 'Ap', 'Jo', 'Ko']) assert.ok(!json.includes(`"${c}"`), 'a visão do bot não traz cartas alheias');
  const st = AB.status(m, 0, 'substituicao');
  assert.deepEqual(st.targets.sort(), [1, 3]);
  const d = AI.decideAbility(view, { botId: 'dalia', difficulty: 'hard' }, st);
  assert.ok(d && st.targets.includes(d.target), 'com um 4 na mão, a difícil usa');
  // mão forte: a difícil guarda a habilidade
  const strong = forcedHand({ cards: [['5p', '5c', '3o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(AI.decideAbility(E.getView(strong, 0), { botId: 'dalia', difficulty: 'hard' }, AB.status(strong, 0, 'substituicao')), null);
  // fora da vez ou em recarga: nunca
  assert.equal(AI.decideAbility(E.getView(m, 0), { difficulty: 'hard' }, { ...st, usable: false }), null);
});

// ------------------------------------------------------------ Moldar Sombras
test('Moldar Sombras: transforma uma carta em qualquer outra, com sigilo e recarga', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(AB.abilityForAvatar('andarilho').id, 'moldar');
  // vira 4 → manilha 5; o Zap (5p) está na mão do adversário, mas a cópia é permitida
  const r = AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: '5p' }, rng);
  assert.ok(r.ok, r.error);
  assert.deepEqual(m.hand.cards[0], ['5p', 'Kc', '6o']);
  assert.deepEqual(m.hand.cards[1], ['5p', 'Qe', '7c'], 'a mão alheia não muda');
  assert.deepEqual(r.data, { ability: 'moldar', index: 0, oldCard: '4c', newCard: '5p' });
  assert.deepEqual(r.events, [{ type: 'ability', ability: 'moldar', seat: 0, index: 0, handNo: m.handNo }]);
  assert.equal(AB.readyIn(m, 0, 'moldar'), AB.ABILITIES.moldar.cooldown);
  // o adversário não recebe a carta nova
  assert.ok(!JSON.stringify(E.getView(m, 1)).includes('"Kc"'));
  assert.deepEqual(E.getView(m, 1).hand.myCards, ['5p', 'Qe', '7c']);
});

test('Moldar Sombras: validações (carta da mão, carta existente, sem repetir a própria mão)', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(AB.useAbility(m, 0, 'moldar', { cardId: '3c', toCard: '3p' }, rng).ok, false, 'carta fora da mão');
  assert.equal(AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: 'Xx' }, rng).ok, false, 'carta inexistente');
  assert.equal(AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: 'Kc' }, rng).ok, false, 'já tem na mão');
  assert.equal(AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: '4c' }, rng).ok, false, 'mesma carta');
  assert.equal(AB.useAbility(m, 0, 'moldar', { cardId: '4c' }, rng).ok, false, 'sem destino');
  assert.equal(AB.readyIn(m, 0, 'moldar'), 0, 'falhas não gastam a recarga');
});

test('Moldar Sombras: cópia empata com a verdadeira e aparece marcada ao ser jogada', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: '5p' }, rng).ok);
  const r0 = E.playCard(m, 0, { cardId: '5p' });
  assert.equal(r0.events[0].forged, 'sombra');
  assert.equal(E.getView(m, 1).hand.tricks[0].plays[0].forged, 'sombra');
  const r1 = E.playCard(m, 1, { cardId: '5p' });
  assert.equal(r1.events[0].forged, false, 'o Zap verdadeiro não tem aura');
  assert.equal(m.hand.tricks[0].winnerTeam, 'tie', 'dois Zaps empatam');
});

test('Moldar Sombras: a carta forjada segue a Substituição e não vaza quando coberta', () => {
  const m = forcedHand({ cards: [['4c', 'Kc', '6o'], ['5e', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'moldar', { cardId: '4c', toCard: '3p' }, rng).ok);
  m.hand.turn = 1;
  // Dália (assento 1) leva a melhor carta do assento 0: o 3p forjado
  m.abilityReadyAt[1] = 0;
  const s = AB.useAbility(m, 1, 'substituicao', {}, rng);
  assert.ok(s.ok && s.data.swapped);
  assert.equal(s.data.got, '3p');
  // a marca muda de assento junto com a carta e continua registrando quem a criou
  assert.deepEqual(m.hand.forged, [{ seat: 1, card: '3p', kind: 'sombra', by: 0 }]);
  assert.equal(E.getView(m, 1).hand.myForged, null, 'quem recebeu a carta não vê a marca de sombra');
  // jogada coberta não revela que era de sombra
  m.hand.tricks[0].plays = [{ seat: 0, card: 'Kc', covered: false }];
  m.hand.cards[0] = m.hand.cards[0].filter((c) => c !== 'Kc');
  m.hand.tricks.push({ leader: 0, plays: [], winnerTeam: null, winnerSeat: null });
  m.hand.tricks[0] = { leader: 0, plays: [{ seat: 0, card: 'Kc', covered: false }, { seat: 1, card: 'Qe', covered: false }], winnerTeam: 0, winnerSeat: 0 };
  m.hand.results = [0];
  m.hand.cards[1] = m.hand.cards[1].filter((c) => c !== 'Qe');
  m.hand.turn = 1;
  const r = E.playCard(m, 1, { cardId: '3p', covered: true });
  assert.ok(r.ok, r.error);
  assert.equal(r.events[0].forged, false);
  assert.equal(E.getView(m, 0).hand.tricks[1].plays[0].forged, false);
});
