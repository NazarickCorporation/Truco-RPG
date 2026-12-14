'use strict';
// Honestidade (Leni): com ela na mesa, nenhuma habilidade funciona, para ninguém.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { forcedHand } = require('./helpers');

const rng = C.seededRng(33);
const ALL = Object.keys(AB.ABILITIES);
const leni = (seat) => ({ [seat]: { passive: 'honestidade', name: 'Leni' } });
const REASON = /Honestidade: com Leni na mesa, nenhuma habilidade funciona/;
const four = () => forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c'], ['5e', '5o', 'Jc'], ['2p', '6c', 'Ae']], vira: '4o', mao: 0 });

test('a Leni tem só a passiva Honestidade', () => {
  assert.deepEqual(AB.abilitiesForBot('leni'), []);
  assert.equal(AB.passiveForBot('leni').id, 'honestidade');
  assert.equal(AB.passiveForBot('leni').passive, true);
  for (const b of ['brena', 'tovin', 'oren', 'dalia', 'dara']) assert.equal(AB.passiveForBot(b), null);
});

test('com a Leni na mesa, nenhuma habilidade funciona: nem de adversários, nem do parceiro, nem as que só mexem nas próprias cartas', () => {
  for (const leniSeat of [1, 2]) { // adversária do assento 0, ou parceira dele
    const m = four();
    AB.applyImmunity(m, leni(leniSeat));
    assert.ok(AB.honestyAtTable(m));
    const before = JSON.stringify(m.hand.cards);
    for (const seat of [0, 1, 2, 3]) {
      if (seat === leniSeat) continue;
      m.hand.turn = seat;
      for (const id of ALL) {
        const st = AB.status(m, seat, id);
        assert.equal(st.usable, false, `${id} no assento ${seat}`);
        assert.match(st.reason, REASON, id);
        const r = AB.useAbility(m, seat, id, { target: (seat + 1) % 4, cardId: m.hand.cards[seat][0], toCard: '4p' }, rng);
        assert.equal(r.ok, false, id);
        assert.match(r.error, REASON, id);
        assert.equal(AB.couldUseThisHand(m, seat, id), false, `${id}: a IA não deve temer o que não funciona`);
      }
    }
    assert.equal(JSON.stringify(m.hand.cards), before, 'nenhuma carta mudou de lugar');
    assert.deepEqual(m.abilityLog || [], []);
  }
});

test('a Leni chegando no meio da mão encerra todos os efeitos em andamento, e saindo libera as habilidades', () => {
  const m = four();
  assert.ok(AB.useAbility(m, 0, 'telepatia', { target: 3 }, rng).ok);
  m.blind[3] = true;
  m.persuaded[1] = 2;
  assert.equal(E.getView(m, 0).hand.vision.seat, 3);
  AB.applyImmunity(m, leni(1));
  assert.equal(E.getView(m, 0).hand.vision, null, 'a leitura de mente acaba');
  assert.equal(E.isPersuaded(m, 1), false);
  assert.equal(!!m.blind[3], false, 'efeitos em quem não é a Leni também acabam');
  // sai a Leni: as habilidades voltam (respeitando recarga e cada habilidade uma vez por vaza)
  AB.applyImmunity(m, {});
  assert.equal(AB.honestyAtTable(m), false);
  m.hand.turn = 2;
  assert.equal(AB.status(m, 2, 'cerveja').usable, true);
});

test('IA de todos os bots com a Leni na mesa: partidas inteiras sem nenhuma habilidade', () => {
  for (const mode of ['1v1', '2v2']) {
    for (let g = 0; g < 4; g++) {
      const r = C.seededRng(500 + g);
      const m = E.createMatch({ mode });
      AB.applyImmunity(m, leni(1));
      E.startHand(m, r);
      let steps = 0;
      while (m.phase !== 'matchOver' && steps++ < 4000) {
        if (m.phase === 'handOver') { E.startHand(m, r); continue; }
        const seat = E.pendingActors(m).seats[0];
        const view = E.getView(m, seat);
        const sts = ALL.map((id) => AB.status(m, seat, id)).filter((s) => s.usable);
        assert.deepEqual(sts, [], 'nada pode ser usado');
        assert.equal(AI.decideAbility(view, { difficulty: 'pro' }, sts), null);
        const d = AI.decide(view, { botId: 'oren', difficulty: 'easy', memory: { opp: {} } });
        let res;
        if (d.type === 'play') res = E.playCard(m, seat, d);
        else if (d.type === 'bet') res = E.askBet(m, seat);
        else if (d.type === 'respond') res = E.respondBet(m, seat, d.answer);
        else if (d.type === 'eleven') res = E.decideEleven(m, seat, d.choice);
        assert.ok(res && res.ok, `${d.type}: ${res && res.error}`);
      }
      assert.equal(m.phase, 'matchOver');
      assert.deepEqual(m.abilityLog || [], []);
    }
  }
});
