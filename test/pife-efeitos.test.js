'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { P, ids, QUASE, RUIM, RUIM2, RUIM3, start, rig, whole, good, bad, seededRng } = require('./pife-helpers');

const COM8 = RUIM.map((c) => (c === '8oa' ? '8ca' : c)); // tem a carta que falta ao QUASE
const view = (m, s) => P.getView(m, s);
/** Compra do monte e descarta a primeira carta que puder. */
function turn(m, card = null) {
  const s = m.hand.turn;
  good(P.draw(m, s, 'monte'));
  const c = card || m.hand.cards[s].find((x) => !view(m, s).legal.blocked[x]);
  good(P.discard(m, s, c));
  return c;
}

test('gelo: por uma volta ninguém pega do lixo nem bate com descarte; derrete quando a vez volta', () => {
  const m = rig([COM8, QUASE, RUIM2], { lixo: ids('Aca'), top: ids('Kcb 3pb 6eb') });
  m.hand.fx.ice = { by: 0, until: m.hand.turnNo + 3 };
  assert.equal(view(m, 0).legal.takeDiscard, false);
  assert.equal(view(m, 0).legal.monte, true);
  bad(P.draw(m, 0, 'lixo'), /congelado/);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '8ca'));
  assert.equal(view(m, 1).legal.claim, false, 'o 8 daria a batida, mas o lixo está congelado');
  bad(P.knock(m, 1), /não dá para bater/i);
  assert.equal(view(m, 1).hand.ice.left, 2);
  turn(m); turn(m);
  assert.equal(m.hand.turn, 0);
  assert.equal(view(m, 0).hand.ice, null);
  assert.equal(view(m, 0).legal.takeDiscard, true);
});

test('lixo encharcado: ninguém pega, mas dá para bater com o descarte', () => {
  const m = rig([RUIM, QUASE, RUIM2], { lixo: ids('8ca'), lastSeat: 2, turn: 0 });
  m.hand.fx.soaked = { by: 2, until: m.hand.turnNo + 3 };
  bad(P.draw(m, 0, 'lixo'), /encharcado/);
  assert.equal(view(m, 1).legal.claim, true);
  good(P.knock(m, 1));
  assert.equal(m.score[1], 1);
});

test('ofuscado: não pega do lixo nem bate com descarte até o fim da próxima vez dele', () => {
  const m = rig([RUIM, QUASE, RUIM2], { lixo: ids('8ca'), lastSeat: 0, turn: 1 });
  m.hand.fx.blind[1] = { by: 0 };
  assert.deepEqual(view(m, 2).hand.blinded, [1]);
  assert.equal(view(m, 1).legal.takeDiscard, false);
  assert.equal(view(m, 1).legal.claim, false);
  bad(P.draw(m, 1, 'lixo'), /ofuscado/);
  turn(m, 'Kpa');
  assert.deepEqual(view(m, 2).hand.blinded, [], 'passou a vez dele');
});

test('ofuscado ainda bate com o que comprou do monte', () => {
  const m = rig([QUASE, RUIM], { top: ids('8ca') });
  m.hand.fx.blind[0] = { by: 1 };
  good(P.draw(m, 0, 'monte'));
  assert.equal(view(m, 0).legal.knock, true);
});

test('ordens: comprar do monte, pegar do lixo e devolver o que comprou', () => {
  const lixo = ids('Aca');
  let m = rig([RUIM, RUIM2], { lixo, lastSeat: 1 });
  m.hand.fx.orders[0] = { by: 1, order: 'monte', via: 'ordem' };
  bad(P.draw(m, 0, 'lixo'), /ordem/i);
  turn(m);
  assert.deepEqual(view(m, 0).hand.orders, [], 'a ordem acaba com a vez');

  m = rig([RUIM, RUIM2], { lixo, lastSeat: 1 });
  m.hand.fx.orders[0] = { by: 1, order: 'lixo', via: 'ordem' };
  assert.deepEqual([view(m, 0).legal.monte, view(m, 0).legal.takeDiscard], [false, true]);
  bad(P.draw(m, 0, 'monte'), /ordem/i);
  good(P.draw(m, 0, 'lixo'));

  m = rig([RUIM, RUIM2], { lixo, lastSeat: 1, top: ids('Jca') });
  m.hand.fx.orders[0] = { by: 1, order: 'devolver', via: 'persuasao' };
  bad(P.draw(m, 0, 'lixo'), /ordem/i);
  good(P.draw(m, 0, 'monte'));
  bad(P.discard(m, 0, '2ea'), /ordem/i);
  assert.deepEqual(Object.keys(view(m, 0).legal.blocked).sort(), RUIM.slice().sort());
  good(P.discard(m, 0, 'Jca'));
});

test('ordem de pegar do lixo cai quando não dá para cumprir', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('Aca') });
  m.hand.fx.orders[0] = { by: 1, order: 'lixo', via: 'ordem' };
  m.hand.fx.ice = { by: 1, until: m.hand.turnNo + 1 };
  assert.equal(view(m, 0).legal.monte, true);
  good(P.draw(m, 0, 'monte'));
});

test('marca: o descarte do marcado fica reservado, mesmo coberto, até a próxima compra de quem marcou', () => {
  const m = rig([COM8, QUASE, RUIM2, RUIM3], { top: ids('Aca 9oa') });
  m.hand.fx.marks[0] = { by: 3 };
  good(P.draw(m, 0, 'monte'));
  const r = good(P.discard(m, 0, '8ca'));
  assert.equal(r.events[0].reserved, 3);
  assert.deepEqual(view(m, 1).hand.reserved, [{ card: '8ca', for: 3 }]);
  assert.deepEqual(view(m, 1).hand.marks, []);
  assert.equal(view(m, 1).legal.claim, false, 'está reservado para outro');
  bad(P.draw(m, 1, 'lixo'), /marcad/);
  turn(m); turn(m);
  assert.equal(m.hand.turn, 3);
  assert.notEqual(m.hand.lixo.at(-1), '8ca');
  assert.equal(view(m, 3).legal.reserved, '8ca');
  const d = good(P.draw(m, 3, 'reserva'));
  assert.deepEqual([d.events[0].from, d.events[0].card], ['lixo', '8ca']);
  assert.ok(m.hand.cards[3].includes('8ca') && !m.hand.lixo.includes('8ca'));
  bad(P.discard(m, 3, '8ca'), /acabou de pegar/);
  whole(m);
});

test('marca: a reserva acaba quando o dono compra outra coisa', () => {
  const m = rig([RUIM, RUIM2, RUIM3], { lixo: ids('Aca'), lastSeat: 2 });
  m.hand.fx.reserved = [{ card: 'Aca', for: 0 }];
  good(P.draw(m, 0, 'monte'));
  assert.deepEqual(view(m, 0).hand.reserved, []);
});

test('carta molhada: não pode ser descartada por 2 voltas; só o dono sabe qual é', () => {
  const m = rig([RUIM, RUIM2], { turn: 1 });
  m.hand.fx.wet[0] = { by: 1, card: '2ea', until: m.hand.turnNo + 4 };
  assert.deepEqual(view(m, 1).hand.wet, [{ target: 0, by: 1, left: 4 }]);
  assert.equal(view(m, 0).hand.myWet, '2ea');
  assert.ok(!JSON.stringify(view(m, 1)).includes('2ea'));
  for (let i = 0; i < 2; i++) {
    turn(m);
    good(P.draw(m, 0, 'monte'));
    bad(P.discard(m, 0, '2ea'), /encharcada/);
    assert.equal(view(m, 0).legal.blocked['2ea'], 'molhada');
    good(P.discard(m, 0, m.hand.cards[0].find((c) => c !== '2ea')));
  }
  turn(m);
  good(P.draw(m, 0, 'monte'));
  good(P.discard(m, 0, '2ea'));
});

test('descarte engolido: some do jogo e volta quando o monte acaba', () => {
  const m = rig([COM8, QUASE], { lixo: ids('Aca 2cb') });
  m.hand.fx.swallow = 0;
  good(P.draw(m, 0, 'monte'));
  const r = good(P.discard(m, 0, '8ca'));
  assert.equal(r.events[0].swallowed, true);
  assert.deepEqual(m.hand.lixo, ids('Aca 2cb'));
  assert.equal(m.hand.lastDiscard, null);
  assert.equal(view(m, 1).legal.claim, false);
  whole(m);
  m.hand.fx.gone.push(...m.hand.monte.splice(0));
  const again = good(P.draw(m, 1, 'monte', seededRng(1)));
  assert.equal(again.events[0].type, 'reshuffle');
  assert.deepEqual(m.hand.fx.gone, []);
  whole(m);
});

test('jogada dupla: descarta, compra do monte e descarta de novo antes de passar a vez', () => {
  const m = rig([RUIM, QUASE, RUIM2], { lixo: ids('Aca'), lastSeat: 2 });
  m.hand.fx.double = 0;
  const no = m.hand.turnNo;
  good(P.draw(m, 0, 'lixo')); good(P.discard(m, 0, '2ea'));
  assert.deepEqual([m.hand.turn, m.hand.step, m.hand.turnNo], [0, 'draw', no]);
  assert.equal(view(m, 0).hand.again, true);
  assert.equal(view(m, 0).legal.takeDiscard, false, 'não pega de volta o próprio descarte');
  bad(P.draw(m, 0, 'lixo'), /segunda compra/);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '4pa'));
  assert.deepEqual([m.hand.turn, m.hand.step, view(m, 1).hand.again], [1, 'draw', false]);
  assert.equal(m.hand.cards[0].length, 9);
});

test('escolher entre 3 do monte: só o dono vê, fica com uma e as outras vão para o fundo', () => {
  const m = rig([RUIM, QUASE], { lixo: ids('8cb'), lastSeat: 0, top: ids('Aca 3pb 6eb') });
  const h = m.hand;
  h.fx.peek = { seat: 0, from: 'monte', cards: h.monte.splice(-3) }; h.step = 'pick';
  assert.deepEqual(P.pendingActors(m), { kind: 'play', step: 'pick', seats: [0] });
  assert.deepEqual(view(m, 0).hand.peek.cards.slice().sort(), ids('3pb 6eb Aca'));
  assert.equal(view(m, 0).legal.pick, true);
  assert.equal(view(m, 1).hand.peek, undefined);
  assert.ok(!/3pb|6eb|Aca/.test(JSON.stringify(view(m, 1))));
  assert.equal(view(m, 1).legal.claim, true, 'os outros ainda podem bater com o descarte');
  bad(P.draw(m, 0, 'monte'), /escolha/i);
  bad(P.pick(m, 1, 'Aca'), /sua vez/);
  bad(P.pick(m, 0, 'Kpb'), /três|3/);
  const r = good(P.pick(m, 0, '3pb'));
  assert.deepEqual(r.events, [{ type: 'draw', seat: 0, from: 'monte', via: 'manga' }]);
  assert.deepEqual([h.step, h.drawn, h.fx.peek], ['discard', '3pb', null]);
  assert.deepEqual(h.monte.slice(0, 2).sort(), ids('6eb Aca'));
  whole(m);
});

test('passar cartas: todos escolhem ao mesmo tempo e elas andam para o próximo', () => {
  const m = rig([RUIM, QUASE, RUIM2], { lixo: ids('8ca'), lastSeat: 2 });
  m.hand.fx.passing = { by: 0, via: 'pancada', count: 2, picks: {} }; m.hand.step = 'pass';
  m.hand.picks = [{ seat: 1, card: 'Kpa' }];
  assert.deepEqual(P.pendingActors(m).seats, [0, 1, 2]);
  assert.equal(view(m, 1).legal.pass, 2);
  assert.equal(view(m, 1).legal.claim, false, 'ninguém bate enquanto as cartas passam');
  bad(P.draw(m, 0, 'monte'), /passar/);
  bad(P.pass(m, 0, ids('2ea')), /2 cartas/);
  bad(P.pass(m, 0, ids('2ea 2ea')), /2 cartas/);
  bad(P.pass(m, 0, ids('2ea Kpa')), /sua mão/);
  bad(P.pass(m, 0, 'x'), /2 cartas/);
  good(P.pass(m, 1, ids('Kpa 9cb')));
  bad(P.pass(m, 1, ids('Kpa 9cb')), /já escolheu/);
  assert.deepEqual(P.pendingActors(m).seats, [0, 2]);
  assert.deepEqual(view(m, 0).hand.pass, { by: 0, via: 'pancada', count: 2, done: [1] });
  assert.ok(!JSON.stringify(view(m, 0)).includes('9cb'));
  assert.deepEqual(view(m, 1).hand.myPass, ids('Kpa 9cb'));
  good(P.pass(m, 0, ids('2ea 4pa')));
  const r = good(P.pass(m, 2, ids('2pb 4eb')));
  assert.deepEqual(r.events.map((e) => e.type), ['passChoice', 'passed']);
  assert.ok(!/[oecp][ab]"/.test(JSON.stringify(r.events)), 'os eventos não dizem quais cartas');
  assert.deepEqual([m.hand.step, m.hand.turn, m.hand.fx.passing], ['draw', 0, null]);
  assert.ok(ids('2ea 4pa').every((c) => m.hand.cards[1].includes(c)));
  assert.ok(ids('Kpa 9cb').every((c) => m.hand.cards[2].includes(c)));
  assert.ok(ids('2pb 4eb').every((c) => m.hand.cards[0].includes(c)));
  assert.deepEqual(m.hand.picks, [], 'carta conhecida que mudou de mão deixa de ser conhecida');
  assert.deepEqual(view(m, 1).hand.myGot.slice().sort(), ids('2ea 4pa'));
  whole(m);
});

test('sentinela: só o dono recebe quais descartes dariam a batida a alguém', () => {
  const m = rig([COM8, QUASE, RUIM2], { top: ids('Jcb') });
  m.hand.fx.sentinels = [0];
  good(P.draw(m, 0, 'monte'));
  assert.deepEqual(view(m, 0).hand.sentinel.danger.slice().sort(), ids('8ca Jcb'));
  assert.deepEqual(view(m, 1).hand.sentinels, [0]);
  assert.equal(view(m, 1).hand.sentinel, undefined);
  m.hand.fx.blind[1] = { by: 0 };
  assert.deepEqual(view(m, 0).hand.sentinel.danger, [], 'ofuscado não bate com o descarte');
});

test('telepatia e raio: quem lê a mente vê a mão; o raio mostra só as cartas atingidas', () => {
  const m = rig([RUIM, QUASE, RUIM2]);
  m.hand.fx.spies = [{ by: 0, target: 1 }];
  m.hand.picks = [{ seat: 2, card: '2pb', via: 'relampago' }];
  const v = view(m, 0).hand;
  assert.deepEqual(v.visions.map((x) => [x.seat, x.kind, x.cards.length]), [[1, 'telepatia', 9]]);
  assert.deepEqual(view(m, 2).hand.visions, []);
  assert.deepEqual(view(m, 2).hand.watching, [{ by: 0, target: 1, kind: 'telepatia' }]);
  assert.ok(!view(m, 2).hand.myCards.some((c) => QUASE.includes(c)));
  assert.deepEqual(view(m, 1).hand.shown, [{ seat: 2, card: '2pb', origin: 2 }]);
});

test('carta moldada: aparece como a nova, com aviso para quem a vê, e volta ao que era quando o monte é refeito', () => {
  const m = rig([RUIM, QUASE], { turn: 0, step: 'draw' });
  m.hand.cards[0][0] = '8cc'; m.hand.fx.forged['8cc'] = { by: 0, via: 'moldar', was: '2ea' }; m.hand.origins['8cc'] = 0;
  assert.deepEqual(view(m, 0).hand.forged, { '8cc': 'moldar' });
  assert.deepEqual(view(m, 1).hand.forged, {});
  whole(m);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '8cc'));
  assert.deepEqual(view(m, 1).hand.forged, { '8cc': 'moldar' });
  assert.equal(view(m, 1).legal.claim, true);
  const r = good(P.knock(m, 1));
  assert.equal(r.ok, true);
  assert.deepEqual(view(m, 0).hand.result.forged, { '8cc': 'moldar' });

  const k = rig([RUIM, QUASE], { lixo: ids('8cb Aca') });
  k.hand.lixo.unshift('8cc'); k.hand.fx.forged['8cc'] = { by: 0, via: 'moldar', was: '3cb' };
  k.hand.monte.splice(k.hand.monte.indexOf('3cb'), 1);
  k.hand.fx.gone.push(...k.hand.monte.splice(0));
  good(P.draw(k, 0, 'monte', seededRng(2)));
  assert.deepEqual(k.hand.fx.forged, {});
  whole(k);
});

test('partida salva pela 1.24 (sem os campos novos) continua de onde parou', () => {
  const m = rig([RUIM, QUASE], { lixo: ids('8ca'), lastSeat: 0, turn: 1 });
  delete m.hand.fx; delete m.uses; delete m.cracks;
  const old = JSON.parse(JSON.stringify(m));
  P.ensure(old);
  assert.equal(view(old, 1).legal.claim, true);
  good(P.draw(old, 1, 'monte'));
  const idle = P.createMatch({ n: 2 });
  P.ensure(idle);
  assert.equal(idle.hand, null);
});

test('rodada nova começa sem efeito nenhum', () => {
  const m = start(3);
  m.hand.fx.ice = { by: 0, until: 99 }; m.hand.fx.blind[1] = { by: 0 };
  m.phase = 'handOver';
  good(P.startHand(m));
  assert.equal(view(m, 0).hand.ice, null);
  assert.deepEqual(view(m, 0).hand.blinded, []);
});

test('o assento 0 aparece nas listas de efeitos como qualquer outro', () => {
  const m = rig([RUIM, QUASE]);
  Object.assign(m.hand.fx, { blind: { 0: { by: 1 } }, marks: { 0: { by: 1 } }, mirrors: { 0: 1, 1: 0 }, wet: { 0: { by: 1, card: '2ea', until: 99 } } });
  const h = view(m, 1).hand;
  assert.deepEqual(h.blinded, [0]);
  assert.deepEqual(h.marks, [{ target: 0, by: 1 }]);
  assert.deepEqual(h.mirrors, [{ seat: 0, left: 1 }]);
  assert.equal(h.wet[0].target, 0);
  m.hand.fx.passing = { by: 0, via: 'martelada', count: 1, picks: {} }; m.hand.step = 'pass';
  good(P.pass(m, 0, ids('2ea')));
  assert.deepEqual(view(m, 1).hand.pass.done, [0]);
});
