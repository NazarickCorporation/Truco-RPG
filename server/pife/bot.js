'use strict';
/**
 * IA do Pife. Decide só com a visão do próprio assento (engine.getView): as cartas dela, o lixo e as
 * cartas que todos viram alguém pegar. Nunca recebe mão alheia nem o monte.
 *
 * Fácil: distraído, só repara no lixo quando chega a vez dele. Normal: joga pela distância até bater.
 * Difícil: conta quais cartas ainda podem sair. Profissional: além disso, evita dar carta boa.
 */
const { RANKS, SUITS, kind } = require('./cards');
const { analyze, distance, findWin, pairOuts } = require('./melds');
const { secureRandomInt } = require('../truco/cards');

const KINDS = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
const COPIES_PER_KIND = 2;

const PROFILES = {
  easy: { mistakes: 30, countsOuts: false, claims: false, defends: false },
  normal: { mistakes: 6, countsOuts: false, claims: true, defends: false },
  hard: { mistakes: 0, countsOuts: true, claims: true, defends: false },
  pro: { mistakes: 0, countsOuts: true, claims: true, defends: true },
};
const profileOf = (difficulty) => PROFILES[difficulty] || PROFILES.normal;

/** Quantas cópias de cada carta ainda podem aparecer, pelo que este assento já viu. */
function unseenCounts(view) {
  const h = view.hand;
  const seen = new Map();
  const others = h.picks.filter((p) => p.seat !== view.seat).map((p) => p.card);
  const minds = h.visions.flatMap((v) => v.cards); // mãos que ele está lendo
  for (const c of new Set([...h.myCards, ...h.lixo, ...others, ...minds])) seen.set(kind(c), (seen.get(kind(c)) || 0) + 1);
  return new Map(KINDS.map((k) => [k, Math.max(0, COPIES_PER_KIND - (seen.get(k) || 0))])); // moldadas podem passar de duas
}

/** Quantas cartas ainda vivas aproximam esta mão da batida. */
function liveOuts(cards, dist, unseen) {
  let outs = 0;
  for (const [k, left] of unseen) if (left > 0 && distance([...cards, k + 'x']) < dist) outs += left;
  return outs;
}

/** O quanto a carta combina com o que os outros pegaram do lixo (todos viram). */
function danger(card, view) {
  let d = 0;
  for (const p of view.hand.picks) {
    if (p.seat === view.seat) continue;
    const near = pairOuts(card, p.card) > 0 ? 1 : 0;
    d += near * (p.seat === (view.seat + 1) % view.n ? 2 : 1);
  }
  return d;
}

/** Cartas que dariam a batida a alguém, pelo que a Sentinela ou a Telepatia deste assento mostram. */
function deadly(view, cards) {
  const { sentinel, visions } = view.hand;
  return new Set(cards.filter((c) => (sentinel && sentinel.danger.includes(c)) || visions.some((v) => findWin([...v.cards, c], c))));
}

const SAFETY = 1; // quanto a mão pode piorar para não entregar a batida

/** `all`: considera também as que não podem ser descartadas agora (para entregar por habilidade). */
function chooseDiscard(view, prof, rng, { all = false } = {}) {
  const cards = view.hand.myCards;
  let options = cards.filter((c) => all || !view.legal.blocked[c])
    .map((card) => { const rest = cards.filter((x) => x !== card); return { card, rest, dist: distance(rest) }; });
  const bad = deadly(view, options.map((o) => o.card));
  const safe = options.filter((o) => !bad.has(o.card));
  if (safe.length && Math.min(...safe.map((o) => o.dist)) <= Math.min(...options.map((o) => o.dist)) + SAFETY) options = safe;
  const best = Math.min(...options.map((o) => o.dist));
  let pool = options.filter((o) => o.dist === best);
  if (prof.mistakes && rng(100) < prof.mistakes) {
    // distração: larga uma carta solta qualquer, sem desmanchar jogo pronto
    const inMeld = new Set(analyze(cards).melds.flat());
    const loose = options.filter((o) => !inMeld.has(o.card));
    if (loose.length) return loose[rng(loose.length)].card;
  }
  const unseen = prof.countsOuts ? unseenCounts(view) : null;
  for (const o of pool) {
    o.value = unseen ? liveOuts(o.rest, o.dist, unseen) : analyze(o.rest).outs;
    if (prof.defends) o.value -= danger(o.card, view) * 1.5;
  }
  const top = Math.max(...pool.map((o) => o.value));
  pool = pool.filter((o) => o.value === top);
  return pool[rng(pool.length)].card;
}

/** Distância até bater ficando com a melhor mão de 9 entre estas 10. */
const distanceOfTen = (ten) => Math.min(...ten.map((_, i) => distance(ten.filter((__, j) => j !== i))));

/** Vale pegar esta carta do lixo? Só se ela aproximar a mão da batida (o Fácil só vê jogo pronto). */
function wantsCard(view, prof, top) {
  const h = view.hand;
  const now = analyze(h.myCards);
  const after = [...h.myCards, top];
  const kept = after.filter((c) => c !== top).map((c) => analyze(after.filter((x) => x !== c)));
  if (!prof.claims) return kept.some((a) => a.melds.length > now.melds.length && a.distance <= now.distance);
  return Math.min(...kept.map((a) => a.distance)) < now.distance;
}

/** Carta na Manga: a que mais aproxima da batida; no empate, a que deixa mais cartas boas por vir. */
function choosePick(view, prof) {
  const mine = view.hand.myCards;
  const unseen = unseenCounts(view);
  const score = (c) => { const ten = [...mine, c]; const d = distanceOfTen(ten); return d * 1000 - (prof.countsOuts ? liveOuts(ten, d, unseen) : 0); };
  return view.hand.peek.cards.map((c) => ({ c, v: score(c) })).sort((a, b) => a.v - b.v)[0].c;
}

/** Pancada e Martelada: passa as que menos fazem falta. */
function choosePass(view, count) {
  let keep = view.hand.myCards;
  const out = [];
  while (out.length < count) {
    const card = keep.map((c) => ({ c, d: distance(keep.filter((x) => x !== c)), o: analyze(keep.filter((x) => x !== c)).outs })).sort((a, b) => a.d - b.d || b.o - a.o)[0].c;
    out.push(card);
    keep = keep.filter((c) => c !== card);
  }
  return out;
}

/**
 * O que fazer agora: { type: 'knock' } | { type: 'draw', from } | { type: 'discard', cardId } |
 * { type: 'pick', cardId } | { type: 'pass', cards }. Passar cartas é a única que não depende da vez.
 */
function decide(view, { difficulty = 'normal', rng = secureRandomInt } = {}) {
  const legal = view.legal;
  if (!legal) return null;
  if (legal.pass) return { type: 'pass', cards: choosePass(view, legal.pass) };
  if (!legal.play) return null;
  if (legal.knock || legal.claim) return { type: 'knock' };
  const prof = profileOf(difficulty);
  if (legal.pick) return { type: 'pick', cardId: choosePick(view, prof) };
  if (legal.draw) {
    if (legal.reserved && wantsCard(view, prof, legal.reserved)) return { type: 'draw', from: 'reserva' };
    const top = view.hand.lixo[view.hand.lixo.length - 1];
    return { type: 'draw', from: legal.takeDiscard && (!legal.monte || wantsCard(view, prof, top)) ? 'lixo' : 'monte' };
  }
  return { type: 'discard', cardId: chooseDiscard(view, prof, rng) };
}

/** Bater com a carta recém-descartada, fora da vez. */
function decideClaim(view, { difficulty = 'normal' } = {}) {
  return view.legal && view.legal.claim && profileOf(difficulty).claims ? { type: 'knock' } : null;
}

module.exports = { decide, decideClaim, profileOf, chooseDiscard, wantsCard, distanceOfTen, unseenCounts, liveOuts };
