'use strict';
// Pife no navegador: ordem e lugar das cartas na mão, lugares em volta da mesa e textos da rodada.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const E = require('../server/pife/engine');
const { seededRng } = require('../server/truco/cards');

const mod = (rel) => import(pathToFileURL(path.join(__dirname, '..', 'public', rel)).href);

// largura × altura de celulares, tablets e computadores
const SCREENS = [[320, 568], [360, 740], [390, 844], [430, 932], [600, 960], [601, 900], [768, 1024], [820, 1180], [667, 375], [844, 390], [932, 430], [1024, 768], [1280, 720], [1366, 768], [1920, 1080], [2560, 1080]];

test('a ordem que o jogador montou é mantida e a carta nova entra no fim', async () => {
  const { mergeOrder } = await mod('js/pife-hand.js');
  assert.deepEqual(mergeOrder(['7ca', '2oa', 'Kpb'], ['2oa', '7ca', 'Kpb', 'Tea']), ['7ca', '2oa', 'Kpb', 'Tea']);
  assert.deepEqual(mergeOrder(['7ca', '2oa', 'Kpb', 'Tea'], ['2oa', 'Kpb', 'Tea']), ['2oa', 'Kpb', 'Tea'], 'a descartada sai');
  assert.deepEqual(mergeOrder([], ['Kpb', 'Tea']), ['Kpb', 'Tea']);
});

test('as duas cópias da mesma carta são cartas diferentes na mão', async () => {
  const { mergeOrder, moveCard } = await mod('js/pife-hand.js');
  assert.deepEqual(mergeOrder(['7cb', '7ca'], ['7ca', '7cb']), ['7cb', '7ca']);
  assert.deepEqual(moveCard(['7ca', '2oa', '7cb'], '7cb', 0), ['7cb', '7ca', '2oa']);
});

test('mover uma carta muda só o lugar dela', async () => {
  const { moveCard } = await mod('js/pife-hand.js');
  const o = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveCard(o, 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveCard(o, 'd', 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveCard(o, 'b', 99), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveCard(o, 'x', 0), o, 'carta que não está na mão');
  assert.deepEqual(o, ['a', 'b', 'c', 'd'], 'não altera a lista recebida');
});

test('a mão cabe em qualquer tela, com o canto de cada carta à mostra', async () => {
  const { layoutHand } = await mod('js/pife-hand.js');
  for (const [vw, vh] of SCREENS) {
    for (let n = 1; n <= 10; n++) {
      const l = layoutHand(n, vw, vh);
      const at = `${vw}x${vh}, ${n} cartas`;
      assert.equal(l.slots.length, n, at);
      assert.ok(l.width <= vw - 8, `${at}: largura ${l.width}`);
      assert.ok(l.height <= vh * 0.42, `${at}: altura ${l.height}`);
      l.slots.forEach((s, i) => {
        // a carta gira em volta do meio da base: os cantos de cima também têm de caber
        const a = s.rot * Math.PI / 180, mid = s.x + l.cw / 2;
        const xs = [-1, 1].flatMap((k) => [0, l.ch].map((up) => mid + k * l.cw / 2 * Math.cos(a) + up * Math.sin(a)));
        assert.ok(Math.min(...xs) >= -0.01 && Math.max(...xs) <= l.width + 0.01, `${at}: carta ${i} vai de ${Math.min(...xs).toFixed(0)} a ${Math.max(...xs).toFixed(0)} em ${l.width}`);
        const next = l.slots[i + 1];
        if (next && next.row === s.row) assert.ok(next.x - s.x >= Math.max(l.cw * 0.32, 26), `${at}: só ${(next.x - s.x).toFixed(0)} px da carta ${i}`);
      });
    }
  }
});

test('no celular a mão usa duas fileiras sem partir um jogo de três', async () => {
  const { layoutHand } = await mod('js/pife-hand.js');
  for (const n of [9, 10]) {
    const { slots } = layoutHand(n, 390, 844);
    assert.equal(new Set(slots.map((s) => s.row)).size, 2);
    for (const g of [0, 3, 6]) assert.equal(new Set(slots.slice(g, g + 3).map((s) => s.row)).size, 1, `jogo que começa na carta ${g}`);
  }
  assert.equal(new Set(layoutHand(10, 1280, 720).slots.map((s) => s.row)).size, 1);
});

test('soltar uma carta sobre um lugar acha esse lugar', async () => {
  const { layoutHand, slotAt } = await mod('js/pife-hand.js');
  for (const [vw, vh] of SCREENS) {
    const l = layoutHand(10, vw, vh);
    l.slots.forEach((s, i) => assert.equal(slotAt(l, s.x + l.cw / 2, s.y + l.ch / 2), i, `${vw}x${vh}, lugar ${i}`));
    assert.equal(slotAt(l, -500, l.slots[0].y + l.ch / 2), 0);
    assert.equal(slotAt(l, 9999, 9999), 9);
  }
});

test('de 2 a 6 jogadores, cada um tem um lugar só dele em volta da mesa, com o rosto à vista', async () => {
  const { seatPlan, placeOf } = await mod('js/scene/pife.js');
  const { Camera } = await mod('js/scene/camera.js');
  const { seatWorld } = await mod('js/scene/actors.js');
  for (const [vw, vh] of SCREENS) {
    const portrait = vh > vw * 1.05;
    const cam = new Camera();
    if (portrait) cam.resize(260, (260 * vh) / vw, true); else cam.resize((270 * vw) / vh, 270, false);
    for (let n = 2; n <= 6; n++) {
      for (const overview of [false, true]) {
        const plan = seatPlan(n, overview);
        const at = `${vw}x${vh}, ${n} jogadores${overview ? ', espectador' : ''}`;
        assert.equal(plan.length, n, at);
        assert.equal(plan.filter((p) => p.rel === 'me').length, overview ? 0 : 1, at);
        const heads = plan.filter((p) => p.rel !== 'me').map((p) => {
          const w = placeOf(cam, p) || seatWorld(cam, p.rel);
          const at0 = cam.project(w.x, 0.05, w.z);
          return { x: at0.x, r: 0.055 * at0.s };
        }).sort((a, b) => a.x - b.x);
        for (const h of heads) assert.ok(h.x - h.r * 0.6 > 0 && h.x + h.r * 0.6 < cam.W, `${at}: rosto fora da tela (${h.x.toFixed(0)} de ${cam.W.toFixed(0)})`);
        for (let i = 1; i < heads.length; i++) assert.ok(heads[i].x - heads[i - 1].x >= heads[i].r + heads[i - 1].r, `${at}: rostos ${i - 1} e ${i} encostados`);
      }
    }
  }
});

test('a ordem dos lugares segue a ordem do jogo: quem joga depois de mim fica à direita', async () => {
  const { seatPlan, placeOf } = await mod('js/scene/pife.js');
  const { Camera } = await mod('js/scene/camera.js');
  const { seatWorld } = await mod('js/scene/actors.js');
  const cam = new Camera();
  cam.resize(480, 270, false);
  for (let n = 3; n <= 6; n++) {
    const xs = seatPlan(n, false).slice(1).map((p) => { const w = placeOf(cam, p) || seatWorld(cam, p.rel); return w.x / w.z; });
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] < xs[i - 1], `${n} jogadores: ${xs.map((x) => x.toFixed(2))}`);
  }
});

const names = ['Você', 'Dara', 'Oren'];
const nameOf = (i) => names[i];
function viewOf(m, seat, extra = {}) {
  const game = E.getView(m, seat);
  return { gameType: 'pife', n: m.n, status: 'playing', seats: names.map((name, index) => ({ index, name, kind: 'bot' })), you: { viewSeat: seat, canAct: true }, game, ...extra };
}
function rigged() {
  const m = E.createMatch({ n: 3, target: 3, firstDealer: 2 });
  E.startHand(m, seededRng(5));
  const h = m.hand;
  h.cards[0] = ['7ca', '7ea', '7oa', '4pa', '5pa', '6pa', 'Qoa', 'Koa', '2cb'];
  h.cards[1] = ['7cb', '9ea', '2oa', '4pb', 'Jpa', '6cb', 'Qea', '3ca', '8ob'];
  h.cards[2] = ['Tcb', '9eb', '2ob', '3pb', 'Jpb', '8cb', 'Qeb', '3cb', '8oa'];
  h.lixo = ['Aoa'];
  h.lastDiscard = { card: 'Aoa', seat: 2 };
  h.turn = 0; h.step = 'draw';
  h.monte = h.monte.filter((c) => ![...h.cards.flat(), ...h.lixo].includes(c));
  return m;
}

test('o aviso da mesa diz o que fazer em cada passo da vez', async () => {
  const { statusLine } = await mod('js/ui/pife-text.js');
  const m = rigged();
  assert.match(statusLine(viewOf(m, 0), nameOf), /bater/i, 'o ás de ouros fecha a mão');
  m.hand.lixo = ['9cb']; m.hand.lastDiscard = { card: '9cb', seat: 2 };
  assert.match(statusLine(viewOf(m, 0), nameOf), /compre do monte ou pegue/i);
  m.hand.lixo = []; m.hand.lastDiscard = null;
  assert.match(statusLine(viewOf(m, 0), nameOf), /compre do monte/i);
  assert.ok(!/lixo/i.test(statusLine(viewOf(m, 0), nameOf)), 'sem lixo, só dá para comprar do monte');
  E.draw(m, 0, 'monte');
  assert.match(statusLine(viewOf(m, 0), nameOf), /descart/i);
  assert.equal(statusLine(viewOf(m, 1, { you: { viewSeat: 1, canAct: true } }), (i) => ['Tovin', 'Você', 'Oren'][i]), 'Vez de Tovin');
});

test('o fim da rodada conta quem bateu e com que carta', async () => {
  const { knockLine } = await mod('js/ui/pife-text.js');
  assert.equal(knockLine({ winnerTeam: 0, how: 'vez', from: null, card: 'Aoa' }, nameOf), 'Você bateu!');
  assert.equal(knockLine({ winnerTeam: 1, how: 'lixo', from: 2, card: 'Tcb' }, nameOf), 'Dara bateu com o 10 de Copas de Oren!');
  assert.equal(knockLine({ winnerTeam: 1, how: 'fora', from: 0, card: 'Qeb' }, nameOf), 'Dara bateu fora da vez com a sua Dama de Espadas!');
  assert.equal(knockLine({ winnerTeam: 0, how: 'fora', from: 2, card: 'Aoa' }, nameOf), 'Você bateu fora da vez com o Ás de Ouros de Oren!');
});

test('mesas e jogos: sem jogo informado é Truco', async () => {
  const { gameOf, modeLabel, scoreLabel } = await mod('js/games.js');
  assert.equal(gameOf({}), 'truco');
  assert.equal(gameOf({ gameType: 'pife' }), 'pife');
  assert.equal(modeLabel({ mode: '2v2', n: 4 }), '2v2');
  assert.equal(modeLabel({ gameType: 'pife', mode: 'pife', n: 6 }), '6 lugares');
  assert.equal(scoreLabel({ score: [7, 3] }), 'Placar 7 × 3');
  const seats = names.map((name) => ({ name }));
  assert.equal(scoreLabel({ gameType: 'pife', seats, score: [0, 0, 0] }), 'Ninguém bateu ainda');
  assert.equal(scoreLabel({ gameType: 'pife', seats, score: [0, 2, 1] }), 'Na frente: Dara (2)');
  assert.equal(scoreLabel({ gameType: 'pife', seats, score: [2, 2, 1] }), 'Na frente: Você e Dara (2)');
});

test('fim da partida: o aviso fala com quem venceu', async () => {
  const { finishLine } = await mod('js/ui/pife-text.js');
  const nameOf = (i) => ['Você', 'Dara'][i];
  assert.equal(finishLine({ game: { winnerTeam: 0 } }, nameOf), 'Fim de jogo: você venceu!');
  assert.equal(finishLine({ game: { winnerTeam: 1 } }, nameOf), 'Fim de jogo: vitória de Dara');
  assert.equal(finishLine({ game: { winnerTeam: null } }, nameOf), 'Partida encerrada');
  assert.equal(finishLine({ game: null }, nameOf), 'Partida encerrada');
});

test('quem venceu e saiu continua sendo o vencedor, no lobby e na mesa', async () => {
  const { scoreLabel } = await mod('js/games.js');
  const { resultName } = await mod('js/ui/pife-text.js');
  const seats = [{ kind: 'human', name: 'Caio' }, { kind: 'empty' }, { kind: 'bot', name: 'Oren' }];
  const view = { gameType: 'pife', status: 'finished', seats, names: ['Ana', 'Beto', 'Oren'], score: [3, 3, 0] };
  const nameOf = (i) => ['Você', 'Lugar vago', 'Oren'][i];
  assert.equal(resultName(view, 0, nameOf), 'Ana', 'quem sentou depois não herda a vitória');
  assert.equal(resultName(view, 1, nameOf), 'Beto');
  assert.equal(resultName(view, 2, nameOf), 'Oren');
  assert.equal(resultName({ ...view, seats: [{ kind: 'human', name: 'Ana' }] }, 0, nameOf), 'Você', 'quem ficou ainda é você');
  assert.equal(resultName({ ...view, names: null }, 0, nameOf), 'Você');
  assert.equal(scoreLabel(view), 'Na frente: Ana e Beto (3)');
  assert.equal(scoreLabel({ ...view, names: null, score: [0, 1, 0] }), 'Na frente: Lugar 2 (1)', 'lugar que ficou vago no meio da partida');
});

test('descartar pede dois toques na própria vez: a carta levantada antes baixa ao comprar', async () => {
  const { keepPicked } = await mod('js/pife-hand.js');
  const cards = ['7ca', 'Qpa'];
  assert.equal(keepPicked('Qpa', cards, false, false), 'Qpa', 'esperando a vez');
  assert.equal(keepPicked('Qpa', cards, false, true), null, 'acabou de comprar');
  assert.equal(keepPicked('Qpa', cards, true, true), 'Qpa', 'escolhida para descartar');
  assert.equal(keepPicked('Kpa', cards, true, true), null, 'saiu da mão');
  assert.equal(keepPicked(null, cards, true, true), null);
});

test('mão nova é reconhecida mesmo com o mesmo número de rodada (partida reiniciada)', async () => {
  const { isNewHand } = await mod('js/pife-hand.js');
  const hand = 'Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa'.split(' ');
  assert.equal(isNewHand(hand, [...hand, '4ca']), false, 'comprou');
  assert.equal(isNewHand(hand, hand.slice(1)), false, 'descartou');
  assert.equal(isNewHand(hand, [...hand.slice(3), '2ca', '4ca', '6ca']), false, 'voltou depois de algumas vezes');
  assert.equal(isNewHand(hand, 'Aoa 2ea 3ea 6ea 6ca 6pa 9eb Teb Kea'.split(' ')), true);
  assert.equal(isNewHand([], hand), true);
});

test('botões: um para cada jogada possível, sempre na mesma ordem', async () => {
  const { actionList } = await mod('js/ui/pife-text.js');
  const show = (legal, extra = {}) => actionList({ phase: 'playing', hand: { lixo: ['4ca', 'Tcb'] } }, legal, { picked: null, canArrange: true, ...extra }).map((b) => (b.disabled ? `(${b.label})` : b.label));
  assert.deepEqual(show({}), ['Organizar']);
  assert.deepEqual(show({ claim: true }), ['BATER com 10♥']);
  assert.deepEqual(show({ play: true, draw: true, monte: true, takeDiscard: true }), ['Comprar', 'Pegar 10♥', 'Organizar']);
  assert.deepEqual(show({ play: true, draw: true, monte: true, takeDiscard: true, claim: true }), ['BATER com 10♥', 'Comprar']);
  assert.deepEqual(show({ play: true, discard: true }), ['(Descartar)', 'Organizar']);
  assert.deepEqual(show({ play: true, discard: true }, { picked: 'Kpa' }), ['Descartar K♣', 'Organizar']);
  assert.deepEqual(show({ play: true, discard: true, blocked: { Tcb: 'lixo' } }, { picked: 'Tcb' }), ['(Descartar 10♥)', 'Organizar'], 'a que veio do lixo não volta');
  assert.deepEqual(show({ play: true, discard: true, knock: true }), ['BATER!', '(Descartar)']);
  assert.deepEqual(show({}, { canArrange: false }), []);
});
