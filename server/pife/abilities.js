'use strict';
/**
 * Habilidades no Pife: quem tem, o texto de cada uma e o que fazem. Os ids são os do Truco (ícones,
 * cores e animações são os mesmos); os efeitos são outros, para um jogo de montar a mão.
 *
 * Regras gerais: só na própria vez; 1 uso por rodada (ou por partida); ninguém é atacado duas vezes na
 * mesma volta; a mão nunca muda de tamanho. O evento público nunca diz qual carta de uma mão foi
 * mexida: o que só uma pessoa pode saber vai em `data` (para quem usou) ou na visão dela.
 */
const { shuffle, secureRandomInt } = require('../truco/cards');
const { RANKS, SUITS, kind } = require('./cards');
const { findWin, analyze, distance } = require('./melds');
const P = require('./engine');

const PEEK = 3; // Carta na Manga e Extração Sombria
const SHOWN = 2; // Relâmpago
const WET_LAPS = 2; // Cerveja
const FORGED_COPIES = 'cdefghijklmnopqrstuvwxyz'; // as cópias de verdade são "a" e "b"

// `when`: 'compra' (antes de comprar) ou 'vez'. `per`: 'rodada' ou 'partida'. `attack`: tem alvo, conta para o
// limite por volta e o Espelho devolve. `ask`: o que quem usa precisa escolher, na ordem.
// A ordem aqui é a ordem dos botões.
const ABILITIES = [
  { id: 'sentinela', name: 'Sentinela Espectral', who: ['elfo'], when: 'vez', ask: [],
    text: 'Até o fim da rodada, um espírito grita quando a carta que você levantou daria a batida a alguém.' },
  { id: 'marca', name: 'Marca da Reverberação', who: ['elfo'], when: 'vez', attack: true, ask: ['target'],
    text: 'O próximo descarte do marcado fica reservado: só você pode pegá-lo, na sua próxima compra, mesmo que já esteja coberto.' },
  { id: 'espelho', name: 'Espelho das Preces Negadas', who: ['elfo'], when: 'vez', ask: [],
    text: 'Até o fim da rodada, um espelho devolve 1 ataque a quem o lançou.' },
  { id: 'reflexao', name: 'Reflexão', who: ['guerreiro'], when: 'vez', attack: true, ask: ['target'],
    text: 'Ofusca um rival: até o fim da próxima vez dele, não pega do lixo nem bate com o descarte dos outros.' },
  { id: 'ordem', name: 'Ordem do General', who: ['guerreiro'], when: 'vez', attack: true, ask: ['target', 'order'],
    text: 'Na próxima vez dele, o rival obedece: compra do monte, pega do lixo ou devolve a carta que comprar.' },
  { id: 'pancada', name: 'Pancada', who: ['lupina'], when: 'compra', ask: [], count: 2,
    text: 'Bate na mesa: cada um escolhe 2 cartas e passa para o próximo.' },
  { id: 'comer_vira', name: 'Comer o Lixo', who: ['lupina'], when: 'vez', ask: [],
    text: 'Come a pilha inteira do lixo, e o seu descarte desta vez vai junto: ninguém pega nem bate com ele.' },
  { id: 'manga', name: 'Carta na Manga', who: ['cartomante', 'tovin'], when: 'compra', ask: [],
    text: 'Em vez de comprar, olha 3 cartas do monte e fica com 1.' },
  { id: 'maos_fantasmas', name: 'Mãos Fantasmas', who: ['cartomante'], when: 'vez', attack: true, ask: ['give', 'target'],
    text: 'Rouba uma carta ao acaso de um rival e deixa no lugar uma sua, à sua escolha.' },
  { id: 'moldar', name: 'Moldar Sombras', who: ['andarilho'], when: 'vez', per: 'partida', ask: ['forge'],
    text: 'Uma vez por partida, transforma uma carta sua em qualquer outra, menos na que deixaria a batida pronta.' },
  { id: 'extracao', name: 'Extração Sombria', who: ['andarilho'], when: 'compra', ask: [],
    text: 'Em vez de comprar, as sombras trazem 3 cartas cobertas do lixo, ao acaso, e você fica com 1.' },
  { id: 'gota_fogo', name: 'Gota de Fogo', who: ['maga'], when: 'vez', attack: true, ask: ['target'],
    text: 'Queima uma carta ao acaso de um rival, que repõe com uma do monte.' },
  { id: 'relampago', name: 'Relâmpago', who: ['maga'], when: 'vez', attack: true, ask: ['target'],
    text: 'Mostra a todos 2 cartas de um rival, enquanto elas estiverem na mão dele.' },
  { id: 'fluxo_gelo', name: 'Fluxo de Gelo', who: ['maga'], when: 'vez', ask: [],
    text: 'Congela o lixo por uma volta: ninguém pega carta dele nem bate com o descarte dos outros.' },
  { id: 'pancada_rapida', name: 'Jogada Dupla', who: ['berserk'], when: 'vez', ask: [],
    text: 'Depois de descartar, compra do monte e descarta de novo, antes de passar a vez.' },
  { id: 'troca_rapida', name: 'Troca Rápida', who: ['berserk'], when: 'compra', ask: [],
    text: 'Troca a carta de cima do lixo por uma do monte. Depois você compra normalmente.' },
  { id: 'martelada', name: 'Martelada', who: ['dara'], when: 'compra', ask: [], count: 1,
    text: 'Racha a mesa com o martelo: cada um escolhe 1 carta e passa para o próximo.' },
  { id: 'persuasao', name: 'Persuasão', who: ['oren'], when: 'vez', attack: true, ask: ['target', 'order'],
    text: 'Convence um rival: na próxima vez, ele compra do monte, pega do lixo ou devolve a carta que comprar.' },
  { id: 'falsificacao', name: 'Falsificação', who: ['oren'], when: 'vez', per: 'partida', ask: ['forge'],
    text: 'Uma vez por partida, falsifica uma carta sua como qualquer outra, menos a que deixaria a batida pronta.' },
  { id: 'cerveja', name: 'Jogar Cerveja', who: ['brena'], when: 'vez', attack: true, ask: ['target'],
    text: 'Molha uma carta ao acaso de um rival: por 2 voltas ele não pode descartá-la.' },
  { id: 'molhar_vira', name: 'Molhar o Lixo', who: ['brena'], when: 'vez', ask: [],
    text: 'Encharca o lixo por uma volta: ninguém pega carta dele, mas ainda dá para bater com o descarte.' },
  { id: 'telepatia', name: 'Telepatia', who: ['dalia'], when: 'vez', attack: true, ask: ['target'],
    text: 'Lê a mente de um rival e vê a mão dele até o fim da rodada.' },
  { id: 'substituicao', name: 'Substituição', who: ['dalia'], when: 'vez', attack: true, ask: ['give', 'target'],
    text: 'Troca uma carta sua, à sua escolha, por uma ao acaso de um rival.' },
].map((a) => ({ per: 'rodada', attack: false, ...a }));
const BY_ID = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));

const ORDERS = ['monte', 'lixo', 'devolver'];
const ORDER_NAMES = { monte: 'comprar do monte', lixo: 'pegar do lixo', devolver: 'devolver a carta que comprar' };
const FORGE = new Set(['moldar', 'falsificacao']);

const fail = (error) => ({ ok: false, error });
const list = () => ABILITIES.map((a) => ({ ...a, who: a.who.slice(), ask: a.ask.slice() }));
/** Habilidades de um personagem; os jogáveis têm as mesmas quando sentam como bots. */
const forAvatar = (avatar) => ABILITIES.filter((a) => a.who.includes(avatar));
const forBot = forAvatar;

/** Honestidade (Leni): com ela na mesa ninguém usa habilidade. `name` = quem é, ou null. */
function setHonesty(m, name) { m.honesty = name || null; }

const useKey = (seat, id) => `${seat}:${id}`;
const usesOf = (m, a) => (a.per === 'partida' ? m.uses : m.hand ? m.hand.fx.used : {});
/** Usos que restam nesta rodada (ou partida): 1 ou 0. */
function usesLeft(m, seat, id) { return usesOf(m, BY_ID[id])[useKey(seat, id)] ? 0 : 1; }

const recentlyHit = (m, seat) => m.hand.turnNo - (m.hand.fx.hits[seat] ?? -Infinity) < m.n;
const rivalsOf = (m, seat) => Array.from({ length: m.n }, (_, s) => s).filter((s) => s !== seat);

/** Cartas do lixo embaixo da primeira, menos as marcadas para outra pessoa. */
const buried = (h, seat) => h.lixo.slice(0, -1).filter((c) => !h.fx.reserved.some((r) => r.card === c && r.for !== seat));

/** Por que a habilidade não pode ser usada agora, ou null. */
function blockReason(m, seat, id) {
  const a = BY_ID[id];
  if (!a) return 'Essa habilidade não existe no Pife.';
  if (m.honesty) return `Honestidade: com ${m.honesty} na mesa, nenhuma habilidade funciona.`;
  if (m.phase !== 'playing' || !m.hand) return 'A rodada já acabou.';
  const h = m.hand;
  if (!usesLeft(m, seat, id)) return `Você já usou ${a.name} nesta ${a.per}.`;
  if (h.step === 'pass') return 'Espere todos passarem as cartas.';
  if (h.turn !== seat) return 'Só na sua vez.';
  if (h.step === 'pick') return 'Primeiro escolha uma das cartas mostradas.';
  if (a.when === 'compra' && h.step !== 'draw') return 'Só antes de comprar.';
  if (id === 'marca' && m.n === 2) return 'Em mesa de 2, o descarte do rival já é só seu.';
  if (a.attack && rivalsOf(m, seat).every((s) => recentlyHit(m, s))) return m.n === 2 ? 'O rival já foi atacado nesta volta.' : 'Todos os rivais já foram atacados nesta volta.';
  if ((id === 'manga' || id === 'extracao') && !P.legalActions(m, seat).monte) return 'Por ordem, pegue a carta do lixo.';
  if (id === 'extracao') {
    return P.lixoBlock(m, seat, 'pegar', null) || (buried(h, seat).length ? null : 'Não há carta coberta no lixo.');
  }
  if (id === 'troca_rapida') return h.lixo.length ? P.lixoBlock(m, seat, 'pegar') : 'O lixo está vazio.';
  return null;
}

/** Estado da habilidade para o dono: se dá para usar, por que não e o que falta escolher. */
function status(m, seat, id) {
  const a = BY_ID[id];
  const reason = blockReason(m, seat, id);
  const h = m.hand;
  return {
    id, name: a.name, per: a.per, uses: 1, usesLeft: usesLeft(m, seat, id), readyIn: 0,
    usable: !reason, reason, sealed: !!m.honesty, ask: a.ask.slice(),
    targets: a.attack && h ? rivalsOf(m, seat).filter((s) => !recentlyHit(m, s)) : [],
    orders: a.ask.includes('order') ? ORDERS.slice() : null,
  };
}

const inHand = (m, seat, card) => typeof card === 'string' && m.hand.cards[seat].includes(card);
const isKind = (k) => typeof k === 'string' && k.length === 2 && RANKS.includes(k[0]) && SUITS.includes(k[1]);
const take = (arr, rng) => arr[rng(arr.length)];

/** A carta que menos ajuda a mão (para quem ganhou uma troca de presente pelo Espelho). */
function loosest(cards) {
  const { rest, partials } = analyze(cards);
  return rest[0] || (partials[0] && partials[0][0]) || cards[0];
}

/** Troca uma carta de `user` por uma de `victim`. */
function exchange(m, user, victim, give, rng) {
  const h = m.hand;
  const got = take(h.cards[victim], rng);
  P.swapIn(h, user, give, got);
  P.swapIn(h, victim, got, give);
  return got;
}

/** O efeito de um ataque em `victim`. Devolve o que todos ficam sabendo (`pub`) e o que é só de quem usou (`priv`). */
function strike(m, user, victim, id, { order, give }, rng, events) {
  const h = m.hand, { fx } = h;
  switch (id) {
    case 'marca': fx.marks[victim] = { by: user }; return {};
    case 'reflexao': fx.blind[victim] = { by: user, since: h.turnNo }; return {};
    case 'ordem': case 'persuasao': fx.orders[victim] = { by: user, order, via: id, since: h.turnNo }; return { pub: { order } };
    case 'telepatia': if (!fx.spies.some((s) => s.by === user && s.target === victim)) fx.spies.push({ by: user, target: victim }); return {};
    case 'cerveja': fx.wet[victim] = { by: user, card: take(h.cards[victim], rng), until: h.turnNo + WET_LAPS * m.n }; return {};
    case 'maos_fantasmas': case 'substituicao': {
      const got = exchange(m, user, victim, give || loosest(h.cards[user]), rng);
      return { pub: { swapped: true }, priv: { got } };
    }
    case 'gota_fogo': {
      P.refill(h, 1, rng, events);
      const burnt = take(h.cards[victim], rng), fresh = h.monte.pop();
      if (!fresh) return {};
      h.origins[fresh] = victim;
      P.swapIn(h, victim, burnt, fresh);
      fx.gone.push(burnt);
      return {};
    }
    case 'relampago': {
      const known = new Set(h.picks.map((p) => p.card));
      const cards = shuffle(h.cards[victim].filter((c) => !known.has(c)), rng).slice(0, SHOWN);
      for (const card of cards) h.picks.push({ seat: victim, card, via: 'relampago' });
      return { pub: { cards } };
    }
    default: throw new Error(`Ataque sem efeito: ${id}`);
  }
}

/** Moldar Sombras e Falsificação: a carta vira outra, desde que não deixe a batida pronta. */
function forge(m, seat, id, { cardId, toCard }) {
  const h = m.hand, { fx } = h;
  if (!inHand(m, seat, cardId)) return 'Escolha a carta que vai mudar.';
  if (!isKind(toCard) || toCard === kind(cardId)) return 'Escolha em que carta ela vai se transformar.';
  const old = fx.forged[cardId];
  const novo = toCard + [...FORGED_COPIES].find((x) => !fx.forged[toCard + x]);
  const after = h.cards[seat].map((c) => (c === cardId ? novo : c));
  const last = h.lastDiscard && h.lastDiscard.card;
  const ready = h.step === 'draw' ? distance(after) === 0 || (last && findWin([...after, last], last)) : findWin(after, h.taken === cardId ? null : h.taken);
  if (ready) return 'Isso deixaria a batida pronta: escolha outra carta.';
  P.swapIn(h, seat, cardId, novo);
  delete fx.forged[cardId];
  fx.forged[novo] = { by: seat, via: id, was: old ? old.was : cardId };
  h.origins[novo] = seat;
  return null;
}

/** As que não têm alvo. Devolve `{ error }` ou `{ pub }`. */
function act(m, seat, id, params, rng, events) {
  const h = m.hand, { fx } = h;
  switch (id) {
    case 'sentinela': fx.sentinels.push(seat); return {};
    case 'espelho': fx.mirrors[seat] = (fx.mirrors[seat] || 0) + 1; return {};
    case 'pancada': case 'martelada': {
      const { count } = BY_ID[id];
      fx.passing = { by: seat, via: id, count, picks: {} };
      h.step = 'pass';
      if (id === 'pancada') return { pub: { count } };
      m.cracks += 1;
      return { pub: { count, damage: m.cracks } };
    }
    case 'comer_vira': {
      const count = h.lixo.length;
      fx.gone.push(...h.lixo);
      h.lixo = [];
      h.lastDiscard = null;
      fx.reserved = [];
      fx.swallow = seat;
      return { pub: { count } };
    }
    case 'manga':
      P.refill(h, PEEK, rng, events);
      fx.peek = { seat, from: 'monte', cards: h.monte.splice(-PEEK) };
      h.step = 'pick';
      return {};
    case 'moldar': case 'falsificacao': return { error: forge(m, seat, id, params) };
    case 'extracao':
      fx.peek = { seat, from: 'lixo', cards: shuffle(buried(h, seat), rng).slice(0, PEEK) };
      h.step = 'pick';
      return {};
    case 'fluxo_gelo': fx.ice = { by: seat, until: h.turnNo + m.n }; return {};
    case 'molhar_vira': fx.soaked = { by: seat, until: h.turnNo + m.n }; return {};
    case 'pancada_rapida': fx.double = seat; return {};
    case 'troca_rapida': {
      P.refill(h, 1, rng, events);
      const old = h.lixo.pop(), card = h.monte.pop();
      h.monte.unshift(old);
      h.lixo.push(card);
      h.origins[card] = seat;
      h.lastDiscard = null; // não é descarte de ninguém: fora da vez ninguém bate com ela
      fx.reserved = fx.reserved.filter((r) => r.card !== old);
      return { pub: { old, oldOrigin: P.originOf(h, old), card, origin: seat } };
    }
    default: throw new Error(`Habilidade sem efeito: ${id}`);
  }
}

/** Confere as escolhas de um ataque: `{ target, order, give }` ou `{ error }`. */
function aim(m, seat, id, params) {
  const rivals = rivalsOf(m, seat);
  const target = params.target == null && rivals.length === 1 ? rivals[0] : params.target;
  if (!rivals.includes(target)) return { error: 'Escolha um adversário da mesa.' };
  if (recentlyHit(m, target)) return { error: 'Esse jogador já foi atacado nesta volta.' };
  const out = { target };
  if (BY_ID[id].ask.includes('order')) {
    if (!ORDERS.includes(params.order)) return { error: 'Escolha qual ordem dar.' };
    out.order = params.order;
  }
  if (BY_ID[id].ask.includes('give')) {
    if (!inHand(m, seat, params.cardId)) return { error: 'Escolha a carta que você vai entregar.' };
    out.give = params.cardId;
  }
  return out;
}

/** Usa a habilidade. `params`: `{ target, order, cardId, toCard }`. Pedido recusado não gasta o uso. */
function useAbility(m, seat, id, params = {}, rng = secureRandomInt) {
  const reason = blockReason(m, seat, id);
  if (reason) return fail(reason);
  const a = BY_ID[id];
  const h = m.hand;
  const before = []; // eventos que acontecem antes do efeito (monte refeito)
  const ev = { type: 'ability', ability: id, seat, handNo: h.no };
  let data = {};
  if (a.attack) {
    const choice = aim(m, seat, id, params);
    if (choice.error) return fail(choice.error);
    const { target } = choice;
    const mirrored = h.fx.mirrors[target] > 0;
    ev.target = target;
    h.fx.hits[target] = h.turnNo;
    if (mirrored) {
      // o espelho entra na frente: quem lançou sofre o próprio ataque, como se o alvo o tivesse usado
      h.fx.mirrors[target] -= 1;
      h.fx.hits[seat] = h.turnNo;
      ev.victim = seat;
      ev.reflected = { by: target, left: h.fx.mirrors[target] };
    }
    const [user, victim] = mirrored ? [target, seat] : [seat, target];
    const { pub, priv } = strike(m, user, victim, id, mirrored ? { order: choice.order } : choice, rng, before);
    Object.assign(ev, pub);
    if (!mirrored) data = { ...priv };
  } else {
    const r = act(m, seat, id, params, rng, before);
    if (r.error) return fail(r.error);
    Object.assign(ev, r.pub);
  }
  const used = usesOf(m, a);
  used[useKey(seat, id)] = (used[useKey(seat, id)] || 0) + 1;
  if (!m.abilityLog) m.abilityLog = [];
  m.abilityLog.push({ handNo: h.no, seat, ability: id, target: ev.target ?? null });
  if (m.abilityLog.length > 60) m.abilityLog.shift();
  return { ok: true, events: [...before, ev], data };
}

module.exports = { ORDERS, ORDER_NAMES, FORGE, list, forAvatar, forBot, setHonesty, usesLeft, status, useAbility };
