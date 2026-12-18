'use strict';
// 1.18: Troca Rápida sempre muda a manilha, Carta na Manga alcança o Zap, Espelho com escolha de quem
// protege (inclusive a mesa) e a Ordem do General do Seirios.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(118);
const ok = (r) => { assert.ok(r.ok, r.error); return r; };
const pw = (m, c) => C.cardPower(c, m.hand.manilhaRank);
const duo = (cards = [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], mao = 0) => forcedHand({ mode: '2v2', cards, vira: '4o', mao });
const finishHand = (m) => {
  const no = m.hand.no;
  for (let g = 0; g < 20 && m.phase === 'playing' && m.hand.no === no; g++) {
    if (m.hand.pending) { E.respondBet(m, [0, 1, 2, 3].find((s) => s < m.n && E.teamOf(s) === m.hand.pending.toTeam), 'accept'); continue; }
    ok(E.playCard(m, m.hand.turn, { index: 0 }));
  }
};
const nextHand = (m) => { finishHand(m); if (m.phase !== 'matchOver') ok(E.startHand(m, C.seededRng(m.handNo + 9))); };

// ------------------------------------------------------------------ Troca Rápida
test('Troca Rápida: a vira nova é sempre de outro valor, então a manilha sempre muda', () => {
  for (let i = 0; i < 400; i++) {
    const m = E.createMatch({ mode: i % 2 ? '2v2' : '1v1' });
    ok(E.startHand(m, C.seededRng(i)));
    if (m.phase !== 'playing') continue;
    const oldVira = m.hand.vira;
    const oldRank = m.hand.manilhaRank;
    const r = ok(AB.useAbility(m, m.hand.turn, 'troca_rapida', {}, C.seededRng(i * 3 + 1)));
    assert.notEqual(m.hand.vira, oldVira);
    assert.notEqual(m.hand.manilhaRank, oldRank, `rodada ${i}: ${oldVira} → ${m.hand.vira}`);
    assert.equal(r.events[0].changed, true);
    // a vira nova nunca é carta que esteja em jogo
    assert.ok(!m.hand.cards.flat().includes(m.hand.vira));
  }
});

// ------------------------------------------------------------------ Carta na Manga e o Zap
test('Carta na Manga: o Zap pode sair mesmo com ele na mão de um adversário (cópia que empata)', () => {
  // vira 4 → manilha 5; o Zap (5 de paus) está com o adversário
  let zaps = 0;
  for (let i = 0; i < 300; i++) {
    const m = forcedHand({ cards: [['3o', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
    const r = ok(AB.useAbility(m, 0, 'manga', { cardId: '3o' }, C.seededRng(i)));
    const got = r.data.newCard;
    assert.ok(pw(m, got) > pw(m, '3o'), 'sempre mais forte');
    if (got === '5p') {
      zaps += 1;
      assert.equal(r.data.copy, true);
      assert.ok(m.hand.cards[1].includes('5p'), 'o verdadeiro continua com o adversário');
      assert.deepEqual(m.hand.forged.filter((f) => f.card === '5p'), [{ seat: 0, card: '5p', kind: 'manga', by: 0 }]);
      // só quem puxou vê a marca na própria mão
      assert.deepEqual(E.getView(m, 0).hand.myForged, [{ card: '5p', kind: 'manga' }]);
      assert.equal(E.getView(m, 1).hand.myForged, null);
    } else assert.equal(r.data.copy, false);
  }
  // os níveis possíveis acima do 3 são as quatro manilhas: o Zap sai em cerca de 1/4 das vezes
  assert.ok(zaps > 40 && zaps < 120, `Zap em ${zaps}/300`);
});

test('Carta na Manga: Zap copiado e Zap verdadeiro na mesma vaza empatam; a cópia aparece marcada', () => {
  let m;
  for (let i = 0; i < 200; i++) {
    m = forcedHand({ cards: [['3o', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
    if (AB.useAbility(m, 0, 'manga', { cardId: '3o' }, C.seededRng(i)).data.newCard === '5p') break;
  }
  assert.ok(m.hand.cards[0].includes('5p'));
  const r = play(m, 0, '5p');
  assert.equal(r.events[0].forged, 'manga');
  play(m, 1, '5p');
  assert.equal(m.hand.tricks[0].winnerTeam, 'tie');
});

test('Carta na Manga: sem segundo Zap na própria mão, sem Zap sem vira e o resto igual a antes', () => {
  // ele já tem o Zap: a manga não dá outro
  for (let i = 0; i < 80; i++) {
    const m = forcedHand({ cards: [['3o', '5p', '6o'], ['Ke', 'Qe', '7c']], vira: '4o', mao: 0 });
    const r = ok(AB.useAbility(m, 0, 'manga', { cardId: '3o' }, C.seededRng(i)));
    assert.notEqual(r.data.newCard, '5p');
  }
  // Zap no monte: sai o verdadeiro, sem marca de cópia
  for (let i = 0; i < 80; i++) {
    const m = forcedHand({ cards: [['3o', 'Kc', '6o'], ['Ke', 'Qe', '7c']], vira: '4o', mao: 0 });
    const r = ok(AB.useAbility(m, 0, 'manga', { cardId: '3o' }, C.seededRng(i)));
    assert.equal(r.data.copy, false);
    assert.deepEqual(m.hand.forged || [], []);
  }
  // vira comida: não existe Zap, e o 3 não tem como melhorar
  const m = forcedHand({ cards: [['3o', 'Kc', '6o'], ['5p', 'Qe', '7c']], vira: '4o', mao: 0 });
  ok(AB.useAbility(m, 0, 'comer_vira', {}, rng));
  assert.match(AB.useAbility(m, 0, 'manga', { cardId: '3o' }, rng).error, /mais forte/);
});

// ------------------------------------------------------------------ Espelho: quem ele protege
test('Espelho: protegendo só ele, o ataque no parceiro acerta; protegendo o parceiro, o ataque nele acerta', () => {
  const m = duo(undefined, 1);
  m.mirrors = { 0: { left: 4, ward: 0 } };
  ok(AB.useAbility(m, 1, 'gota_fogo', { target: 2 }, rng));
  assert.equal(m.hand.cards[2].length, 2, 'parceiro atingido');
  assert.equal(m.mirrors[0].left, 4);
  ok(AB.useAbility(m, 1, 'relampago', { target: 0 }, rng));
  assert.equal(m.hand.cards[0].length, 3, 'o Meia Noite protegido');
  assert.equal(m.hand.cards[1].length, 2, 'o relâmpago voltou');
  const n = duo(undefined, 1);
  n.mirrors = { 0: { left: 4, ward: 2 } };
  ok(AB.useAbility(n, 1, 'gota_fogo', { target: 0 }, rng));
  assert.equal(n.hand.cards[0].length, 2, 'o Meia Noite atingido');
  const r = ok(AB.useAbility(n, 1, 'relampago', { target: 2 }, rng));
  assert.equal(r.events[0].victim, 1);
  assert.equal(n.hand.cards[2].length, 3, 'o parceiro protegido');
});

test('Espelho: as opções são ele, o parceiro (em dupla) e a mesa; nunca um adversário', () => {
  const m = duo();
  assert.deepEqual(AB.status(m, 0, 'espelho').wards, [0, 2, 'table']);
  assert.match(AB.useAbility(m, 0, 'espelho', { ward: 1 }, rng).error, /proteger/);
  const one = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.deepEqual(AB.status(one, 0, 'espelho').wards, [0, 'table']);
  const r = ok(AB.useAbility(one, 0, 'espelho', { ward: 'table' }, rng));
  assert.equal(r.events[0].ward, 'table');
  for (const s of [0, 1, null]) assert.deepEqual(E.getView(one, s).hand.mirrors, [{ seat: 0, left: 4, ward: 'table' }]);
});

/** Mesa protegida pelos espelhos do assento 0; o adversário (assento 1) está na vez. */
function guardedTable(cards = [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c']]) {
  const m = forcedHand({ cards, vira: '4o', mao: 1 });
  m.mirrors = { 0: { left: 4, ward: 'table' } };
  return m;
}

test('Espelho na mesa: a Pancada não embaralha nada e a melhor carta de quem bateu fica mais fraca', () => {
  const m = guardedTable();
  const theirs = m.hand.cards[0].slice();
  const r = ok(AB.useAbility(m, 1, 'pancada', {}, rng));
  const e = r.events[0];
  assert.deepEqual(e.reflected, { by: 0, left: 3, table: true });
  assert.equal(e.victim, 1);
  assert.deepEqual(m.hand.cards[0], theirs, 'a mão do Meia Noite não mudou');
  assert.equal(r.data.rebound.oldCard, '2o', 'a melhor carta dele');
  assert.ok(pw(m, r.data.rebound.newCard) < pw(m, '2o'));
  assert.ok(m.hand.cards[1].includes(r.data.rebound.newCard));
  assert.equal(AB.usesLeft(m, 1, 'pancada'), 5, 'o uso é gasto');
  // o evento público não diz qual carta
  assert.ok(!JSON.stringify(r.events).includes(r.data.rebound.newCard));
});

test('Espelho na mesa: Comer Vira, Molhar Vira e Troca Rápida não mexem na vira; Martelada não racha', () => {
  for (const id of ['comer_vira', 'molhar_vira', 'troca_rapida', 'martelada']) {
    const m = guardedTable();
    const r = ok(AB.useAbility(m, 1, id, {}, rng));
    assert.equal(m.hand.vira, '4o', id);
    assert.equal(m.hand.manilhaRank, '5', id);
    assert.equal(m.hand.eaten, null, id);
    assert.ok(r.events[0].reflected.table, id);
    assert.equal(m.mirrors[0].left, 3, id);
    if (id === 'martelada') assert.equal(E.getView(m, null).hand.tableDamage, 0, 'a mesa protegida não racha');
  }
});

test('Espelho na mesa: Carta na Manga, Moldar e Falsificação pioram a carta escolhida; Extração piora a melhor', () => {
  const a = guardedTable();
  const r1 = ok(AB.useAbility(a, 1, 'manga', { cardId: '7c' }, rng));
  assert.equal(r1.data.rebound.oldCard, '7c');
  assert.ok(pw(a, r1.data.rebound.newCard) < pw(a, '7c'));
  const b = guardedTable();
  const r2 = ok(AB.useAbility(b, 1, 'moldar', { cardId: 'Ae', toCard: '5p' }, rng));
  assert.equal(r2.data.rebound.oldCard, 'Ae');
  assert.ok(!b.hand.cards[1].includes('5p'), 'nada de Zap');
  assert.deepEqual(b.hand.forged || [], []);
  const c = guardedTable();
  ok(AB.useAbility(c, 1, 'falsificacao', { cardId: 'Ae', toCard: '5p' }, rng));
  assert.ok(!c.hand.cards[1].includes('5p'));
  // Extração: precisa de carta jogada na mesa
  const d = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c']], vira: '4o', mao: 0 });
  play(d, 0, '3p');
  d.mirrors = { 0: { left: 4, ward: 'table' } };
  const r4 = ok(AB.useAbility(d, 1, 'extracao', {}, rng));
  assert.equal(d.hand.cards[1].length, 3, 'nenhuma sombra extra');
  assert.equal(r4.data.rebound.oldCard, '2o');
});

test('Espelho na mesa: o parceiro do Meia Noite usa a mesa à vontade, e ataques com alvo passam', () => {
  const m = duo([['3p', 'Kc', '6o'], ['2o', 'Ae', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], 2);
  m.mirrors = { 0: { left: 4, ward: 'table' } };
  const r = ok(AB.useAbility(m, 2, 'pancada', {}, rng));
  assert.equal(r.events[0].reflected, undefined, 'da própria equipe não reflete');
  assert.equal(m.mirrors[0].left, 4);
  play(m, 2, m.hand.cards[2][0]);
  ok(AB.useAbility(m, 3, 'gota_fogo', { target: 0 }, rng));
  assert.equal(m.hand.cards[0].length, 2, 'o espelho da mesa não protege pessoas');
});

test('Espelho na mesa + Marca: o reflexo ecoa e duas cartas ficam mais fracas; sem carta mais fraca, só nega', () => {
  const m = guardedTable([['3p', 'Kc', '6o'], ['2o', 'Ae', '7c']]);
  m.marks = { 1: { by: 0 } };
  const r = ok(AB.useAbility(m, 1, 'pancada', {}, rng));
  assert.equal(r.events.length, 2);
  assert.equal(r.events[1].echo.by, 0);
  assert.equal(m.marks[1], undefined);
  assert.ok(!m.hand.cards[1].includes('2o') && !m.hand.cards[1].includes('Ae'), 'as duas melhores pioraram');
  // só quatros na mão (sem manilha mais fraca possível): nada piora, o espelho se gasta mesmo assim
  const n = forcedHand({ cards: [['3p', 'Kc', '6o'], ['4p', '4c', '4e']], vira: '7o', mao: 1 });
  n.mirrors = { 0: { left: 4, ward: 'table' } };
  const x = ok(AB.useAbility(n, 1, 'pancada', {}, rng));
  assert.equal(x.events[0].negated, true);
  assert.deepEqual(n.hand.cards[1], ['4p', '4c', '4e']);
  assert.equal(n.mirrors[0].left, 3);
});

// ------------------------------------------------------------------ Ordem do General
const seirios = (mode = '1v1', owners = {}) => {
  const m = mode === '2v2' ? duo() : forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c']], vira: '4o', mao: 0 });
  AB.applyOwners(m, { 0: 'guerreiro', ...owners });
  return m;
};

test('Ordem do General: catálogo, recarga igual à da Persuasão e as opções para cada alvo', () => {
  assert.deepEqual(AB.abilitiesForAvatar('guerreiro').map((a) => a.id), ['reflexao', 'ordem']);
  assert.equal(AB.ABILITIES.ordem.cooldown, AB.ABILITIES.persuasao.cooldown);
  const m = seirios('1v1', { 1: 'maga' });
  const st = AB.status(m, 0, 'ordem');
  const opts = Object.fromEntries(st.orders[1].map((o) => [o.id + (o.favor != null ? o.favor : ''), o.ok]));
  assert.deepEqual(opts, { virar: true, aceitar: true, correr: true, pedir: true, atacar: false, ajudar0: false, calar: true });
  assert.match(st.orders[1].find((o) => o.id === 'atacar').why, /dupla/);
  // sem escolher a ordem, não vale
  assert.match(AB.useAbility(m, 0, 'ordem', { target: 1 }, rng).error, /ordem/);
  assert.match(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'atacar' }, rng).error, /dupla/);
});

test('Ordem "jogue virada a carta mais forte": vale na próxima jogada do alvo, mesmo na mão seguinte', () => {
  const m = seirios();
  const r = ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'virar' }, rng));
  assert.equal(r.events[0].order, 'virar');
  assert.deepEqual(E.getView(m, null).hand.orders, [{ target: 1, by: 0, kind: 'virar', left: 1 }]);
  assert.ok(E.isPersuaded(m, 1));
  assert.equal(E.getView(m, 1).hand.forcedCard, '2o');
  play(m, 0, '6o');
  const p = ok(E.playCard(m, 1, { cardId: '7c' }));
  assert.equal(p.events[0].covered, true);
  assert.equal(p.events[0].persuaded, true);
  assert.ok(!m.hand.cards[1].includes('2o'), 'saiu a mais forte, virada');
  assert.deepEqual(E.getView(m, null).hand.orders, []);
});

test('Ordem "aceite o próximo truco": o alvo aceita sozinho quando a equipe dele é desafiada', () => {
  const m = seirios();
  ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'aceitar' }, rng));
  const r = ok(E.askBet(m, 0));
  const resp = r.events.find((e) => e.type === 'respond');
  assert.deepEqual([resp.seat, resp.answer, resp.ordered], [1, 'accept', { by: 0, kind: 'aceitar' }]);
  assert.equal(m.hand.value, 3);
  assert.equal(m.hand.pending, null);
  assert.equal(m.orders[1], undefined, 'cumprida');
});

test('Ordem "corra do próximo truco": o alvo corre sozinho e a dupla do Seirios marca os pontos', () => {
  const m = seirios('2v2');
  ok(AB.useAbility(m, 0, 'ordem', { target: 3, order: 'correr' }, rng));
  const r = ok(E.askBet(m, 0));
  const resp = r.events.find((e) => e.type === 'respond');
  assert.deepEqual([resp.seat, resp.answer], [3, 'run']);
  assert.deepEqual(m.score, [1, 0]);
  assert.equal(m.phase, 'handOver');
});

test('Ordem "peça truco": o alvo pede assim que chega a vez dele (também na mão seguinte)', () => {
  const m = seirios();
  ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'pedir' }, rng));
  const r = play(m, 0, '6o');
  const bet = r.events.find((e) => e.type === 'bet');
  assert.deepEqual([bet.seat, bet.value, bet.ordered.kind], [1, 3, 'pedir']);
  assert.equal(m.hand.pending.bySeat, 1);
  // o Seirios responde normalmente
  ok(E.respondBet(m, 0, 'accept'));
  // a ordem não vale de novo
  ok(E.playCard(m, 1, { index: 0 }));
  assert.equal(m.hand.pending, null);
  // pedida antes de o alvo poder pedir (equipe dele fez o último aumento): espera
  const n = seirios();
  ok(E.askBet(n, 0));
  ok(E.respondBet(n, 1, 'accept'));
  play(n, 0, '6o');
  n.hand.lastRaiserTeam = 1; // finge que a equipe do alvo fez o último aumento
  n.orders[1] = { kind: 'pedir', by: 0, left: 1 };
  const x = ok(E.playCard(n, 1, { cardId: '7c' }));
  assert.ok(!x.events.some((e) => e.type === 'bet'));
  assert.deepEqual(n.orders[1], { kind: 'pedir', by: 0, left: 1 }, 'continua esperando');
});

test('Ordem "ataque o seu parceiro": a Elsa queima uma carta do próprio parceiro, gastando a magia dela', () => {
  const m = seirios('2v2', { 1: 'maga', 3: 'lupina' });
  const st = AB.status(m, 0, 'ordem');
  assert.equal(st.orders[1].find((o) => o.id === 'atacar').ok, true);
  assert.equal(st.orders[3].find((o) => o.id === 'atacar').ok, false, 'a Luci não tem ataque com alvo');
  const r = ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'atacar' }, rng));
  assert.equal(r.events.length, 2);
  const f = r.events[1];
  assert.deepEqual([f.ability, f.seat, f.target, f.ordered.by], ['gota_fogo', 1, 3, 0]);
  assert.equal(m.hand.cards[3].length, 2, 'o parceiro da Elsa perdeu uma carta');
  assert.equal(AB.usesLeft(m, 1, 'gota_fogo'), 1);
  assert.equal(AB.readyIn(m, 0, 'ordem'), 4);
});

test('Ordem "use a sua habilidade a meu favor": Kennay melhora a pior carta do Seirios; a Dália entrega a melhor', () => {
  const m = seirios('2v2', { 1: 'cartomante', 3: 'dalia' });
  const before = m.hand.cards[0].slice();
  const r = ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'ajudar', favor: 0 }, rng));
  const f = r.events[1];
  assert.deepEqual([f.ability, f.seat, f.target, f.favor], ['manga', 1, 0, true]);
  assert.ok(!m.hand.cards[0].includes('6o'), 'a pior carta (6) foi trocada');
  assert.ok(m.hand.cards[0].some((c) => !before.includes(c) && pw(m, c) > pw(m, '6o')));
  assert.equal(AB.usesLeft(m, 1, 'manga'), 3, 'o uso é do Kennay');
  // favor do parceiro do Seirios (assento 2), pela Dália: ela entrega a melhor carta
  const n = seirios('2v2', { 1: 'cartomante', 3: 'dalia' });
  play(n, 0, '6o');
  n.hand.turn = 0; // (teste: de novo a vez do Seirios, com outra vaza)
  n.hand.tricks.push({ leader: 0, plays: [], winnerTeam: null, winnerSeat: null });
  const x = ok(AB.useAbility(n, 0, 'ordem', { target: 3, order: 'ajudar', favor: 2 }, rng));
  assert.equal(x.events[1].ability, 'substituicao');
  assert.ok(n.hand.cards[2].includes('Ap'), 'o parceiro do Seirios ganhou o Ás da Dália');
  // não pode ajudar um adversário
  const y = seirios('2v2', { 1: 'cartomante' });
  assert.match(AB.useAbility(y, 0, 'ordem', { target: 1, order: 'ajudar', favor: 3 }, rng).error, /não pode/);
});

test('Ordem "guarde as habilidades": o alvo fica sem habilidades nesta mão e na próxima', () => {
  const m = seirios('1v1', { 1: 'maga' });
  ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'calar' }, rng));
  play(m, 0, '6o');
  assert.match(AB.blockReason(m, 1, 'gota_fogo'), /Ordem do General/);
  assert.equal(AB.couldUseThisHand(m, 1, 'gota_fogo'), false);
  nextHand(m);
  while (m.phase === 'playing' && m.hand.turn !== 1) ok(E.playCard(m, m.hand.turn, { index: 0 }));
  assert.match(AB.blockReason(m, 1, 'gota_fogo'), /Ordem do General/);
  nextHand(m);
  while (m.phase === 'playing' && m.hand.turn !== 1) ok(E.playCard(m, m.hand.turn, { index: 0 }));
  assert.equal(AB.blockReason(m, 1, 'gota_fogo'), null, 'duas mãos depois, volta');
});

test('Ordem e Meia Noite: o espelho devolve a ordem ao Seirios; a marca faz valer em dobro; com a Leni, nada', () => {
  const m = seirios('1v1', { 1: 'elfo' });
  m.mirrors = { 1: { left: 4, ward: 1 } };
  const r = ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'virar' }, rng));
  assert.equal(r.events[0].victim, 0);
  assert.deepEqual(m.orders, { 0: { kind: 'virar', by: 1, left: 1 } }, 'o próprio Seirios vai jogar a mais forte virada');
  const n = seirios('1v1');
  n.marks = { 1: { by: 0 } };
  ok(AB.useAbility(n, 0, 'ordem', { target: 1, order: 'aceitar' }, rng));
  assert.deepEqual(n.orders[1], { kind: 'aceitar', by: 0, left: 2 }, 'aceita os dois próximos');
  ok(E.askBet(n, 0));
  assert.equal(n.hand.value, 3);
  assert.equal(n.orders[1].left, 1);
  const l = seirios('1v1');
  AB.applyImmunity(l, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.match(AB.blockReason(l, 0, 'ordem'), /Leni|honest/i);
});

test('IA: Seirios bot dá ordens válidas; quem manda correr pede truco em seguida', () => {
  for (let i = 0; i < 60; i++) {
    const m = seirios('2v2', { 1: ['maga', 'cartomante', 'dalia', 'brena'][i % 4], 2: 'lupina', 3: 'dara' });
    const view = E.getView(m, 0);
    const st = AB.status(m, 0, 'ordem');
    const want = AI.decideAbility(view, { botId: 'guerreiro', difficulty: ['easy', 'normal', 'hard', 'pro'][i % 4] }, [st]);
    if (!want) continue;
    assert.equal(want.ability, 'ordem');
    ok(AB.useAbility(m, 0, 'ordem', want, C.seededRng(i)));
  }
  const m = seirios();
  ok(AB.useAbility(m, 0, 'ordem', { target: 1, order: 'correr' }, rng));
  const d = AI.decide(E.getView(m, 0), { botId: 'guerreiro', difficulty: 'hard' });
  assert.equal(d.type, 'bet');
});

test('estresse: partidas inteiras com ordens, espelhos protegendo pessoas e a mesa, e a manga', () => {
  const ids = ['ordem', 'espelho', 'manga', 'pancada', 'troca_rapida', 'comer_vira', 'gota_fogo', 'maos_fantasmas', 'marca', 'extracao', 'moldar', 'reflexao', 'cerveja'];
  for (let game = 0; game < 24; game++) {
    const r = C.seededRng(5000 + game);
    const mode = game % 2 ? '2v2' : '1v1';
    const m = E.createMatch({ mode });
    AB.applyOwners(m, mode === '2v2' ? { 0: 'guerreiro', 1: 'maga', 2: 'elfo', 3: 'cartomante' } : { 0: 'guerreiro', 1: 'elfo' });
    for (let guard = 0; m.phase !== 'matchOver' && guard < 4000; guard++) {
      if (m.phase === 'idle' || m.phase === 'handOver') { ok(E.startHand(m, r)); continue; }
      const h = m.hand;
      if (m.phase === 'eleven') { const s = [0, 1, 2, 3].find((x) => x < m.n && E.teamOf(x) === h.elevenTeam); ok(E.decideEleven(m, s, r(3) ? 'play' : 'run')); continue; }
      if (h.pending) { const s = [0, 1, 2, 3].find((x) => x < m.n && E.teamOf(x) === h.pending.toTeam); ok(E.respondBet(m, s, ['accept', 'run', 'accept'][r(3)])); continue; }
      const seat = h.turn;
      if (r(3) === 0) {
        const id = ids[r(ids.length)];
        const opp = Array.from({ length: m.n }, (_, i) => i).filter((i) => E.teamOf(i) !== E.teamOf(seat));
        const params = { target: opp[r(opp.length)], index: 0, cardId: h.cards[seat][0], toCard: '3o', order: AB.ORDERS[r(AB.ORDERS.length)], favor: seat, ward: ['table', seat][r(2)] };
        AB.useAbility(m, seat, id, params, r);
        if (m.phase !== 'playing' || m.hand.pending || m.hand.turn !== seat) continue;
      }
      if (r(8) === 0 && E.canBet(m, seat)) { ok(E.askBet(m, seat)); continue; }
      assert.ok(m.hand.cards[seat].length > 0, 'quem está na vez tem carta');
      ok(E.playCard(m, seat, { index: r(m.hand.cards[seat].length) }));
      // nenhuma carta repetida fora das cópias permitidas (sombra, falsificação, manga)
      if (m.phase === 'playing') {
        const all = [...m.hand.cards.flat(), ...m.hand.tricks.flatMap((t) => t.plays.map((p) => p.card).filter(Boolean))];
        const copies = (m.hand.forged || []).length + m.hand.tricks.flatMap((t) => t.plays).filter((p) => p.forged).length;
        assert.ok(all.length - new Set(all).size <= copies, `cartas repetidas além das cópias (partida ${game})`);
      }
    }
    assert.equal(m.phase, 'matchOver', `partida ${game} terminou`);
  }
});
