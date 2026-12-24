'use strict';
/**
 * Motor do Pife clássico: dois baralhos (104 cartas), 9 cartas por jogador, compra do monte ou do
 * lixo e descarta uma. Ganha a rodada quem bate com três jogos (trinca ou sequência de três).
 *
 * O estado é um objeto simples (salva em JSON). As funções devolvem `{ ok, events }` ou
 * `{ ok: false, error }`, e os eventos são públicos: nunca trazem carta que não seja visível a todos.
 * Cada jogador é a própria equipe, então `winnerTeam` é o assento de quem ganhou.
 *
 * As habilidades (abilities.js) só mexem em `hand.fx`; quem aplica os bloqueios é este arquivo.
 */
const { shuffle, secureRandomInt } = require('../truco/cards');
const { makeDeck } = require('./cards');
const { findWin, analyze, arrange } = require('./melds');


const MIN_SEATS = 2, MAX_SEATS = 6, HAND_SIZE = 9;
const DEFAULT_TARGET = 3, MAX_TARGET = 10;

const fail = (error) => ({ ok: false, error });
const done = (events) => ({ ok: true, events });

/** Efeitos das habilidades: valem só nesta rodada. "Até" (`until`) é sempre um número de vez (`turnNo`). */
const noEffects = () => ({
  used: {}, // `assento:habilidade` → usos nesta rodada
  hits: {}, // assento → vez do último ataque que recebeu
  // `since`: a vez em que foi lançado. Devolvido pelo Espelho, cai em quem está jogando e vale para a próxima vez dele
  blind: {}, // assento → { by, since }: nada do lixo até o fim da próxima vez dele
  orders: {}, // assento → { by, order: 'monte'|'lixo'|'devolver', via, since }
  marks: {}, // assento → { by }: o próximo descarte dele fica reservado
  reserved: [], // { card, for }: carta do lixo que só um assento pode pegar
  ice: null, // { by, until }: ninguém pega do lixo nem bate com descarte
  soaked: null, // { by, until }: ninguém pega do lixo
  wet: {}, // assento → { by, card, until }: carta que não pode ser descartada
  mirrors: {}, // assento → ataques que ainda devolve
  sentinels: [], // assentos avisados dos descartes perigosos
  spies: [], // { by, target }: quem vê a mão de quem
  forged: {}, // carta moldada → { by, via, was }
  gone: [], // fora do jogo até o monte acabar
  swallow: null, // assento cujo próximo descarte some
  double: null, // assento que joga de novo depois de descartar
  again: false, // é a segunda metade da Jogada Dupla
  peek: null, // { seat, from: 'monte'|'lixo', cards }: as três da manga (ou das sombras), esperando a escolha
  passing: null, // { by, via, count, picks: { assento: cartas } }
  got: {}, // assento → cartas que acabou de receber do vizinho
});

/** Completa uma partida salva por uma versão sem habilidades. */
function ensure(m) {
  if (!m.uses) m.uses = {}; // `assento:habilidade` → usos nesta partida
  if (!m.cracks) m.cracks = 0; // rachaduras na mesa (Martelada)
  if (m.hand && !m.hand.fx) m.hand.fx = noEffects();
}

function createMatch({ n, target = DEFAULT_TARGET, firstDealer } = {}) {
  if (!Number.isInteger(n) || n < MIN_SEATS || n > MAX_SEATS) throw new Error('O Pife tem de 2 a 6 lugares.');
  if (!Number.isInteger(target) || target < 1 || target > MAX_TARGET) throw new Error('Número de vitórias inválido.');
  const dealer = Number.isInteger(firstDealer) ? firstDealer : secureRandomInt(n);
  const m = {
    game: 'pife', n, target,
    score: Array(n).fill(0),
    phase: 'idle', // idle | playing | handOver | matchOver
    handNo: 0,
    dealer: (dealer + n - 1) % n, // startHand avança para o carteador da vez
    winnerTeam: null,
    hand: null,
  };
  ensure(m);
  return m;
}

function startHand(m, rng = secureRandomInt) {
  if (m.phase === 'matchOver') return fail('A partida já terminou.');
  if (m.phase === 'playing') return fail('Já existe uma rodada em andamento.');
  m.handNo += 1;
  m.dealer = (m.dealer + 1) % m.n;
  const mao = (m.dealer + 1) % m.n;
  const monte = shuffle(makeDeck(), rng);
  const cards = Array.from({ length: m.n }, () => []);
  const origins = {};
  for (let r = 0; r < HAND_SIZE; r++) {
    for (let i = 0; i < m.n; i++) {
      const seat = (mao + i) % m.n;
      const c = monte.pop();
      cards[seat].push(c);
      origins[c] = seat;
    }
  }
  m.hand = {
    no: m.handNo, dealer: m.dealer, mao,
    turn: mao,
    step: 'draw', // draw (comprar) | discard (descartar) | pick (escolher da manga) | pass (todos passam cartas)
    turnNo: 1,
    cards, monte, lixo: [],
    origins, // carta → assento que dá o estilo a ela
    lastDiscard: null, // { card, seat } enquanto a carta recém-descartada estiver no topo do lixo
    taken: null, // carta pega do lixo nesta vez (não pode ser devolvida)
    drawn: null, // última carta comprada por quem está na vez
    picks: [], // cartas pegas do lixo que continuam na mão de quem pegou (todos viram)
    result: null,
    fx: noEffects(),
  };
  m.phase = 'playing';
  return done([{ type: 'deal', handNo: m.handNo, dealer: m.dealer, first: mao }]);
}

// ---------------------------------------------------------------- bloqueios
const nextSeat = (m, seat) => (seat + 1) % m.n;
const active = (h, effect) => !!effect && h.turnNo < effect.until;
const orderOf = (h, seat) => { const o = h.fx.orders[seat]; return o && !(o.since >= h.turnNo) ? o : null; };
const topOf = (h) => h.lixo[h.lixo.length - 1];
const reservedFor = (h, seat) => h.fx.reserved.find((r) => r.for === seat && h.lixo.includes(r.card)) || null;

/** Por que este assento não pode pegar (ou bater com) a carta do lixo, ou null. `use`: 'pegar' | 'bater'. */
function lixoBlock(m, seat, use, card = topOf(m.hand)) {
  const h = m.hand, { fx } = h;
  if (active(h, fx.ice)) return 'O lixo está congelado.';
  if (fx.blind[seat]) return 'Você está ofuscado: nada do lixo até o fim da sua vez.';
  if (fx.reserved.some((r) => r.card === card && r.for !== seat)) return 'Essa carta está marcada para outro jogador.';
  if (use === 'bater') return null;
  if (active(h, fx.soaked)) return 'O lixo está encharcado de cerveja.';
  if (fx.again) return 'Na Jogada Dupla, a segunda compra é do monte.';
  const o = orderOf(h, seat);
  return o && o.order !== 'lixo' ? 'Por ordem, compre do monte.' : null;
}

const canTake = (m, seat) => m.hand.lixo.length > 0 && !lixoBlock(m, seat, 'pegar');
const canReserve = (m, seat) => { const r = reservedFor(m.hand, seat); return r && !lixoBlock(m, seat, 'pegar', r.card) ? r.card : null; };
const mustTake = (m, seat) => { const o = orderOf(m.hand, seat); return !!o && o.order === 'lixo' && canTake(m, seat); };

/** Cartas da mão que não podem ser descartadas agora → motivo ('lixo' | 'molhada' | 'ordem'). */
function blockedCards(m, seat) {
  const h = m.hand, { fx } = h, why = {};
  if (h.turn === seat && h.taken) why[h.taken] = 'lixo';
  if (active(h, fx.wet[seat])) why[fx.wet[seat].card] = 'molhada';
  const o = orderOf(h, seat);
  if (o && o.order === 'devolver' && h.turn === seat && h.step === 'discard' && h.cards[seat].includes(h.drawn) && !why[h.drawn]) {
    for (const c of h.cards[seat]) if (c !== h.drawn && !why[c]) why[c] = 'ordem';
  }
  return why;
}
const BLOCKED_TEXT = {
  lixo: 'Você acabou de pegar essa carta do lixo: descarte outra.',
  molhada: 'Essa carta está encharcada: ainda não dá para descartar.',
  ordem: 'Por ordem, descarte a carta que você comprou.',
};

// --------------------------------------------------------------- movimentos
/** A carta saiu desta mão: some o que se sabia dela. */
function forget(h, seat, card) {
  h.picks = h.picks.filter((p) => p.card !== card);
  if (h.fx.wet[seat] && h.fx.wet[seat].card === card) delete h.fx.wet[seat];
}

/** Troca uma carta da mão por outra, no mesmo lugar. */
function swapIn(h, seat, oldId, newId) {
  const cards = h.cards[seat];
  forget(h, seat, oldId);
  cards[cards.indexOf(oldId)] = newId;
  if (h.turn === seat && h.taken === oldId) h.taken = null;
  if (h.turn === seat && h.drawn === oldId) h.drawn = newId;
}

/** Garante `k` cartas no monte: se faltar, o lixo (menos a de cima) e as que sumiram voltam embaralhados. */
function refill(h, k, rng, events) {
  if (h.monte.length >= k) return;
  const { fx } = h;
  const top = h.lixo.pop();
  const back = [...h.lixo, ...fx.gone].map((c) => {
    if (!fx.forged[c]) return c;
    const { was } = fx.forged[c]; // a carta moldada volta a ser o que era
    delete fx.forged[c];
    return was;
  });
  h.lixo = top ? [top] : [];
  fx.gone = [];
  fx.reserved = fx.reserved.filter((r) => r.card === top);
  h.monte = [...shuffle(back, rng), ...h.monte];
  events.push({ type: 'reshuffle', count: h.monte.length });
}

/** `from`: 'monte', 'lixo' (a de cima) ou 'reserva' (o descarte marcado para este assento). */
function draw(m, seat, from, rng = secureRandomInt) {
  if (m.phase !== 'playing') return fail('A rodada já acabou.');
  const h = m.hand;
  if (h.step === 'pass') return fail('Primeiro todos escolhem as cartas para passar.');
  if (h.turn !== seat) return fail('Não é a sua vez.');
  if (h.step === 'pick') return fail('Primeiro escolha uma das cartas mostradas.');
  if (h.step !== 'draw') return fail('Você já comprou nesta vez.');
  if (from !== 'monte' && from !== 'lixo' && from !== 'reserva') return fail('Compre do monte ou do lixo.');
  const events = [];
  let card;
  if (from === 'monte') {
    if (mustTake(m, seat)) return fail('Por ordem, pegue a carta do lixo.');
    refill(h, 1, rng, events);
    card = h.monte.pop();
    if (!card) return fail('O monte acabou.');
    drawn(h, seat, card);
    events.push({ type: 'draw', seat, from });
  } else {
    const r = reservedFor(h, seat);
    if (from === 'reserva' && !r) return fail('Não há carta marcada para você.');
    if (!h.lixo.length) return fail('O lixo está vazio.');
    card = from === 'reserva' ? r.card : topOf(h);
    const why = lixoBlock(m, seat, 'pegar', card);
    if (why) return fail(why);
    takeFromLixo(h, seat, card);
    events.push({ type: 'draw', seat, from: 'lixo', card, origin: originOf(h, card), ...(from === 'reserva' ? { reserved: true } : {}) });
  }
  return done(events);
}

/** A carta chega à mão como a compra desta vez. */
function drawn(h, seat, card) {
  h.cards[seat].push(card);
  h.origins[card] = seat;
  h.taken = null;
  h.drawn = card;
  h.step = 'discard';
  h.fx.reserved = h.fx.reserved.filter((r) => r.for !== seat);
}

/** Pega uma carta do lixo (de qualquer altura) como a compra desta vez. Todos veem qual foi. */
function takeFromLixo(h, seat, card) {
  const origin = originOf(h, card);
  h.lixo.splice(h.lixo.indexOf(card), 1);
  if (h.lastDiscard && h.lastDiscard.card === card) h.lastDiscard = null;
  drawn(h, seat, card);
  h.origins[card] = origin;
  h.taken = card;
  h.picks.push({ seat, card });
}

function discard(m, seat, cardId) {
  if (m.phase !== 'playing') return fail('A rodada já acabou.');
  const h = m.hand, { fx } = h;
  if (h.turn !== seat) return fail('Não é a sua vez.');
  if (h.step !== 'discard') return fail('Primeiro compre do monte ou do lixo.');
  const i = h.cards[seat].indexOf(cardId);
  if (i < 0) return fail('Essa carta não está na sua mão.');
  const why = blockedCards(m, seat)[cardId];
  if (why) return fail(BLOCKED_TEXT[why]);
  const ev = { type: 'discard', seat, card: cardId, origin: originOf(h, cardId) };
  h.cards[seat].splice(i, 1);
  forget(h, seat, cardId);
  const mark = fx.marks[seat];
  delete fx.marks[seat];
  if (fx.swallow === seat) {
    fx.swallow = null;
    fx.gone.push(cardId);
    h.lastDiscard = null;
    ev.swallowed = true;
  } else {
    h.lixo.push(cardId);
    h.lastDiscard = { card: cardId, seat };
    if (mark) { fx.reserved.push({ card: cardId, for: mark.by }); ev.reserved = mark.by; }
  }
  h.taken = null;
  h.drawn = null;
  h.step = 'draw';
  if (orderOf(h, seat)) delete fx.orders[seat];
  delete fx.got[seat];
  if (fx.double === seat) {
    fx.double = null;
    fx.again = true;
    ev.again = true;
  } else {
    fx.again = false;
    if (fx.blind[seat] && !(fx.blind[seat].since >= h.turnNo)) delete fx.blind[seat];
    h.turn = nextSeat(m, seat);
    h.turnNo += 1;
  }
  return done([ev]);
}

/**
 * Carta na Manga e Extração Sombria: fica com uma das três. As da manga saíram do monte e as que sobram
 * vão para o fundo dele; as das sombras continuam no lixo.
 */
function pick(m, seat, cardId) {
  if (m.phase !== 'playing') return fail('A rodada já acabou.');
  const h = m.hand, { peek } = h.fx;
  if (h.turn !== seat) return fail('Não é a sua vez.');
  if (h.step !== 'pick' || !peek) return fail('Não há carta para escolher.');
  if (!peek.cards.includes(cardId)) return fail('Escolha uma das 3 cartas mostradas.');
  h.fx.peek = null;
  if (peek.from === 'lixo') {
    const origin = originOf(h, cardId);
    takeFromLixo(h, seat, cardId);
    return done([{ type: 'draw', seat, from: 'lixo', card: cardId, origin, via: 'extracao' }]);
  }
  h.monte.unshift(...peek.cards.filter((c) => c !== cardId));
  drawn(h, seat, cardId);
  return done([{ type: 'draw', seat, from: 'monte', via: 'manga' }]);
}

/** Pancada e Martelada: cada um escolhe as suas; quando o último escolhe, todas andam para o próximo. */
function pass(m, seat, cards) {
  if (m.phase !== 'playing') return fail('A rodada já acabou.');
  const h = m.hand, p = h.fx.passing;
  if (h.step !== 'pass' || !p) return fail('Ninguém está passando cartas.');
  if (!Number.isInteger(seat) || !h.cards[seat]) return fail('Assento inválido.');
  if (p.picks[seat]) return fail('Você já escolheu.');
  if (!Array.isArray(cards) || cards.length !== p.count || new Set(cards).size !== p.count) return fail(`Escolha ${p.count} carta${p.count > 1 ? 's' : ''}.`);
  if (!cards.every((c) => h.cards[seat].includes(c))) return fail('Essa carta não está na sua mão.');
  p.picks[seat] = cards.slice();
  const events = [{ type: 'passChoice', seat }];
  if (h.cards.every((_, s) => p.picks[s])) {
    h.fx.got = {};
    for (let s = 0; s < m.n; s++) {
      for (const c of p.picks[s]) forget(h, s, c);
      h.cards[s] = h.cards[s].filter((c) => !p.picks[s].includes(c));
    }
    for (let s = 0; s < m.n; s++) {
      const to = nextSeat(m, s);
      h.cards[to].push(...p.picks[s]);
      h.fx.got[to] = p.picks[s];
    }
    h.fx.passing = null;
    h.step = 'draw';
    events.push({ type: 'passed', by: p.by, via: p.via, count: p.count });
  }
  return done(events);
}

/** Vitória possível agora para este assento: na própria vez ou com a carta recém-descartada. */
function winFor(m, seat) {
  if (m.phase !== 'playing' || m.hand.step === 'pass') return null;
  const h = m.hand;
  if (h.turn === seat && h.step === 'discard') {
    const win = findWin(h.cards[seat], h.taken);
    return win && { ...win, how: 'vez', card: h.drawn, from: null };
  }
  if (h.turn === seat && h.step !== 'draw') return null;
  const last = h.lastDiscard;
  if (!last || last.seat === seat || lixoBlock(m, seat, 'bater', last.card)) return null;
  const win = findWin([...h.cards[seat], last.card], last.card);
  return win && { ...win, how: h.turn === seat ? 'lixo' : 'fora', card: last.card, from: last.seat };
}

/** Descartes deste assento que dariam a batida a alguém agora (Sentinela). */
function dangerOf(m, seat) {
  const h = m.hand;
  if (m.phase !== 'playing' || h.turn !== seat || h.fx.swallow === seat || active(h, h.fx.ice)) return [];
  const mark = h.fx.marks[seat];
  const rivals = h.cards.map((_, s) => s).filter((s) => s !== seat && !h.fx.blind[s] && (!mark || mark.by === s));
  return h.cards[seat].filter((c) => rivals.some((s) => findWin([...h.cards[s], c], c)));
}

function knock(m, seat) {
  if (m.phase !== 'playing') return fail('A rodada já acabou.');
  if (!Number.isInteger(seat) || seat < 0 || seat >= m.n) return fail('Assento inválido.');
  const h = m.hand;
  const win = winFor(m, seat);
  if (!win) return fail('Ainda não dá para bater.');
  if (win.how !== 'vez') h.cards[seat].push(h.lixo.pop());
  h.cards[seat].splice(h.cards[seat].indexOf(win.discard), 1);
  h.lixo.push(win.discard);
  h.lastDiscard = null;
  m.score[seat] += 1;
  h.result = { winnerTeam: seat, points: 1, how: win.how, from: win.from, card: win.how === 'vez' ? null : win.card, melds: win.melds, discard: win.discard };
  const events = [
    { type: 'knock', seat, how: win.how, from: win.from, card: h.result.card },
    { type: 'handEnd', winnerTeam: seat, points: 1, score: m.score.slice() },
  ];
  m.phase = 'handOver';
  if (m.score[seat] >= m.target) {
    m.phase = 'matchOver';
    m.winnerTeam = seat;
    events.push({ type: 'matchEnd', winnerTeam: seat, score: m.score.slice() });
  }
  return done(events);
}

function abortMatch(m) {
  m.phase = 'matchOver';
  m.winnerTeam = null;
}

/** De quem se espera uma jogada. Quem pode bater fora da vez não aparece aqui: isso é segredo dele. */
function pendingActors(m) {
  if (m.phase !== 'playing' || !m.hand) return null;
  const { step, turn, cards, fx } = m.hand;
  const seats = step === 'pass' ? cards.map((_, s) => s).filter((s) => !fx.passing.picks[s]) : [turn];
  return { kind: 'play', step, seats };
}

function legalActions(m, seat) {
  const h = m.hand;
  const mine = m.phase === 'playing' && h.turn === seat;
  const win = Number.isInteger(seat) ? winFor(m, seat) : null;
  const drawing = mine && h.step === 'draw';
  const passing = m.phase === 'playing' && h.step === 'pass' && Number.isInteger(seat) && !h.fx.passing.picks[seat];
  return {
    play: mine && h.step !== 'pass',
    draw: drawing,
    monte: drawing && !mustTake(m, seat),
    takeDiscard: drawing && canTake(m, seat),
    reserved: drawing ? canReserve(m, seat) : null, // descarte marcado para mim que ainda está no lixo
    pick: mine && h.step === 'pick',
    pass: passing ? h.fx.passing.count : 0,
    discard: mine && h.step === 'discard',
    blocked: mine ? blockedCards(m, seat) : {}, // carta → motivo
    knock: !!win && win.how === 'vez',
    claim: !!win && win.how !== 'vez',
  };
}

const originOf = (h, card) => h.origins[card];

/** Visão de um assento (null = quem só assiste). Só leva cartas que esse assento pode ver. */
function getView(m, seat) {
  const v = { game: 'pife', n: m.n, target: m.target, score: m.score.slice(), phase: m.phase, handNo: m.handNo, winnerTeam: m.winnerTeam, seat, hand: null, legal: legalActions(m, seat) };
  const h = m.hand;
  if (!h) return v;
  v.hand = {
    no: h.no, dealer: h.dealer, mao: h.mao, turn: h.turn, step: h.step, turnNo: h.turnNo,
    counts: h.cards.map((c) => c.length),
    // estilo do verso de cada carta, em ordem fixa (a posição não conta nada)
    skins: h.cards.map((cs) => cs.map((c) => originOf(h, c)).sort((a, b) => a - b)),
    monteCount: h.monte.length,
    lixo: h.lixo.slice(),
    lixoOrigins: h.lixo.map((c) => originOf(h, c)),
    lastDiscard: h.lastDiscard && { ...h.lastDiscard },
    picks: h.picks.map((p) => ({ ...p })),
    result: h.result && { ...h.result, origins: Object.fromEntries(resultCards(h).map((c) => [c, originOf(h, c)])), forged: forgedOf(h, resultCards(h)) },
    ...publicEffects(m),
  };
  if (Number.isInteger(seat)) {
    const cards = h.cards[seat];
    v.hand.myCards = cards.slice();
    v.hand.myOrigins = cards.map((c) => originOf(h, c));
    v.hand.myDrawn = h.turn === seat ? h.drawn : null;
    v.hand.groups = groupsOf(cards);
    Object.assign(v.hand, privateEffects(m, seat));
  }
  // moldadas: só as que este assento vê
  const seen = [...h.lixo, ...v.hand.shown.map((x) => x.card), ...(v.hand.myCards || []), ...(v.hand.visions || []).flatMap((x) => x.cards)];
  v.hand.forged = forgedOf(h, seen);
  return v;
}

const resultCards = (h) => [...h.result.melds.flat(), h.result.discard];
const forgedOf = (h, cards) => Object.fromEntries(cards.filter((c) => h.fx.forged[c]).map((c) => [c, h.fx.forged[c].via]));
const lasting = (h, e) => (active(h, e) ? { by: e.by, left: e.until - h.turnNo } : null);
const perSeat = (map, fn) => Object.keys(map).map((k) => fn(+k, map[k])).filter((x) => x !== false);

/** O que todos sabem dos efeitos em jogo. Os nomes são os que a cena do Truco já entende. */
function publicEffects(m) {
  const h = m.hand, { fx } = h;
  const p = fx.passing;
  return {
    blinded: perSeat(fx.blind, (s) => s),
    orders: perSeat(fx.orders, (target, o) => ({ target, by: o.by, order: o.order, via: o.via })),
    marks: perSeat(fx.marks, (target, x) => ({ target, by: x.by })),
    reserved: fx.reserved.map((r) => ({ ...r })),
    ice: lasting(h, fx.ice),
    soaked: lasting(h, fx.soaked),
    wet: perSeat(fx.wet, (target, w) => active(h, w) && { target, by: w.by, left: w.until - h.turnNo }),
    mirrors: perSeat(fx.mirrors, (seat, left) => left > 0 && { seat, left }),
    sentinels: fx.sentinels.slice(),
    watching: fx.spies.map((s) => ({ ...s, kind: 'telepatia' })),
    shown: h.picks.filter((x) => x.via === 'relampago').map((x) => ({ seat: x.seat, card: x.card, origin: originOf(h, x.card) })),
    pass: p && { by: p.by, via: p.via, count: p.count, done: perSeat(p.picks, (s) => s) },
    swallow: fx.swallow,
    double: fx.double,
    again: fx.again,
    tableDamage: m.cracks,
  };
}

/** O que só este assento sabe. */
function privateEffects(m, seat) {
  const h = m.hand, { fx } = h;
  const out = {
    visions: fx.spies.filter((s) => s.by === seat).map(({ target }) => {
      const cards = arrange(h.cards[target]);
      return { seat: target, by: seat, kind: 'telepatia', cards, origins: cards.map((c) => originOf(h, c)) };
    }),
    myWet: active(h, fx.wet[seat]) ? fx.wet[seat].card : null,
    myGot: fx.got[seat] || [],
  };
  if (fx.sentinels.includes(seat)) out.sentinel = { danger: dangerOf(m, seat) };
  if (fx.peek && fx.peek.seat === seat) out.peek = { from: fx.peek.from, cards: fx.peek.cards.slice(), origins: fx.peek.cards.map((c) => (fx.peek.from === 'lixo' ? originOf(h, c) : seat)) };
  if (fx.passing && fx.passing.picks[seat]) out.myPass = fx.passing.picks[seat].slice();
  return out;
}

function groupsOf(cards) {
  const a = analyze(cards);
  return { melds: a.melds, partials: a.partials, order: arrange(cards) };
}

/** Mãos abertas para quem assiste, quando a mesa permite. */
function openHands(m) {
  const h = m.hand;
  if (!h) return null;
  const sorted = h.cards.map((c) => arrange(c));
  const kinds = { moldar: 'sombra', falsificacao: 'falsa' };
  return {
    hands: sorted,
    origins: sorted.map((cs) => cs.map((c) => originOf(h, c))),
    forged: sorted.flatMap((cs, seat) => cs.filter((c) => h.fx.forged[c]).map((card) => ({ seat, card, kind: kinds[h.fx.forged[card].via] }))),
  };
}

module.exports = {
  MIN_SEATS, MAX_SEATS, HAND_SIZE, DEFAULT_TARGET, MAX_TARGET,
  createMatch, ensure, startHand, draw, discard, pick, pass, knock, abortMatch,
  pendingActors, legalActions, getView, openHands, originOf, winFor,
  lixoBlock, swapIn, refill, // para as habilidades
};
