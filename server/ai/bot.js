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
 *
 * Habilidades dos adversários: a mesa informa (cfg.threats) quais habilidades
 * cada adversário ainda pode usar nesta mão. Isso é público (recargas e usos
 * aparecem nas plaquinhas). Nas simulações, o bot supõe que o adversário vai
 * usá-las quando forem boas para ele: o Makoto com o Moldar Sombras pronto pode
 * transformar a pior carta num Zap, a Brena pode derramar cerveja na nossa
 * melhor carta, e assim por diante. Assim, mesmo vendo as cartas do Makoto pela
 * Telepatia, o bot não pede truco até 12 contando com uma vitória que ainda
 * pode escapar.
 */
const C = require('../truco/cards');
const E = require('../truco/engine');
const AB = require('../truco/abilities');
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

function buildContext(view, threats = []) {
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
  // cartas vistas legitimamente: pela Telepatia do próprio bot ou pela Sentinela (dele ou do parceiro),
  // que em dupla mostra a mão do alvo aos dois
  for (const seen of h.visions || (h.vision ? [h.vision] : [])) {
    if (!seen || !Array.isArray(seen.cards) || hands[seen.seat] !== null) continue;
    hands[seen.seat] = seen.cards.slice();
    for (const c of seen.cards) known.add(c);
  }
  const playedBy = Array.from({ length: n }, () => []);
  for (const t of h.tricks) {
    for (const p of t.plays) {
      if (p.card) { known.add(p.card); if (!p.covered) playedBy[p.seat].push(p.card); }
    }
  }
  const unknown = C.makeDeck().filter((c) => !known.has(c));
  return {
    view, h, n, me, mr, pw, hands, unknown, counts: h.counts, playedBy, rules: { allTiedWinner: 'none' },
    threats: Array.isArray(threats) ? threats.filter((t) => t && teamOf(t.seat) !== teamOf(me)) : [],
    aware: 0,
  };
}

function worstOf(cards, pw) {
  let wi = 0;
  for (let i = 1; i < cards.length; i++) if (pw(cards[i]) < pw(cards[wi])) wi = i;
  return wi;
}

function bestOf(cards, pw, skip = null) {
  let bi = -1;
  for (let i = 0; i < cards.length; i++) {
    if (cards[i] === skip) continue;
    if (bi < 0 || pw(cards[i]) > pw(cards[bi])) bi = i;
  }
  return bi;
}

/** Efeitos já em andamento que a visão mostra (ofuscados e persuadidos jogam de um jeito forçado). */
function knownEffects(ctx, hands) {
  const forced = {};
  const h = ctx.h;
  for (const s of h.persuaded || []) {
    if (s === ctx.me || !hands[s] || !hands[s].length) continue;
    forced[s] = hands[s][bestOf(hands[s], ctx.pw)];
  }
  for (const s of h.blinded || []) if (s !== ctx.me && forced[s] === undefined) forced[s] = 'blind';
  return forced;
}

/**
 * Aplica, numa mão sorteada, as habilidades que os adversários ainda podem
 * usar, do jeito que mais os favorece. aware = chance de o bot levar cada uma
 * em conta (depende da dificuldade). reserved = carta que o bot vai jogar
 * agora (já está na mesa quando o adversário agir).
 * Devolve as jogadas forçadas que essas habilidades criam.
 */
function applyThreats(ctx, hands, aware, reserved, forced) {
  const threats = ctx.threats;
  if (!threats || !threats.length || !(aware > 0)) return forced;
  const { pw, n, me } = ctx;
  const myTeam = teamOf(me);
  const ours = [];
  for (let s = 0; s < n; s++) if (teamOf(s) === myTeam) ours.push(s);
  const ourBest = () => {
    let best = null;
    for (const s of ours) {
      const hh = hands[s];
      if (!hh || !hh.length) continue;
      const i = bestOf(hh, pw, s === me ? reserved : null);
      if (i >= 0 && (!best || pw(hh[i]) > best.p)) best = { seat: s, i, p: pw(hh[i]) };
    }
    return best;
  };
  const teamScore = (team) => {
    let t = 0;
    for (let s = 0; s < n; s++) if (teamOf(s) === team && hands[s]) t += handScore(hands[s], pw);
    return t;
  };
  // Habilidades de uso limitado (magias, Mãos Fantasmas, Carta na Manga...) são da partida inteira:
  // ninguém gasta todas numa mão só. Cada adversário recebe, por simulação, um orçamento de usos
  // para esta mão (quase sempre 0, 1 ou 2), dividido entre as habilidades limitadas dele. Sem isso
  // o bot supunha a Elsa queimando seis cartas na mesma mão e corria de todo truco.
  // A média de usos por mão (t.rate) vem do que cada um já fez nesta partida: quem nunca gasta
  // as magias passa a ser temido cada vez menos; quem gasta muito continua sendo levado a sério.
  const budget = {};
  const spend = (t) => {
    if (!t.uses) return 1; // de recarga: uma vez por mão, se estiver pronta
    if (budget[t.seat] === undefined && t.rate === Infinity) budget[t.seat] = 2; // pior caso (Sentinela)
    if (budget[t.seat] === undefined) {
      const mean = clamp(t.rate ?? 0.75, 0.05, 1.6);
      const p0 = Math.exp(-mean);
      const p1 = mean * p0;
      const r = rand();
      budget[t.seat] = r < p0 ? 0 : r < p0 + p1 ? 1 : 2;
    }
    const k = Math.min(budget[t.seat], t.uses);
    budget[t.seat] -= k;
    return k;
  };
  for (const t of threats) {
    if (rand() >= aware) continue;
    const oh = hands[t.seat];
    if (!oh || !oh.length) continue;
    // marca e espelhos são defensivos/de apoio: não mudam a mão sorteada
    if (t.ability === 'marca' || t.ability === 'espelho' || t.ability === 'sentinela') continue;
    const times = spend(t);
    if (times <= 0) continue;
    switch (t.ability) {
      case 'moldar':
      case 'falsificacao': {
        // a pior carta vira a melhor que ele ainda não tem (uma cópia vale até o Zap)
        const wi = worstOf(oh, pw);
        const to = forgeChoices(oh, ctx.mr)[0];
        if (to && pw(to) > pw(oh[wi])) oh[wi] = to;
        break;
      }
      case 'manga': {
        if (times <= 0) break;
        const wi = worstOf(oh, pw);
        const used = new Set();
        for (const hh of hands) if (hh) for (const c of hh) used.add(c);
        const better = ctx.unknown.filter((c) => !used.has(c) && pw(c) > pw(oh[wi]));
        if (better.length) {
          const levels = [...new Set(better.map(pw))];
          const lv = levels[Math.floor(rand() * levels.length)];
          const pool = better.filter((c) => pw(c) === lv);
          oh[wi] = pool[Math.floor(rand() * pool.length)];
        }
        break;
      }
      case 'pancada':
      case 'martelada':
      case 'pancada_rapida': {
        // só compensa para ele se a mão da equipe dele for pior que a nossa
        if (teamScore(teamOf(t.seat)) >= teamScore(myTeam)) break;
        const pool = [];
        const counts = hands.map((hh, s) => {
          if (!hh) return 0;
          const c = hh.filter((x) => !(s === me && x === reserved));
          pool.push(...c);
          return c.length;
        });
        fastShuffle(pool);
        let k = 0;
        for (let s = 0; s < n; s++) {
          if (!hands[s]) continue;
          const keep = s === me && reserved && hands[s].includes(reserved);
          hands[s] = pool.slice(k, (k += counts[s]));
          if (keep) hands[s].push(reserved);
        }
        break;
      }
      case 'substituicao': {
        const b = ourBest();
        const wi = worstOf(oh, pw);
        if (b && b.p > pw(oh[wi])) { const c = hands[b.seat][b.i]; hands[b.seat][b.i] = oh[wi]; oh[wi] = c; }
        break;
      }
      case 'substituicao_total': {
        let pick = null;
        for (const s of ours) {
          const hh = hands[s];
          if (!hh || hh.length !== oh.length || (s === me && reserved)) continue;
          if (pick === null || handScore(hh, pw) > handScore(hands[pick], pw)) pick = s;
        }
        if (pick !== null && handScore(hands[pick], pw) > handScore(oh, pw)) {
          const tmp = hands[pick]; hands[pick] = oh; hands[t.seat] = tmp;
        }
        break;
      }
      case 'cerveja': {
        for (let k = 0; k < (t.double ? 2 : 1); k++) {
          const b = ourBest();
          if (b) hands[b.seat].splice(b.i, 1);
        }
        break;
      }
      case 'gota_fogo':
      case 'relampago':
      case 'fluxo_gelo': {
        // magias da Elsa: cada uso destrói uma carta sorteada de alguém da nossa equipe
        for (let k = 0; k < times * (t.double ? 2 : 1); k++) {
          const cands = ours.filter((s) => hands[s] && hands[s].some((c) => !(s === me && c === reserved)));
          if (!cands.length) break;
          const s = cands[Math.floor(rand() * cands.length)];
          const idx = hands[s].map((c, i) => i).filter((i) => !(s === me && hands[s][i] === reserved));
          hands[s].splice(idx[Math.floor(rand() * idx.length)], 1);
        }
        break;
      }
      case 'extracao': {
        // Extração Sombria: ele ganha cópias de cartas já jogadas (sorteadas); conta-se até duas por mão
        const played = [];
        for (const tr of ctx.h.tricks || []) for (const p of tr.plays || []) if (p.card && !p.covered && !played.includes(p.card)) played.push(p.card);
        for (let k = 0; k < times; k++) {
          const pool = played.filter((c) => !oh.includes(c));
          if (!pool.length) break;
          oh.push(pool[Math.floor(rand() * pool.length)]);
        }
        break;
      }
      case 'maos_fantasmas': {
        // Mãos Fantasmas: cada uso tira uma carta sorteada de alguém da nossa equipe e a põe na mão dele
        for (let k = 0; k < times * (t.double ? 2 : 1); k++) {
          const cands = ours.filter((s) => hands[s] && hands[s].some((c) => !(s === me && c === reserved)));
          if (!cands.length) break;
          const s = cands[Math.floor(rand() * cands.length)];
          const idx = hands[s].map((c, i) => i).filter((i) => !(s === me && hands[s][i] === reserved));
          const stolen = hands[s].splice(idx[Math.floor(rand() * idx.length)], 1)[0];
          if (!oh.includes(stolen)) oh.push(stolen);
        }
        break;
      }
      case 'comer_vira':
      case 'molhar_vira': {
        // Comer Vira / Molhar Vira: a mão fica sem manilha. Ela só come se isso melhorar a equipe dela em relação à nossa.
        if (!ctx.mr) break;
        const cur = forced.__pw || pw;
        const flat = (c) => C.cardPower(c, null);
        const edge = (fn) => {
          let d = 0;
          for (let s = 0; s < n; s++) if (hands[s]) d += (teamOf(s) === myTeam ? -1 : 1) * handScore(hands[s], fn);
          return d;
        };
        if (edge(flat) > edge(cur)) forced.__pw = flat;
        break;
      }
      case 'troca_rapida': {
        // Troca Rápida: a vira (e a manilha) muda. Ela troca às cegas e, se não gostar,
        // troca de novo: fica com a manilha que for melhor para a mão dela.
        let cur = forced.__pw || pw;
        for (let k = 0; k < times; k++) {
          const ranks = C.RANKS.filter((r) => r !== ctx.mr);
          const nr = ranks[Math.floor(rand() * ranks.length)];
          const npw = (c) => C.cardPower(c, nr);
          if (handScore(oh, npw) > handScore(oh, cur)) { cur = npw; forced.__pw = npw; }
        }
        break;
      }
      case 'persuasao': {
        const b = ourBest();
        if (b && forced[b.seat] === undefined) forced[b.seat] = hands[b.seat][b.i];
        break;
      }
      case 'reflexao': {
        const s = ours.find((x) => x !== me && hands[x] && hands[x].length) ?? me;
        if (forced[s] === undefined) forced[s] = 'blind';
        break;
      }
      default: break;
    }
  }
  return forced;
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
function playout(ctx, hands, firstMove, forced = null) {
  const { h, n } = ctx;
  // a força das cartas muda se a vira for trocada no meio da mão (Troca Rápida)
  const pw = (forced && forced.__pw) || ctx.pw;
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
      } else if (forced && forced[turn] !== undefined) {
        // persuadido (a melhor carta sai virada) ou ofuscado (joga às cegas)
        const f = forced[turn];
        delete forced[turn];
        if (f === 'blind') {
          const i = Math.floor(rand() * hand.length);
          power = pw(hand[i]);
          hand.splice(i, 1);
        } else {
          const i = hand.indexOf(f);
          hand.splice(i >= 0 ? i : 0, 1);
          power = -1;
        }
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
    const forced = applyThreats(ctx, hands, ctx.aware, firstMove ? firstMove.card : null, knownEffects(ctx, hands));
    let w = 1;
    if (opts.oppAsked) {
      const br = clamp(opts.oppBluffRate ?? 0.15, 0.02, 0.6);
      let q = 0;
      for (let s = 0; s < ctx.n; s++) {
        if (teamOf(s) === myTeam) continue;
        q = Math.max(q, handQuality([...hands[s], ...ctx.playedBy[s]], ctx.pw));
      }
      w = br + (1 - br) * sigmoid((q - (opts.qCenter ?? 12)) / (opts.qScale ?? 2));
    }
    let first = firstMove;
    if (first && hands[ctx.me] && !hands[ctx.me].includes(first.card)) first = null;
    const r = playout(ctx, hands, first, forced);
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

/** Com que frequência os adversários correm quando alguém pede (memória pública da mesa). */
function opponentRunRate(memory, view) {
  if (!memory || !memory.opp) return 0.4;
  let faced = 0;
  let runs = 0;
  for (let s = 0; s < view.n; s++) {
    if (teamOf(s) === teamOf(view.seat)) continue;
    const st = memory.opp[s];
    if (st) { faced += st.faced || 0; runs += st.runs || 0; }
  }
  return (runs + 2) / (faced + 5); // prior ~40%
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
  const oppRaised = ctx.h.lastRaiserTeam !== null && ctx.h.lastRaiserTeam !== teamOf(ctx.me);
  // Profissional: se o adversário ACEITOU o nosso pedido, ele também gostou da mão (sinal mais fraco)
  const oppAccepted = ctx.readsAccepts && !oppRaised && ctx.h.value > 1;
  const opts = {
    oppAsked: oppRaised || oppAccepted,
    oppBluffRate: oppAccepted ? 0.35 : opponentBluffRate(memory, ctx.view),
    qCenter: oppAccepted ? 10 : ctx.qCenter,
    qScale: ctx.qScale,
  };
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
  // Ordem do General: o adversário foi obrigado a correr do próximo truco (pontos certos) ou a aceitar
  const ordered = (h.orders || []).filter((o) => teamOf(o.target) !== teamOf(ctx.me));
  if (ordered.some((o) => o.kind === 'correr')) return { type: 'bet', bluff: false, p: 1 };
  // a Sentinela Espectral do parceiro gritou: a mão está perdida, não é hora de pedir nada
  if (h.sentinel && h.sentinel.alert) return null;
  const p = clamp(winProbability(ctx, d.samples, {}) + noise(d.noise + per.variance * 0.5), 0, 1);
  // ele vai ter que aceitar: vale pedir sempre que a chance de ganhar passa da metade
  if (ordered.some((o) => o.kind === 'aceitar') && p >= 0.55) return { type: 'bet', bluff: false, p };
  let threshold = 0.74 - per.aggression + (d.askShift || 0);
  if (opp + proposed >= target && my + h.value < target) threshold += 0.06 + per.caution;
  if (my + proposed >= target) threshold -= 0.04;
  threshold += (proposed - 3) * 0.01;
  // antes de qualquer carta, o calculista espera ver a mesa
  if (h.tricks.length === 1 && h.tricks[0].plays.length === 0 && (per.id === 'oren' || per.id === 'leni')) threshold += 0.05;
  if (d.pro && p >= 0.92 && h.value === 1 && h.tricks.length === 1 && h.tricks[0].plays.length === 0 && rand() < 0.25 && opp < target - 3) {
    // Profissional: às vezes segura a mão monstruosa, para o adversário pedir e ele aumentar
    return null;
  }
  if (p >= threshold) return { type: 'bet', bluff: false, p };
  // blefe não cola contra quem tem uma Sentinela Espectral vigiando: ela enxerga a mão
  if ((h.sentinels || []).some((s) => teamOf(s) !== teamOf(ctx.me))) return null;
  const safe = opp + proposed < target && h.value < 9;
  if (d.pro) {
    // blefe calculado: só contra quem costuma correr, e na medida certa
    const runRate = opponentRunRate(cfg.memory, view);
    const want = clamp((runRate - 0.5) * 1.6, 0, 0.55) * (proposed <= 3 ? 1 : 0.5);
    if (safe && p < 0.4 && rand() < want) return { type: 'bet', bluff: true, p };
    return null;
  }
  const bluffChance = per.bluff * d.bluffMul * (proposed <= 3 ? 1 : 0.5);
  if (safe && p < 0.42 && rand() < bluffChance) return { type: 'bet', bluff: true, p };
  return null;
}

function decideResponse(ctx, cfg) {
  const { p: per, d } = cfg;
  const { view, h } = ctx;
  const pend = h.pending;
  const { my, opp, target } = scoreContext(view);
  const modelOpp = d.modelOpponents || per.readsOpponents;
  // taxa de blefe: o que já se viu na mesa e o que a frequência de pedidos obriga a supor
  const seen = modelOpp ? opponentBluffRate(cfg.memory, view) : 0.2;
  const br = modelOpp ? Math.max(seen, impliedBluffRate(cfg.memory, view, pend.bySeat)) : seen;
  let p = winProbability(ctx, d.samples, { oppAsked: true, oppBluffRate: br, qCenter: d.qCenter, qScale: d.qScale });
  p = clamp(p + noise(d.noise + per.variance * 0.5) - d.gullible, 0, 1);
  // a sentinela do parceiro viu todas as cartas e gritou: o bot quase não acredita mais na mão
  if (h.sentinel && h.sentinel.alert) p *= 0.25;
  // valor esperado: aceitar ⇒ ±proposed ; correr ⇒ -prev
  let threshold = (pend.proposed - pend.prev) / (2 * pend.proposed);
  threshold += 0.01 + per.caution - per.aggression * 0.6 + (d.respShift || 0);
  if (opp + pend.prev >= target) threshold = -1; // correr perde a partida de qualquer jeito
  else if (opp + pend.proposed >= target) threshold += 0.12 + per.caution; // perder o aceite encerra o jogo
  if (my + pend.proposed >= target) threshold -= 0.05;
  const raiseTo = view.legal.respond.raiseTo;
  if (raiseTo && p > 0.8 - per.aggression + (d.raiseShift || 0) && opp + pend.proposed < target) {
    return { type: 'respond', answer: 'raise', p };
  }
  const watched = (h.sentinels || []).some((s) => teamOf(s) !== teamOf(ctx.me));
  if (raiseTo && !watched && p > threshold && rand() < per.bluff * d.bluffMul * 0.25 && opp + raiseTo < target) {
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
  const ctx = buildContext(view, cfg.threats);
  ctx.aware = full.d.threatAware ?? 0.5;
  ctx.qCenter = full.d.qCenter;
  ctx.readsAccepts = !!full.d.readsAccepts;
  ctx.qScale = full.d.qScale;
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
  // sem vira (a Luci comeu) não existe manilha: a carta mais forte é o 3
  const order = mr ? [mr + 'p', mr + 'c', mr + 'e', mr + 'o'] : [];
  for (const r of ['3', '2', 'A', 'K', 'J', 'Q', '7', '6', '5', '4']) if (r !== mr) for (const su of ['p', 'c', 'e', 'o']) order.push(r + su);
  return order.filter((c) => !mine.includes(c));
}

/**
 * Bots com habilidades decidem se usam alguma agora (na vez de jogar). A mesa
 * chama de novo depois de cada uso, então um bot com várias habilidades pode
 * encadear (Telepatia e, sabendo as cartas do alvo, Substituição).
 * Só olha a visão do próprio assento: as cartas dele, o que está na mesa e,
 * se o próprio bot usou Telepatia, as cartas que ele leu. Nunca consulta
 * cartas alheias por fora das regras.
 * @param statuses lista de situações (AB.status) das habilidades prontas
 * @returns {{ability:string, target?:number, cardId?:string, toCard?:string}|null}
 */
/**
 * Ordem do General e Persuasão (as mesmas opções; `ability` diz qual das duas usar):
 * as opções vêm do servidor (st.orders: alvo → [{ id, ok, favor }]). Prioridade:
 * fazer o adversário atacar o próprio parceiro; obrigá-lo a ajudar com a pior carta; com mão forte,
 * mandar aceitar o próximo truco (e pedir em seguida); com mão fraca e o truco na mão, mandar correr
 * (e pedir: pontos certos); proibir habilidades de quem tem ataque pronto; ou a carta forte virada.
 */
function decideOrder(view, cfg, st, k, ability = 'ordem') {
  const h = view.hand;
  const targets = Object.keys(st.orders).map(Number).filter((t) => (st.targets || []).includes(t));
  if (!targets.length) return null;
  if (k.diff === 'easy' && !k.chance(0.45)) return null;
  // quem ainda vai jogar nesta vaza primeiro
  targets.sort((a, b) => Number(k.played.has(a)) - Number(k.played.has(b)) || (h.counts[b] - h.counts[a]));
  const ok = (t, id, favor) => (st.orders[t] || []).find((o) => o.id === id && o.ok && (favor === undefined || o.favor === favor));
  const pick = (id, favor) => { for (const t of targets) { const o = ok(t, id, favor); if (o) return { ability, target: t, order: id, ...(id === 'ajudar' ? { favor: o.favor } : {}) }; } return null; };
  if (k.diff === 'easy') {
    const all = [];
    for (const t of targets) for (const o of st.orders[t]) if (o.ok) all.push({ ability, target: t, order: o.id, ...(o.id === 'ajudar' ? { favor: o.favor } : {}) });
    return all.length ? all[Math.floor(Math.random() * all.length)] : null;
  }
  const canBetNow = !!(view.legal && view.legal.bet);
  const threats = cfg.threats || [];
  const strong = k.bestP >= 9 && k.avg >= 5.5;
  const weak = k.avg <= 3.5 && k.bestP <= 7;
  return pick('atacar')
    || (k.worstP <= 5 ? pick('ajudar', view.seat) || pick('ajudar') : null)
    || (strong && (canBetNow || h.value < 3) ? pick('aceitar') : null)
    || (weak && canBetNow && h.value <= 3 ? pick('correr') : null)
    || (targets.some((t) => threats.some((x) => x.seat === t && (AB.TARGETED[x.ability] || AB.TABLE[x.ability]))) ? pick('calar') : null)
    || (k.sharp || k.chance(0.6) ? pick('virar') : null);
}

// ofuscado, o bot imagina a própria mão mediana (uma dama/valete) e não usa as habilidades que
// escolhem uma carta dele ou que só valem a pena conhecendo a mão (sem manilha, por exemplo)
const BLIND_POWER = 4;
const BLIND_SKIP = ['manga', 'moldar', 'falsificacao', 'comer_vira', 'molhar_vira', 'troca_rapida'];

function decideAbility(view, cfg = {}, statuses = []) {
  const list = (Array.isArray(statuses) ? statuses : [statuses]).filter((st) => st && st.usable);
  if (!list.length || !view || !view.hand || !view.legal || !view.legal.play) return null;
  const h = view.hand;
  // ofuscado (Reflexão): não vê as próprias cartas, mas pode usar habilidades. Decide como se a mão
  // fosse mediana (força BLIND_POWER) e deixa de lado as que escolhem ou dependem de uma carta própria
  const blind = !!h.blind && !h.myCards;
  const mine = blind ? Array((h.counts && h.counts[view.seat]) || 0).fill(null) : h.myCards;
  if (!mine || !mine.length) return null;
  const pw = (c) => (c ? C.cardPower(c, h.manilhaRank) : BLIND_POWER);
  const diff = cfg.difficulty || 'normal';
  const sharp = diff === 'hard' || diff === 'pro';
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
  if (blind) for (const id of BLIND_SKIP) delete by[id];
  const myTeam = teamOf(view.seat);
  // espelhos do outro lado devolvem o que for contra quem eles protegem (ou, protegendo a mesa, as
  // habilidades de mesa): os bots espertos não atacam ali (o Fácil às vezes esquece)
  const enemyMirrors = (h.mirrors || []).filter((mi) => teamOf(mi.seat) !== myTeam);
  if (enemyMirrors.length && !(diff === 'easy' && chance(0.3))) {
    const guarded = (t) => enemyMirrors.some((mi) => mi.ward === t || (mi.ward === 'team' && teamOf(mi.seat) === teamOf(t)));
    const tableGuarded = enemyMirrors.some((mi) => mi.ward === 'table');
    for (const id of Object.keys(by)) {
      if (AB.TABLE[id] && tableGuarded) { delete by[id]; continue; }
      if (!AB.TARGETED[id]) continue;
      const free = (by[id].targets || []).filter((t) => !guarded(t));
      if (free.length) by[id] = { ...by[id], targets: free };
      else delete by[id];
    }
  }
  if (!Object.keys(by).length) return null;
  // adversário marcado pela nossa equipe (Marca da Reverberação): o próximo golpe nele vale dobrado
  const markedByUs = new Set((h.marks || []).filter((mk) => teamOf(mk.by) === myTeam).map((mk) => mk.target));
  // habilidades com usos limitados por partida (Pancada, Carta na Manga): os
  // bots espertos guardam para quando a mão vale mais ou a partida aperta
  const sc = view.score || [0, 0];
  const tgt = (view.rules && view.rules.targetScore) || 12;
  const top = Math.max(sc[0], sc[1]);
  const handsLeft = Math.max(1, Math.round((tgt - top) / 1.4));
  const spare = (st) => {
    if (!st.uses) return true;
    // repetir na mesma vaza só quando a mão vale mais ou a partida aperta
    if (st.usedNow && diff !== 'easy' && !(stakes || top >= tgt - 3)) return false;
    if (st.usedNow && diff === 'easy' && !chance(0.3)) return false;
    if (diff === 'easy') return true;
    if (stakes || top >= tgt - 3) return true;
    if (diff === 'normal') return st.usesLeft >= 2 || chance(0.5);
    return st.usesLeft * 3 >= handsLeft;
  };
  // alvo: quem ainda vai jogar nesta vaza; depois, quem tem mais cartas
  const target = (st, pool = st.targets) => pool.slice().sort((a, b) =>
    (Number(markedByUs.has(b)) - Number(markedByUs.has(a))) ||
    (Number(played.has(a)) - Number(played.has(b))) || (h.counts[b] - h.counts[a]) || (Math.random() - 0.5))[0];
  const flat = (c) => C.cardPower(c, null);

  // ---- habilidades dos personagens jogáveis (quando sentam como bots) e as novas das NPCs
  // Sentinela Espectral: no começo da mão revela as mãos adversárias para ele e o parceiro
  if (by.sentinela && (diff === 'easy' ? chance(0.4) : trickNo === 0 || chance(0.6))) return { ability: 'sentinela' };
  // Espelho das Preces Negadas: quando os adversários têm habilidades prontas contra nós ou contra a mesa.
  // Protege a mesa se o perigo maior vem das habilidades de mesa; senão, ele mesmo (ou o parceiro).
  if (by.espelho) {
    const threats = cfg.threats || [];
    const aimed = threats.filter((t) => AB.TARGETED[t.ability] && t.ability !== 'ordem').length;
    const onTable = threats.filter((t) => AB.TABLE[t.ability]).length;
    const danger = aimed + onTable > 0;
    if (danger ? (diff !== 'easy' || chance(0.5)) : chance(diff === 'easy' ? 0.12 : 0.05)) {
      const wards = by.espelho.wards || [view.seat];
      let ward = onTable > aimed && wards.includes('table') ? 'table' : view.seat;
      // em dupla, às vezes protege o parceiro (quando ele tem mais cartas para perder)
      const ally = view.n === 4 ? (view.seat + 2) % 4 : null;
      if (ward !== 'table' && ally !== null && wards.includes(ally) && (h.counts[ally] > h.counts[view.seat] || chance(diff === 'easy' ? 0.5 : 0.3))) ward = ally;
      return { ability: 'espelho', ward };
    }
  }
  // Ordem do General (Seirios): escolhe o alvo e a ordem que mais rende agora
  if (by.ordem && by.ordem.orders) {
    const want = decideOrder(view, cfg, by.ordem, { diff, sharp, chance, played, bestP, avg, worstP, stakes });
    if (want) return want;
  }
  // Marca da Reverberação: num adversário que ainda vai jogar (o eco vem do parceiro ou dos espelhos)
  if (by.marca && (diff === 'easy' ? chance(0.3) : sharp ? trickNo <= 1 || chance(0.5) : chance(0.45))) {
    const pool = by.marca.targets.filter((t) => !played.has(t));
    return { ability: 'marca', target: target(by.marca, pool.length ? pool : by.marca.targets) };
  }
  // Reflexão: ofusca quem ainda vai jogar nesta vaza (recarrega a cada mão)
  if (by.reflexao) {
    const pool = by.reflexao.targets.filter((t) => !played.has(t));
    if (pool.length && (sharp ? true : chance(diff === 'easy' ? 0.3 : 0.6))) return { ability: 'reflexao', target: target(by.reflexao, pool) };
  }
  // Magias da Elsa: destroem uma carta sorteada; gastas quando a mão vale mais ou cedo na mão
  for (const id of ['gota_fogo', 'relampago', 'fluxo_gelo']) {
    if (by[id] && spare(by[id]) && (diff === 'easy' ? chance(0.3) : stakes || (trickNo <= 1 && chance(0.45)) || chance(0.15))) return { ability: id, target: target(by[id]) };
  }
  // Mãos Fantasmas: rouba de quem ainda vai jogar
  if (by.maos_fantasmas && spare(by.maos_fantasmas) && (diff === 'easy' ? chance(0.35) : stakes || avg <= 5 || chance(0.3))) {
    return { ability: 'maos_fantasmas', target: target(by.maos_fantasmas) };
  }
  // Extração Sombria: há uma carta forte na mesa para copiar
  if (by.extracao && spare(by.extracao)) {
    const pool = [];
    for (const tr of h.tricks) for (const p of tr.plays) if (p.card && !p.covered && !mine.includes(p.card) && !pool.includes(p.card)) pool.push(p.card);
    if (pool.some((c) => pw(c) > worstP) && (diff === 'easy' ? chance(0.4) : pool.some((c) => pw(c) >= 8) || chance(0.3))) return { ability: 'extracao' };
  }
  // Comer Vira / Molhar Vira: sem manilha na mão e com cartas comuns fortes, a mão sem manilha favorece
  for (const id of ['comer_vira', 'molhar_vira']) {
    if (!by[id] || !h.vira) continue;
    const hasManilha = mine.some((c) => pw(c) >= 10);
    const bestFlat = Math.max(...mine.map(flat));
    if (!hasManilha && (bestFlat >= 8 ? (diff !== 'easy' || chance(0.5)) : diff === 'easy' && chance(0.2))) return { ability: id };
  }
  // Troca Rápida: sem manilha e com mão fraca, vale tentar outra vira
  if (by.troca_rapida && h.vira && spare(by.troca_rapida) && !mine.some((c) => pw(c) >= 10) && avg <= 5 && chance(diff === 'easy' ? 0.3 : 0.6)) {
    return { ability: 'troca_rapida' };
  }
  // Moldar Sombras: como a Falsificação, a pior carta vira a melhor que ele ainda não tem
  if (by.moldar && (diff === 'easy' ? chance(0.4) : worstP <= (sharp ? 5 : 4) && (stakes || trickNo <= 1 || chance(0.5)))) {
    const opts = forgeChoices(mine, h.manilhaRank);
    const k = sharp ? 0 : Math.floor(Math.random() * Math.min(opts.length, diff === 'easy' ? 6 : 2));
    if (opts[k]) return { ability: 'moldar', cardId: worstCard, toCard: opts[k] };
  }

  // Telepatia: no começo da mão, para saber o que o adversário tem
  // (se o parceiro já mostra a mão de um adversário pela Sentinela, ela lê a mente do outro)
  const seenNow = h.visions || (h.vision ? [h.vision] : []);
  const unread = by.telepatia ? by.telepatia.targets.filter((t) => !seenNow.some((x) => x.seat === t)) : [];
  if (by.telepatia && unread.length && !seenNow.some((x) => !x.shared) && (diff === 'easy' ? chance(0.4) : trickNo === 0 || chance(0.5))) {
    return { ability: 'telepatia', target: target(by.telepatia, unread) };
  }
  // Substituição Total: com a mente lida, troca se a mão do alvo for claramente melhor;
  // sem saber, só como cartada de desespero com uma mão muito fraca
  if (by.substituicao_total) {
    const st = by.substituicao_total;
    if (h.vision && st.targets.includes(h.vision.seat)) {
      if (handScore(h.vision.cards, pw) > handScore(mine, pw) + 1.5) return { ability: 'substituicao_total', target: h.vision.seat };
    } else if (mine.length >= 2 && bestP <= (sharp ? 3 : 4) && (diff !== 'easy' || chance(0.4))) {
      return { ability: 'substituicao_total', target: target(st) };
    }
  }
  // Persuasão (Oren): as mesmas opções da Ordem do General, escolhidas do mesmo jeito
  if (by.persuasao && by.persuasao.orders) {
    const want = decideOrder(view, cfg, by.persuasao, { diff, sharp, chance, played, bestP, avg, worstP, stakes }, 'persuasao');
    if (want) return want;
  } else if (by.persuasao) {
    // sem a lista de opções: a de sempre, em quem ainda vai jogar nesta vaza (a melhor carta sai virada)
    const pool = by.persuasao.targets.filter((t) => !played.has(t));
    if (pool.length && (sharp || chance(diff === 'easy' ? 0.3 : 0.65))) return { ability: 'persuasao', target: target(by.persuasao, pool) };
  }
  // Jogar Cerveja: cedo na mão ou quando a aposta está alta
  if (by.cerveja && (diff === 'easy' ? chance(0.35) : trickNo <= 1 || stakes || chance(0.4))) {
    return { ability: 'cerveja', target: target(by.cerveja) };
  }
  // Falsificação: a pior carta vira a melhor que ele ainda não tem
  if (by.falsificacao && (diff === 'easy' ? chance(0.4) : worstP <= (sharp ? 5 : 4))) {
    const opts = forgeChoices(mine, h.manilhaRank);
    const k = sharp ? 0 : Math.floor(Math.random() * Math.min(opts.length, diff === 'easy' ? 6 : 2));
    return { ability: 'falsificacao', cardId: worstCard, toCard: opts[k] };
  }
  // Carta na Manga: troca a pior carta (a nova é sempre mais forte)
  if (by.manga && spare(by.manga) && (diff === 'easy' ? chance(0.4) : worstP <= (sharp ? 6 : 5) + (stakes ? 1 : 0))) {
    return { ability: 'manga', cardId: worstCard };
  }
  // Pancada / Martelada / Pancada Rápida: mão fraca, melhor embaralhar tudo
  for (const id of ['pancada', 'martelada', 'pancada_rapida']) {
    if (by[id] && spare(by[id]) && mine.length >= 2 && (diff === 'easy' ? chance(0.35) : avg <= (sharp ? 3.5 : 3))) return { ability: id };
  }
  // Substituição: com a mente do alvo lida (Telepatia na mesma vez), ela sabe se a troca compensa
  if (by.substituicao && h.vision && by.substituicao.targets.includes(h.vision.seat) && h.vision.cards.length) {
    const theirBest = Math.max(...h.vision.cards.map(pw));
    if (theirBest > worstP && (diff !== 'easy' || chance(0.6))) return { ability: 'substituicao', target: h.vision.seat };
  }
  // sem saber: a pior carta é fraca o bastante para valer a troca
  if (by.substituicao && !(h.vision && by.substituicao.targets.includes(h.vision.seat))) {
    let use;
    if (diff === 'easy') use = chance(0.4);
    else use = worstP <= (sharp ? 6 : 5) + (stakes ? 1 : 0) || (diff === 'normal' && chance(0.1));
    if (use) return { ability: 'substituicao', target: target(by.substituicao) };
  }
  return null;
}

/**
 * Com que frequência os adversários pedem truco (memória pública da mesa). Quem pede em quase
 * toda mão não pode estar sempre com a mão boa: pelo menos parte desses pedidos é blefe, mesmo
 * que o bot nunca chegue a ver as cartas (correndo, ele não vê). Devolve a taxa de blefe que essa
 * frequência obriga a supor.
 */
function impliedBluffRate(memory, view, seat = null) {
  if (!memory || !memory.opp) return 0;
  let hands = 0;
  let asked = 0;
  for (let s = 0; s < view.n; s++) {
    if (teamOf(s) === teamOf(view.seat)) continue;
    if (seat !== null && view.n === 2 && s !== seat) continue;
    const st = memory.opp[s];
    if (st) { hands += st.hands || 0; asked += st.askedHands || 0; }
  }
  if (view.n === 4) hands = Math.max(1, hands / 2); // a dupla conta como um só pedidor por mão
  if (hands < 3) return 0;
  // uma mão realmente boa aparece em cerca de 30% das mãos; o resto dos pedidos é blefe
  const rate = (asked + 0.6) / (hands + 2);
  return clamp((rate - 0.32) / Math.max(rate, 0.01), 0, 0.82);
}

/** Registra (memória pública) que um jogador aceitou, aumentou ou correu de um pedido. */
function observeResponse(memory, seat, answer) {
  if (!memory) return memory;
  memory.opp = memory.opp || {};
  const st = (memory.opp[seat] = memory.opp[seat] || { asks: 0, bluffs: 0 });
  st.faced = (st.faced || 0) + 1;
  if (answer === 'run') st.runs = (st.runs || 0) + 1;
  return memory;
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
  // quantas mãos cada um jogou e em quantas pediu (vale mesmo quando ninguém viu as cartas)
  for (let s = 0; s < (view.n || 0); s++) {
    const st = (memory.opp[s] = memory.opp[s] || { asks: 0, bluffs: 0 });
    st.hands = (st.hands || 0) + 1;
    if (askers.has(s)) st.askedHands = (st.askedHands || 0) + 1;
  }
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

module.exports = {
  decideOrder, decide, decideAbility, observeHand, observeResponse, winProbability, buildContext, heuristicPlay, applyThreats, knownEffects, impliedBluffRate };
