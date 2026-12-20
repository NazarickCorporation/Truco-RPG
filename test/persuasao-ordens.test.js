'use strict';
// 1.22: a Persuasão do Oren ganhou as mesmas opções da Ordem do General.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { Table } = require('../server/tables');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(122);
const ok = (r) => { assert.ok(r.ok, r.error); return r; };
const pw = (m, c) => C.cardPower(c, m.hand.manilhaRank);
const duo = () => forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
const oren = (mode = '1v1', owners = {}, who = 'oren') => {
  const m = mode === '2v2' ? duo() : forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Ae', '7c']], vira: '4o', mao: 0 });
  AB.applyOwners(m, { 0: who, ...owners });
  return m;
};
const summary = (list) => Object.fromEntries(list.map((o) => [o.id + (o.favor != null ? o.favor : ''), o.ok]));

test('Persuasão: as mesmas sete opções da Ordem do General, para cada alvo', () => {
  for (const [mode, owners] of [['1v1', { 1: 'maga' }], ['2v2', { 1: 'maga', 2: 'brena', 3: 'cartomante' }], ['2v2', { 1: 'brena', 3: 'dalia' }]]) {
    const p = AB.status(oren(mode, owners), 0, 'persuasao');
    const o = AB.status(oren(mode, owners, 'guerreiro'), 0, 'ordem');
    assert.deepEqual(p.targets, o.targets);
    for (const t of p.targets) {
      assert.deepEqual(p.orders[t].map((x) => x.id), ['virar', 'aceitar', 'correr', 'pedir', 'atacar', 'ajudar', ...(mode === '2v2' ? ['ajudar'] : []), 'calar']);
      assert.deepEqual(summary(p.orders[t]), summary(o.orders[t]), `${mode} alvo ${t}`);
    }
  }
  // o mesmo catálogo de antes: Oren, recarga de 4 mãos
  assert.deepEqual(AB.abilitiesForBot('oren').map((a) => a.id), ['persuasao', 'falsificacao']);
  assert.equal(AB.ABILITIES.persuasao.cooldown, 4);
  // ordem que não existe ou impossível: recusada
  const m = oren('1v1', { 1: 'maga' });
  assert.match(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'dançar' }, rng).error, /ordem/);
  assert.match(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'atacar' }, rng).error, /dupla/);
});

test('Persuasão sem escolha: a de sempre, a carta mais forte sai virada (e o evento diz qual opção)', () => {
  const m = oren();
  const r = ok(AB.useAbility(m, 0, 'persuasao', { target: 1 }, rng));
  assert.equal(r.events[0].order, 'virar');
  assert.equal(m.persuaded[1], 0);
  assert.deepEqual(E.getView(m, null).hand.orders, [], 'não vira uma "ordem" do general');
  assert.equal(E.getView(m, 1).hand.forcedCard, '2o');
  play(m, 0, '6o');
  const p = ok(E.playCard(m, 1, { cardId: '7c' }));
  assert.equal(p.events[0].covered, true);
  assert.ok(!m.hand.cards[1].includes('2o'));
});

test('Persuasão: quem já vai jogar a carta virada ainda pode ser convencido do resto', () => {
  const m = oren('2v2', { 1: 'brena', 3: 'dalia' });
  m.persuaded[1] = 0;
  const st = AB.status(m, 0, 'persuasao');
  assert.ok(st.targets.includes(1), 'continua sendo alvo');
  const virar = st.orders[1].find((o) => o.id === 'virar');
  assert.equal(virar.ok, false);
  assert.match(virar.why, /virada/);
  assert.match(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'virar' }, rng).error, /virada/);
  ok(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'aceitar' }, rng));
  assert.deepEqual(m.orders[1], { kind: 'aceitar', by: 0, left: 1, via: 'persuasao' });
});

test('Persuasão "aceite", "corra" e "peça truco": o servidor cumpre sozinho, com "persuadido por"', () => {
  const a = oren();
  ok(AB.useAbility(a, 0, 'persuasao', { target: 1, order: 'aceitar' }, rng));
  assert.deepEqual(E.getView(a, null).hand.orders, [{ target: 1, by: 0, kind: 'aceitar', left: 1, via: 'persuasao' }]);
  const resp = ok(E.askBet(a, 0)).events.find((e) => e.type === 'respond');
  assert.deepEqual([resp.seat, resp.answer, resp.ordered], [1, 'accept', { by: 0, kind: 'aceitar', via: 'persuasao' }]);
  assert.equal(a.hand.value, 3);

  const c = oren('2v2', { 1: 'brena', 3: 'dalia' });
  ok(AB.useAbility(c, 0, 'persuasao', { target: 3, order: 'correr' }, rng));
  const run = ok(E.askBet(c, 0)).events.find((e) => e.type === 'respond');
  assert.deepEqual([run.seat, run.answer, run.ordered.via], [3, 'run', 'persuasao']);
  assert.deepEqual(c.score, [1, 0]);

  const p = oren();
  ok(AB.useAbility(p, 0, 'persuasao', { target: 1, order: 'pedir' }, rng));
  const bet = play(p, 0, '6o').events.find((e) => e.type === 'bet');
  assert.deepEqual([bet.seat, bet.value, bet.ordered], [1, 3, { by: 0, kind: 'pedir', via: 'persuasao' }]);
});

test('Persuasão "ataque o seu parceiro" e "use a sua habilidade a meu favor"', () => {
  // Brena convencida a derramar cerveja no próprio parceiro
  const m = oren('2v2', { 1: 'brena', 2: 'tovin', 3: 'dalia' });
  const r = ok(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'atacar' }, rng));
  const f = r.events[1];
  assert.deepEqual([f.ability, f.seat, f.target, f.ordered], ['cerveja', 1, 3, { by: 0, via: 'persuasao' }]);
  assert.equal(m.hand.cards[3].length, 2, 'a Dália perdeu uma carta');
  assert.equal(AB.readyIn(m, 1, 'cerveja'), 4, 'a recarga é da Brena');
  assert.equal(AB.readyIn(m, 0, 'persuasao'), 4);
  // Kennay convencido a melhorar a pior carta do Oren com a Carta na Manga
  const n = oren('2v2', { 1: 'cartomante', 3: 'dalia' });
  const x = ok(AB.useAbility(n, 0, 'persuasao', { target: 1, order: 'ajudar', favor: 0 }, rng));
  assert.deepEqual([x.events[1].ability, x.events[1].target, x.events[1].favor, x.events[1].ordered.via], ['manga', 0, true, 'persuasao']);
  assert.ok(!n.hand.cards[0].includes('6o'));
  assert.ok(n.hand.cards[0].some((c) => pw(n, c) > pw(n, '6o') && c !== '3p' && c !== 'Kc'));
  // nunca a favor de um adversário
  assert.match(AB.useAbility(oren('2v2', { 1: 'cartomante' }), 0, 'persuasao', { target: 1, order: 'ajudar', favor: 3 }, rng).error, /não pode/);
});

test('Persuasão "guarde as habilidades": o aviso diz que foi a Persuasão', () => {
  const m = oren('1v1', { 1: 'maga' });
  ok(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'calar' }, rng));
  assert.deepEqual(m.silenced[1], { by: 0, until: m.handNo + 1, via: 'persuasao' });
  assert.deepEqual(E.getView(m, null).hand.silenced, [{ target: 1, by: 0, until: m.handNo + 1, via: 'persuasao' }]);
  play(m, 0, '6o');
  assert.match(AB.blockReason(m, 1, 'gota_fogo'), /^Persuasão: /);
  // a da Ordem do General continua dizendo Ordem do General
  const o = oren('1v1', { 1: 'maga' }, 'guerreiro');
  ok(AB.useAbility(o, 0, 'ordem', { target: 1, order: 'calar' }, rng));
  play(o, 0, '6o');
  assert.match(AB.blockReason(o, 1, 'gota_fogo'), /^Ordem do General: /);
  assert.deepEqual(o.silenced[1], { by: 0, until: o.handNo + 1 });
});

test('Persuasão com Meia Noite e Leni: o espelho devolve ao Oren, a marca vale em dobro, a Leni anula', () => {
  const m = oren('1v1', { 1: 'elfo' });
  m.mirrors = { 1: { left: 4, ward: 1 } };
  const r = ok(AB.useAbility(m, 0, 'persuasao', { target: 1, order: 'pedir' }, rng));
  assert.equal(r.events[0].victim, 0);
  assert.deepEqual(m.orders, { 0: { kind: 'pedir', by: 1, left: 1, via: 'persuasao' } }, 'o próprio Oren vai pedir truco');
  const n = oren('1v1');
  n.marks = { 1: { by: 0 } };
  ok(AB.useAbility(n, 0, 'persuasao', { target: 1, order: 'aceitar' }, rng));
  assert.equal(n.orders[1].left, 2, 'aceita os dois próximos');
  // a de sempre com a marca: as duas próximas cartas fortes
  const v = oren('1v1');
  v.marks = { 1: { by: 0 } };
  ok(AB.useAbility(v, 0, 'persuasao', { target: 1 }, rng));
  assert.deepEqual([v.persuaded[1], v.persuadedLeft[1]], [0, 2]);
  const l = oren('1v1');
  AB.applyImmunity(l, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.match(AB.blockReason(l, 0, 'persuasao'), /Leni|honest/i);
});

test('IA: o Oren escolhe entre as opções e só dá ordens válidas', () => {
  const kinds = new Set();
  for (let i = 0; i < 160; i++) {
    const m = oren('2v2', { 1: ['maga', 'cartomante', 'dalia', 'brena'][i % 4], 2: 'tovin', 3: ['dara', 'lupina', 'elfo'][i % 3] });
    const st = AB.status(m, 0, 'persuasao');
    const want = AI.decideAbility(E.getView(m, 0), { botId: 'oren', difficulty: ['easy', 'normal', 'hard', 'pro'][i % 4] }, [st]);
    if (!want) continue;
    assert.equal(want.ability, 'persuasao');
    assert.ok(AB.ORDERS.includes(want.order), `ordem ${want.order}`);
    kinds.add(want.order);
    ok(AB.useAbility(m, 0, 'persuasao', want, C.seededRng(i)));
  }
  assert.ok(kinds.size >= 3, `várias opções usadas: ${[...kinds].join(', ')}`);
});

test('mesa: o que o Oren diz no chat e o histórico do que foi feito por persuasão', () => {
  const names = ['Oren', 'Brena', 'Tovin', 'Dália'];
  const fake = { displayName: (i) => names[i] };
  const line = (order, extra = {}) => Table.prototype.persuasionLine.call(fake, { seat: 0, target: 1, order, ...extra });
  for (const o of AB.ORDERS) assert.match(line(o), /^Brena, /, o);
  assert.match(line('ajudar', { favor: 2 }), /a favor de Tovin/);
  assert.match(line('ajudar', { favor: 0 }), /a meu favor/);
  assert.equal(Table.prototype.orderedPrefix.call(fake, { by: 0, via: 'persuasao' }), 'Persuadido por Oren');
  assert.equal(Table.prototype.orderedPrefix.call(fake, { by: 0 }), 'Por ordem de Oren');
  const log = [];
  Table.prototype.logOrders.call({ ...fake, orderedPrefix: Table.prototype.orderedPrefix, addLog: (t) => log.push(t) }, [
    { type: 'bet', seat: 1, name: 'truco', ordered: { by: 0, kind: 'pedir', via: 'persuasao' } },
    { type: 'ability', ability: 'cerveja', seat: 1, target: 3, ordered: { by: 0, via: 'persuasao' } },
  ]);
  assert.deepEqual(log, ['Persuadido por Oren, Brena pediu truco.', 'Persuadido por Oren, Brena usou Jogar Cerveja no próprio parceiro, Dália.']);
});
