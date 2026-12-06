'use strict';
/**
 * Inteligência artificial dos bots.
 *
 * A IA recebe SOMENTE a visão do próprio assento (engine.getView), ou seja:
 * as próprias cartas, cartas abertas na mesa, vira, placar, pedidos e — na
 * Mão de Onze — as cartas do parceiro, como as regras permitem. Ela nunca
 * enxerga as mãos dos adversários.
 *
 * Técnica: estimativa de probabilidade de vitória da mão por Monte Carlo
 * (sorteia as cartas desconhecidas entre os outros jogadores e simula o resto
 * da mão), combinada com heurísticas, personalidade e dificuldade.
 */
const C = require('../truco/cards');
const E = require('../truco/engine');
const { BOTS, DIFFICULTIES } = require('./personalities');

const rand = Math.random;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const teamOf = (s) => s % 2;

function fastShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ---------------------------------------------------------------------------
// Contexto e simulação
// ---------------------------------------------------------------------------

function buildContext(view) {
  const h = view.hand;
  const n = view.n;
  const me = view.seat;
  const mr = h.manilhaRank;
  const pw = (c) => C.cardPower(c, mr);
  const known = new Set([h.vira]);
  const hands = new Array(n).fill(null);
  if (h.myCards) {
    hands[me] = h.myCards.slice();
    for (const c of h.myCards) known.add(c);
  }
  if (h.partnerCards && n === 4) {
    hands[(me + 2) % 4] = h.partnerCards.slice();
    for (const c of h.partnerCards) known.add(c);
  }
  const playedBy = Array.from({ length: n }, () => []);
  for (const t of h.tricks) {
    for (const p of t.plays) {
      if (p.card) { known.add(p.card); if (!p.covered) playedBy[p.seat].push(p.card); }
    }
  }
  const unknown = C.makeDeck().filter((c) => !known.has(c));
  return { view, h, n, me, mr, pw, hands, unknown, counts: h.counts, playedBy, rules: { allTiedWinner: 'none' } };
}

function sampleHands(ctx) {
  const pool = fastShuffle(ctx.unknown.slice());
  let k = 0;
  return ctx.hands.map((hh, s) => (hh ? hh.slice() : pool.slice(k, (k += ctx.counts[s]))));
}

/** Política rápida usada nas simulações. */
function rolloutPolicy(hand, plays, seat, pw) {
  let lo = 0;
  let hi = 0;
  for (let i = 1; i < hand.length; i++) {
    if (pw(hand[i]) < pw(hand[lo])) lo = i;
    if (pw(hand[i]) > pw(hand[hi])) hi = i;
  }
  if (plays.length === 0) return hi;
  let best = -2;
  let bestSeat = -1;
  for (const p of plays) if (p.power > best) { best = p.power; bestSeat = p.seat; }
  if (teamOf(bestSeat) === teamOf(seat)) return lo;
  let win = -1;
  for (let i = 0; i < hand.length; i++) {
    const v = pw(hand[i]);
    if (v > best && (win < 0 || v < pw(hand[win]))) win = i;
  }
  return win >= 0 ? win : lo;
}

/**
 * Simula o restante da mão. firstMove = { card, covered } força a jogada do bot.
 * Retorna a equipe vencedora (0/1) ou 'none'.
 */
function playout(ctx, hands, firstMove) {
  const { h, n, pw } = ctx;
  const results = h.results.slice();
  const cur = h.tricks[h.tricks.length - 1];
  let plays = cur.plays.map((p) => ({ seat: p.seat, power: p.covered || !p.card ? -1 : pw(p.card) }));
  let turn = h.turn;
  let leader = cur.leader;
  let first = firstMove;
  for (let guard = 0; guard < 4; guard++) {
    while (plays.length < n) {
      const hand = hands[turn];
      if (!hand || hand.length === 0) return 'none';
      let power;
      if (first && turn === ctx.me) {
        const i = hand.indexOf(first.card);
        power = first.covered ? -1 : pw(first.card);
        hand.splice(i >= 0 ? i : 0, 1);
        first = null;
      } else {
        const i = rolloutPolicy(hand, plays, turn, pw);
        power = pw(hand[i]);
        hand.splice(i, 1);
      }
      plays.push({ seat: turn, power });
      turn = (turn + 1) % n;
    }
    let best = -2;
    for (const p of plays) best = Math.max(best, p.power);
    const top = plays.filter((p) => p.power === best);
    const teams = new Set(top.map((p) => teamOf(p.seat)));
    let w;
    let next;
    if (teams.size === 1) { w = teamOf(top[0].seat); next = top[0].seat; } else { w = 'tie'; next = top[top.length - 1].seat; }
    results.push(w);
    const d = E.handWinner(results, ctx.rules, teamOf(h.mao));
    if (d !== null) return d;
    plays = [];
    turn = next;
    leader = next;
  }
  void leader;
  return 'none';
}

/** Qualidade de uma mão (para modelar se um adversário pediria truco com ela). */
function handQuality(cards, pw) {
  const ps = cards.map(pw).sort((a, b) => b - a);
  return (ps[0] || 0) + (ps[1] || 0) * 0.6;
}

/**
 * Probabilidade de a equipe do bot vencer a mão.
 * opts.oppAsked: o adversário pediu/aumentou (condiciona a amostragem à força dele)
 * opts.oppBluffRate: taxa de blefe observada no adversário
 */
function winProbability(ctx, samples, opts = {}, firstMove = null) {
  const myTeam = teamOf(ctx.me);
  let wSum = 0;
  let score = 0;
  for (let i = 0; i < samples; i++) {
    const hands = sampleHands(ctx);
    let w = 1;
    if (opts.oppAsked) {
      const br = clamp(opts.oppBluffRate ?? 0.15, 0.02, 0.6);
      let q = 0;
      for (let s = 0; s < ctx.n; s++) {
        if (teamOf(s) === myTeam) continue;
        q = Math.max(q, handQuality([...hands[s], ...ctx.playedBy[s]], ctx.pw));
      }
      w = br + (1 - br) * sigmoid((q - 12) / 2);
    }
    let first = firstMove;
    if (first && hands[ctx.me] && !hands[ctx.me].includes(first.card)) first = null;
    const r = playout(ctx, hands, first);
    const v = r === 'none' || r === 'tie' ? 0.5 : r === myTeam ? 1 : 0;
    score += v * w;
    wSum += w;
  }
  return wSum > 0 ? score / wSum : 0.5;
}

// ---------------------------------------------------------------------------
// Decisões
// ---------------------------------------------------------------------------

function profile(botId, difficulty) {
  return {
    p: BOTS[botId] || BOTS.tovin,
    d: DIFFICULTIES[difficulty] || DIFFICULTIES.normal,
  };
}

function noise(amount) {
  return (rand() * 2 - 1) * amount;
}

/** Estatísticas de blefe dos adversários (memória pública da mesa). */
function opponentBluffRate(memory, view) {
  if (!memory || !memory.opp) return 0.15;
  let asks = 0;
  let bluffs = 0;
  for (let s = 0; s < view.n; s++) {
    if (teamOf(s) === teamOf(view.seat)) continue;
    const st = memory.opp[s];
    if (st) { asks += st.asks; bluffs += st.bluffs; }
  }
  return (bluffs + 1.5) / (asks + 10); // prior ~15%
}

function sortedByPower(cards, pw) {
  return cards.slice().sort((a, b) => pw(a) - pw(b));
}

/** Melhor jogada atual na vaza: { power, seat } */
function currentBest(ctx) {
  const cur = ctx.h.tricks[ctx.h.tricks.length - 1];
  let best = { power: -2, seat: -1 };
  for (const p of cur.plays) {
    const pv = p.covered || !p.card ? -1 : ctx.pw(p.card);
    if (pv > best.power) best = { power: pv, seat: p.seat };
  }
  return { ...best, count: cur.plays.length };
}

function heuristicPlay(ctx, simple) {
  const { h, pw, me, n } = ctx;
  const cards = sortedByPower(h.myCards, pw);
  const lowest = cards[0];
  const highest = cards[cards.length - 1];
  const trickNo = h.tricks.length - 1;
  const canCover = ctx.view.legal.cover;
  const best = currentBest(ctx);

  if (simple && rand() < 0.3) return { card: cards[Math.floor(rand() * cards.length)], covered: false };

  if (best.count === 0) {
    // abrindo a vaza
    if (trickNo === 0) {
      if (cards.length === 3) {
        const mid = cards[1];
        // com duas cartas fortes, abre com a do meio; senão a mais alta "média"
        return { card: pw(mid) >= 7 ? mid : simple ? highest : mid, covered: false };
      }
      return { card: highest, covered: false };
    }
    const r0 = h.results[0];
    if (r0 === teamOf(me) && cards.length === 2) {
      // já tenho a 1ª: posso "esconder" a forte se ela for imbatível
      if (!simple && pw(highest) >= 12) return { card: lowest, covered: false };
      return { card: highest, covered: false };
    }
    return { card: highest, covered: false };
  }

  const lastToPlay = best.count === n - 1;
  const partnerWinning = best.seat >= 0 && teamOf(best.seat) === teamOf(me);
  if (partnerWinning && (lastToPlay || best.power >= 9 || simple)) {
    return { card: lowest, covered: canCover && !simple && trickNo > 0 };
  }
  const winners = cards.filter((c) => pw(c) > best.power);
  if (winners.length) {
    return { card: winners[0], covered: false };
  }
  const tier = cards.find((c) => pw(c) === best.power);
  if (tier && !simple) {
    // cangar na 1ª vale a pena se ainda tenho carta forte
    const rest = cards.filter((c) => c !== tier);
    if (trickNo === 0 && rest.some((c) => pw(c) >= 8)) return { card: tier, covered: false };
    if (trickNo > 0 && h.results[0] === teamOf(me)) return { card: tier, covered: false };
  }
  return { card: lowest, covered: canCover && !simple && trickNo > 0 };
}

function montecarloPlay(ctx, samples, memory) {
  const cards = sortedByPower(ctx.h.myCards, ctx.pw);
  const cands = cards.map((c) => ({ card: c, covered: false }));
  if (ctx.view.legal.cover && cards.length > 1) cands.push({ card: cards[0], covered: true });
  const opts = { oppAsked: ctx.h.lastRaiserTeam !== null && ctx.h.lastRaiserTeam !== teamOf(ctx.me), oppBluffRate: opponentBluffRate(memory, ctx.view) };
  let best = null;
  const per = Math.max(30, Math.floor(samples / cands.length) * 2);
  for (const cand of cands) {
    const p = winProbability(ctx, per, opts, cand);
    // pequeno bônus por economizar cartas fortes
    const score = p - ctx.pw(cand.card) * 0.0015 - (cand.covered ? 0.004 : 0);
    if (!best || score > best.score) best = { ...cand, score, p };
  }
  // mão perdida: segue a heurística (descarta a menor, coberta se puder)
  if (best.p < 0.02) return heuristicPlay(ctx, false);
  return { card: best.card, covered: best.covered };
}

function decidePlay(ctx, cfg) {
  const { d } = cfg;
  if (ctx.h.special === 'iron' || !ctx.h.myCards) {
    return { type: 'play', index: Math.floor(rand() * ctx.counts[ctx.me]), covered: false };
  }
  let mv;
  if (d.play === 'montecarlo') mv = montecarloPlay(ctx, d.samples, cfg.memory);
  else mv = heuristicPlay(ctx, d.play === 'simple');
  return { type: 'play', cardId: mv.card, covered: !!mv.covered };
}

function scoreContext(view) {
  const my = view.score[teamOf(view.seat)];
  const opp = view.score[1 - teamOf(view.seat)];
  return { my, opp, target: view.rules.targetScore };
}

function decideBet(ctx, cfg) {
  const { p: per, d } = cfg;
  const { view, h } = ctx;
  const proposed = view.legal.bet;
  if (!proposed) return null;
  const { my, opp, target } = scoreContext(view);
  const p = clamp(winProbability(ctx, d.samples, {}) + noise(d.noise + per.variance * 0.5), 0, 1);
  let threshold = 0.74 - per.aggression;
  if (opp + proposed >= target && my + h.value < target) threshold += 0.06 + per.caution;
  if (my + proposed >= target) threshold -= 0.04;
  threshold += (proposed - 3) * 0.01;
  // antes de qualquer carta, o calculista espera ver a mesa
  if (h.tricks.length === 1 && h.tricks[0].plays.length === 0 && (per.id === 'oren' || per.id === 'leni')) threshold += 0.05;
  if (p >= threshold) return { type: 'bet', bluff: false, p };
  const bluffChance = per.bluff * d.bluffMul * (proposed <= 3 ? 1 : 0.5);
  const safe = opp + proposed < target && h.value < 9;
  if (safe && p < 0.42 && rand() < bluffChance) return { type: 'bet', bluff: true, p };
  return null;
}

function decideResponse(ctx, cfg) {
  const { p: per, d } = cfg;
  const { view, h } = ctx;
  const pend = h.pending;
  const { my, opp, target } = scoreContext(view);
  const modelOpp = d.modelOpponents || per.readsOpponents;
  const br = modelOpp ? opponentBluffRate(cfg.memory, view) : 0.2;
  let p = winProbability(ctx, d.samples, { oppAsked: true, oppBluffRate: br });
  p = clamp(p + noise(d.noise + per.variance * 0.5) - d.gullible, 0, 1);
  // valor esperado: aceitar ⇒ ±proposed ; correr ⇒ -prev
  let threshold = (pend.proposed - pend.prev) / (2 * pend.proposed);
  threshold += 0.01 + per.caution - per.aggression * 0.6;
  if (opp + pend.prev >= target) threshold = -1; // correr perde a partida de qualquer jeito
  else if (opp + pend.proposed >= target) threshold += 0.12 + per.caution; // perder o aceite encerra o jogo
  if (my + pend.proposed >= target) threshold -= 0.05;
  const raiseTo = view.legal.respond.raiseTo;
  if (raiseTo && p > 0.8 - per.aggression && opp + pend.proposed < target) {
    return { type: 'respond', answer: 'raise', p };
  }
  if (raiseTo && p > threshold && rand() < per.bluff * d.bluffMul * 0.25 && opp + raiseTo < target) {
    return { type: 'respond', answer: 'raise', p, bluff: true };
  }
  return { type: 'respond', answer: p > threshold ? 'accept' : 'run', p };
}

function decideEleven(ctx, cfg) {
  const { p: per, d } = cfg;
  const { opp } = scoreContext(ctx.view);
  const p = clamp(winProbability(ctx, d.samples, {}) + noise(d.noise), 0, 1);
  let threshold = 0.38 + per.caution - per.aggression * 0.5;
  if (opp >= 9) threshold += 0.1; // perder dá a partida ao adversário
  if (opp <= 4) threshold -= 0.05;
  return { type: 'eleven', choice: p >= threshold ? 'play' : 'run', p };
}

/**
 * Decide a próxima ação do bot para a visão dada.
 * cfg: { botId, difficulty, memory }
 */
function decide(view, cfg = {}) {
  if (!view || !view.hand || !view.legal) return null;
  const full = { ...profile(cfg.botId, cfg.difficulty), memory: cfg.memory };
  const ctx = buildContext(view);
  const L = view.legal;
  if (L.eleven) return decideEleven(ctx, full);
  if (L.respond) return decideResponse(ctx, full);
  if (L.play) {
    if (L.bet && !cfg.noBet) {
      const b = decideBet(ctx, full);
      if (b) return b;
    }
    return decidePlay(ctx, full);
  }
  return null;
}

/**
 * Bots com habilidade (Dália: Substituição) decidem se usam agora.
 * Só olha a visão do próprio assento: as cartas dela e o que está na mesa.
 * Nunca recebe nem consulta as cartas dos adversários.
 * @returns {{target:number}|null}
 */
function decideAbility(view, cfg = {}, status = null) {
  if (!status || !status.usable || status.id !== 'substituicao') return null;
  if (!view || !view.hand || !view.legal || !view.legal.play) return null;
  const h = view.hand;
  const mine = h.myCards;
  if (!mine || !mine.length || !status.targets || !status.targets.length) return null;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const worst = Math.min(...mine.map(pw));
  const diff = cfg.difficulty || 'normal';
  let use;
  if (diff === 'easy') {
    use = Math.random() < 0.4;
  } else {
    // vale trocar quando a pior carta dela é fraca (comuns vão de 0 = 4 até 9 = 3)
    const limit = (diff === 'hard' ? 6 : 5) + (h.value >= 3 ? 1 : 0);
    use = worst <= limit || (diff === 'normal' && Math.random() < 0.1);
  }
  if (!use) return null;
  // alvo: quem ainda vai jogar nesta vaza; depois, quem tem mais cartas
  const trick = h.tricks[h.tricks.length - 1];
  const played = new Set(trick.plays.map((p) => p.seat));
  const cands = status.targets.slice().sort((a, b) =>
    (Number(played.has(a)) - Number(played.has(b))) || (h.counts[b] - h.counts[a]) || (Math.random() - 0.5));
  return { target: cands[0] };
}

/**
 * Atualiza a memória pública de blefes ao fim de uma mão.
 * Usa apenas cartas que foram abertas na mesa.
 */
function observeHand(memory, view, askerSeats = []) {
  if (!view || !view.hand) return memory;
  memory.opp = memory.opp || {};
  const h = view.hand;
  const mr = h.manilhaRank;
  const askers = new Set(askerSeats);
  for (const s of askers) {
    const shown = [];
    for (const t of h.tricks) for (const p of t.plays) if (p.seat === s && p.card && !p.covered) shown.push(p.card);
    const st = (memory.opp[s] = memory.opp[s] || { asks: 0, bluffs: 0 });
    if (shown.length < 2) continue; // pouca informação
    st.asks += 1;
    const best = Math.max(...shown.map((c) => C.cardPower(c, mr)));
    if (best < 8) st.bluffs += 1; // pediu sem nada acima de um Ás
  }
  return memory;
}

module.exports = { decide, decideAbility, observeHand, winProbability, buildContext, heuristicPlay };
