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
  // Telepatia: cartas vistas legitimamente pela habilidade do próprio bot
  if (h.vision && Array.isArray(h.vision.cards) && hands[h.vision.seat] === null) {
    hands[h.vision.seat] = h.vision.cards.slice();
    for (const c of h.vision.cards) known.add(c);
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
      if (!hand) return 'none';
      if (hand.length === 0) {
        // sem cartas (cerveja derramada): passa sem valer nada
        plays.push({ seat: turn, power: -1 });
        turn = (turn + 1) % n;
        continue;
      }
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

/** Força de uma mão para comparar mãos inteiras (melhor carta pesa mais). */
function handScore(cards, pw) {
  const ps = cards.map(pw).sort((a, b) => b - a);
  return (ps[0] || 0) + (ps[1] || 0) * 0.6 + (ps[2] || 0) * 0.3;
}

/** As cartas mais fortes do baralho que o bot ainda não tem (para falsificar). */
function forgeChoices(mine, mr) {
  const order = [mr + 'p', mr + 'c', mr + 'e', mr + 'o'];
  for (const r of ['3', '2', 'A', 'K', 'J', 'Q', '7', '6', '5', '4']) if (r !== mr) for (const su of ['p', 'c', 'e', 'o']) order.push(r + su);
  return order.filter((c) => !mine.includes(c));
}

/**
 * Bots com habilidades decidem se usam alguma agora (na vez de jogar).
 * Só olha a visão do próprio assento: as cartas dele, o que está na mesa e,
 * se o próprio bot usou Telepatia, as cartas que ele leu. Nunca consulta
 * cartas alheias por fora das regras.
 * @param statuses lista de situações (AB.status) das habilidades prontas
 * @returns {{ability:string, target?:number, cardId?:string, toCard?:string}|null}
 */
function decideAbility(view, cfg = {}, statuses = []) {
  const list = (Array.isArray(statuses) ? statuses : [statuses]).filter((st) => st && st.usable);
  if (!list.length || !view || !view.hand || !view.legal || !view.legal.play) return null;
  const h = view.hand;
  const mine = h.myCards;
  if (!mine || !mine.length) return null;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const diff = cfg.difficulty || 'normal';
  const chance = (p) => Math.random() < p;
  const powers = mine.map(pw);
  const worstP = Math.min(...powers);
  const bestP = Math.max(...powers);
  const avg = powers.reduce((a, b) => a + b, 0) / powers.length;
  const worstCard = mine[powers.indexOf(worstP)];
  const trickNo = h.tricks.length - 1;
  const played = new Set(h.tricks[trickNo].plays.map((p) => p.seat));
  const stakes = h.value >= 3;
  const by = Object.fromEntries(list.map((st) => [st.id, st]));
  // alvo: quem ainda vai jogar nesta vaza; depois, quem tem mais cartas
  const target = (st, pool = st.targets) => pool.slice().sort((a, b) =>
    (Number(played.has(a)) - Number(played.has(b))) || (h.counts[b] - h.counts[a]) || (Math.random() - 0.5))[0];

  // Telepatia: no começo da mão, para saber o que o adversário tem
  if (by.telepatia && !h.vision && (diff === 'easy' ? chance(0.4) : trickNo === 0 || chance(0.5))) {
    return { ability: 'telepatia', target: target(by.telepatia) };
  }
  // Substituição Total: com a mente lida, troca se a mão do alvo for claramente melhor;
  // sem saber, só como cartada de desespero com uma mão muito fraca
  if (by.substituicao_total) {
    const st = by.substituicao_total;
    if (h.vision && st.targets.includes(h.vision.seat)) {
      if (handScore(h.vision.cards, pw) > handScore(mine, pw) + 1.5) return { ability: 'substituicao_total', target: h.vision.seat };
    } else if (mine.length >= 2 && bestP <= (diff === 'hard' ? 3 : 4) && (diff !== 'easy' || chance(0.4))) {
      return { ability: 'substituicao_total', target: target(st) };
    }
  }
  // Persuasão: em quem ainda vai jogar nesta vaza (a melhor carta dele sai virada)
  if (by.persuasao) {
    const pool = by.persuasao.targets.filter((t) => !played.has(t));
    if (pool.length && (diff === 'hard' || chance(diff === 'easy' ? 0.3 : 0.65))) return { ability: 'persuasao', target: target(by.persuasao, pool) };
  }
  // Jogar Cerveja: cedo na mão ou quando a aposta está alta
  if (by.cerveja && (diff === 'easy' ? chance(0.35) : trickNo <= 1 || stakes || chance(0.4))) {
    return { ability: 'cerveja', target: target(by.cerveja) };
  }
  // Falsificação: a pior carta vira a melhor que ele ainda não tem
  if (by.falsificacao && (diff === 'easy' ? chance(0.4) : worstP <= (diff === 'hard' ? 5 : 4))) {
    const opts = forgeChoices(mine, h.manilhaRank);
    const k = diff === 'hard' ? 0 : Math.floor(Math.random() * Math.min(opts.length, diff === 'easy' ? 6 : 2));
    return { ability: 'falsificacao', cardId: worstCard, toCard: opts[k] };
  }
  // Carta na Manga: troca a pior carta (a nova é sempre mais forte)
  if (by.manga && (diff === 'easy' ? chance(0.4) : worstP <= (diff === 'hard' ? 6 : 5) + (stakes ? 1 : 0))) {
    return { ability: 'manga', cardId: worstCard };
  }
  // Pancada: mão fraca, melhor embaralhar tudo
  if (by.pancada && mine.length >= 2 && (diff === 'easy' ? chance(0.35) : avg <= (diff === 'hard' ? 3.5 : 3))) {
    return { ability: 'pancada' };
  }
  // Substituição: a pior carta é fraca o bastante para valer a troca
  if (by.substituicao) {
    let use;
    if (diff === 'easy') use = chance(0.4);
    else use = worstP <= (diff === 'hard' ? 6 : 5) + (stakes ? 1 : 0) || (diff === 'normal' && chance(0.1));
    if (use) return { ability: 'substituicao', target: target(by.substituicao) };
  }
  return null;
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
