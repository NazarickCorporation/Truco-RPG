'use strict';
/**
 * Quando e como os bots usam as habilidades no Pife. Como em bot.js, só com a visão do próprio assento.
 * Cada plano devolve o que a habilidade pede (alvo, ordem, cartas) ou null para guardar para depois.
 */
const { RANKS, SUITS, kind } = require('./cards');
const { distance } = require('./melds');
const { profileOf, chooseDiscard, wantsCard, distanceOfTen, unseenCounts, liveOuts } = require('./bot');
const { secureRandomInt } = require('../truco/cards');

const KINDS = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
const EASY_CHANCE = 30; // o Fácil lembra das habilidades só às vezes
const LATE = 3; // a partir desta volta alguém pode estar perto de bater

/** O que todos sabem e aponta perigo: cartas pegas do lixo e, se ele lê a mente, a distância de verdade. */
function threat(view, seat) {
  const seen = view.hand.visions.find((v) => v.seat === seat);
  if (seen) return 10 - 3 * distance(seen.cards);
  return view.hand.picks.filter((p) => p.seat === seat && !p.via).length;
}

function context(view, prof, rng) {
  const h = view.hand;
  const { draw, discard } = view.legal;
  const cards = h.myCards;
  const top = h.lixo[h.lixo.length - 1];
  return {
    view, h, cards, draw, discard, prof, rng,
    lap: Math.ceil(h.turnNo / view.n),
    dist: discard ? distanceOfTen(cards) : distance(cards),
    // com a carta de cima (ou a reservada) boa, primeiro ele compra
    goodTop: draw && ((view.legal.takeDiscard && wantsCard(view, prof, top)) || (!!view.legal.reserved && wantsCard(view, prof, view.legal.reserved))),
    give: () => chooseDiscard(view, prof, rng, { all: true }),
    /** O rival mais perigoso entre os que podem ser atacados e não estão atrás de um espelho. */
    rival(st, except = null) {
      const open = st.targets.filter((s) => s !== except && !h.mirrors.some((m) => m.seat === s));
      if (!open.length) return null;
      const worst = prof.claims ? Math.max(...open.map((s) => threat(view, s))) : 0;
      const pool = prof.claims ? open.filter((s) => threat(view, s) === worst) : open;
      return pool[rng(pool.length)];
    },
  };
}

const at = (target, extra = {}) => (target === null ? null : { target, ...extra });
const onceLate = (c) => (c.lap >= LATE ? {} : null);

/** Moldar Sombras e Falsificação: guarda para passar de duas cartas da batida para uma, com o máximo de cartas boas. */
function forge(c) {
  if (!c.discard || c.dist !== 2) return null;
  const cardId = c.give();
  const unseen = unseenCounts(c.view);
  let best = null;
  for (const toCard of KINDS) {
    if (toCard === kind(cardId)) continue;
    const ten = c.cards.map((x) => (x === cardId ? `${toCard}z` : x));
    if (distanceOfTen(ten) !== 1) continue;
    const outs = liveOuts(ten, 1, unseen);
    if (!best || outs > best.outs) best = { cardId, toCard, outs };
  }
  return best && { cardId: best.cardId, toCard: best.toCard };
}

/** Mãos Fantasmas e Substituição: entrega a que ia descartar. */
const trade = (c, st) => (c.discard && c.lap >= 2 ? at(c.rival(st), { cardId: c.give() }) : null);

const PLANS = {
  sentinela: (c) => (c.lap >= 2 ? {} : null),
  // o descarte de quem joga antes já chega nele: marca outro, se houver
  marca: (c, st) => (c.lap >= 2 ? at(c.rival(st, (c.view.seat + c.view.n - 1) % c.view.n) ?? c.rival(st)) : null),
  espelho: () => ({}),
  reflexao: (c, st) => (c.lap >= LATE ? at(c.rival(st)) : null),
  ordem: (c, st) => (c.lap >= LATE ? at(c.rival(st), { order: 'devolver' }) : null),
  pancada: (c) => (c.lap >= LATE && c.dist >= 3 && !c.goodTop ? {} : null),
  martelada: (c) => (c.lap >= 2 && c.dist >= 2 && !c.goodTop ? {} : null),
  comer_vira: (c) => (c.discard ? onceLate(c) : null),
  manga: (c) => (!c.goodTop && (c.dist <= 2 || c.lap >= LATE) ? {} : null),
  maos_fantasmas: trade,
  substituicao: trade,
  moldar: forge,
  falsificacao: forge,
  extracao: (c) => (!c.goodTop && c.h.lixo.length > 3 ? {} : null),
  gota_fogo: (c, st) => (c.lap >= LATE ? at(c.rival(st)) : null),
  relampago: (c, st) => (c.lap >= 2 ? at(c.rival(st)) : null),
  fluxo_gelo: (c) => (c.discard ? onceLate(c) : null),
  pancada_rapida: (c) => (c.dist <= 2 || c.lap >= LATE ? {} : null),
  troca_rapida: (c) => (!c.goodTop && c.dist <= 3 ? {} : null),
  cerveja: (c, st) => (c.lap >= 2 ? at(c.rival(st)) : null),
  molhar_vira: (c) => (c.discard ? onceLate(c) : null),
  telepatia: (c, st) => at(c.rival(st)),
};
PLANS.persuasao = PLANS.ordem;

/** `statuses`: as habilidades que o assento pode usar agora. Devolve `{ ability, ...escolhas }` ou null. */
function decideAbility(view, statuses, { difficulty = 'normal', rng = secureRandomInt } = {}) {
  if (!view.legal || !view.legal.play || view.legal.knock || view.legal.claim) return null; // podendo bater, bate
  const prof = profileOf(difficulty);
  if (!prof.claims && rng(100) >= EASY_CHANCE) return null;
  const c = context(view, prof, rng);
  for (const st of statuses) {
    const want = st.usable && PLANS[st.id] && PLANS[st.id](c, st);
    if (want) return { ability: st.id, ...want };
  }
  return null;
}

module.exports = { decideAbility };
