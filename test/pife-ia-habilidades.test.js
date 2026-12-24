'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../server/pife/abilities');
const BOT = require('../server/pife/bot');
const { decideAbility } = require('../server/pife/bot-abilities');
const { P, ids, QUASE, RUIM, RUIM2, RUIM3, rig, whole, good, seededRng } = require('./pife-helpers');

const COM8 = RUIM.map((c) => (c === '8oa' ? '8ca' : c));
const last = (n) => n - 1;
const decide = (m, s, difficulty = 'hard', rng = last) => BOT.decide(P.getView(m, s), { difficulty, rng });
const wants = (m, s, id, difficulty = 'hard') => decideAbility(P.getView(m, s), [A.status(m, s, id)].filter((x) => x.usable), { difficulty, rng: last });
const later = (m, laps) => { m.hand.turnNo += laps * m.n; return m; };

test('o bot joga os passos novos: escolhe a melhor das 3 e passa as que menos servem', () => {
  const m = rig([QUASE, RUIM], { top: ids('Aca 8ca 6eb') });
  good(A.useAbility(m, 0, 'manga'));
  assert.deepEqual(decide(m, 0), { type: 'pick', cardId: '8ca' });
  const p = rig([ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Kpa 7eb'), RUIM]);
  good(A.useAbility(p, 0, 'pancada'));
  const d = decide(p, 0);
  assert.equal(d.type, 'pass');
  assert.ok(d.cards.length === 2 && d.cards.every((c) => ids('9cb Kpa 7eb').includes(c)), String(d.cards));
  assert.equal(decide(p, 1).type, 'pass', 'quem não está na vez também passa');
});

test('o bot obedece aos bloqueios: ordem, carta reservada e carta molhada', () => {
  const m = rig([RUIM, QUASE], { lixo: ids('Aca'), lastSeat: 1 });
  m.hand.fx.orders[0] = { by: 1, order: 'lixo', via: 'ordem' };
  assert.deepEqual(decide(m, 0), { type: 'draw', from: 'lixo' });
  const r = rig([QUASE.map((c) => (c === 'Kpa' ? 'Kob' : c)), RUIM, RUIM2], { lixo: ids('8ca Aca'), lastSeat: 2 });
  r.hand.fx.reserved = [{ card: '8ca', for: 0 }];
  assert.deepEqual(decide(r, 0), { type: 'draw', from: 'reserva' });
  const w = rig([QUASE, RUIM], { top: ids('Qea') });
  good(P.draw(w, 0, 'monte'));
  w.hand.fx.wet[0] = { by: 1, card: 'Kpa', until: 99 };
  assert.deepEqual(decide(w, 0), { type: 'discard', cardId: 'Qea' });
});

test('com a Sentinela ou lendo a mente, o bot não entrega a batida', () => {
  for (const fx of [{ sentinels: [0] }, { spies: [{ by: 0, target: 1 }] }]) {
    const m = rig([COM8, QUASE], { top: ids('Jcb') });
    Object.assign(m.hand.fx, fx);
    good(P.draw(m, 0, 'monte'));
    for (let i = 0; i < 12; i++) assert.ok(!['8ca', 'Jcb'].includes(decide(m, 0, 'hard', seededRng(i)).cardId));
  }
});

test('momento certo: guarda o Moldar para ficar a uma carta e a Pancada para quando está atrasado', () => {
  const longe = rig([RUIM, RUIM2]);
  good(P.draw(longe, 0, 'monte'));
  assert.equal(wants(longe, 0, 'moldar'), null);
  const perto = later(rig([ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Kpa 7eb'), RUIM], { top: ids('4ob') }), 1);
  good(P.draw(perto, 0, 'monte'));
  const w = wants(perto, 0, 'moldar');
  good(A.useAbility(perto, 0, 'moldar', w));
  good(P.discard(perto, 0, decide(perto, 0).cardId));
  assert.equal(P.getView(perto, 0).hand.groups.partials.length, 1);
  assert.equal(P.getView(perto, 0).hand.groups.melds.length, 2);
  assert.equal(wants(later(rig([QUASE, RUIM]), 4), 0, 'pancada'), null, 'com a mão quase pronta não embaralha');
  assert.ok(wants(later(rig([RUIM, QUASE]), 4), 0, 'pancada'));
});

test('não ataca quem está atrás do espelho quando há outro alvo', () => {
  const m = later(rig([RUIM, RUIM2, QUASE]), 4);
  m.hand.fx.mirrors[1] = 1;
  for (const id of ['reflexao', 'gota_fogo', 'relampago', 'cerveja', 'telepatia']) assert.equal(wants(m, 0, id).target, 2, id);
});

test('a decisão sai só da visão do bot: mexer no que ele não vê não muda nada', () => {
  const m = later(rig([RUIM, QUASE, RUIM2], { lixo: ids('Aca 3pb') }), 3);
  const v = P.getView(m, 0);
  const st = A.forAvatar('maga').map((a) => A.status(m, 0, a.id));
  const one = decideAbility(v, st, { difficulty: 'hard', rng: seededRng(3) });
  m.hand.cards[1] = m.hand.monte.splice(0, 9, ...m.hand.cards[1]);
  assert.deepEqual(decideAbility(P.getView(m, 0), st, { difficulty: 'hard', rng: seededRng(3) }), one);
});

/** Joga rodadas inteiras com cada um usando as habilidades do personagem dele. */
function playMatch(who, difficulty, seed) {
  const rng = seededRng(seed);
  const n = who.length;
  const m = P.createMatch({ n, target: 2, firstDealer: seed % n });
  const used = new Set();
  let steps = 0;
  while (m.phase !== 'matchOver') {
    if (m.phase !== 'playing') good(P.startHand(m, rng));
    assert.ok(++steps < 6000, 'a partida não anda');
    const { seats } = P.pendingActors(m);
    const s = seats[0];
    const st = A.forBot(who[s]).map((a) => A.status(m, s, a.id)).filter((x) => x.usable);
    const want = st.length ? decideAbility(P.getView(m, s), st, { difficulty, rng }) : null;
    if (want) { good(A.useAbility(m, s, want.ability, want, rng)); used.add(want.ability); } else {
      const d = BOT.decide(P.getView(m, s), { difficulty, rng });
      good(d.type === 'draw' ? P.draw(m, s, d.from, rng) : d.type === 'discard' ? P.discard(m, s, d.cardId) : d.type === 'pick' ? P.pick(m, s, d.cardId) : d.type === 'pass' ? P.pass(m, s, d.cards) : P.knock(m, s));
      for (let k = 0; k < n && d.type === 'discard'; k++) if (BOT.decideClaim(P.getView(m, k), { difficulty })) { good(P.knock(m, k)); break; }
    }
    if (m.phase !== 'playing') continue;
    whole(m);
    m.hand.cards.forEach((c, i) => assert.equal(c.length, i === m.hand.turn && m.hand.step === 'discard' ? 10 : 9, `mão do assento ${i}`));
  }
  return used;
}

const EVERYONE = ['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk', 'dara', 'tovin', 'oren', 'brena', 'dalia'];
for (const [part, difficulty] of ['easy', 'normal', 'hard', 'pro'].entries()) {
  test(`partidas inteiras de 2 a 6 lugares (${difficulty}): toda habilidade é aceita e as cartas fecham`, () => {
    const used = new Set();
    for (let g = 0; g < 12; g++) {
      const n = 2 + (g % 5);
      const who = Array.from({ length: n }, (_, i) => EVERYONE[(g * 5 + i * 7 + part) % EVERYONE.length]);
      for (const id of playMatch(who, difficulty, 100 * part + g)) used.add(id);
    }
    if (difficulty === 'hard') assert.ok(used.size >= 18, `só usaram ${[...used]}`);
  });
}
