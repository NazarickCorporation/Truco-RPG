'use strict';
/**
 * Habilidades especiais dos personagens (aventureiros e bots da casa).
 *
 * Tudo é decidido aqui, no servidor: o cliente só diz "quero usar a habilidade X"
 * (e o alvo ou a carta, quando ela pede). Cada habilidade tem a sua recarga,
 * contada em MÃOS, e cada jogador usa no máximo UMA habilidade por vaza.
 *
 *  - Clarividência (Meia Noite) / Telepatia (Dália): vê as cartas de UM
 *    adversário até o fim da mão.
 *  - Reflexão (Seirios): ofusca um adversário; na próxima jogada dele (nesta
 *    mão ou na seguinte) ele não vê as próprias cartas e joga às cegas.
 *  - Pancada (Luci, Dara): bate na mesa e embaralha as cartas de TODAS as mãos,
 *    redistribuindo a mesma quantidade para cada um.
 *  - Carta na Manga (Kennay, Tovin): troca uma carta da mão por outra do monte,
 *    de força sorteada, mas sempre maior que a trocada.
 *  - Moldar Sombras (Misumi Makoto) / Falsificação (Oren): transforma uma carta
 *    da mão em QUALQUER carta escolhida. É uma cópia: pode existir ao mesmo
 *    tempo que a verdadeira, e duas cartas iguais na mesma vaza empatam. Assim
 *    nada sobre as mãos alheias é revelado.
 *  - Persuasão (Oren): na próxima jogada do alvo, a carta mais forte dele sai
 *    virada (coberta), sem valer nada.
 *  - Jogar Cerveja (Brena): estraga a melhor carta de um adversário, que fica
 *    com uma carta a menos (se faltar carta numa vaza, ele passa sem valer nada).
 *  - Substituição (Dália): troca a pior carta dela pela melhor de um adversário.
 *    Se o adversário não tiver nada melhor, nada muda (e a recarga é gasta do
 *    mesmo jeito, para não virar uma "sonda" grátis).
 *  - Substituição Total (Dália): troca a mão inteira com a de um adversário que
 *    tenha o mesmo número de cartas.
 *
 * Eventos devolvidos são públicos (sem cartas). Dados privados de quem usou
 * (por exemplo, a carta nova de Kennay) voltam em `data`, só para essa pessoa.
 */
const C = require('./cards');

const teamOf = (seat) => seat % 2;
const fail = (error) => ({ ok: false, error });

// A ordem aqui define a ordem dos botões quando um personagem tem várias.
const ABILITIES = {
  clarividencia: {
    id: 'clarividencia', name: 'Clarividência', avatars: ['elfo'], bots: [], cooldown: 3, target: 'opponent',
    short: 'Vê as cartas de um adversário até o fim da mão.',
  },
  reflexao: {
    id: 'reflexao', name: 'Reflexão', avatars: ['guerreiro'], bots: [], cooldown: 3, target: 'opponent',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
  },
  pancada: {
    id: 'pancada', name: 'Pancada', avatars: ['lupina'], bots: ['dara'], cooldown: 4, target: null,
    short: 'Bate na mesa e embaralha as cartas de todos os jogadores.',
  },
  manga: {
    id: 'manga', name: 'Carta na Manga', avatars: ['cartomante'], bots: ['tovin'], cooldown: 5, target: 'card',
    short: 'Troca uma carta sua por outra sempre mais forte (força sorteada).',
  },
  moldar: {
    id: 'moldar', name: 'Moldar Sombras', avatars: ['andarilho'], bots: [], cooldown: 6, target: 'forge',
    short: 'Transforma uma carta sua em qualquer carta que você quiser.',
  },
  substituicao: {
    id: 'substituicao', name: 'Substituição', avatars: [], bots: ['dalia'], cooldown: 4, target: 'opponent',
    short: 'Troca a pior carta dela pela melhor carta de um adversário.',
  },
  telepatia: {
    id: 'telepatia', name: 'Telepatia', avatars: [], bots: ['dalia'], cooldown: 3, target: 'opponent',
    short: 'Lê a mente de um adversário e vê as cartas dele até o fim da mão.',
  },
  substituicao_total: {
    id: 'substituicao_total', name: 'Substituição Total', avatars: [], bots: ['dalia'], cooldown: 6, target: 'opponent',
    short: 'Troca todas as cartas dela com as de um adversário.',
  },
  persuasao: {
    id: 'persuasao', name: 'Persuasão', avatars: [], bots: ['oren'], cooldown: 4, target: 'opponent',
    short: 'Na próxima jogada do adversário, a carta mais forte dele sai virada.',
  },
  falsificacao: {
    id: 'falsificacao', name: 'Falsificação', avatars: [], bots: ['oren'], cooldown: 6, target: 'forge',
    short: 'Falsifica uma carta dele como qualquer carta do baralho.',
  },
  cerveja: {
    id: 'cerveja', name: 'Jogar Cerveja', avatars: [], bots: ['brena'], cooldown: 4, target: 'opponent',
    short: 'Derrama cerveja na melhor carta de um adversário: ele fica com uma carta a menos.',
  },
};

const VISION = { clarividencia: true, telepatia: true };
const FORGE_KIND = { moldar: 'sombra', falsificacao: 'falsa' };

function abilitiesForAvatar(avatar) {
  return Object.values(ABILITIES).filter((a) => a.avatars.includes(avatar));
}
function abilitiesForBot(botId) {
  return Object.values(ABILITIES).filter((a) => a.bots.includes(botId));
}
/** Primeira habilidade (compatibilidade com quem só tinha uma). */
function abilityForAvatar(avatar) {
  return abilitiesForAvatar(avatar)[0] || null;
}
function abilityForBot(botId) {
  return abilitiesForBot(botId)[0] || null;
}

function list() {
  return Object.values(ABILITIES).map((a) => ({ ...a }));
}

function ensureState(m) {
  if (!m.abilityReadyAt) m.abilityReadyAt = {};
  // partidas salvas antes das várias habilidades guardavam um número por assento
  for (const k of Object.keys(m.abilityReadyAt)) {
    if (typeof m.abilityReadyAt[k] !== 'object' || m.abilityReadyAt[k] === null) m.abilityReadyAt[k] = {};
  }
  if (!m.blind) m.blind = {};
  if (!m.persuaded) m.persuaded = {};
  if (m.hand) {
    if (!m.hand.vision) m.hand.vision = {};
    if (!m.hand.visionKind) m.hand.visionKind = {};
    if (!m.hand.abilityTrick) m.hand.abilityTrick = {};
    if (!m.hand.discarded) m.hand.discarded = [];
  }
}

/** Quantas mãos faltam para a habilidade recarregar (0 = pronta). */
function readyIn(m, seat, abilityId) {
  const per = m.abilityReadyAt && m.abilityReadyAt[seat];
  const at = per && typeof per === 'object' ? per[abilityId] : undefined;
  if (!Number.isInteger(at)) return 0;
  return Math.max(0, at - m.handNo);
}

function opponentsWithCards(m, seat) {
  const h = m.hand;
  return Array.from({ length: m.n }, (_, i) => i)
    .filter((i) => teamOf(i) !== teamOf(seat) && h.cards[i].length > 0);
}

/** Alvos válidos para cada habilidade que mira um adversário. */
function targetsFor(m, seat, abilityId) {
  if (!m.hand || m.phase !== 'playing') return [];
  let c = opponentsWithCards(m, seat);
  if (abilityId === 'reflexao') c = c.filter((i) => !(m.blind && m.blind[i]));
  if (abilityId === 'persuasao') c = c.filter((i) => !(m.persuaded && m.persuaded[i] != null));
  if (abilityId === 'substituicao_total') c = c.filter((i) => m.hand.cards[i].length === m.hand.cards[seat].length);
  return c;
}

/** Motivo pelo qual a habilidade não pode ser usada agora (ou null). */
function blockReason(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a) return 'Habilidade desconhecida.';
  const h = m.hand;
  if (m.phase !== 'playing' || !h) return 'Habilidades só podem ser usadas durante a mão.';
  const left = readyIn(m, seat, abilityId);
  if (left > 0) return `${a.name} recarrega em ${left} mão${left > 1 ? 's' : ''}.`;
  if (h.special === 'iron') return 'Na Mão de Ferro as habilidades não funcionam.';
  if (h.pending) return 'Responda o pedido antes de usar a habilidade.';
  if (h.turn !== seat) return 'Use a habilidade na sua vez.';
  if (m.blind && m.blind[seat]) return 'Você está ofuscado e não consegue se concentrar!';
  if (!h.cards[seat] || h.cards[seat].length === 0) return 'Você não tem cartas na mão.';
  if (h.abilityTrick && h.abilityTrick[seat] === h.tricks.length - 1) return 'Só uma habilidade por vaza.';
  if (VISION[abilityId] && h.vision && h.vision[seat] != null) return 'Você já está vendo as cartas de alguém.';
  if (a.target === 'opponent' && targetsFor(m, seat, abilityId).length === 0) {
    if (abilityId === 'reflexao') return 'Os adversários já estão ofuscados.';
    if (abilityId === 'persuasao') return 'Os adversários já estão persuadidos.';
    if (abilityId === 'substituicao_total') return 'Nenhum adversário com o mesmo número de cartas que você.';
    return 'Nenhum adversário com cartas.';
  }
  return null;
}

/** Situação da habilidade para o painel do jogador. */
function status(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a || !m) return null;
  ensureState(m);
  const reason = blockReason(m, seat, abilityId);
  return {
    id: a.id,
    name: a.name,
    cooldown: a.cooldown,
    readyIn: readyIn(m, seat, abilityId),
    usable: reason === null,
    reason,
    targets: a.target === 'opponent' ? targetsFor(m, seat, abilityId) : [],
  };
}

/**
 * Cartas forjadas (sombra ou falsificação) seguem a carta quando ela muda de
 * mão. Se a mesma carta estiver em duas mãos (a verdadeira e a cópia), sorteia
 * qual delas é a forjada (é só a marca visual na mesa).
 */
function relocateForged(h, rng) {
  if (!h.forged || !h.forged.length) return;
  const out = [];
  for (const f of h.forged) {
    if (h.cards[f.seat] && h.cards[f.seat].includes(f.card)) { out.push(f); continue; }
    const holders = h.cards.map((c, i) => (c.includes(f.card) ? i : -1)).filter((i) => i >= 0);
    if (holders.length) out.push({ ...f, seat: holders[rng(holders.length)] });
  }
  h.forged = out;
}

function drawRandom(arr, rng) {
  return arr[rng(arr.length)];
}

function resolveTarget(m, seat, abilityId, params) {
  const cands = targetsFor(m, seat, abilityId);
  if (cands.length === 0) return { error: 'Nenhum adversário disponível.' };
  const t = params && Number.isInteger(params.target) ? params.target : null;
  if (t === null) {
    if (cands.length === 1) return { target: cands[0] };
    return { error: 'Escolha qual adversário será o alvo.' };
  }
  if (!cands.includes(t)) return { error: 'Alvo inválido.' };
  return { target: t };
}

/** Cartas fora de jogo: não estão em mãos, na mesa, na vira nem estragadas. */
function remainingDeck(m) {
  const h = m.hand;
  const used = new Set([h.vira, ...(h.discarded || [])]);
  for (const hand of h.cards) for (const c of hand) used.add(c);
  for (const t of h.tricks) for (const p of t.plays) if (p.card) used.add(p.card);
  return C.makeDeck().filter((c) => !used.has(c));
}

function pickIndex(hand, params) {
  if (params && typeof params.cardId === 'string') return hand.indexOf(params.cardId);
  if (params && Number.isInteger(params.index)) return params.index;
  return -1;
}

/**
 * Usa a habilidade. params: { target?, cardId?, index?, toCard? }
 * @returns {{ok:true, events:object[], data:object} | {ok:false, error:string}}
 */
function useAbility(m, seat, abilityId, params = {}, rng = C.secureRandomInt) {
  ensureState(m);
  const reason = blockReason(m, seat, abilityId);
  if (reason) return fail(reason);
  const a = ABILITIES[abilityId];
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const events = [];
  const data = { ability: abilityId };
  const ev = (extra = {}) => events.push({ type: 'ability', ability: abilityId, seat, handNo: h.no, ...extra });

  switch (abilityId) {
    case 'clarividencia':
    case 'telepatia': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      h.vision[seat] = r.target;
      h.visionKind[seat] = abilityId;
      ev({ target: r.target });
      data.target = r.target;
      break;
    }
    case 'reflexao': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      m.blind[r.target] = true;
      // as cartas mudam de posição: quem estava ofuscado não pode "decorar" a ordem
      h.cards[r.target] = C.shuffle(h.cards[r.target], rng);
      ev({ target: r.target });
      data.target = r.target;
      break;
    }
    case 'pancada': {
      const counts = h.cards.map((c) => c.length);
      const pool = C.shuffle(h.cards.flat(), rng);
      let k = 0;
      h.cards = counts.map((n) => pool.slice(k, (k += n)));
      relocateForged(h, rng);
      ev({ counts });
      break;
    }
    case 'substituicao': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const mine = h.cards[seat];
      const theirs = h.cards[r.target];
      // pior carta dela e melhor carta do alvo (empates: a primeira encontrada)
      let wi = 0;
      for (let k = 1; k < mine.length; k++) if (pw(mine[k]) < pw(mine[wi])) wi = k;
      const bi = theirs.length ? bestIdx(theirs, pw) : 0;
      const gave = mine[wi];
      const got = theirs[bi];
      const swapped = pw(got) > pw(gave);
      if (swapped) {
        mine[wi] = got;
        theirs[bi] = gave;
        for (const f of h.forged || []) {
          if (f.seat === seat && f.card === gave) f.seat = r.target;
          else if (f.seat === r.target && f.card === got) f.seat = seat;
        }
      }
      ev({ target: r.target, swapped });
      Object.assign(data, { target: r.target, swapped, gave: swapped ? gave : null, got: swapped ? got : null, index: wi });
      break;
    }
    case 'substituicao_total': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const mine = h.cards[seat];
      h.cards[seat] = h.cards[r.target];
      h.cards[r.target] = mine;
      for (const f of h.forged || []) {
        if (f.seat === seat) f.seat = r.target;
        else if (f.seat === r.target) f.seat = seat;
      }
      // quem tinha visão da mão de um dos dois continua olhando o mesmo assento
      ev({ target: r.target, count: mine.length });
      Object.assign(data, { target: r.target, gave: mine.slice(), got: h.cards[seat].slice() });
      break;
    }
    case 'persuasao': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      m.persuaded[r.target] = seat;
      ev({ target: r.target });
      data.target = r.target;
      break;
    }
    case 'cerveja': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const theirs = h.cards[r.target];
      const bi = bestIdx(theirs, pw);
      const ruined = theirs.splice(bi, 1)[0];
      h.discarded.push(ruined);
      if (h.forged) {
        const fi = h.forged.findIndex((f) => f.seat === r.target && f.card === ruined);
        if (fi >= 0) h.forged.splice(fi, 1);
      }
      // a carta estragada não é revelada a ninguém além do dono (que vê a própria mão)
      ev({ target: r.target, left: theirs.length });
      data.target = r.target;
      break;
    }
    case 'moldar':
    case 'falsificacao': {
      const hand = h.cards[seat];
      const idx = pickIndex(hand, params);
      if (!(idx >= 0 && idx < hand.length)) {
        return fail(abilityId === 'moldar' ? 'Escolha a carta de sombra que vai mudar de forma.' : 'Escolha a carta que será falsificada.');
      }
      const to = params && typeof params.toCard === 'string' ? params.toCard : null;
      if (!to || !C.makeDeck().includes(to)) return fail('Escolha em que carta ela vai se transformar.');
      if (hand[idx] === to) return fail('Ela já é essa carta.');
      if (hand.includes(to)) return fail('Você já tem essa carta na mão.');
      const old = hand[idx];
      hand[idx] = to;
      if (!h.forged) h.forged = [];
      h.forged = h.forged.filter((f) => !(f.seat === seat && f.card === old));
      h.forged.push({ seat, card: to, kind: FORGE_KIND[abilityId] });
      ev({ index: idx });
      Object.assign(data, { index: idx, oldCard: old, newCard: to });
      break;
    }
    case 'manga': {
      const hand = h.cards[seat];
      const idx = pickIndex(hand, params);
      if (!(idx >= 0 && idx < hand.length)) return fail('Escolha uma das suas cartas para trocar.');
      const old = hand[idx];
      const oldPower = pw(old);
      const better = remainingDeck(m).filter((c) => pw(c) > oldPower);
      if (better.length === 0) return fail('Não existe carta mais forte que essa no monte.');
      // sorteia primeiro o nível de força (qualidade aleatória), depois a carta
      const levels = [...new Set(better.map(pw))].sort((x, y) => x - y);
      const level = drawRandom(levels, rng);
      const fresh = drawRandom(better.filter((c) => pw(c) === level), rng);
      hand[idx] = fresh;
      if (h.forged) h.forged = h.forged.filter((f) => h.cards[f.seat].includes(f.card));
      ev({ index: idx });
      Object.assign(data, { index: idx, oldCard: old, newCard: fresh });
      break;
    }
    default:
      return fail('Habilidade desconhecida.');
  }

  if (!m.abilityReadyAt[seat]) m.abilityReadyAt[seat] = {};
  m.abilityReadyAt[seat][abilityId] = m.handNo + a.cooldown;
  h.abilityTrick[seat] = h.tricks.length - 1;
  if (!m.abilityLog) m.abilityLog = [];
  m.abilityLog.push({ handNo: m.handNo, seat, ability: abilityId, target: data.target ?? null });
  if (m.abilityLog.length > 60) m.abilityLog.shift();
  return { ok: true, events, data };
}

function bestIdx(cards, pw) {
  let bi = 0;
  for (let k = 1; k < cards.length; k++) if (pw(cards[k]) > pw(cards[bi])) bi = k;
  return bi;
}

module.exports = {
  ABILITIES, abilitiesForAvatar, abilitiesForBot, abilityForAvatar, abilityForBot, list,
  status, useAbility, readyIn, blockReason, remainingDeck, targetsFor,
};
