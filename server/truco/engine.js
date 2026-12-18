'use strict';
/**
 * Motor de regras do Truco Paulista (1v1 e 2v2).
 *
 * Estado 100% serializável em JSON (permite salvar e restaurar partidas).
 * Todas as ações devolvem { ok: true, events } ou { ok: false, error }.
 * Os eventos são PÚBLICOS: nunca contêm cartas ocultas.
 *
 * Assentos: 0..n-1 na ordem de jogo (anti-horário). Equipe = assento % 2,
 * portanto parceiros sempre ficam em posições alternadas (0+2 contra 1+3).
 */
const C = require('./cards');
const { getRules, nextBetValue, BET_NAMES } = require('./rules');

const teamOf = (seat) => seat % 2;
const ok = (events = []) => ({ ok: true, events });
const fail = (error) => ({ ok: false, error });

function createMatch({ mode = '1v1', rulesId = 'paulista', firstDealer = null } = {}) {
  const n = mode === '2v2' ? 4 : 2;
  const rules = { ...getRules(rulesId) };
  return {
    mode: n === 4 ? '2v2' : '1v1',
    n,
    rules,
    score: [0, 0],
    handNo: 0,
    // startHand avança o carteador antes de distribuir.
    dealer: Number.isInteger(firstDealer) ? (firstDealer - 1 + n) % n : n - 2,
    phase: 'idle', // idle | eleven | playing | handOver | matchOver
    winnerTeam: null,
    hand: null,
    history: [],
    abilityReadyAt: {}, // assento → { habilidade: nº da mão em que ela volta }
    ghost: {},          // assento → cartas roubadas pelas Mãos Fantasmas que ele ainda guarda (passam de mão)
    blind: {},          // assento → true enquanto estiver ofuscado (Reflexão)
    persuaded: {},      // assento → quem persuadiu (Persuasão): a próxima carta forte sai virada
  };
}

const isBlind = (m, seat) => !!(m.blind && m.blind[seat]);

/*
 * Origem das cartas: cada carta tem o verso (o baralho) de quem a recebeu na
 * distribuição. Quando habilidades trocam cartas de mão (Pancada, Substituição,
 * Substituição Total), a carta leva o verso junto, como numa mesa de verdade.
 * h.origin[assento] = { carta: assento de origem }. O verso é público (todos
 * veem as costas das cartas na mão dos outros), então a lista de versos de
 * cada mão vai para todos; QUAIS cartas são continua secreto.
 */
function originOf(h, seat, card) {
  const o = h && h.origin && h.origin[seat];
  const v = o ? o[card] : undefined;
  return Number.isInteger(v) ? v : seat;
}
function setOrigin(h, seat, card, origin) {
  if (!h.origin) h.origin = h.cards.map(() => ({}));
  if (!h.origin[seat]) h.origin[seat] = {};
  h.origin[seat][card] = origin;
}
function dropOrigin(h, seat, card) {
  if (h.origin && h.origin[seat]) delete h.origin[seat][card];
}
/** Versos de cada mão, em ordem (público). */
function handSkins(h) {
  return h.cards.map((cs, s) => cs.map((c) => originOf(h, s, c)).sort((a, b) => a - b));
}
const isPersuaded = (m, seat) => !!(m.persuaded && m.persuaded[seat] != null && m.persuaded[seat] !== false);

function startHand(m, rng = C.secureRandomInt) {
  if (m.phase === 'matchOver') return fail('A partida já terminou.');
  if (m.phase === 'playing' || m.phase === 'eleven') return fail('Já existe uma mão em andamento.');

  m.handNo += 1;
  m.dealer = (m.dealer + 1) % m.n;
  const mao = (m.dealer + 1) % m.n; // quem joga primeiro: à direita do carteador (pé)
  // Mãos Fantasmas: as cartas roubadas que não foram jogadas continuam com quem roubou.
  // Elas ficam fora do baralho desta mão (não existe carta repetida) e levam o verso original.
  const kept = Array.from({ length: m.n }, () => []);
  const prev = m.hand;
  if (prev && m.ghost) {
    for (let s = 0; s < m.n; s++) {
      for (const c of m.ghost[s] || []) {
        if (prev.cards[s] && prev.cards[s].includes(c) && !kept.some((ks) => ks.some((x) => x.card === c))) kept[s].push({ card: c, origin: originOf(prev, s, c) });
      }
    }
  }
  const held = new Set(kept.flat().map((x) => x.card));
  const deck = C.shuffle(C.makeDeck().filter((c) => !held.has(c)), rng);
  const cards = Array.from({ length: m.n }, () => []);
  let k = 0;
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < m.n; i++) cards[(mao + i) % m.n].push(deck[k++]);
  }
  const vira = deck[k++];
  const origin = cards.map((cs, s) => Object.fromEntries(cs.map((c) => [c, s])));
  m.ghost = {};
  for (let s = 0; s < m.n; s++) {
    if (!kept[s].length) continue;
    m.ghost[s] = kept[s].map((x) => x.card);
    for (const x of kept[s]) { cards[s].push(x.card); origin[s][x.card] = x.origin; }
  }

  const t = m.rules.targetScore - 1;
  let special = 'normal';
  let elevenTeam = null;
  if (m.score[0] === t && m.score[1] === t) special = m.rules.ironHand ? 'iron' : 'bothEleven';
  else if (m.score[0] === t) { special = 'eleven'; elevenTeam = 0; }
  else if (m.score[1] === t) { special = 'eleven'; elevenTeam = 1; }

  m.hand = {
    no: m.handNo,
    dealer: m.dealer,
    mao,
    vira,
    manilhaRank: C.manilhaRankFor(vira),
    cards,
    origin,
    tricks: [{ leader: mao, plays: [], winnerTeam: null, winnerSeat: null }],
    results: [],
    turn: mao,
    value: 1,
    lastRaiserTeam: null,
    pending: null,
    special,
    elevenTeam,
    betsAllowed: special === 'normal',
    result: null,
    vision: {}, // Clarividência: assento que vê → assento observado
    sentinel: {}, // Sentinela Espectral: assento que invocou → { alert, screams }
    eaten: null, // Comer Vira: { card, by } quando a vira foi comida (mão sem manilha)
  };
  m.phase = special === 'eleven' ? 'eleven' : 'playing';
  return ok([{ type: 'deal', handNo: m.handNo, dealer: m.dealer, mao, vira, special, elevenTeam }]);
}

function canCover(m) {
  const h = m.hand;
  if (!h || h.special === 'iron') return false;
  const from = m.rules.coveredFromTrick;
  return from > 0 && h.tricks.length >= from;
}

function canBet(m, seat) {
  const h = m.hand;
  if (m.phase !== 'playing' || !h || h.pending) return false;
  if (!h.betsAllowed || h.turn !== seat) return false;
  if (h.lastRaiserTeam === teamOf(seat)) return false;
  return nextBetValue(m.rules, h.value) !== null;
}

function legalActions(m, seat) {
  const h = m.hand;
  const res = { play: false, cover: false, bet: null, respond: null, eleven: false };
  if (!h || seat == null) return res;
  if (m.phase === 'playing' && !h.pending && h.turn === seat) {
    res.play = true;
    res.cover = canCover(m) && !isBlind(m, seat) && !isPersuaded(m, seat);
  }
  if (canBet(m, seat)) res.bet = nextBetValue(m.rules, h.value);
  if (m.phase === 'playing' && h.pending && teamOf(seat) === h.pending.toTeam) {
    res.respond = { proposed: h.pending.proposed, raiseTo: nextBetValue(m.rules, h.pending.proposed) };
  }
  if (m.phase === 'eleven' && teamOf(seat) === h.elevenTeam) res.eleven = true;
  return res;
}

/** Quem precisa agir agora: { kind, seats } ou null. */
function pendingActors(m) {
  const h = m.hand;
  if (!h) return null;
  const teamSeats = (team) => Array.from({ length: m.n }, (_, i) => i).filter((s) => teamOf(s) === team);
  if (m.phase === 'eleven') return { kind: 'eleven', seats: teamSeats(h.elevenTeam) };
  if (m.phase !== 'playing') return null;
  if (h.pending) return { kind: 'respond', seats: teamSeats(h.pending.toTeam) };
  return { kind: 'play', seats: [h.turn] };
}

/**
 * Decide o vencedor da mão a partir dos resultados das vazas.
 * @returns 0 | 1 | 'none' | null (null = mão continua)
 */
function handWinner(results, rules, maoTeam) {
  if (results.length < 2) return null;
  const [a, b, c] = results;
  if (results.length === 2) {
    if (a !== 'tie' && a === b) return a;          // venceu as duas primeiras
    if (a === 'tie' && b !== 'tie') return b;      // cangou a 1ª, decide a 2ª
    if (a !== 'tie' && b === 'tie') return a;      // cangou a 2ª, vale a 1ª
    return null;                                   // 1x1 ou duas empatadas → 3ª vaza
  }
  if (a === 'tie' && b === 'tie') {
    if (c !== 'tie') return c;
    return rules.allTiedWinner === 'mao' ? maoTeam : 'none';
  }
  // a e b vencidas por equipes diferentes
  return c === 'tie' ? a : c;
}

function resolveTrick(m, trick) {
  const mr = m.hand.manilhaRank;
  const powers = trick.plays.map((p) => (p.covered ? C.COVERED_POWER : C.cardPower(p.card, mr)));
  const best = Math.max(...powers);
  const top = trick.plays.filter((_, i) => powers[i] === best);
  const teams = new Set(top.map((p) => teamOf(p.seat)));
  if (teams.size === 1) {
    return { winnerTeam: teamOf(top[0].seat), winnerSeat: top[0].seat, nextLeader: top[0].seat };
  }
  const nextLeader = m.rules.tieNextLeader === 'starter' ? trick.leader : top[top.length - 1].seat;
  return { winnerTeam: 'tie', winnerSeat: null, nextLeader };
}

function finishHand(m, winnerTeam, reason, events, points) {
  const h = m.hand;
  const pts = winnerTeam === 'none' ? 0 : points;
  h.pending = null;
  h.result = { winnerTeam, points: pts, reason };
  if (winnerTeam !== 'none') {
    m.score[winnerTeam] = Math.min(m.rules.targetScore, m.score[winnerTeam] + pts);
  }
  m.history.push({ handNo: h.no, winnerTeam, points: pts, reason, value: h.value, special: h.special, score: m.score.slice() });
  if (m.history.length > 200) m.history.shift();
  events.push({ type: 'handEnd', winnerTeam, points: pts, reason, score: m.score.slice(), special: h.special });
  if (winnerTeam !== 'none' && m.score[winnerTeam] >= m.rules.targetScore) {
    m.phase = 'matchOver';
    m.winnerTeam = winnerTeam;
    events.push({ type: 'matchEnd', winnerTeam, score: m.score.slice() });
  } else {
    m.phase = 'handOver';
  }
  return ok(events);
}

function playCard(m, seat, { cardId = null, index = null, covered = false } = {}) {
  const h = m.hand;
  if (m.phase !== 'playing' || !h) return fail('Não é hora de jogar cartas.');
  if (h.pending) return fail('Há um pedido aguardando resposta.');
  if (h.turn !== seat) return fail('Não é a sua vez.');
  const hand = h.cards[seat];
  const blind = isBlind(m, seat);
  const persuaded = isPersuaded(m, seat);
  let idx = -1;
  if (persuaded) {
    // Persuasão: a carta mais forte sai virada, seja qual for a escolha
    idx = bestIndex(hand, h.manilhaRank);
    covered = true;
  } else {
    if (cardId != null) {
      if (h.special === 'iron') return fail('Na Mão de Ferro escolha a carta pela posição.');
      if (blind) return fail('Você está ofuscado: escolha a carta pela posição.');
      idx = hand.indexOf(cardId);
    } else if (Number.isInteger(index)) {
      idx = index;
    }
    if (!(idx >= 0 && idx < hand.length)) return fail('Essa carta não está na sua mão.');
    covered = !!covered;
    if (covered && blind) return fail('Ofuscado não dá para esconder a carta.');
    if (covered && !canCover(m)) return fail('Carta coberta não é permitida nesta vaza.');
  }
  return autoPassEmpty(m, commitPlay(m, seat, idx, covered, { blind, persuaded }));
}

/** Índice da carta mais forte da mão (empate: a primeira). */
function bestIndex(hand, manilhaRank) {
  let bi = 0;
  for (let k = 1; k < hand.length; k++) if (C.cardPower(hand[k], manilhaRank) > C.cardPower(hand[bi], manilhaRank)) bi = k;
  return bi;
}

/**
 * Registra a jogada e avança a vaza. idx = -1 é uma "jogada vazia": quem ficou
 * sem cartas (cerveja derramada) passa a vez e não vale nada naquela vaza.
 */
function commitPlay(m, seat, idx, covered, { blind = false, persuaded = false } = {}) {
  const h = m.hand;
  const empty = idx < 0;
  const card = empty ? null : h.cards[seat].splice(idx, 1)[0];
  const origin = empty ? null : originOf(h, seat, card);
  if (!empty) dropOrigin(h, seat, card);
  // carta roubada pelas Mãos Fantasmas: jogada, deixa de ser carta extra
  if (!empty && m.ghost && m.ghost[seat] && !h.cards[seat].includes(card)) m.ghost[seat] = m.ghost[seat].filter((c) => c !== card);
  if (blind) delete m.blind[seat]; // a luz passa depois da jogada às cegas
  if (persuaded) delete m.persuaded[seat];
  // carta moldada (sombra) ou falsificada: aparece marcada quando jogada aberta
  let forged = false;
  if (!empty && h.forged && h.forged.length) {
    const fi = h.forged.findIndex((f) => f.seat === seat && f.card === card);
    if (fi >= 0) { forged = covered ? false : (h.forged[fi].kind || 'sombra'); h.forged.splice(fi, 1); }
  }
  const trickNo = h.tricks.length - 1;
  const trick = h.tricks[trickNo];
  const play = { seat, card, covered: empty ? true : covered };
  if (!empty) play.origin = origin;
  if (forged) play.forged = forged;
  if (empty) play.empty = true;
  trick.plays.push(play);
  const ev = { type: 'play', seat, card: play.covered ? null : card, covered: play.covered, trickNo, handNo: h.no, blind, forged };
  if (!empty) ev.origin = origin; // o verso da carta é visível mesmo coberta
  if (persuaded) ev.persuaded = true;
  if (empty) ev.empty = true;
  const events = [ev];

  if (trick.plays.length < m.n) {
    h.turn = (seat + 1) % m.n;
    return ok(events);
  }

  const r = resolveTrick(m, trick);
  trick.winnerTeam = r.winnerTeam;
  trick.winnerSeat = r.winnerSeat;
  h.results.push(r.winnerTeam);
  events.push({ type: 'trick', trickNo, winnerTeam: r.winnerTeam, winnerSeat: r.winnerSeat, handNo: h.no });

  const decided = handWinner(h.results, m.rules, teamOf(h.mao));
  if (decided !== null) return finishHand(m, decided, 'tricks', events, h.value);

  h.tricks.push({ leader: r.nextLeader, plays: [], winnerTeam: null, winnerSeat: null });
  h.turn = r.nextLeader;
  return ok(events);
}

/** Quem está sem cartas na própria vez passa automaticamente. */
function autoPassEmpty(m, res) {
  let r = res;
  let guard = 12;
  while (r.ok && guard-- > 0 && m.phase === 'playing' && m.hand && !m.hand.pending && m.hand.cards[m.hand.turn].length === 0) {
    const r2 = commitPlay(m, m.hand.turn, -1, true);
    r = { ...r2, events: [...r.events, ...r2.events] };
  }
  return r;
}

function askBet(m, seat) {
  const h = m.hand;
  if (m.phase !== 'playing' || !h) return fail('Não é possível pedir agora.');
  if (h.pending) return fail('Já existe um pedido aguardando resposta.');
  if (!h.betsAllowed) {
    return fail(h.special === 'eleven' ? 'Não se pede truco na Mão de Onze.' : 'Não se pede truco na Mão de Ferro.');
  }
  if (h.turn !== seat) return fail('Só é possível pedir na sua vez.');
  if (h.lastRaiserTeam === teamOf(seat)) return fail('Sua equipe fez o último aumento; aguarde o adversário.');
  const proposed = nextBetValue(m.rules, h.value);
  if (proposed === null) return fail('A mão já vale o máximo.');
  h.pending = { bySeat: seat, byTeam: teamOf(seat), toTeam: 1 - teamOf(seat), proposed, prev: h.value };
  return ok([{ type: 'bet', seat, team: teamOf(seat), value: proposed, name: BET_NAMES[proposed] }]);
}

function respondBet(m, seat, answer) {
  const h = m.hand;
  const p = h && h.pending;
  if (m.phase !== 'playing' || !p) return fail('Não há pedido para responder.');
  if (teamOf(seat) !== p.toTeam) return fail('Somente a equipe desafiada pode responder.');
  if (answer === 'accept') {
    h.value = p.proposed;
    h.lastRaiserTeam = p.byTeam;
    h.pending = null;
    return ok([{ type: 'respond', seat, answer, value: h.value }]);
  }
  if (answer === 'run') {
    return finishHand(m, p.byTeam, 'run', [{ type: 'respond', seat, answer, value: p.prev }], p.prev);
  }
  if (answer === 'raise') {
    const next = nextBetValue(m.rules, p.proposed);
    if (next === null) return fail('Não é possível aumentar além de DOZE.');
    h.value = p.proposed; // aumentar implica aceitar o pedido anterior
    h.lastRaiserTeam = p.byTeam;
    h.pending = { bySeat: seat, byTeam: teamOf(seat), toTeam: p.byTeam, proposed: next, prev: p.proposed };
    return ok([
      { type: 'respond', seat, answer: 'raise', value: p.proposed },
      { type: 'bet', seat, team: teamOf(seat), value: next, name: BET_NAMES[next] },
    ]);
  }
  return fail('Resposta inválida.');
}

function decideEleven(m, seat, choice) {
  const h = m.hand;
  if (m.phase !== 'eleven' || !h) return fail('Não há decisão de Mão de Onze pendente.');
  if (teamOf(seat) !== h.elevenTeam) return fail('Somente a equipe com 11 pontos decide.');
  if (choice === 'play') {
    h.value = m.rules.elevenHandValue;
    m.phase = 'playing';
    return ok([{ type: 'eleven', seat, team: h.elevenTeam, choice, value: h.value }]);
  }
  if (choice === 'run') {
    return finishHand(m, 1 - h.elevenTeam, 'elevenRun',
      [{ type: 'eleven', seat, team: h.elevenTeam, choice }], m.rules.elevenRunPoints);
  }
  return fail('Escolha inválida.');
}

/** Encerra a partida manualmente (Mestre). */
function abortMatch(m) {
  m.phase = 'matchOver';
  m.winnerTeam = null;
  if (m.hand) m.hand.pending = null;
}

/**
 * Visão de um assento (ou de espectador, seat = null).
 * Nunca inclui cartas ocultas de outros jogadores.
 */
function getView(m, seat = null) {
  const h = m.hand;
  const isSeat = Number.isInteger(seat) && seat >= 0 && seat < m.n;
  const v = {
    mode: m.mode,
    n: m.n,
    score: m.score.slice(),
    phase: m.phase,
    handNo: m.handNo,
    winnerTeam: m.winnerTeam,
    rules: { id: m.rules.id, name: m.rules.name, coveredFromTrick: m.rules.coveredFromTrick, targetScore: m.rules.targetScore },
    seat: isSeat ? seat : null,
    hand: null,
    legal: null,
  };
  if (!h) return v;
  v.hand = {
    no: h.no,
    dealer: h.dealer,
    mao: h.mao,
    vira: h.vira,
    manilhaRank: h.manilhaRank,
    // Comer Vira: a vira foi comida e a mão segue sem manilha (público)
    eaten: h.eaten ? { card: h.eaten.card, by: h.eaten.by } : null,
    value: h.value,
    special: h.special,
    elevenTeam: h.elevenTeam,
    betsAllowed: h.betsAllowed,
    turn: h.turn,
    trickNo: h.tricks.length - 1,
    tricks: h.tricks.map((t) => ({
      leader: t.leader,
      winnerTeam: t.winnerTeam,
      winnerSeat: t.winnerSeat,
      plays: t.plays.map((p) => ({
        seat: p.seat,
        covered: p.covered,
        card: p.covered ? (isSeat && p.seat === seat ? p.card : null) : p.card,
        forged: p.forged && !p.covered ? p.forged : false,
        origin: Number.isInteger(p.origin) ? p.origin : p.seat,
        empty: !!p.empty,
      })),
    })),
    results: h.results.slice(),
    counts: h.cards.map((c) => c.length),
    pending: h.pending ? { ...h.pending } : null,
    lastRaiserTeam: h.lastRaiserTeam,
    result: h.result ? { ...h.result } : null,
    myCards: null,
    myOrigins: null,
    partnerCards: null,
    partnerOrigins: null,
    skins: handSkins(h),
    // efeitos públicos das habilidades (quem está ofuscado / quem observa quem)
    blinded: Object.keys(m.blind || {}).filter((k) => m.blind[k]).map(Number),
    watching: Object.entries(h.vision || {}).map(([by, target]) => {
      const kind = (h.visionKind && h.visionKind[by]) || 'clarividencia';
      const w = { by: Number(by), target, kind };
      // em dupla, a Clarividência também mostra as cartas ao parceiro de quem usou (todos sabem disso)
      if (kind === 'clarividencia' && m.n === 4) w.ally = (Number(by) + 2) % 4;
      return w;
    }),
    persuaded: Object.keys(m.persuaded || {}).filter((k) => isPersuaded(m, Number(k))).map(Number),
    // Sentinela Espectral: todos veem o espírito ao redor de quem invocou; o que ele diz, não
    sentinels: Object.keys(h.sentinel || {}).map(Number),
    sentinel: null,
    myGhosts: null,
    myForged: null,
    blind: false,
    vision: null,
    visions: null,
    forcedCard: null,
  };
  if (isSeat) {
    const blind = isBlind(m, seat);
    v.hand.blind = blind;
    v.hand.myCards = h.special === 'iron' || blind ? null : h.cards[seat].slice();
    if (v.hand.myCards) v.hand.myOrigins = v.hand.myCards.map((c) => originOf(h, seat, c));
    if (!blind && m.phase === 'eleven' && m.n === 4 && m.rules.elevenSeesPartner && teamOf(seat) === h.elevenTeam) {
      v.hand.partnerCards = h.cards[(seat + 2) % 4].slice();
      v.hand.partnerOrigins = v.hand.partnerCards.map((c) => originOf(h, (seat + 2) % 4, c));
    }
    // Clarividência / Telepatia: quem usou recebe as cartas do alvo. Em dupla, a Clarividência
    // também as mostra ao parceiro de quem usou; a Telepatia continua só de quem leu a mente.
    // Nunca vai para adversários nem para quem só assiste. Quem está ofuscado não enxerga nada.
    if (h.special !== 'iron' && !blind) {
      const sees = [];
      const look = (by) => {
        const target = h.vision ? h.vision[by] : undefined;
        if (!Number.isInteger(target)) return;
        const kind = (h.visionKind && h.visionKind[by]) || 'clarividencia';
        if (by !== seat && kind !== 'clarividencia') return;
        if (sees.some((x) => x.seat === target)) return;
        const seen = { seat: target, cards: h.cards[target].slice(), origins: h.cards[target].map((c) => originOf(h, target, c)), kind };
        if (by !== seat) { seen.by = by; seen.shared = true; }
        sees.push(seen);
      };
      look(seat);
      if (m.n === 4) look((seat + 2) % 4);
      if (sees.length) { v.hand.vision = sees[0]; v.hand.visions = sees; }
    }
    // Sentinela Espectral: o alerta só chega a quem invocou e, em dupla, ao parceiro.
    // É um único bit (grita ou fica quieta); nenhuma carta alheia vai junto.
    if (h.sentinel && h.special !== 'iron') {
      const by = h.sentinel[seat] ? seat : (m.n === 4 && h.sentinel[(seat + 2) % 4] ? (seat + 2) % 4 : null);
      if (by !== null) v.hand.sentinel = { by, alert: !!h.sentinel[by].alert, screams: h.sentinel[by].screams || 0 };
    }
    // Mãos Fantasmas: quem roubou sabe quais das cartas dele são as extras (as que passam de mão)
    if (v.hand.myCards && m.ghost && m.ghost[seat] && m.ghost[seat].length) {
      const mine = m.ghost[seat].filter((c) => v.hand.myCards.includes(c));
      if (mine.length) v.hand.myGhosts = mine;
    }
    // Cartas de sombra (ou falsificadas) que o próprio jogador criou e ainda tem na mão: só ele vê a marca
    if (v.hand.myCards && h.forged && h.forged.length) {
      const own = h.forged.filter((f) => f.seat === seat && f.by === seat && v.hand.myCards.includes(f.card)).map((f) => ({ card: f.card, kind: f.kind || 'sombra' }));
      if (own.length) v.hand.myForged = own;
    }
    // Persuasão: o próprio jogador sabe qual carta vai sair virada
    if (isPersuaded(m, seat) && v.hand.myCards && v.hand.myCards.length) {
      v.hand.forcedCard = v.hand.myCards[bestIndex(v.hand.myCards, h.manilhaRank)];
    }
    v.legal = legalActions(m, seat);
  }
  return v;
}

module.exports = {
  teamOf, createMatch, startHand, playCard, askBet, respondBet, decideEleven, abortMatch,
  getView, legalActions, pendingActors, handWinner, canCover, canBet, isBlind, isPersuaded, bestIndex,
  originOf, setOrigin, dropOrigin, handSkins,
};
