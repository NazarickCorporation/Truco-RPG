'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../server/pife/abilities');
const { P, ids, QUASE, RUIM, RUIM2, RUIM3, rig, whole, good, bad, seededRng } = require('./pife-helpers');

const COM8 = RUIM.map((c) => (c === '8oa' ? '8ca' : c));
const view = (m, s) => P.getView(m, s);
const use = (m, seat, id, params = {}) => A.useAbility(m, seat, id, params, seededRng(7));
const CARDS = /[A2-9TJQK][oecp][a-z]"/;

test('quem tem o quê: 2 ou 3 por aventureiro, os bots com as deles e a Substituição Total fora do Pife', () => {
  const has = Object.fromEntries(['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk'].map((a) => [a, A.forAvatar(a).map((x) => x.id)]));
  assert.deepEqual(has, {
    elfo: ['sentinela', 'marca', 'espelho'], guerreiro: ['reflexao', 'ordem'], lupina: ['pancada', 'comer_vira'], cartomante: ['manga', 'maos_fantasmas'],
    andarilho: ['moldar', 'extracao'], maga: ['gota_fogo', 'relampago', 'fluxo_gelo'], berserk: ['pancada_rapida', 'troca_rapida'],
  });
  const bots = Object.fromEntries(['dara', 'tovin', 'oren', 'brena', 'dalia', 'leni', 'maga'].map((b) => [b, A.forBot(b).map((x) => x.id)]));
  assert.deepEqual(bots, { dara: ['martelada'], tovin: ['manga'], oren: ['persuasao', 'falsificacao'], brena: ['cerveja', 'molhar_vira'], dalia: ['telepatia', 'substituicao'], leni: [], maga: has.maga });
  const names = Object.fromEntries(A.list().map((a) => [a.id, a.name]));
  assert.equal(names.comer_vira, 'Comer o Lixo');
  assert.equal(names.pancada_rapida, 'Jogada Dupla');
  assert.equal(names.molhar_vira, 'Molhar o Lixo');
  assert.equal(names.substituicao_total, undefined);
  for (const a of A.list()) assert.ok(a.text.length > 20 && !/vira\b|manilha|truco|mão de onze/i.test(a.text), `${a.id}: ${a.text}`);
});

test('só na própria vez, uma vez por rodada; Moldar Sombras e Falsificação, uma vez por partida', () => {
  const m = rig([RUIM, RUIM2]);
  bad(use(m, 1, 'espelho'), /sua vez/);
  good(use(m, 0, 'espelho'));
  bad(use(m, 0, 'espelho'), /já usou.*rodada/);
  assert.equal(A.usesLeft(m, 0, 'espelho'), 0);
  assert.equal(A.usesLeft(m, 1, 'espelho'), 1);
  good(use(m, 0, 'moldar', { cardId: '2ea', toCard: 'Kp' }));
  m.phase = 'handOver'; good(P.startHand(m)); m.hand.turn = 0;
  assert.equal(A.usesLeft(m, 0, 'espelho'), 1);
  good(use(m, 0, 'espelho'));
  bad(use(m, 0, 'moldar', { cardId: m.hand.cards[0][0], toCard: 'Kp' }), /já usou.*partida/);
  bad(use(m, 0, 'inventada'), /não existe/);
  m.phase = 'handOver';
  bad(use(m, 0, 'sentinela'), /acabou/);
});

test('Honestidade: com a Leni na mesa ninguém usa nada', () => {
  const m = rig([RUIM, RUIM2]);
  A.setHonesty(m, 'Leni');
  bad(use(m, 0, 'sentinela'), /Honestidade.*Leni/);
  assert.deepEqual([A.status(m, 0, 'sentinela').usable, A.status(m, 0, 'sentinela').sealed], [false, true]);
  A.setHonesty(m, null);
  good(use(m, 0, 'sentinela'));
});

test('ninguém é atacado duas vezes na mesma volta, venha de quem vier', () => {
  const m = rig([RUIM, RUIM2, QUASE]);
  good(use(m, 0, 'reflexao', { target: 1 }));
  bad(use(m, 0, 'cerveja', { target: 1 }), /já foi atacado/);
  assert.deepEqual(A.status(m, 0, 'cerveja').targets, [2]);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '2ea'));
  good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, '2pb'));
  bad(use(m, 2, 'gota_fogo', { target: 1 }), /já foi atacado/);
  good(use(m, 2, 'gota_fogo', { target: 0 }));
  good(P.draw(m, 2, 'monte')); good(P.discard(m, 2, 'Kpa'));
  good(use(m, 0, 'cerveja', { target: 1 }));
});

test('alvo inválido é recusado: a própria pessoa, fora da mesa ou nenhum', () => {
  const m = rig([RUIM, RUIM2, QUASE]);
  for (const target of [0, 3, -1, null, '1', 1.5]) bad(use(m, 0, 'telepatia', { target }), /adversário/);
  const two = rig([RUIM, RUIM2]);
  good(use(two, 0, 'telepatia', {}));
  assert.equal(two.hand.fx.spies[0].target, 1, 'com um adversário só, não precisa escolher');
});

test('Sentinela: avisa o dono, só ele, até o fim da rodada', () => {
  const m = rig([COM8, QUASE, RUIM2], { step: 'discard' });
  m.hand.cards[0].push(m.hand.monte.pop()); m.hand.drawn = m.hand.cards[0][9];
  const r = good(use(m, 0, 'sentinela'));
  assert.deepEqual(r.events, [{ type: 'ability', ability: 'sentinela', seat: 0, handNo: 1 }]);
  assert.ok(view(m, 0).hand.sentinel.danger.includes('8ca'));
  assert.equal(view(m, 1).hand.sentinel, undefined);
});

test('Marca: reserva o próximo descarte do alvo; em mesa de 2 não faz sentido', () => {
  const m = rig([RUIM, QUASE, COM8.map((c) => c.replace(/a$/, 'b')).map((c) => (c === '7pb' ? '7pa' : c))]);
  good(use(m, 0, 'marca', { target: 2 }));
  assert.deepEqual(view(m, 1).hand.marks, [{ target: 2, by: 0 }]);
  bad(use(rig([RUIM, RUIM2]), 0, 'marca', { target: 1 }), /mesa de 2/);
});

test('Espelho: devolve um ataque só, com o efeito em quem lançou', () => {
  const m = rig([RUIM, RUIM2, QUASE]);
  m.hand.fx.mirrors[1] = 1;
  const r = good(use(m, 0, 'reflexao', { target: 1 }));
  assert.deepEqual(r.events[0].reflected, { by: 1, left: 0 });
  assert.equal(r.events[0].victim, 0);
  assert.deepEqual(view(m, 2).hand.blinded, [0]);
  // o efeito devolvido vale a próxima vez dele também, não só o resto desta
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '2ea'));
  assert.deepEqual(view(m, 2).hand.blinded, [0]);
  good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, '2pb'));
  good(P.draw(m, 2, 'monte')); good(P.discard(m, 2, 'Kpa'));
  assert.equal(view(m, 0).legal.takeDiscard, false);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '4pa'));
  assert.deepEqual(view(m, 2).hand.blinded, []);
});

test('Espelho e ordem: a ordem devolvida vale na próxima vez de quem mandou', () => {
  const m = rig([RUIM, RUIM2], { step: 'draw', lixo: ids('Aca'), lastSeat: 1 });
  m.hand.fx.mirrors[1] = 1;
  good(P.draw(m, 0, 'monte'));
  good(use(m, 0, 'ordem', { target: 1, order: 'devolver' }));
  assert.deepEqual(view(m, 0).legal.blocked, {}, 'não prende a vez de agora');
  good(P.discard(m, 0, '2ea'));
  good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, '2pb'));
  bad(P.draw(m, 0, 'lixo'), /ordem/i);
  good(P.draw(m, 0, 'monte'));
  assert.equal(Object.keys(view(m, 0).legal.blocked).length, 9);
});

test('Ordem e Persuasão: as três ordens; outra é recusada', () => {
  for (const id of ['ordem', 'persuasao']) {
    for (const order of ['monte', 'lixo', 'devolver']) {
      const m = rig([RUIM, RUIM2, QUASE]);
      const r = good(use(m, 0, id, { target: 1, order }));
      assert.equal(r.events[0].order, order);
      assert.deepEqual(view(m, 2).hand.orders, [{ target: 1, by: 0, order, via: id }]);
    }
    const m = rig([RUIM, RUIM2, QUASE]);
    for (const order of ['pedir', null, undefined]) bad(use(m, 0, id, { target: 1, order }), /ordem/i);
    assert.equal(A.usesLeft(m, 0, id), 1, 'pedido recusado não gasta o uso');
    assert.deepEqual(A.status(m, 0, id).orders, ['monte', 'lixo', 'devolver']);
  }
});

test('Pancada e Martelada abrem a troca com o vizinho; só antes de comprar', () => {
  for (const [id, count] of [['pancada', 2], ['martelada', 1]]) {
    const m = rig([RUIM, RUIM2, QUASE]);
    const r = good(use(m, 0, id));
    assert.equal(r.events[0].count, count);
    assert.equal(view(m, 1).legal.pass, count);
    assert.equal(m.cracks, id === 'martelada' ? 1 : 0);
    for (let s = 0; s < 3; s++) good(P.pass(m, s, m.hand.cards[s].slice(0, count)));
    good(P.draw(m, 0, 'monte'));
    bad(use(m, 0, id === 'pancada' ? 'martelada' : 'pancada'), /antes de comprar/);
    whole(m);
  }
});

test('Comer o Lixo: a pilha some e o descarte da vez vai junto', () => {
  const m = rig([COM8, QUASE, RUIM2], { lixo: ids('Aca 3pb'), lastSeat: 2 });
  const r = good(use(m, 0, 'comer_vira'));
  assert.equal(r.events[0].count, 2);
  assert.deepEqual([m.hand.lixo, m.hand.lastDiscard], [[], null]);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '8ca'));
  assert.deepEqual(m.hand.lixo, []);
  assert.equal(view(m, 1).legal.claim, false);
  whole(m);
});

test('Carta na Manga: mostra 3 do monte só ao dono; a escolhida é a compra da vez', () => {
  const m = rig([RUIM, RUIM2], { top: ids('Aca 3pb 6eb') });
  const r = good(use(m, 0, 'manga'));
  assert.ok(!CARDS.test(JSON.stringify(r)), 'nem a resposta nem o evento dizem as cartas; elas vêm na visão do dono');
  assert.equal(m.hand.step, 'pick');
  good(P.pick(m, 0, '6eb'));
  assert.equal(view(m, 0).hand.myDrawn, '6eb');
  bad(use(m, 0, 'manga'), /já usou/);
  whole(m);
});

test('Carta na Manga com o monte no fim: o lixo volta embaralhado e nada se perde', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('Aca 3pb') });
  m.hand.lixo.unshift(...m.hand.monte.splice(1));
  good(use(m, 0, 'manga'));
  assert.equal(m.hand.fx.peek.cards.length, 3);
  assert.deepEqual(m.hand.lixo, ids('3pb'));
  whole(m);
});

test('Mãos Fantasmas: leva uma ao acaso e deixa a escolhida; o evento não diz quais', () => {
  const m = rig([RUIM, QUASE, RUIM2]);
  m.hand.picks = [{ seat: 0, card: '2ea' }];
  bad(use(m, 0, 'maos_fantasmas', { target: 1 }), /entregar/);
  bad(use(m, 0, 'maos_fantasmas', { target: 1, cardId: 'Aoa' }), /entregar/);
  const r = good(use(m, 0, 'maos_fantasmas', { target: 1, cardId: '2ea' }));
  assert.ok(!CARDS.test(JSON.stringify(r.events)));
  assert.ok(m.hand.cards[1].includes('2ea') && !m.hand.cards[0].includes('2ea'));
  assert.ok(QUASE.includes(r.data.got) && m.hand.cards[0].includes(r.data.got));
  assert.deepEqual(m.hand.cards.map((c) => c.length), [9, 9, 9]);
  assert.deepEqual(m.hand.picks, []);
  whole(m);
});

test('Mãos Fantasmas devolvidas com 10 cartas na mão: as contas fecham e o dono do espelho dá a que menos serve', () => {
  const m = rig([RUIM, QUASE], { top: ids('Aca') });
  m.hand.fx.mirrors[1] = 1;
  good(P.draw(m, 0, 'monte'));
  const r = good(use(m, 0, 'maos_fantasmas', { cardId: 'Aca' }));
  assert.equal(r.data.got, undefined, 'quem foi devolvido não ganha a carta que queria');
  assert.deepEqual(m.hand.cards.map((c) => c.length), [10, 9]);
  assert.ok(m.hand.cards[0].includes('Kpa'), 'o Kpa é a única solta do QUASE');
  whole(m);
});

test('Substituição: entrega a escolhida e leva uma ao acaso', () => {
  const m = rig([RUIM, QUASE]);
  bad(use(m, 0, 'substituicao'), /entregar/);
  const r = good(use(m, 0, 'substituicao', { cardId: '2ea', toCard: '5ca' }));
  assert.ok(QUASE.includes(r.data.got));
  assert.ok(m.hand.cards[1].includes('2ea'));
  const rng = seededRng(4);
  const got = new Set(Array.from({ length: 30 }, () => A.useAbility(rig([RUIM, QUASE]), 0, 'substituicao', { cardId: '2ea', toCard: '5ca' }, rng).data.got));
  assert.ok(got.size > 4, 'pedir uma carta não adianta: é sorteio');
  whole(m);
});

test('Moldar Sombras e Falsificação: vira qualquer carta, menos se deixar a batida pronta', () => {
  for (const id of ['moldar', 'falsificacao']) {
    const m = rig([RUIM, RUIM2]);
    for (const p of [{}, { cardId: '2ea' }, { cardId: '2ea', toCard: 'Xx' }, { cardId: 'Aob', toCard: 'Kp' }, { cardId: '2ea', toCard: '2e' }]) assert.equal(use(m, 0, id, p).ok, false, JSON.stringify(p));
    const r = good(use(m, 0, id, { cardId: '2ea', toCard: 'Kp' }));
    assert.ok(!CARDS.test(JSON.stringify(r.events)));
    const novo = m.hand.cards[0][0];
    assert.match(novo, /^Kp[c-z]$/);
    assert.deepEqual(view(m, 0).hand.forged, { [novo]: id });
    whole(m);
    good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, novo));
    assert.equal(m.hand.lixo.at(-1), novo);
  }
  const perto = rig([QUASE, RUIM], { step: 'draw' });
  bad(use(perto, 0, 'moldar', { cardId: 'Kpa', toCard: '8c' }), /batida pronta/);
  assert.equal(A.usesLeft(perto, 0, 'moldar'), 1);
  good(use(perto, 0, 'moldar', { cardId: 'Kpa', toCard: 'Tp' }));
  const dez = rig([QUASE, RUIM], { top: ids('4eb') });
  good(P.draw(dez, 0, 'monte'));
  bad(use(dez, 0, 'moldar', { cardId: '4eb', toCard: 'Jc' }), /batida pronta/);
  const comDescarte = rig([QUASE.map((c) => (c === 'Tcb' ? '2cb' : c)), RUIM], { lixo: ids('8ca'), lastSeat: 1 });
  bad(use(comDescarte, 0, 'moldar', { cardId: '2cb', toCard: 'Tc' }), /batida pronta/);
});

test('duas cartas moldadas na mesma forma continuam sendo cartas diferentes', () => {
  const m = rig([RUIM, RUIM2]);
  good(use(m, 0, 'moldar', { cardId: '2ea', toCard: 'Kp' }));
  good(use(m, 0, 'falsificacao', { cardId: '4pa', toCard: 'Kp' }));
  assert.equal(new Set(m.hand.cards[0]).size, 9);
  whole(m);
});

test('Extração: 3 cobertas do lixo, ao acaso, só para ele ver; a escolhida é a compra e todos veem qual foi', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('Aca 3pb 6eb 9oa Jca'), lastSeat: 1 });
  const r = good(use(m, 0, 'extracao'));
  assert.ok(!CARDS.test(JSON.stringify(r)));
  assert.equal(m.hand.step, 'pick');
  const { cards } = view(m, 0).hand.peek;
  assert.equal(new Set(cards).size, 3);
  assert.ok(cards.every((c) => ids('Aca 3pb 6eb 9oa').includes(c)), 'a de cima não entra');
  assert.equal(view(m, 1).hand.peek, undefined);
  whole(m);
  bad(P.pick(m, 0, 'Jca'), /3 cartas/);
  const d = good(P.pick(m, 0, cards[1]));
  assert.deepEqual(d.events, [{ type: 'draw', seat: 0, from: 'lixo', card: cards[1], origin: 1, via: 'extracao' }]);
  assert.equal(m.hand.lixo.length, 4);
  assert.deepEqual(m.hand.lixo, ids('Aca 3pb 6eb 9oa Jca').filter((c) => c !== cards[1]), 'as outras ficam onde estavam');
  assert.equal(m.hand.lastDiscard.card, 'Jca');
  bad(P.discard(m, 0, cards[1]), /acabou de pegar/);
  whole(m);
});

test('Extração: com pouco lixo oferece as que houver; congelado ou marcada para outro, não', () => {
  const m = rig([RUIM, RUIM2, QUASE], { lixo: ids('Aca 3pb 6eb') });
  m.hand.fx.reserved = [{ card: 'Aca', for: 2 }];
  good(use(m, 0, 'extracao'));
  assert.deepEqual(view(m, 0).hand.peek.cards, ids('3pb'));
  const frozen = rig([RUIM, RUIM2], { lixo: ids('Aca 3pb') });
  frozen.hand.fx.ice = { by: 1, until: frozen.hand.turnNo + 1 };
  bad(use(frozen, 0, 'extracao'), /congelado/);
  assert.match(A.status(rig([RUIM, RUIM2], { lixo: ids('Aca') }), 0, 'extracao').reason, /coberta/);
  const told = rig([RUIM, RUIM2], { lixo: ids('Aca 3pb 6eb') });
  told.hand.fx.orders[0] = { by: 1, order: 'lixo', via: 'ordem' };
  bad(use(told, 0, 'extracao'), /Por ordem, pegue a carta do lixo/);
  told.hand.fx.orders[0].order = 'monte';
  bad(use(told, 0, 'extracao'), /ordem/i);
});

test('Gota de Fogo: queima uma ao acaso e o alvo repõe do monte', () => {
  const m = rig([RUIM, QUASE], { top: ids('Aca') });
  const r = good(use(m, 0, 'gota_fogo'));
  assert.ok(!CARDS.test(JSON.stringify(r)));
  assert.equal(m.hand.cards[1].length, 9);
  assert.ok(m.hand.cards[1].includes('Aca'));
  assert.equal(m.hand.fx.gone.length, 1);
  assert.ok(QUASE.includes(m.hand.fx.gone[0]));
  whole(m);
});

test('Relâmpago: duas cartas ficam à vista de todos enquanto estiverem na mão', () => {
  const m = rig([RUIM, QUASE, RUIM2]);
  const r = good(use(m, 0, 'relampago', { target: 1 }));
  assert.equal(r.events[0].cards.length, 2);
  const shown = view(m, 2).hand.shown;
  assert.deepEqual(shown.map((x) => x.card).sort(), r.events[0].cards.slice().sort());
  assert.ok(shown.every((x) => x.seat === 1 && QUASE.includes(x.card)));
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '2ea')); good(P.draw(m, 1, 'monte')); good(P.discard(m, 1, shown[0].card));
  assert.equal(view(m, 2).hand.shown.length, 1);
});

test('Gelo e Molhar o Lixo: valem uma volta', () => {
  for (const [id, key] of [['fluxo_gelo', 'ice'], ['molhar_vira', 'soaked']]) {
    const m = rig([RUIM, RUIM2, QUASE], { lixo: ids('Aca') });
    good(use(m, 0, id));
    assert.deepEqual(view(m, 1).hand[key], { by: 0, left: 3 });
    assert.equal(view(m, 0).legal.takeDiscard, false);
  }
});

test('Jogada Dupla: uma jogada a mais nesta vez', () => {
  const m = rig([RUIM, RUIM2, QUASE]);
  good(P.draw(m, 0, 'monte'));
  good(use(m, 0, 'pancada_rapida'));
  good(P.discard(m, 0, '2ea'));
  assert.equal(m.hand.turn, 0);
  good(P.draw(m, 0, 'monte')); good(P.discard(m, 0, '4pa'));
  assert.equal(m.hand.turn, 1);
});

test('Troca Rápida: a de cima vai para o fundo do monte e entra outra, que ninguém bate fora da vez', () => {
  const m = rig([RUIM, QUASE], { lixo: ids('Aca Kcb'), lastSeat: 1, top: ids('8ca') });
  const r = good(use(m, 0, 'troca_rapida'));
  assert.deepEqual([r.events[0].old, r.events[0].card], ['Kcb', '8ca']);
  assert.deepEqual(m.hand.lixo, ids('Aca 8ca'));
  assert.equal(m.hand.monte[0], 'Kcb');
  assert.equal(view(m, 1).legal.claim, false);
  good(P.draw(m, 0, 'lixo'));
  whole(m);
  bad(use(rig([RUIM, QUASE]), 0, 'troca_rapida'), /lixo está vazio/);
});

test('Cerveja: molha uma carta que só o dono descobre qual é', () => {
  const m = rig([RUIM, QUASE, RUIM2]);
  const r = good(use(m, 0, 'cerveja', { target: 1 }));
  assert.ok(!CARDS.test(JSON.stringify(r)));
  assert.ok(QUASE.includes(view(m, 1).hand.myWet));
  assert.deepEqual(view(m, 0).hand.wet, [{ target: 1, by: 0, left: 6 }]);
});

test('Telepatia: mostra a mão do alvo só a quem leu', () => {
  const m = rig([RUIM, QUASE, RUIM2]);
  good(use(m, 0, 'telepatia', { target: 1 }));
  assert.deepEqual(view(m, 0).hand.visions[0].cards.slice().sort(), QUASE.slice().sort());
  assert.deepEqual(view(m, 2).hand.visions, []);
});

test('o estado de cada botão explica por que não dá para usar', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('Aca 3pb') });
  const s = A.status(m, 0, 'extracao');
  assert.deepEqual([s.usable, s.reason, s.uses, s.usesLeft, s.per, s.ask], [true, null, 1, 1, 'rodada', []]);
  assert.deepEqual(A.status(m, 0, 'moldar').ask, ['forge']);
  assert.match(A.status(m, 1, 'extracao').reason, /sua vez/);
  good(P.draw(m, 0, 'monte'));
  assert.match(A.status(m, 0, 'extracao').reason, /antes de comprar/);
});

test('por ordem de pegar do lixo, a manga não serve de fuga', () => {
  const m = rig([RUIM, RUIM2], { lixo: ids('Aca') });
  m.hand.fx.orders[0] = { by: 1, order: 'lixo', via: 'ordem' };
  bad(use(m, 0, 'manga'), /ordem/i);
});
