'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../server/pife/cards');
const M = require('../server/pife/melds');
const { seededRng, shuffle } = require('../server/truco/cards');

const ids = (s) => s.split(' ');
const flat = (groups) => groups.flat().slice().sort();

test('baralho do Pife: 104 cartas, duas de cada, todas com identidade própria', () => {
  const deck = C.makeDeck();
  assert.equal(deck.length, 104);
  assert.equal(new Set(deck).size, 104);
  const kinds = {};
  for (const id of deck) kinds[C.kind(id)] = (kinds[C.kind(id)] || 0) + 1;
  assert.equal(Object.keys(kinds).length, 52);
  assert.ok(Object.values(kinds).every((n) => n === 2));
  assert.ok(C.isValidCard('Tca'));
  for (const bad of ['Tc', '1ca', 'Txa', 'Tcc', 'Tcaa', '', null, 7, {}]) assert.equal(C.isValidCard(bad), false, String(bad));
  assert.equal(C.cardLabel('Tca'), '10 de Copas');
  assert.equal(C.cardLabel('Aeb'), 'Ás de Espadas');
});

test('trinca: mesmo valor com três naipes diferentes', () => {
  assert.ok(M.isTrinca(ids('7oa 7ea 7ca')));
  assert.ok(M.isTrinca(ids('7ob 7ea 7pb')), 'as cópias não importam');
  assert.equal(M.isTrinca(ids('7oa 7ob 7ca')), false, 'duas cartas idênticas não formam trinca');
  assert.equal(M.isTrinca(ids('7oa 7ea 8ca')), false);
  assert.equal(M.isTrinca(ids('7oa 7ea')), false);
});

test('sequência: três seguidas do mesmo naipe, com o ás nas duas pontas e sem dar a volta', () => {
  assert.ok(M.isSequencia(ids('4ca 5cb 6ca')));
  assert.ok(M.isSequencia(ids('6ca 4ca 5cb')), 'a ordem na mão não importa');
  assert.ok(M.isSequencia(ids('9pa Tpa Jpb')));
  assert.ok(M.isSequencia(ids('Aoa 2oa 3oa')), 'A-2-3');
  assert.ok(M.isSequencia(ids('Qoa Koa Aoa')), 'Q-K-A');
  assert.equal(M.isSequencia(ids('Koa Aoa 2oa')), false, 'K-A-2 não vale');
  assert.equal(M.isSequencia(ids('4ca 5cb 6ea')), false, 'naipes misturados');
  assert.equal(M.isSequencia(ids('4ca 4cb 5ca')), false, 'carta repetida');
  assert.equal(M.isSequencia(ids('4ca 6ca 8ca')), false);
});

test('partition acha a divisão certa mesmo quando a primeira tentativa atrapalha', () => {
  // 7♦ 8♦ 9♦ parece pronto, mas a mão só fecha se o 7♦ for para a trinca
  const hand = ids('7oa 8oa 9oa Toa 7ea 7ca 2pa 3pa 4pa');
  const parts = M.partition(hand);
  assert.ok(parts);
  assert.equal(parts.length, 3);
  assert.ok(parts.every(M.isMeld));
  assert.deepEqual(flat(parts), hand.slice().sort());
  assert.equal(M.partition(ids('7oa 8oa 9oa Toa 7ea 7ca 2pa 3pa 5pa')), null);
  assert.equal(M.partition(ids('7oa 8oa 9oa')), null, 'precisa de 9 cartas');
});

test('findWin: das 10 cartas, 9 formam os jogos e sobra o descarte', () => {
  const ten = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb Kpa');
  const w = M.findWin(ten);
  assert.equal(w.discard, 'Kpa');
  assert.ok(w.melds.every(M.isMeld));
  assert.equal(M.findWin(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Qcb Kpa')), null);
});

test('findWin com carta obrigatória: a carta pega do lixo tem de entrar num jogo', () => {
  const ten = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb Kpa');
  assert.equal(M.findWin(ten, 'Kpa'), null, 'o K do lixo não serviu para nada');
  assert.ok(M.findWin(ten, 'Jcb'));
  // quatro cartas seguidas: qualquer ponta pode sobrar, menos a obrigatória
  const four = ids('Aoa 2oa 3oa 4oa 5ea 5ca 5pa 9cb Tcb Jcb');
  assert.equal(M.findWin(four, 'Aoa').discard, '4oa');
  assert.equal(M.findWin(four, '4oa').discard, 'Aoa');
});

test('analyze: distância é quantas cartas faltam trocar para bater (conferida por força bruta)', () => {
  assert.equal(M.analyze(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb')).distance, 0);
  assert.equal(M.analyze(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa')).distance, 1);
  assert.equal(M.analyze(ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Qpb Kca')).distance, 2);
  const deck = C.makeDeck();
  const rng = seededRng(11);
  let ones = 0;
  for (let i = 0; i < 400; i++) {
    // mãos quase prontas: dois jogos, duas cartas do mesmo naipe próximas e uma solta
    const rest = shuffle(deck.slice(), rng);
    const hand = i % 2 ? rest.slice(0, 9) : near(rng);
    const a = M.analyze(hand);
    const can = !!M.partition(hand);
    assert.equal(a.distance === 0, can, hand.join(' '));
    if (!can) {
      const oneAway = deck.some((c) => !hand.includes(c) && M.findWin([...hand, c], c));
      assert.equal(a.distance === 1, oneAway, `a uma carta: ${hand.join(' ')}`);
      if (oneAway) ones++;
    }
    assert.deepEqual(flat([...a.melds, ...a.partials, a.rest]), hand.slice().sort(), 'nenhuma carta some da análise');
  }
  assert.ok(ones > 20, `houve mãos a uma carta (${ones})`);
  function near(r) {
    const base = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb');
    const left = shuffle(deck.filter((c) => !base.includes(c)), r);
    const h = base.slice();
    h[r(9)] = left[0];
    if (r(5) < 2) h[r(9)] = left[1];
    return h;
  }
});

test('arrange: jogos prontos primeiro, juntos e em ordem, sem perder carta', () => {
  const hand = ids('Kpa 5ea Jcb Aoa 5pa 9cb 3oa Tcb 5ca 2oa');
  const out = M.arrange(hand);
  assert.deepEqual(out.slice().sort(), hand.slice().sort());
  for (let i = 0; i < 9; i += 3) assert.ok(M.isMeld(out.slice(i, i + 3)), out.join(' '));
  assert.equal(out[9], 'Kpa');
  // Q-K-A fica nessa ordem, com o ás depois do rei
  const high = M.arrange(ids('Aca Qca Kca 2oa 5oa 8oa 3ea 6pa 9pa'));
  assert.deepEqual(high.slice(0, 3), ids('Qca Kca Aca'));
});
