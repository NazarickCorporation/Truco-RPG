'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../server/pife/engine');
const C = require('../server/pife/cards');
const M = require('../server/pife/melds');
const { seededRng } = require('../server/truco/cards');

const ids = (s) => s.split(' ');
const QUASE = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa'); // a uma carta: 8 ou J de copas
const RUIM = ids('2ea 4pa 6ca 8oa Tea Qpa Kca 9ea 7pb');
const RUIM2 = ids('2pb 4eb 6oa 8pb Tpb Qob Keb 7ca 3ea');

function start(n = 2, opts = {}) {
  const m = P.createMatch({ n, target: 3, firstDealer: n - 1, ...opts });
  assert.ok(P.startHand(m, seededRng(5)).ok);
  return m;
}
/** Mão montada: cartas de cada um, o que está no topo do monte e o lixo. O resto vai para o monte. */
function rig(hands, { top = [], lixo = [], lastSeat = null, turn = 0, step = 'draw', n = hands.length } = {}) {
  const m = start(n);
  const h = m.hand;
  h.cards = hands.map((c) => c.slice());
  h.lixo = lixo.slice();
  const used = new Set([...hands.flat(), ...top, ...lixo]);
  assert.equal(used.size, hands.flat().length + top.length + lixo.length, 'cartas repetidas no teste');
  h.monte = [...C.makeDeck().filter((c) => !used.has(c)), ...top.slice().reverse()]; // compra-se do fim
  h.origins = {};
  hands.forEach((cs, s) => cs.forEach((c) => { h.origins[c] = s; }));
  lixo.forEach((c) => { h.origins[c] = lastSeat ?? 0; });
  h.lastDiscard = lixo.length && lastSeat !== null ? { card: lixo[lixo.length - 1], seat: lastSeat } : null;
  h.turn = turn; h.step = step;
  return m;
}
const allCards = (m) => [...m.hand.cards.flat(), ...m.hand.monte, ...m.hand.lixo].sort();
const FULL = C.makeDeck().sort();
const good = (r) => { assert.ok(r.ok, r.error); return r; };
const bad = (r, re) => { assert.equal(r.ok, false); assert.match(r.error, re); };

test('distribuição: 9 cartas para cada um, de 2 a 6 jogadores, lixo vazio e nada repetido', () => {
  for (let n = 2; n <= 6; n++) {
    const m = start(n);
    assert.deepEqual(m.hand.cards.map((c) => c.length), Array(n).fill(9));
    assert.equal(m.hand.monte.length, 104 - 9 * n);
    assert.deepEqual(m.hand.lixo, []);
    assert.deepEqual(allCards(m), FULL);
    assert.deepEqual(m.score, Array(n).fill(0));
  }
  for (const n of [0, 1, 7, 2.5, '3', null]) assert.throws(() => P.createMatch({ n }), /2 a 6/, String(n));
  assert.throws(() => P.createMatch({ n: 2, target: 0 }), /vitórias/);
});

test('a vez: compra, descarta e passa para o próximo; nada fora de ordem', () => {
  const m = start(3);
  const first = m.hand.turn;
  assert.equal(first, 0, 'joga primeiro quem está depois do carteador');
  bad(P.discard(m, first, m.hand.cards[first][0]), /compre/i);
  bad(P.draw(m, 1, 'monte'), /não é a sua vez/i);
  bad(P.draw(m, first, 'lixo'), /lixo está vazio/i);
  bad(P.draw(m, first, 'bolso'), /monte ou do lixo/i);
  const ev = good(P.draw(m, first, 'monte')).events;
  assert.deepEqual(ev, [{ type: 'draw', seat: 0, from: 'monte' }], 'ninguém fica sabendo qual carta saiu do monte');
  assert.equal(m.hand.cards[0].length, 10);
  bad(P.draw(m, first, 'monte'), /já comprou/i);
  bad(P.discard(m, first, m.hand.cards[1][0]), /não está na sua mão/i);
  const c = m.hand.cards[0][3];
  assert.deepEqual(good(P.discard(m, first, c)).events, [{ type: 'discard', seat: 0, card: c, origin: 0 }]);
  assert.equal(m.hand.turn, 1);
  assert.equal(m.hand.lixo.at(-1), c);
  assert.deepEqual(P.pendingActors(m), { kind: 'play', step: 'draw', seats: [1] });
});

test('a carta pega do lixo é vista por todos e não pode ser devolvida na mesma vez', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('3pa Jcb'), lastSeat: 1 });
  assert.deepEqual(good(P.draw(m, 0, 'lixo')).events, [{ type: 'draw', seat: 0, from: 'lixo', card: 'Jcb', origin: 1 }]);
  assert.deepEqual(P.legalActions(m, 0).blocked, { Jcb: 'lixo' });
  bad(P.discard(m, 0, 'Jcb'), /acabou de pegar/i);
  good(P.discard(m, 0, 'Qpa'));
  good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, '2pb'));
  good(P.draw(m, 0, 'monte'));
  good(P.discard(m, 0, 'Jcb')); // na vez seguinte pode
});

test('bater na vez: compra a carta que falta, ganha 1 ponto e mostra os jogos', () => {
  const m = rig([QUASE, RUIM2], { top: ['Jcb'] });
  bad(P.knock(m, 0), /ainda não/i);
  good(P.draw(m, 0, 'monte'));
  assert.equal(P.legalActions(m, 0).knock, true);
  const ev = good(P.knock(m, 0)).events;
  assert.deepEqual(ev.map((e) => e.type), ['knock', 'handEnd']);
  assert.equal(ev[0].how, 'vez');
  assert.deepEqual(m.score, [1, 0]);
  assert.equal(m.phase, 'handOver');
  assert.equal(m.hand.result.winnerTeam, 0);
  assert.equal(m.hand.result.discard, 'Kpa');
  assert.equal(m.hand.result.melds.length, 3);
  assert.ok(m.hand.result.melds.every(M.isMeld));
});

test('bater fora da vez com a carta recém-descartada; quem descartou não pode bater com ela', () => {
  const m = rig([RUIM, RUIM2.concat('Jcb'), QUASE], { turn: 1, step: 'discard' });
  good(P.discard(m, 1, 'Jcb')); // agora é a vez do 2, que espera a carta
  assert.equal(m.hand.turn, 2);
  const m2 = rig([QUASE, RUIM2.concat('Jcb'), RUIM], { turn: 1, step: 'discard' });
  good(P.discard(m2, 1, 'Jcb')); // vez do 2, mas quem bate é o 0
  assert.equal(P.legalActions(m2, 0).claim, true);
  assert.equal(P.legalActions(m2, 1).claim, false);
  assert.equal(P.legalActions(m2, 2).claim, false);
  bad(P.knock(m2, 1), /ainda não/i);
  good(P.draw(m2, 2, 'monte')); // o próximo já comprou do monte: a carta continua no topo e ainda vale
  const ev = good(P.knock(m2, 0)).events;
  assert.equal(ev[0].how, 'fora');
  assert.equal(ev[0].card, 'Jcb');
  assert.equal(ev[0].from, 1);
  assert.deepEqual(m2.score, [1, 0, 0]);
  assert.ok(!m2.hand.lixo.includes('Jcb'));
  assert.deepEqual(allCards(m2), FULL);
  // na própria vez, antes de comprar, bate com a do lixo
  assert.equal(good(P.knock(m, 2)).events[0].how, 'lixo');
  // quem descartou a carta que completava a própria mão não bate com ela
  const m3 = rig([QUASE.concat('Jcb'), RUIM2], { turn: 0, step: 'discard' });
  good(P.discard(m3, 0, 'Jcb'));
  bad(P.knock(m3, 0), /ainda não/i);
});

test('carta que já foi coberta ou levada não serve mais para bater', () => {
  const m = rig([QUASE, RUIM2.concat('Jcb'), RUIM], { lixo: ['8cb'], turn: 1, step: 'discard' });
  assert.equal(P.legalActions(m, 0).claim, false, 'a carta antiga do lixo não é recém-descartada');
  good(P.discard(m, 1, 'Jcb'));
  good(P.draw(m, 2, 'lixo'));
  assert.equal(m.hand.lixo.at(-1), '8cb');
  bad(P.knock(m, 0), /ainda não/i);
});

test('dois batem quase juntos: só o primeiro vale e a rodada dá 1 ponto só', () => {
  const outra = ids('Aob 2ob 3ob 5eb 5cb 5pb 9ca Tca Kpb');
  const m = rig([QUASE, RUIM2.concat('Jcb'), outra], { turn: 1, step: 'discard' });
  good(P.discard(m, 1, 'Jcb'));
  good(P.knock(m, 0));
  bad(P.knock(m, 2), /rodada já acabou/i);
  assert.deepEqual(m.score, [1, 0, 0]);
});

test('com a carta do lixo na mão, só bate se ela entrar num jogo', () => {
  // mão que já estava pronta: pegar o K do lixo e bater sem usá-lo devolveria a própria carta
  const pronta = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb');
  const m = rig([pronta, RUIM2], { lixo: ['Kpa'], lastSeat: 1 });
  good(P.draw(m, 0, 'lixo'));
  assert.equal(P.legalActions(m, 0).knock, false);
  bad(P.knock(m, 0), /ainda não/i);
});

test('monte vazio: o lixo é embaralhado de novo, menos a carta de cima', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('3pa Jcb 5oa'), lastSeat: 1 });
  m.hand.lixo = [...m.hand.monte, ...m.hand.lixo];
  m.hand.monte = [];
  const ev = good(P.draw(m, 0, 'monte', seededRng(3))).events;
  assert.deepEqual(ev.map((e) => e.type), ['reshuffle', 'draw']);
  assert.deepEqual(m.hand.lixo, ['5oa']);
  assert.deepEqual(allCards(m), FULL);
});

test('estilo das cartas: a do monte ganha o de quem comprou, a do lixo mantém o que tinha', () => {
  const m = rig([RUIM, RUIM2], { top: ['Jcb'], lixo: ['3pa'], lastSeat: 1 });
  good(P.draw(m, 0, 'monte'));
  assert.equal(m.hand.origins.Jcb, 0);
  good(P.discard(m, 0, 'Jcb'));
  good(P.draw(m, 1, 'lixo'));
  const v = P.getView(m, 1);
  assert.equal(v.hand.myOrigins[v.hand.myCards.indexOf('Jcb')], 0, 'continua com o estilo do 0 na mão do 1');
  assert.deepEqual(v.hand.skins[1].slice().sort(), [0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(v.hand.picks, [{ seat: 1, card: 'Jcb' }]);
  good(P.discard(m, 1, '2pb'));
  assert.deepEqual(P.getView(m, 0).hand.picks, [{ seat: 1, card: 'Jcb' }], 'todos viram quem pegou');
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, 'Qpa'));
  good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, 'Jcb'));
  assert.deepEqual(P.getView(m, 0).hand.picks, []);
});

test('sigilo: ninguém recebe carta da mão alheia nem do monte, nem fica sabendo que alguém pode bater', () => {
  const m = rig([QUASE, RUIM2.concat('Jcb'), RUIM], { turn: 1, step: 'discard' });
  good(P.discard(m, 1, 'Jcb'));
  for (const seat of [0, 1, 2, null]) {
    const text = JSON.stringify(P.getView(m, seat));
    const mine = new Set([...(seat === null ? [] : m.hand.cards[seat]), ...m.hand.lixo]);
    const seen = new Set(text.match(/"[A2-9TJQK][oecp][ab]"/g).map((x) => x.slice(1, -1)));
    for (const c of seen) assert.ok(mine.has(c), `assento ${seat} viu ${c}`);
  }
  assert.equal(P.getView(m, 1).legal.claim, false);
  const { blocked, ...rest } = P.getView(m, null).legal;
  assert.deepEqual([blocked, Object.keys(rest).filter((k) => rest[k])], [{}, []]);
  assert.deepEqual(P.getView(m, 2).hand.counts, [9, 9, 9]);
  // os outros não recebem nem a pista de que a carta serve para alguém
  const claims = (v) => JSON.stringify(v).includes('claim":true');
  assert.deepEqual([0, 1, 2, null].map((s) => claims(P.getView(m, s))), [true, false, false, false]);
});

test('fim da rodada mostra só a mão de quem bateu', () => {
  const m = rig([QUASE, RUIM2], { top: ['Jcb'] });
  good(P.draw(m, 0, 'monte')); good(P.knock(m, 0));
  const text = JSON.stringify(P.getView(m, null));
  assert.ok(text.includes('Jcb'));
  for (const c of RUIM2) assert.ok(!text.includes(c), c);
});

test('a visão traz a mão arrumada só para o dono', () => {
  const m = rig([QUASE, RUIM2]);
  const g = P.getView(m, 0).hand.groups;
  assert.equal(g.melds.length, 2);
  assert.deepEqual(g.partials, [ids('9cb Tcb')]);
  assert.deepEqual(g.order.slice().sort(), QUASE.slice().sort());
  assert.equal(P.getView(m, null).hand.groups, undefined);
});

test('partida: vai até as vitórias combinadas e o carteador roda', () => {
  const m = P.createMatch({ n: 3, target: 2, firstDealer: 2 });
  const dealers = [];
  for (let i = 0; i < 2; i++) {
    good(P.startHand(m, seededRng(i + 1)));
    dealers.push(m.hand.dealer);
    const h = m.hand;
    h.cards[0] = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Jcb Kpa');
    h.turn = 0; h.step = 'discard'; h.taken = null;
    const ev = good(P.knock(m, 0)).events;
    assert.equal(ev.some((e) => e.type === 'matchEnd'), i === 1);
  }
  assert.deepEqual(dealers, [2, 0]);
  assert.equal(m.phase, 'matchOver');
  assert.equal(m.winnerTeam, 0);
  assert.deepEqual(m.score, [2, 0, 0]);
  bad(P.startHand(m), /já terminou/i);
  bad(P.draw(m, 0, 'monte'), /rodada já acabou/i);
});

test('milhares de jogadas aleatórias: as 104 cartas nunca somem nem se repetem, inclusive após salvar', () => {
  for (let seed = 1; seed <= 18; seed++) {
    const rng = seededRng(seed);
    const n = 2 + (seed % 5);
    let m = P.createMatch({ n, target: 1, firstDealer: 0 });
    good(P.startHand(m, rng));
    for (let k = 0; k < 420 && m.phase === 'playing'; k++) {
      const s = m.hand.turn;
      const claimer = [...Array(n).keys()].find((i) => P.legalActions(m, i).claim || P.legalActions(m, i).knock);
      if (claimer !== undefined) { good(P.knock(m, claimer)); break; }
      if (m.hand.step === 'draw') good(P.draw(m, s, m.hand.lixo.length && rng(3) === 0 ? 'lixo' : 'monte', rng));
      else {
        const opts = m.hand.cards[s].filter((c) => !P.legalActions(m, s).blocked[c]);
        good(P.discard(m, s, opts[rng(opts.length)]));
      }
      assert.deepEqual(allCards(m), FULL);
      assert.ok(m.hand.cards.every((c, i) => c.length === (i === m.hand.turn && m.hand.step === 'discard' ? 10 : 9)));
      if (k % 40 === 0) m = JSON.parse(JSON.stringify(m));
    }
  }
});
