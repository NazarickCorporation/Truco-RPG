'use strict';
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');

/**
 * Cria uma partida e força uma mão específica (para testes determinísticos).
 * cards: array de arrays de ids por assento; vira: id; mao: assento que começa.
 */
function forcedHand({ mode = '1v1', rulesId = 'paulista', score = [0, 0], cards, vira, mao = 0 }) {
  const m = E.createMatch({ mode, rulesId });
  m.score = score.slice();
  const r = E.startHand(m, C.seededRng(7));
  if (!r.ok) throw new Error(r.error);
  const h = m.hand;
  h.cards = cards.map((c) => c.slice());
  h.vira = vira;
  h.manilhaRank = C.manilhaRankFor(vira);
  h.mao = mao;
  h.turn = mao;
  h.tricks = [{ leader: mao, plays: [], winnerTeam: null, winnerSeat: null }];
  return m;
}

function play(m, seat, cardId, covered = false) {
  const r = E.playCard(m, seat, { cardId, covered });
  if (!r.ok) throw new Error(`play ${seat} ${cardId}: ${r.error}`);
  return r;
}

module.exports = { forcedHand, play };
