'use strict';
// 1.23: quem foi ofuscado pela Reflexão continua podendo usar as habilidades dele.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(123);
const ok = (r) => { assert.ok(r.ok, r.error); return r; };
// Seirios (0) ofusca o assento 1, que tem a vez em seguida
const dazzled = (owner, cards = [['3p', 'Kc', '6o'], ['4e', '5c', '6e']], mode = '1v1') => {
  const m = forcedHand({ mode, cards: mode === '2v2' ? cards : cards, vira: '7o', mao: 0 });
  AB.applyOwners(m, mode === '2v2' ? { 0: 'guerreiro', 1: owner, 2: 'brena', 3: 'dalia' } : { 0: 'guerreiro', 1: owner });
  ok(AB.useAbility(m, 0, 'reflexao', { target: 1 }, rng));
  play(m, 0, '6o');
  assert.ok(E.isBlind(m, 1));
  return m;
};
const OWN = ['index', 'oldCard', 'newCard', 'copy', 'card', 'tier', 'gave', 'got', 'rebound', 'echo'];

test('ofuscado usa as habilidades dele (antes: "não consegue se concentrar")', () => {
  const m = dazzled('maga');
  for (const id of ['gota_fogo', 'relampago', 'fluxo_gelo']) assert.equal(AB.blockReason(m, 1, id), null, id);
  const st = AB.status(m, 1, 'gota_fogo');
  assert.equal(st.usable, true);
  const r = ok(AB.useAbility(m, 1, 'gota_fogo', { target: 0 }, rng));
  assert.equal(m.hand.cards[0].length, 1, 'queimou uma carta do Seirios');
  assert.equal(r.data.blindHand, undefined, 'a mão dele não mudou: nada a esconder');
  assert.ok(E.isBlind(m, 1), 'continua ofuscado: a próxima jogada segue às cegas');
  assert.equal(E.getView(m, 1).hand.myCards, null);
  // e joga às cegas normalmente; depois volta a ver
  ok(E.playCard(m, 1, { index: 0 }));
  assert.ok(!E.isBlind(m, 1));
});

test('ofuscado mexendo na própria mão: não descobre qual carta entrou nem onde', () => {
  // Carta na Manga às cegas: pela posição, nunca pelo nome
  const k = dazzled('cartomante');
  assert.match(AB.useAbility(k, 1, 'manga', { cardId: '4e' }, rng).error, /às cegas/);
  const r = ok(AB.useAbility(k, 1, 'manga', { index: 0 }, rng));
  assert.equal(r.data.blindHand, true);
  for (const f of OWN) assert.equal(r.data[f], undefined, `a resposta não conta ${f}`);
  assert.equal(k.hand.cards[1].length, 3);
  assert.equal(E.getView(k, 1).hand.myCards, null, 'continua sem ver as cartas');
  // Mãos Fantasmas: a carta roubada também fica escondida
  const g = dazzled('cartomante');
  const f = ok(AB.useAbility(g, 1, 'maos_fantasmas', { target: 0 }, rng));
  assert.equal(f.data.blindHand, true);
  assert.equal(f.data.card, undefined);
  assert.equal(g.hand.cards[1].length, 4);
  // Moldar Sombras: ele sabe em que carta transformou (escolheu), mas não em que posição ela ficou
  const s = dazzled('andarilho');
  const mo = ok(AB.useAbility(s, 1, 'moldar', { index: 2, toCard: '4o' }, rng));
  assert.equal(mo.data.blindHand, true);
  assert.equal(mo.data.index, undefined);
  assert.ok(s.hand.cards[1].includes('4o'));
  assert.equal(E.getView(s, 1).hand.myForged, null, 'nem a marca da sombra aparece enquanto ofuscado');
  // depois da jogada às cegas ele volta a ver tudo
  ok(E.playCard(s, 1, { index: 0 }));
  assert.equal(E.getView(s, 1).hand.myCards.length, 2);
});

test('ofuscado com a mão mexida: as cartas trocam de lugar (posição decorada não vale)', () => {
  let moved = 0;
  for (let i = 0; i < 40; i++) {
    const m = dazzled('andarilho');
    const before = m.hand.cards[1].slice();
    ok(AB.useAbility(m, 1, 'moldar', { index: 0, toCard: '4o' }, C.seededRng(i)));
    const now = m.hand.cards[1];
    assert.deepEqual(now.slice().sort(), ['4o', before[1], before[2]].sort());
    if (now.indexOf('4o') !== 0) moved++;
  }
  assert.ok(moved > 15, `a carta moldada muda de lugar (${moved}/40)`);
});

test('IA: bot ofuscado também usa habilidades (só as que não escolhem uma carta dele)', () => {
  const used = new Set();
  const owners = ['maga', 'elfo', 'lupina', 'berserk', 'cartomante', 'andarilho', 'guerreiro', 'brena', 'tovin', 'oren', 'dalia', 'dara'];
  for (let i = 0; i < 240; i++) {
    const who = owners[i % owners.length];
    const m = dazzled(who, [['3p', 'Kc', '6o', 'Ae'], ['4e', '5c', '6e', 'Ap'], ['7e', 'Qo', 'Je', '2c'], ['5o', '6c', 'Ko', '3e']].map((h) => h.slice(0, 3)), '2v2');
    const view = E.getView(m, 1);
    assert.equal(view.hand.myCards, null);
    const sts = AB.abilitiesForBot(m.owners[1]).map((a) => AB.status(m, 1, a.id));
    let want;
    assert.doesNotThrow(() => { want = AI.decideAbility(view, { botId: who, difficulty: ['easy', 'normal', 'hard', 'pro'][i % 4] }, sts); }, who);
    if (!want) continue;
    assert.ok(!['manga', 'moldar', 'falsificacao'].includes(want.ability), `${who}: ${want.ability}`);
    assert.equal(want.cardId, undefined);
    ok(AB.useAbility(m, 1, want.ability, want, C.seededRng(i)));
    used.add(want.ability);
  }
  assert.ok(used.size >= 4, `várias habilidades usadas às cegas: ${[...used].join(', ')}`);
});
