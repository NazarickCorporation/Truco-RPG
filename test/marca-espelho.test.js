'use strict';
// Meia Noite: Marca da Reverberação e Espelho das Preces Negadas.
// Brena: Molhar Vira. Dara: Martelada (rachaduras). Seirios: Reflexão com recarga de 1 mão.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(91);
const duo = () => forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
const ok = (r) => { assert.ok(r.ok, r.error); return r; };
// termina a mão jogando a primeira carta de quem estiver na vez e começa a próxima
function nextHand(m) {
  const no = m.hand.no;
  for (let g = 0; g < 20 && m.phase === 'playing' && m.hand.no === no; g++) {
    if (m.hand.pending) { E.respondBet(m, [0, 1, 2, 3].find((s) => s < m.n && E.teamOf(s) === m.hand.pending.toTeam), 'accept'); continue; }
    ok(E.playCard(m, m.hand.turn, { index: 0 }));
  }
  if (m.phase !== 'matchOver') ok(E.startHand(m, C.seededRng(no + 3)));
}

// ------------------------------------------------------------------ Marca da Reverberação
test('Marca: o símbolo é público, fica no adversário entre as mãos e só sai quando reage', () => {
  const m = duo();
  const r = ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  assert.deepEqual(r.events.map((e) => [e.ability, e.seat, e.target]), [['marca', 0, 1]]);
  for (const seat of [0, 1, 2, 3, null]) assert.deepEqual(E.getView(m, seat).hand.marks, [{ target: 1, by: 0 }]);
  // não marca o mesmo adversário duas vezes
  assert.deepEqual(AB.targetsFor(m, 0, 'marca'), [3]);
  nextHand(m);
  nextHand(m);
  assert.deepEqual(m.marks, { 1: { by: 0 } }, 'a marca atravessa as mãos');
  assert.deepEqual(E.getView(m, 3).hand.marks, [{ target: 1, by: 0 }]);
  // recarga de 3 mãos
  assert.equal(AB.ABILITIES.marca.cooldown, 3);
});

test('Marca: uma por dono — marcar outro adversário apaga a anterior', () => {
  const m = duo();
  ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  for (let k = 0; k < 3; k++) nextHand(m);
  while (m.hand.turn !== 0) play(m, m.hand.turn, m.hand.cards[m.hand.turn][0]);
  assert.equal(AB.readyIn(m, 0, 'marca'), 0);
  ok(AB.useAbility(m, 0, 'marca', { target: 3 }, rng));
  assert.deepEqual(m.marks, { 3: { by: 0 } });
});

test('Marca: Mãos Fantasmas do parceiro rouba duas cartas do marcado, e a marca se apaga', () => {
  const m = duo();
  ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  play(m, 0, '6o'); play(m, 1, '7c');
  const r = ok(AB.useAbility(m, 2, 'maos_fantasmas', { target: 1 }, rng));
  assert.equal(r.events.length, 2);
  assert.equal(r.events[1].echo.by, 0);
  assert.equal(r.events[1].victim, 1);
  assert.equal(m.hand.cards[1].length, 0, 'o marcado perdeu as duas cartas que tinha');
  assert.equal(m.hand.cards[2].length, 5, 'o parceiro ganhou as duas');
  assert.equal(m.marks[1], undefined);
  // as duas cartas roubadas não vazam para os adversários
  const stolen = m.hand.cards[2].slice(3);
  assert.deepEqual(stolen.sort(), ['2o', 'Ae'].sort());
  for (const c of stolen) {
    assert.ok(!JSON.stringify(r.events).includes(`"${c}"`), `${c} no evento público`);
    for (const seat of [3, null]) assert.ok(!JSON.stringify(E.getView(m, seat)).includes(`"${c}"`), `${c} vazou para ${seat}`);
  }
  assert.deepEqual(r.data.echo.card ? [r.data.card, r.data.echo.card].sort() : null, stolen.slice().sort(), 'quem roubou sabe quais foram');
});

test('Marca: cada habilidade com alvo vale em dobro no marcado', () => {
  const cases = {
    cerveja: (m) => assert.equal(m.hand.cards[1].length, 1, 'duas cartas estragadas'),
    gota_fogo: (m) => assert.equal(m.hand.cards[1].length, 1, 'duas cartas queimadas'),
    reflexao: (m) => {
      assert.equal(m.blind[1], 2, 'ofuscado nas duas próximas jogadas');
      play(m, 0, m.hand.cards[0][0]);
      ok(E.playCard(m, 1, { index: 0 }));
      assert.ok(E.isBlind(m, 1), 'continua ofuscado depois da primeira');
    },
    persuasao: (m) => { assert.equal(m.persuaded[1], 0); assert.equal(m.persuadedLeft[1], 2); },
    telepatia: (m) => {
      const v = E.getView(m, 0).hand.visions.map((x) => x.seat).sort();
      assert.deepEqual(v, [1, 3], 'lê a mente do marcado e a do parceiro dele');
      assert.deepEqual(E.getView(m, 2).hand.visions, null);
    },
    substituicao: (m) => {
      // duas trocas: as duas piores cartas do Meia Noite pelas duas melhores do marcado
      assert.deepEqual(m.hand.cards[0].slice().sort(), ['2o', '3p', 'Ae'].sort());
      assert.deepEqual(m.hand.cards[1].slice().sort(), ['6o', 'Kc', '7c'].sort());
    },
  };
  for (const [id, check] of Object.entries(cases)) {
    const m = duo();
    ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
    const r = ok(AB.useAbility(m, 0, id, { target: 1 }, rng));
    assert.ok(r.events.some((e) => e.echo && e.echo.by === 0), `${id}: ecoou`);
    assert.equal(m.marks[1], undefined, `${id}: a marca se apagou`);
    check(m);
  }
});

test('Marca: o adversário marcado não sofre eco do golpe de quem não é da equipe de quem marcou', () => {
  const m = duo();
  ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  // o próprio marcado "ataca" o outro lado: não há eco nenhum
  play(m, 0, '6o');
  const r = ok(AB.useAbility(m, 1, 'cerveja', { target: 2 }, rng));
  assert.equal(r.events.length, 1);
  assert.deepEqual(m.marks, { 1: { by: 0 } });
});

// ------------------------------------------------------------------ Espelho das Preces Negadas
test('Espelho: quatro espelhos devolvem quatro ataques diferentes e depois somem', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = ok(AB.useAbility(m, 0, 'espelho', {}, rng));
  assert.deepEqual(r.events.map((e) => [e.ability, e.left, e.ward]), [['espelho', 4, 0]], 'sem escolha, protege ele mesmo');
  for (const seat of [0, 1, null]) assert.deepEqual(E.getView(m, seat).hand.mirrors, [{ seat: 0, left: 4, ward: 0 }]);
  assert.match(AB.blockReason(m, 0, 'espelho'), /quatro espelhos|recarrega/);
  play(m, 0, '6o');
  // 1) Telepatia devolvida: quem lê a mente é o Meia Noite
  let x = ok(AB.useAbility(m, 1, 'telepatia', { target: 0 }, rng));
  assert.deepEqual(x.events[0].reflected, { by: 0, left: 3 });
  assert.equal(x.events[0].victim, 1);
  assert.equal(E.getView(m, 0).hand.vision.seat, 1);
  assert.equal(E.getView(m, 1).hand.vision, null);
  // 2) Persuasão devolvida
  x = ok(AB.useAbility(m, 1, 'persuasao', { target: 0 }, rng));
  assert.equal(m.persuaded[1], 0);
  assert.equal(m.persuaded[0], undefined);
  // 3) Cerveja devolvida: quem joga perde a melhor carta
  x = ok(AB.useAbility(m, 1, 'cerveja', { target: 0 }, rng));
  assert.equal(m.hand.cards[1].length, 2);
  assert.equal(m.hand.cards[0].length, 2);
  // 4) Mãos Fantasmas devolvidas: o Meia Noite é quem rouba
  x = ok(AB.useAbility(m, 1, 'maos_fantasmas', { target: 0 }, rng));
  assert.deepEqual(x.events[0].reflected, { by: 0, left: 0 });
  assert.equal(x.events[0].to, 0);
  assert.equal(m.hand.cards[0].length, 3);
  assert.equal(m.hand.cards[1].length, 1);
  assert.equal(m.mirrors[0], undefined, 'os quatro espelhos se gastaram');
  assert.deepEqual(E.getView(m, 1).hand.mirrors, []);
  // 5) sem espelhos, o ataque acerta
  x = ok(AB.useAbility(m, 1, 'gota_fogo', { target: 0 }, rng));
  assert.equal(x.events[0].reflected, undefined);
  assert.equal(m.hand.cards[0].length, 2);
});

test('Espelho: fica ativo entre as mãos, protege o parceiro escolhido e invoca de novo os quatro após a recarga', () => {
  const m = duo();
  ok(AB.useAbility(m, 0, 'espelho', { ward: 2 }, rng));
  nextHand(m);
  assert.deepEqual(m.mirrors, { 0: { left: 4, ward: 2 } });
  // um adversário ataca o parceiro do Meia Noite: o espelho devolve
  while (m.hand.turn !== 1 && m.hand.turn !== 3) play(m, m.hand.turn, m.hand.cards[m.hand.turn][0]);
  const att = m.hand.turn;
  const before = m.hand.cards[att].length;
  const r = ok(AB.useAbility(m, att, 'gota_fogo', { target: 2 }, rng));
  assert.equal(r.events[0].victim, att);
  assert.equal(m.hand.cards[att].length, before - 1);
  assert.equal(m.mirrors[0].left, 3);
  assert.equal(AB.ABILITIES.espelho.cooldown, 6);
  // depois da recarga, invocar de novo repõe os quatro
  m.abilityReadyAt[0].espelho = m.hand.no;
  while (m.hand.turn !== 0 && m.phase === 'playing') play(m, m.hand.turn, m.hand.cards[m.hand.turn][0]);
  if (m.phase === 'playing' && m.hand.cards[0].length) {
    ok(AB.useAbility(m, 0, 'espelho', {}, rng));
    assert.equal(m.mirrors[0].left, 4);
  }
});

test('Espelho: Substituição Total é só negada, sem pingue-pongue entre dois espelhos', () => {
  const m = forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 1 });
  m.mirrors = { 0: { left: 4 }, 1: { left: 4 } }; // os dois lados com espelhos
  const hands = JSON.stringify(m.hand.cards);
  const r = ok(AB.useAbility(m, 1, 'substituicao_total', { target: 0 }, rng));
  assert.equal(r.events[0].negated, true);
  assert.equal(JSON.stringify(m.hand.cards), hands, 'ninguém trocou de mão');
  assert.equal(m.mirrors[0].left, 3, 'gastou um espelho do Meia Noite');
  assert.equal(m.mirrors[1].left, 4, 'o espelho do atacante não devolve de volta');
});

test('Espelho + Marca: o ataque devolvido ao atacante marcado ecoa', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  ok(AB.useAbility(m, 0, 'espelho', {}, rng));
  play(m, 0, '6o');
  const r = ok(AB.useAbility(m, 1, 'gota_fogo', { target: 0 }, rng));
  assert.equal(r.events.length, 2);
  assert.equal(r.events[1].echo.by, 0);
  assert.equal(m.hand.cards[1].length, 1, 'o atacante perdeu duas cartas');
  assert.equal(m.hand.cards[0].length, 2, 'o Meia Noite não perdeu nada');
  assert.equal(m.marks[1], undefined);
});

test('Honestidade: com a Leni na mesa, marcas e espelhos se desfazem', () => {
  const m = duo();
  ok(AB.useAbility(m, 0, 'marca', { target: 1 }, rng));
  ok(AB.useAbility(m, 0, 'espelho', {}, rng));
  AB.applyImmunity(m, { 3: { passive: 'honestidade', name: 'Leni' } });
  assert.deepEqual(m.marks, {});
  assert.deepEqual(m.mirrors, {});
  assert.deepEqual(E.getView(m, 0).hand.marks, []);
  assert.deepEqual(E.getView(m, 0).hand.mirrors, []);
});

test('IA: não lança ataque com alvo em quem está protegido por espelhos', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  ok(AB.useAbility(m, 0, 'espelho', {}, rng));
  play(m, 0, '6o');
  const view = E.getView(m, 1);
  const st = ['gota_fogo', 'relampago', 'fluxo_gelo'].map((id) => ({ id, usable: true, targets: [0], uses: 2 }));
  for (let i = 0; i < 40; i++) assert.equal(AI.decideAbility(view, { botId: 'maga', difficulty: 'hard' }, st), null);
});

// ------------------------------------------------------------------ Molhar Vira, Martelada, Reflexão
test('Molhar Vira (Brena): a vira encharcada some, a mão fica sem manilha e todos sabem como', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['5o', 'Qe', '7c']], vira: '4o', mao: 0 });
  const r = ok(AB.useAbility(m, 0, 'molhar_vira', {}, rng));
  assert.deepEqual([r.events[0].eaten, r.events[0].how, r.events[0].oldRank], ['4o', 'molhada', '5']);
  assert.equal(m.hand.manilhaRank, null);
  for (const seat of [0, 1, null]) assert.deepEqual(E.getView(m, seat).hand.eaten, { card: '4o', by: 0, how: 'molhada' });
  // sem manilha, o 5 de ouros vale só como um 5
  play(m, 0, '3p'); play(m, 1, '5o');
  assert.equal(m.hand.tricks[0].winnerSeat, 0);
  assert.match(AB.blockReason(m, 0, 'comer_vira'), /molhada/);
  assert.equal(AB.ABILITIES.molhar_vira.cooldown, 3);
  assert.equal(AB.ABILITIES.comer_vira.cooldown, 3);
});

test('Martelada (Dara): 15 usos, e cada golpe deixa a mesa mais rachada — para todos, entre as mãos', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['5o', 'Qe', '7c']], vira: '4o', mao: 0 });
  AB.applyOwners(m, { 0: 'dara' });
  assert.equal(AB.status(m, 0, 'martelada').uses, 15);
  for (let k = 1; k <= 4; k++) {
    const r = ok(AB.useAbility(m, 0, 'martelada', {}, rng));
    assert.equal(r.events[0].damage, k);
  }
  for (const seat of [0, 1, null]) assert.equal(E.getView(m, seat).hand.tableDamage, 4);
  nextHand(m);
  assert.equal(E.getView(m, null).hand.tableDamage, 4, 'as rachaduras ficam');
  m.abilityUses[0].martelada = 15;
  m.cracks = 15;
  assert.equal(E.getView(m, null).hand.tableDamage, 15);
  assert.match(AB.blockReason(m, 0, 'martelada'), /15 usos/);
});

test('Reflexão (Seirios) recarrega em 1 mão', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['5o', 'Qe', '7c']], vira: '4o', mao: 0 });
  ok(AB.useAbility(m, 0, 'reflexao', { target: 1 }, rng));
  assert.equal(AB.readyIn(m, 0, 'reflexao'), 1);
  nextHand(m);
  assert.equal(AB.readyIn(m, 0, 'reflexao'), 0);
});
