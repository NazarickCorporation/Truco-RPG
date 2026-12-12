'use strict';
/**
 * Habilidades especiais dos personagens jogáveis.
 *
 * Tudo é decidido aqui, no servidor: o cliente só diz "quero usar" (e o alvo
 * ou a carta, quando a habilidade pede). Recarga contada em MÃOS.
 *
 *  - Clarividência (Meia Noite): vê as cartas de UM adversário até o fim da mão.
 *  - Reflexão (Seirios): ofusca um adversário; na próxima jogada dele (nesta mão
 *    ou na seguinte) ele não vê as próprias cartas e joga às cegas.
 *  - Pancada (Luci): bate na mesa e embaralha as cartas de TODAS as mãos,
 *    redistribuindo a mesma quantidade para cada um.
 *  - Carta na Manga (Kennay): troca uma carta da mão por outra do monte,
 *    de força sorteada, mas sempre maior que a trocada.
 *  - Moldar Sombras (Misumi Makoto): transforma uma carta da mão em QUALQUER carta
 *    escolhida. A carta de sombra é uma cópia: pode existir ao mesmo tempo que
 *    a verdadeira (na mão de outro), e duas cartas iguais na mesma vaza empatam.
 *    Assim nada sobre as mãos alheias é revelado.
 *  - Substituição (Dália, bot): troca a pior carta dela pela melhor carta de
 *    um adversário. Se o adversário não tiver nada melhor, nada muda (e a
 *    recarga é gasta do mesmo jeito, para não virar uma "sonda" grátis).
 *
 * Eventos devolvidos são públicos (sem cartas). Dados privados do autor
 * (a carta nova de Kennay) voltam em `data`, só para quem usou.
 */
const C = require('./cards');

const teamOf = (seat) => seat % 2;
const fail = (error) => ({ ok: false, error });

const ABILITIES = {
  clarividencia: {
    id: 'clarividencia',
    name: 'Clarividência',
    avatar: 'elfo',
    cooldown: 3,
    target: 'opponent',
    short: 'Vê as cartas de um adversário até o fim da mão.',
  },
  reflexao: {
    id: 'reflexao',
    name: 'Reflexão',
    avatar: 'guerreiro',
    cooldown: 3,
    target: 'opponent',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
  },
  pancada: {
    id: 'pancada',
    name: 'Pancada',
    avatar: 'lupina',
    cooldown: 4,
    target: null,
    short: 'Bate na mesa e embaralha as cartas de todos os jogadores.',
  },
  manga: {
    id: 'manga',
    name: 'Carta na Manga',
    avatar: 'cartomante',
    cooldown: 5,
    target: 'card',
    short: 'Troca uma carta sua por outra sempre mais forte (força sorteada).',
  },
  moldar: {
    id: 'moldar',
    name: 'Moldar Sombras',
    avatar: 'andarilho',
    cooldown: 6,
    target: 'card',
    short: 'Transforma uma carta sua em qualquer carta que você quiser.',
  },
  substituicao: {
    id: 'substituicao',
    name: 'Substituição',
    bot: 'dalia',
    cooldown: 4,
    target: 'opponent',
    short: 'Troca a pior carta dela pela melhor carta de um adversário.',
  },
};

const BY_AVATAR = Object.fromEntries(Object.values(ABILITIES).filter((a) => a.avatar).map((a) => [a.avatar, a]));
const BY_BOT = Object.fromEntries(Object.values(ABILITIES).filter((a) => a.bot).map((a) => [a.bot, a]));

function abilityForAvatar(avatar) {
  return BY_AVATAR[avatar] || null;
}

function abilityForBot(botId) {
  return BY_BOT[botId] || null;
}

function list() {
  return Object.values(ABILITIES).map((a) => ({ ...a }));
}

function ensureState(m) {
  if (!m.abilityReadyAt) m.abilityReadyAt = {};
  if (!m.blind) m.blind = {};
  if (m.hand && !m.hand.vision) m.hand.vision = {};
}

/** Quantas mãos faltam para a habilidade do assento recarregar (0 = pronta). */
function readyIn(m, seat) {
  const at = m.abilityReadyAt && m.abilityReadyAt[seat];
  if (!Number.isInteger(at)) return 0;
  return Math.max(0, at - m.handNo);
}

function opponentsWithCards(m, seat) {
  const h = m.hand;
  return Array.from({ length: m.n }, (_, i) => i)
    .filter((i) => teamOf(i) !== teamOf(seat) && h.cards[i].length > 0);
}

/** Motivo pelo qual a habilidade não pode ser usada agora (ou null). */
function blockReason(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a) return 'Habilidade desconhecida.';
  const h = m.hand;
  if (m.phase !== 'playing' || !h) return 'Habilidades só podem ser usadas durante a mão.';
  const left = readyIn(m, seat);
  if (left > 0) return `${a.name} recarrega em ${left} mão${left > 1 ? 's' : ''}.`;
  if (h.special === 'iron') return 'Na Mão de Ferro as habilidades não funcionam.';
  if (h.pending) return 'Responda o pedido antes de usar a habilidade.';
  if (h.turn !== seat) return 'Use a habilidade na sua vez.';
  if (m.blind && m.blind[seat]) return 'Você está ofuscado e não consegue se concentrar!';
  if (!h.cards[seat] || h.cards[seat].length === 0) return 'Você não tem cartas na mão.';
  if (a.target === 'opponent' && opponentsWithCards(m, seat).length === 0) return 'Nenhum adversário com cartas.';
  if (abilityId === 'reflexao' && opponentsWithCards(m, seat).every((i) => m.blind && m.blind[i])) {
    return 'Os adversários já estão ofuscados.';
  }
  if (abilityId === 'clarividencia' && h.vision && h.vision[seat] != null) return 'Você já está vendo as cartas de alguém.';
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
    readyIn: readyIn(m, seat),
    usable: reason === null,
    reason,
    targets: a.target === 'opponent' && m.hand && m.phase === 'playing'
      ? opponentsWithCards(m, seat).filter((i) => abilityId !== 'reflexao' || !(m.blind && m.blind[i]))
      : [],
  };
}

/**
 * Cartas forjadas pelas sombras seguem a carta quando ela muda de mão.
 * Se a mesma carta estiver em duas mãos (a verdadeira e a cópia), sorteia
 * qual delas é a de sombra (é só a aura visual na mesa).
 */
function relocateForged(h, rng) {
  if (!h.forged || !h.forged.length) return;
  const out = [];
  for (const f of h.forged) {
    if (h.cards[f.seat] && h.cards[f.seat].includes(f.card)) { out.push(f); continue; }
    const holders = h.cards.map((c, i) => (c.includes(f.card) ? i : -1)).filter((i) => i >= 0);
    if (holders.length) out.push({ seat: holders[rng(holders.length)], card: f.card });
  }
  h.forged = out;
}

/** Remove de `arr` e devolve um elemento sorteado. */
function drawRandom(arr, rng) {
  return arr[rng(arr.length)];
}

function resolveTarget(m, seat, abilityId, params) {
  let cands = opponentsWithCards(m, seat);
  if (abilityId === 'reflexao') cands = cands.filter((i) => !(m.blind && m.blind[i]));
  if (cands.length === 0) return { error: 'Nenhum adversário disponível.' };
  const t = params && Number.isInteger(params.target) ? params.target : null;
  if (t === null) {
    if (cands.length === 1) return { target: cands[0] };
    return { error: 'Escolha qual adversário será o alvo.' };
  }
  if (!cands.includes(t)) return { error: 'Alvo inválido.' };
  return { target: t };
}

/** Cartas que não estão em nenhuma mão, na mesa nem são a vira. */
function remainingDeck(m) {
  const h = m.hand;
  const used = new Set([h.vira]);
  for (const hand of h.cards) for (const c of hand) used.add(c);
  for (const t of h.tricks) for (const p of t.plays) used.add(p.card);
  return C.makeDeck().filter((c) => !used.has(c));
}

/**
 * Usa a habilidade. params: { target?: seat, cardId?: string, index?: number }
 * @returns {{ok:true, events:object[], data:object} | {ok:false, error:string}}
 */
function useAbility(m, seat, abilityId, params = {}, rng = C.secureRandomInt) {
  ensureState(m);
  const reason = blockReason(m, seat, abilityId);
  if (reason) return fail(reason);
  const a = ABILITIES[abilityId];
  const h = m.hand;
  const events = [];
  const data = { ability: abilityId };

  switch (abilityId) {
    case 'clarividencia': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      h.vision[seat] = r.target;
      events.push({ type: 'ability', ability: abilityId, seat, target: r.target, handNo: h.no });
      data.target = r.target;
      break;
    }
    case 'reflexao': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      m.blind[r.target] = true;
      // as cartas mudam de posição: quem estava ofuscado não pode "decorar" a ordem
      h.cards[r.target] = C.shuffle(h.cards[r.target], rng);
      events.push({ type: 'ability', ability: abilityId, seat, target: r.target, handNo: h.no });
      data.target = r.target;
      break;
    }
    case 'pancada': {
      const counts = h.cards.map((c) => c.length);
      const pool = C.shuffle(h.cards.flat(), rng);
      let k = 0;
      h.cards = counts.map((n) => pool.slice(k, (k += n)));
      relocateForged(h, rng);
      events.push({ type: 'ability', ability: abilityId, seat, counts, handNo: h.no });
      break;
    }
    case 'substituicao': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const pw = (c) => C.cardPower(c, h.manilhaRank);
      const mine = h.cards[seat];
      const theirs = h.cards[r.target];
      // pior carta dela e melhor carta do alvo (empates: a primeira encontrada)
      let wi = 0;
      for (let k = 1; k < mine.length; k++) if (pw(mine[k]) < pw(mine[wi])) wi = k;
      let bi = 0;
      for (let k = 1; k < theirs.length; k++) if (pw(theirs[k]) > pw(theirs[bi])) bi = k;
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
      events.push({ type: 'ability', ability: abilityId, seat, target: r.target, swapped, handNo: h.no });
      Object.assign(data, { target: r.target, swapped, gave: swapped ? gave : null, got: swapped ? got : null, index: wi });
      break;
    }
    case 'moldar': {
      const hand = h.cards[seat];
      let idx = -1;
      if (params && typeof params.cardId === 'string') idx = hand.indexOf(params.cardId);
      else if (params && Number.isInteger(params.index)) idx = params.index;
      if (!(idx >= 0 && idx < hand.length)) return fail('Escolha a carta de sombra que vai mudar de forma.');
      const to = params && typeof params.toCard === 'string' ? params.toCard : null;
      if (!to || !C.makeDeck().includes(to)) return fail('Escolha em que carta ela vai se transformar.');
      if (hand[idx] === to) return fail('Ela já é essa carta.');
      if (hand.includes(to)) return fail('Você já tem essa carta na mão.');
      const old = hand[idx];
      hand[idx] = to;
      if (!h.forged) h.forged = [];
      h.forged = h.forged.filter((f) => !(f.seat === seat && f.card === old));
      h.forged.push({ seat, card: to });
      events.push({ type: 'ability', ability: abilityId, seat, index: idx, handNo: h.no });
      Object.assign(data, { index: idx, oldCard: old, newCard: to });
      break;
    }
    case 'manga': {
      const hand = h.cards[seat];
      let idx = -1;
      if (params && typeof params.cardId === 'string') idx = hand.indexOf(params.cardId);
      else if (params && Number.isInteger(params.index)) idx = params.index;
      if (!(idx >= 0 && idx < hand.length)) return fail('Escolha uma das suas cartas para trocar.');
      const old = hand[idx];
      const pw = (c) => C.cardPower(c, h.manilhaRank);
      const oldPower = pw(old);
      const better = remainingDeck(m).filter((c) => pw(c) > oldPower);
      if (better.length === 0) return fail('Não existe carta mais forte que essa no monte.');
      // sorteia primeiro o nível de força (qualidade aleatória), depois a carta
      const levels = [...new Set(better.map(pw))].sort((x, y) => x - y);
      const level = drawRandom(levels, rng);
      const fresh = drawRandom(better.filter((c) => pw(c) === level), rng);
      hand[idx] = fresh;
      if (h.forged) h.forged = h.forged.filter((f) => h.cards[f.seat].includes(f.card));
      events.push({ type: 'ability', ability: abilityId, seat, index: idx, handNo: h.no });
      Object.assign(data, { index: idx, oldCard: old, newCard: fresh });
      break;
    }
    default:
      return fail('Habilidade desconhecida.');
  }

  m.abilityReadyAt[seat] = m.handNo + a.cooldown;
  if (!m.abilityLog) m.abilityLog = [];
  m.abilityLog.push({ handNo: m.handNo, seat, ability: abilityId, target: data.target ?? null });
  if (m.abilityLog.length > 60) m.abilityLog.shift();
  return { ok: true, events, data };
}

module.exports = { ABILITIES, abilityForAvatar, abilityForBot, list, status, useAbility, readyIn, blockReason, remainingDeck };
