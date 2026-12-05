'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../server/truco/cards');

test('baralho tem 40 cartas únicas, sem 8, 9 e 10', () => {
  const d = C.makeDeck();
  assert.equal(d.length, 40);
  assert.equal(new Set(d).size, 40);
  for (const id of d) assert.ok(!['8', '9', '1'].includes(id[0]));
  assert.deepEqual(C.RANKS, ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3']);
});

test('manilha é o valor seguinte à vira (circular)', () => {
  const cases = { '4o': '5', '5c': '6', '6e': '7', '7p': 'Q', Qo: 'J', Jc: 'K', Ke: 'A', Ap: '2', '2o': '3', '3c': '4' };
  for (const [vira, man] of Object.entries(cases)) assert.equal(C.manilhaRankFor(vira), man, vira);
});

test('ordem das manilhas: Zap(paus) > Copas > Espadas > Ouros', () => {
  const mr = '5'; // vira 4
  const p = (id) => C.cardPower(id, mr);
  assert.ok(p('5p') > p('5c'));
  assert.ok(p('5c') > p('5e'));
  assert.ok(p('5e') > p('5o'));
});

test('manilhas vencem todas as cartas comuns, inclusive o 3', () => {
  const mr = 'Q'; // vira 7
  for (const s of C.SUITS) {
    for (const r of C.RANKS.filter((x) => x !== mr)) {
      assert.ok(C.compareCards('Q' + s, r + 'p', mr) > 0, `Q${s} > ${r}p`);
    }
  }
});

test('sequência comum 4 < 5 < 6 < 7 < Q < J < K < A < 2 < 3', () => {
  const mr = '4'; // vira 3 → manilha 4; comuns de 5 a 3
  const seq = ['5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
  for (let i = 1; i < seq.length; i++) {
    assert.ok(C.compareCards(seq[i] + 'o', seq[i - 1] + 'p', mr) > 0, `${seq[i]} > ${seq[i - 1]}`);
  }
});

test('cartas comuns de mesmo valor empatam independentemente do naipe', () => {
  const mr = '5';
  assert.equal(C.compareCards('3p', '3o', mr), 0);
  assert.equal(C.compareCards('Ke', 'Kc', mr), 0);
  assert.equal(C.compareCards('7o', '7p', mr), 0);
});

test('embaralhamento preserva as cartas', () => {
  const d = C.makeDeck();
  for (let seed = 1; seed < 50; seed++) {
    const s = C.shuffle(d, C.seededRng(seed));
    assert.equal(s.length, 40);
    assert.deepEqual([...s].sort(), [...d].sort());
  }
  const s2 = C.shuffle(d); // aleatório seguro
  assert.deepEqual([...s2].sort(), [...d].sort());
});
