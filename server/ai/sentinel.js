'use strict';
/**
 * Sentinela Espectral (Meia Noite).
 *
 * O espírito enxerga TODAS as cartas da mesa e analisa a mão com lógica pura:
 * resolve o resto da mão por minimax (a equipe de Meia Noite escolhe sempre a
 * melhor jogada, os adversários respondem com a melhor deles). Se, mesmo
 * jogando tudo certo, a equipe não consegue ganhar a mão, a sentinela grita.
 *
 * Habilidades dos adversários entram na conta: para cada habilidade que eles
 * ainda podem usar nesta mão (informação pública, a mesma lista que os bots
 * recebem), a análise sorteia várias vezes o que aconteceria se ela fosse usada
 * a favor deles (o Makoto moldando um Zap, a Elsa destruindo cartas, a Reina
 * trocando a vira...) e resolve cada caso. O resultado é a fração de casos em
 * que a mão está perdida. Sem habilidades em jogo, a resposta é exata (0 ou 1).
 *
 * A análise supõe o pior caso razoável: cada adversário gasta até dois usos das
 * habilidades limitadas dele nesta mão, se isso o ajudar.
 *
 * O que sai daqui é o estado da sentinela (grita, comemora ou fica quieta),
 * entregue só a quem invocou e ao parceiro. As cartas que ela mostra aos dois
 * vêm da visão do jogo (engine.getView), não daqui.
 */
const C = require('../truco/cards');
const E = require('../truco/engine');
const AB = require('../truco/abilities');
const AI = require('./bot');

const teamOf = (s) => s % 2;
const ALERT_AT = 0.8;  // grita quando a mão está perdida em 80% dos casos ou mais
const CALM_AT = 0.6;   // e só se acalma quando cai abaixo de 60% (evita ficar piscando)

/**
 * Valor da mão para `team` com todas as cartas à vista e todos jogando o melhor
 * possível: 1 = vence, 0 = perde, 0.5 = ninguém leva.
 * st: { n, hands, plays, turn, leader, results, pw, rules, maoTeam, forced }
 */
function solve(st, team) {
  const { n, pw, rules, maoTeam } = st;
  const walk = (hands, plays, turn, leader, results, forced) => {
    if (plays.length === n) {
      let best = -2;
      for (const p of plays) if (p.power > best) best = p.power;
      const top = plays.filter((p) => p.power === best);
      const teams = new Set(top.map((p) => teamOf(p.seat)));
      let w;
      let next;
      if (teams.size === 1) { w = teamOf(top[0].seat); next = top[0].seat; } else {
        w = 'tie';
        next = rules.tieNextLeader === 'starter' ? leader : top[top.length - 1].seat;
      }
      const res = results.concat([w]);
      const d = E.handWinner(res, rules, maoTeam);
      if (d !== null) return d === team ? 1 : d === 'none' ? 0.5 : 0;
      if (res.length >= 3) return 0.5;
      return walk(hands, [], next, next, res, forced);
    }
    const hand = hands[turn];
    const nextTurn = (turn + 1) % n;
    if (!hand || hand.length === 0) {
      // sem cartas: passa sem valer nada
      return walk(hands, plays.concat([{ seat: turn, power: -1 }]), nextTurn, leader, results, forced);
    }
    const without = (i) => hands.map((hh, s) => (s === turn ? hh.filter((_, k) => k !== i) : hh));
    const f = forced ? forced[turn] : undefined;
    if (f !== undefined) {
      const rest = { ...forced };
      delete rest[turn];
      if (f === 'blind') {
        // ofuscado: joga às cegas, qualquer carta com a mesma chance
        let sum = 0;
        for (let i = 0; i < hand.length; i++) sum += walk(without(i), plays.concat([{ seat: turn, power: pw(hand[i]) }]), nextTurn, leader, results, rest);
        return sum / hand.length;
      }
      // persuadido: a carta mais forte sai virada
      const i = Math.max(0, hand.indexOf(f));
      return walk(without(i), plays.concat([{ seat: turn, power: -1 }]), nextTurn, leader, results, rest);
    }
    const ours = teamOf(turn) === team;
    let val = ours ? -1 : 2;
    const tried = new Set();
    for (let i = 0; i < hand.length; i++) {
      const p = pw(hand[i]);
      if (tried.has(p)) continue; // cartas de mesma força dão no mesmo
      tried.add(p);
      const v = walk(without(i), plays.concat([{ seat: turn, power: p }]), nextTurn, leader, results, forced);
      if (ours) { if (v > val) val = v; if (val >= 1) break; } else { if (v < val) val = v; if (val <= 0) break; }
    }
    return val;
  };
  return walk(st.hands, st.plays, st.turn, st.leader, st.results, st.forced || null);
}

/** Efeitos já em andamento: persuadidos e ofuscados jogam de um jeito forçado (inclusive os nossos). */
function activeEffects(m, hands, pw) {
  const forced = {};
  for (const k of Object.keys(m.persuaded || {})) {
    const s = Number(k);
    if (!E.isPersuaded(m, s) || !hands[s] || !hands[s].length) continue;
    forced[s] = hands[s][E.bestIndex(hands[s], m.hand.manilhaRank)];
  }
  for (const k of Object.keys(m.blind || {})) {
    const s = Number(k);
    if (m.blind[s] && forced[s] === undefined && hands[s] && hands[s].length) forced[s] = 'blind';
  }
  void pw;
  return forced;
}

/**
 * Analisa a mão para a equipe de `seat`.
 * threats: habilidades que os adversários ainda podem usar ([{ seat, ability, uses }]).
 * @returns {{ lossRate:number, samples:number, threats:number }|null}
 */
function analyze(m, seat, threats = [], { samples = 140, aware = 0.85 } = {}) {
  const h = m && m.hand;
  if (!h || m.phase !== 'playing') return null;
  const team = teamOf(seat);
  const ctx = AI.buildContext(E.getView(m, seat), threats);
  // a sentinela vê tudo: todas as mãos e o que sobrou no monte
  ctx.hands = h.cards.map((c) => c.slice());
  ctx.unknown = AB.remainingDeck(m);
  const cur = h.tricks[h.tricks.length - 1];
  const once = (hands, forced) => {
    const pw = (forced && forced.__pw) || ctx.pw;
    const f = { ...forced };
    delete f.__pw;
    return solve({
      n: m.n, hands, pw, rules: m.rules, maoTeam: teamOf(h.mao), forced: f,
      plays: cur.plays.map((p) => ({ seat: p.seat, power: p.covered || !p.card ? -1 : pw(p.card) })),
      turn: h.turn, leader: cur.leader, results: h.results.slice(),
    }, team);
  };
  const fresh = () => h.cards.map((c) => c.slice());
  // pior caso razoável: o adversário gasta até dois usos limitados nesta mão, se ajudar
  ctx.threats = ctx.threats.map((t) => ({ ...t, rate: Infinity }));
  if (!ctx.threats.length) {
    const hands = fresh();
    const v = once(hands, activeEffects(m, hands, ctx.pw));
    return { lossRate: v === 0 ? 1 : 0, winRate: v === 1 ? 1 : 0, samples: 1, threats: 0 };
  }
  let lost = 0;
  let won = 0;
  for (let i = 0; i < samples; i++) {
    const hands = fresh();
    const forced = AI.applyThreats(ctx, hands, aware, null, activeEffects(m, hands, ctx.pw));
    const v = once(hands, forced);
    if (v === 0) lost += 1;
    else if (v === 1) won += 1;
  }
  return { lossRate: lost / samples, winRate: won / samples, samples, threats: ctx.threats.length };
}

/**
 * Atualiza todas as sentinelas ativas. threatsFor(seat) devolve as habilidades
 * que os adversários daquele assento ainda podem usar.
 * @returns {number[]} assentos cuja sentinela acabou de gritar
 */
function refresh(m, threatsFor = () => [], opts = {}) {
  const h = m && m.hand;
  const out = [];
  if (!h || !h.sentinel) return out;
  for (const k of Object.keys(h.sentinel)) {
    const seat = Number(k);
    const st = h.sentinel[seat];
    if (m.phase !== 'playing' || h.special === 'iron') continue;
    const a = analyze(m, seat, threatsFor(seat) || [], opts);
    if (!a) continue;
    st.lossRate = a.lossRate;
    st.winRate = a.winRate;
    const was = !!st.alert;
    st.alert = was ? a.lossRate >= CALM_AT : a.lossRate >= ALERT_AT;
    if (st.alert && !was) { st.screams = (st.screams || 0) + 1; out.push(seat); }
    // vitória certa: a sentinela comemora (som feliz), com a mesma margem para não ficar piscando
    const wasCheer = !!st.cheer;
    st.cheer = !st.alert && (wasCheer ? a.winRate >= CALM_AT : a.winRate >= ALERT_AT);
    if (st.cheer && !wasCheer) st.cheers = (st.cheers || 0) + 1;
  }
  return out;
}

module.exports = { solve, analyze, refresh, ALERT_AT, CALM_AT };
