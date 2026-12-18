'use strict';
/**
 * Habilidades especiais dos personagens (aventureiros e bots da casa).
 *
 * Tudo é decidido aqui, no servidor: o cliente só diz "quero usar a habilidade X"
 * (e o alvo ou a carta, quando ela pede). Cada habilidade tem a sua recarga,
 * contada em MÃOS. Na sua vez, o jogador pode usar várias habilidades diferentes
 * (a Dália lê a mente com a Telepatia e em seguida faz a Substituição); as de
 * recarga, uma vez só.
 * As que dependem de sorte (Pancada e Carta na Manga) não têm recarga: têm um
 * número de usos por partida (`uses`), que o jogador gasta quando e quantas
 * vezes quiser, até na mesma vaza.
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
 *  - Gota de Fogo, Relâmpago e Fluxo de Gelo (Elsa Sylwood): cada uma destrói
 *    uma carta ALEATÓRIA de um adversário. A carta sai do jogo sem ser revelada.
 *  - Pancada Rápida (Reina Kurasaki): a Pancada em supervelocidade.
 *  - Troca Rápida (Reina Kurasaki): troca a vira por outra carta sorteada do
 *    monte. A manilha passa a ser a da nova vira na hora, inclusive para as
 *    cartas que já estão na mesa na vaza em andamento.
 *  - Sentinela Espectral (Meia Noite): um espírito vigia a mão até o fim dela.
 *    Ele enxerga todas as cartas e grita (só para Meia Noite e o parceiro)
 *    quando conclui que a equipe não tem como ganhar a mão. A análise fica em
 *    server/ai/sentinel.js; aqui só se registra que a sentinela está ativa.
 *  - Mãos Fantasmas (Kennay): rouba uma carta ALEATÓRIA de um adversário, que
 *    fica com uma a menos. A carta roubada é uma carta extra: se ele não a
 *    jogar, ela continua com ele nas mãos seguintes (m.ghost), até 4 ao mesmo tempo.
 *  - Comer Vira (Luci): ela come a vira. Até o fim da mão não existe manilha
 *    (nem Zap): as cartas valem só pela ordem comum.
 *  - Extração Sombria (Makoto): extrai a sombra de uma carta que já foi jogada
 *    na mesa nesta mão (por ele ou por qualquer outro). Sorteia-se primeiro a
 *    força (fraca, média ou forte), depois a carta. A sombra é uma carta EXTRA
 *    na mão dele, cópia da original, e se desfaz no fim da mão se não for jogada.
 *
 * Passiva:
 *  - Honestidade (Leni): com ela na mesa, NENHUMA habilidade funciona, para
 *    ninguém (nem as que só mexem nas próprias cartas). A mesa informa onde ela
 *    está em `m.immune` (applyImmunity), porque a partida não sabe quem é bot.
 *
 * Eventos devolvidos são públicos (sem cartas). Dados privados de quem usou
 * (por exemplo, a carta nova de Kennay) voltam em `data`, só para essa pessoa.
 */
const C = require('./cards');
const { originOf, setOrigin, dropOrigin, handSkins } = require('./engine');

const teamOf = (seat) => seat % 2;
const fail = (error) => ({ ok: false, error });

// A ordem aqui define a ordem dos botões quando um personagem tem várias.
const ABILITIES = {
  clarividencia: {
    id: 'clarividencia', name: 'Clarividência', avatars: ['elfo'], bots: [], cooldown: 3, target: 'opponent',
    short: 'Vê as cartas de um adversário até o fim da mão. Em dupla, o parceiro também vê.',
  },
  sentinela: {
    id: 'sentinela', name: 'Sentinela Espectral', avatars: ['elfo'], bots: [], cooldown: 2, target: null,
    short: 'Invoca um espírito que vigia a mão e grita se não houver como ganhá-la.',
  },
  reflexao: {
    id: 'reflexao', name: 'Reflexão', avatars: ['guerreiro'], bots: [], cooldown: 3, target: 'opponent',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
  },
  pancada: {
    id: 'pancada', name: 'Pancada', avatars: ['lupina'], bots: ['dara'], cooldown: null, uses: 10, usesFor: { lupina: 6 }, target: null,
    short: 'Bate na mesa e embaralha as cartas de todos os jogadores.',
  },
  comer_vira: {
    id: 'comer_vira', name: 'Comer Vira', avatars: ['lupina'], bots: [], cooldown: 3, target: null,
    short: 'Come a vira: até o fim da mão não existe manilha nem Zap.',
  },
  manga: {
    id: 'manga', name: 'Carta na Manga', avatars: ['cartomante'], bots: ['tovin'], cooldown: null, uses: 6, usesFor: { cartomante: 4 }, target: 'card',
    short: 'Troca uma carta sua por outra sempre mais forte (força sorteada).',
  },
  maos_fantasmas: {
    id: 'maos_fantasmas', name: 'Mãos Fantasmas', avatars: ['cartomante'], bots: [], cooldown: null, uses: 4, target: 'opponent',
    short: 'Rouba uma carta aleatória de um adversário e fica com ela como carta extra.',
  },
  moldar: {
    id: 'moldar', name: 'Moldar Sombras', avatars: ['andarilho'], bots: [], cooldown: 6, target: 'forge',
    short: 'Transforma uma carta sua em qualquer carta que você quiser.',
  },
  extracao: {
    id: 'extracao', name: 'Extração Sombria', avatars: ['andarilho'], bots: [], cooldown: null, uses: 6, target: null,
    short: 'Extrai a sombra de uma carta já jogada na mesa: uma carta extra, sorteada.',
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
  gota_fogo: {
    id: 'gota_fogo', name: 'Gota de Fogo', avatars: ['maga'], bots: [], cooldown: null, uses: 2, target: 'opponent',
    short: 'Uma pequena bola de fogo queima uma carta aleatória de um adversário.',
  },
  relampago: {
    id: 'relampago', name: 'Relâmpago', avatars: ['maga'], bots: [], cooldown: null, uses: 2, target: 'opponent',
    short: 'Um raio roxo-azulado fulmina uma carta aleatória de um adversário.',
  },
  fluxo_gelo: {
    id: 'fluxo_gelo', name: 'Fluxo de Gelo', avatars: ['maga'], bots: [], cooldown: null, uses: 2, target: 'opponent',
    short: 'Uma rajada gelada congela e estilhaça uma carta aleatória de um adversário.',
  },
  pancada_rapida: {
    id: 'pancada_rapida', name: 'Pancada Rápida', avatars: ['berserk'], bots: [], cooldown: null, uses: 6, target: null,
    short: 'Bate na mesa em supervelocidade e embaralha as cartas de todos os jogadores.',
  },
  troca_rapida: {
    id: 'troca_rapida', name: 'Troca Rápida', avatars: ['berserk'], bots: [], cooldown: null, uses: 4, target: null,
    short: 'Troca a vira por outra carta sorteada do monte: a manilha muda na hora.',
  },
};

// Passivas: sempre ativas, sem botão nem recarga.
const PASSIVES = {
  honestidade: {
    id: 'honestidade', name: 'Honestidade', avatars: [], bots: ['leni'], passive: true,
    short: 'Passiva: com ela na mesa, nenhuma habilidade funciona.',
  },
};

const VISION = { clarividencia: true, telepatia: true };
// magias que destroem uma carta aleatória do alvo (o elemento só muda a animação)
const DESTROY = { gota_fogo: 'fogo', relampago: 'raio', fluxo_gelo: 'gelo' };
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

function passiveForBot(botId) {
  return Object.values(PASSIVES).find((p) => p.bots.includes(botId)) || null;
}
function passiveForAvatar(avatar) {
  return Object.values(PASSIVES).find((p) => p.avatars.includes(avatar)) || null;
}
function listPassives() {
  return Object.values(PASSIVES).map((p) => ({ ...p }));
}

/** Assento com a Honestidade (a Leni)? */
function isImmune(m, seat) {
  return !!(m && m.immune && m.immune[seat]);
}

/** A Leni está na mesa? Então nenhuma habilidade funciona. */
function honestyAtTable(m) {
  return !!(m && m.immune && Object.keys(m.immune).length);
}

function immuneNames(m, seats) {
  const names = seats.map((i) => (m.immune[i] && m.immune[i].name) || `Assento ${i + 1}`);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
}

function honestyReason(m) {
  const seats = Object.keys(m.immune).map(Number);
  return `Honestidade: com ${immuneNames(m, seats)} na mesa, nenhuma habilidade funciona.`;
}

/**
 * Define onde está a Honestidade (chamado pela mesa sempre que os assentos
 * mudam). map: { [seat]: { passive: 'honestidade', name } }. Se a Leni chegar
 * no meio da mão (o Mestre trocou um bot), os efeitos em andamento acabam na
 * hora: ninguém fica ofuscado, persuadido ou vendo as cartas de ninguém.
 * Cartas já transformadas continuam como estão (aquilo já aconteceu).
 */
function applyImmunity(m, map) {
  if (!m) return;
  m.immune = {};
  for (const [k, v] of Object.entries(map || {})) {
    const seat = Number(k);
    if (!Number.isInteger(seat) || !v) continue;
    m.immune[seat] = { passive: v.passive || 'honestidade', name: v.name || null };
  }
  if (!honestyAtTable(m)) return;
  m.blind = {};
  m.persuaded = {};
  if (m.hand) { m.hand.vision = {}; m.hand.visionKind = {}; m.hand.sentinel = {}; }
}

function ensureState(m) {
  if (!m.abilityReadyAt) m.abilityReadyAt = {};
  // partidas salvas antes das várias habilidades guardavam um número por assento
  for (const k of Object.keys(m.abilityReadyAt)) {
    if (typeof m.abilityReadyAt[k] !== 'object' || m.abilityReadyAt[k] === null) m.abilityReadyAt[k] = {};
  }
  if (!m.abilityUses) m.abilityUses = {};
  if (!m.blind) m.blind = {};
  if (!m.persuaded) m.persuaded = {};
  if (m.hand) {
    if (!m.hand.vision) m.hand.vision = {};
    if (!m.hand.visionKind) m.hand.visionKind = {};
    if (!m.hand.abilityTrick) m.hand.abilityTrick = {};
    // formato antigo: assento → vaza (uma habilidade por vaza); agora assento → { habilidade: vaza }
    for (const k of Object.keys(m.hand.abilityTrick)) {
      if (typeof m.hand.abilityTrick[k] !== 'object' || m.hand.abilityTrick[k] === null) m.hand.abilityTrick[k] = {};
    }
    if (!m.hand.discarded) m.hand.discarded = [];
    if (!m.hand.sentinel) m.hand.sentinel = {};
  }
  if (!m.ghost) m.ghost = {};
}

/**
 * Total de usos por partida de quem está no assento. Alguns personagens têm um
 * número próprio (a Pancada da Luci tem 6, a da Dara tem 10). A mesa informa
 * quem ocupa cada assento em `m.owners` (applyOwners).
 */
function totalUses(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a || !a.uses) return null;
  const owner = m && m.owners ? m.owners[seat] : null;
  const own = owner && a.usesFor ? a.usesFor[owner] : null;
  return Number.isInteger(own) ? own : a.uses;
}

/** Quem ocupa cada assento: { [assento]: id do avatar ou do bot }. */
function applyOwners(m, map) {
  if (!m) return;
  m.owners = {};
  for (const [k, v] of Object.entries(map || {})) if (typeof v === 'string') m.owners[Number(k)] = v;
}

/** Usos que ainda restam nesta partida (só para as habilidades com limite). */
function usesLeft(m, seat, abilityId) {
  const total = totalUses(m, seat, abilityId);
  if (total === null) return null;
  const used = (m.abilityUses && m.abilityUses[seat] && m.abilityUses[seat][abilityId]) || 0;
  return Math.max(0, total - used);
}

/** Cartas roubadas pelas Mãos Fantasmas que ainda estão na mão de quem roubou. */
function ghostCards(m, seat) {
  const list = m && m.ghost ? m.ghost[seat] : null;
  const hand = m && m.hand ? m.hand.cards[seat] : null;
  if (!list || !hand) return [];
  return list.filter((c) => hand.includes(c));
}

/** Esta habilidade já foi usada por este jogador na vaza atual? */
function usedThisTrick(h, seat, abilityId) {
  const per = h && h.abilityTrick && h.abilityTrick[seat];
  return !!(per && typeof per === 'object' && per[abilityId] === h.tricks.length - 1);
}

/** Quantas mãos faltam para a habilidade recarregar (0 = pronta; sempre 0 nas de usos limitados). */
function readyIn(m, seat, abilityId) {
  if (ABILITIES[abilityId] && ABILITIES[abilityId].uses) return 0;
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
  if (honestyAtTable(m)) return honestyReason(m);
  const h = m.hand;
  if (m.phase !== 'playing' || !h) return 'Habilidades só podem ser usadas durante a mão.';
  if (a.uses) {
    if (usesLeft(m, seat, abilityId) <= 0) return `${a.name}: os ${totalUses(m, seat, abilityId)} usos desta partida já foram gastos.`;
  } else {
    const left = readyIn(m, seat, abilityId);
    if (left > 0) return `${a.name} recarrega em ${left} mão${left > 1 ? 's' : ''}.`;
  }
  if (h.special === 'iron') return 'Na Mão de Ferro as habilidades não funcionam.';
  if (h.pending) return 'Responda o pedido antes de usar a habilidade.';
  if (h.turn !== seat) return 'Use a habilidade na sua vez.';
  if (m.blind && m.blind[seat]) return 'Você está ofuscado e não consegue se concentrar!';
  if (!h.cards[seat] || h.cards[seat].length === 0) return 'Você não tem cartas na mão.';
  // de recarga: uma vez só; de usos por partida: quantas vezes quiser, até acabarem
  if (!a.uses && usedThisTrick(h, seat, abilityId)) return `${a.name} já foi usada nesta vaza.`;
  if (VISION[abilityId] && h.vision && h.vision[seat] != null) return 'Você já está vendo as cartas de alguém.';
  if (abilityId === 'sentinela' && h.sentinel && h.sentinel[seat]) return 'A Sentinela Espectral já está vigiando esta mão.';
  if (abilityId === 'comer_vira' && !h.vira) return 'A vira já foi comida nesta mão.';
  if (abilityId === 'extracao' && !shadowPool(m, seat).length) {
    return playedCards(h).length ? 'Você já tem a sombra de todas as cartas jogadas nesta mão.' : 'Ainda não há carta jogada na mesa para extrair a sombra.';
  }
  if (abilityId === 'troca_rapida' && !h.vira) return 'Não há vira para trocar: ela foi comida.';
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
    uses: totalUses(m, seat, abilityId),
    usesLeft: usesLeft(m, seat, abilityId),
    sealed: honestyAtTable(m), // a Leni está na mesa
    usedNow: !!(m.hand && usedThisTrick(m.hand, seat, abilityId)), // já usou nesta vaza (a IA evita torrar usos)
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

/** Cartas que já foram jogadas abertas nesta mão (as viradas não têm rosto: não deixam sombra). */
function playedCards(h) {
  const out = [];
  for (const t of h.tricks) for (const p of t.plays) if (p.card && !p.covered && !out.includes(p.card)) out.push(p.card);
  return out;
}

/** De quais cartas jogadas o assento ainda pode extrair a sombra (as que ele não tem na mão). */
function shadowPool(m, seat) {
  const h = m.hand;
  return playedCards(h).filter((c) => !h.cards[seat].includes(c));
}

/** Força de uma carta para o sorteio da Extração Sombria: fraca (4 a 7), média (Q, J, K) ou forte (A, 2, 3 e manilhas). */
function tierOf(card, mr) {
  const p = C.cardPower(card, mr);
  return p <= 3 ? 'fraca' : p <= 6 ? 'media' : 'forte';
}

function resolveTarget(m, seat, abilityId, params) {
  const cands = targetsFor(m, seat, abilityId);
  const t = params && Number.isInteger(params.target) ? params.target : null;
  if (cands.length === 0) return { error: 'Nenhum adversário disponível.' };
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
      // Clarividência em dupla: o parceiro também passa a ver as cartas do alvo
      ev(abilityId === 'clarividencia' && m.n === 4 ? { target: r.target, ally: (seat + 2) % 4 } : { target: r.target });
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
    case 'pancada':
    case 'pancada_rapida': {
      // as cartas se misturam de verdade: cada uma leva junto o verso de quem a recebeu na distribuição
      const counts = h.cards.map((c) => c.length);
      const before = handSkins(h);
      const pool = C.shuffle(h.cards.flatMap((cs, s) => cs.map((card) => ({ card, origin: originOf(h, s, card) }))), rng);
      let k = 0;
      const parts = counts.map((n) => pool.slice(k, (k += n)));
      h.cards = parts.map((part) => part.map((x) => x.card));
      h.origin = parts.map((part) => Object.fromEntries(part.map((x) => [x.card, x.origin])));
      relocateForged(h, rng);
      // versos (públicos) antes e depois, para a animação mostrar a mistura
      ev({ counts, skins: { before, after: handSkins(h) } });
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
      const gaveOrigin = originOf(h, seat, gave);
      const gotOrigin = originOf(h, r.target, got);
      if (swapped) {
        mine[wi] = got;
        theirs[bi] = gave;
        // cada carta muda de mão com o próprio verso
        dropOrigin(h, seat, gave);
        dropOrigin(h, r.target, got);
        setOrigin(h, seat, got, gotOrigin);
        setOrigin(h, r.target, gave, gaveOrigin);
        for (const f of h.forged || []) {
          if (f.seat === seat && f.card === gave) f.seat = r.target;
          else if (f.seat === r.target && f.card === got) f.seat = seat;
        }
      }
      ev(swapped ? { target: r.target, swapped, skins: { gave: gaveOrigin, got: gotOrigin } } : { target: r.target, swapped });
      Object.assign(data, { target: r.target, swapped, gave: swapped ? gave : null, got: swapped ? got : null, index: wi });
      break;
    }
    case 'substituicao_total': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const mine = h.cards[seat];
      const skins = handSkins(h);
      // as mãos trocam de dono com os versos originais
      const omMine = Object.fromEntries(mine.map((c) => [c, originOf(h, seat, c)]));
      const omTheirs = Object.fromEntries(h.cards[r.target].map((c) => [c, originOf(h, r.target, c)]));
      h.cards[seat] = h.cards[r.target];
      h.cards[r.target] = mine;
      if (!h.origin) h.origin = h.cards.map(() => ({}));
      h.origin[seat] = omTheirs;
      h.origin[r.target] = omMine;
      for (const f of h.forged || []) {
        if (f.seat === seat) f.seat = r.target;
        else if (f.seat === r.target) f.seat = seat;
      }
      // quem tinha visão da mão de um dos dois continua olhando o mesmo assento
      ev({ target: r.target, count: mine.length, skins: { gave: skins[seat], got: skins[r.target] } });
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
      dropOrigin(h, r.target, ruined);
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
    case 'gota_fogo':
    case 'relampago':
    case 'fluxo_gelo': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const theirs = h.cards[r.target];
      // carta sorteada: nem quem lança sabe qual vai ser
      const di = rng(theirs.length);
      const skin = originOf(h, r.target, theirs[di]);
      const ruined = theirs.splice(di, 1)[0];
      dropOrigin(h, r.target, ruined);
      h.discarded.push(ruined);
      if (h.forged) {
        const fi = h.forged.findIndex((f) => f.seat === r.target && f.card === ruined);
        if (fi >= 0) h.forged.splice(fi, 1);
      }
      // só o dono fica sabendo qual carta perdeu (ele vê a própria mão); o verso é público
      ev({ target: r.target, left: theirs.length, element: DESTROY[abilityId], skin });
      data.target = r.target;
      break;
    }
    case 'extracao': {
      // sorteia primeiro a força (entre as que existem na mesa), depois a carta: nem ele escolhe
      const pool = shadowPool(m, seat);
      const tiers = ['fraca', 'media', 'forte'].filter((t) => pool.some((c) => tierOf(c, h.manilhaRank) === t));
      const tier = drawRandom(tiers, rng);
      const card = drawRandom(pool.filter((c) => tierOf(c, h.manilhaRank) === tier), rng);
      const hand = h.cards[seat];
      hand.push(card);
      // é uma carta nova, feita de sombra: tem o verso dele e a marca de cópia (aparece quando for jogada)
      setOrigin(h, seat, card, seat);
      if (!h.forged) h.forged = [];
      h.forged.push({ seat, card, kind: 'sombra', by: seat });
      // público: só que ele ganhou uma carta. De qual carta veio a sombra, só ele sabe.
      ev({ count: hand.length });
      Object.assign(data, { card, tier, index: hand.length - 1 });
      break;
    }
    case 'sentinela': {
      // o espírito fica visível para todos; o que ele conclui (h.sentinel[seat].alert) é calculado
      // por server/ai/sentinel.js e só chega a quem invocou e ao parceiro
      h.sentinel[seat] = { alert: false, screams: 0, lossRate: null };
      ev({});
      break;
    }
    case 'maos_fantasmas': {
      const r = resolveTarget(m, seat, abilityId, params);
      if (r.error) return fail(r.error);
      const mine = h.cards[seat];
      const theirs = h.cards[r.target];
      // carta sorteada: nem quem rouba escolhe. (Uma cópia forjada de carta que ele já tem não cabe
      // na mão duas vezes: só é sorteada se não houver outra, e então se desfaz no caminho.)
      const free = theirs.map((c, i) => i).filter((i) => !mine.includes(theirs[i]));
      const di = free.length ? free[rng(free.length)] : rng(theirs.length);
      const card = theirs[di];
      const skin = originOf(h, r.target, card);
      theirs.splice(di, 1);
      dropOrigin(h, r.target, card);
      const kept = free.length > 0;
      if (kept) {
        mine.push(card);
        // a carta muda de mão com o verso de quem era a dona
        setOrigin(h, seat, card, skin);
        for (const f of h.forged || []) if (f.seat === r.target && f.card === card) f.seat = seat;
        if (!m.ghost[seat]) m.ghost[seat] = [];
        if (!m.ghost[seat].includes(card)) m.ghost[seat].push(card);
      } else {
        h.discarded.push(card);
        if (h.forged) h.forged = h.forged.filter((f) => !(f.seat === r.target && f.card === card));
      }
      // público: de quem saiu, quantas sobraram e o verso; QUAL carta, só quem roubou e a vítima sabem
      ev({ target: r.target, left: theirs.length, count: mine.length, skin, kept });
      Object.assign(data, { target: r.target, card: kept ? card : null, index: kept ? mine.length - 1 : null });
      break;
    }
    case 'comer_vira': {
      // a vira some da mesa: sem ela não há manilha, e as cartas valem só pela ordem comum.
      // Vale na hora, inclusive para as cartas já jogadas na vaza em andamento.
      const eaten = h.vira;
      h.discarded.push(eaten);
      h.eaten = { card: eaten, by: seat };
      h.vira = null;
      h.manilhaRank = null;
      ev({ eaten, oldRank: C.manilhaRankFor(eaten) });
      Object.assign(data, { eaten });
      break;
    }
    case 'troca_rapida': {
      // a vira antiga volta para o monte; a nova sai dele (nunca uma carta que esteja em jogo)
      const pool = remainingDeck(m);
      if (pool.length === 0) return fail('Não sobrou nenhuma carta no monte para virar.');
      const oldVira = h.vira;
      const oldRank = h.manilhaRank;
      h.vira = drawRandom(pool, rng);
      h.manilhaRank = C.manilhaRankFor(h.vira);
      // a vira é pública: todos veem a carta nova e a manilha que passa a valer
      ev({ oldVira, vira: h.vira, manilhaRank: h.manilhaRank, changed: h.manilhaRank !== oldRank });
      Object.assign(data, { oldVira, vira: h.vira, manilhaRank: h.manilhaRank });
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
      // é a mesma carta física, transformada: mantém o verso
      const keep = originOf(h, seat, old);
      dropOrigin(h, seat, old);
      setOrigin(h, seat, to, keep);
      if (!h.forged) h.forged = [];
      h.forged = h.forged.filter((f) => !(f.seat === seat && f.card === old));
      h.forged.push({ seat, card: to, kind: FORGE_KIND[abilityId], by: seat });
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
      // a carta nova sai da manga de quem usou: vem com o verso dele
      dropOrigin(h, seat, old);
      setOrigin(h, seat, fresh, seat);
      if (h.forged) h.forged = h.forged.filter((f) => h.cards[f.seat].includes(f.card));
      ev({ index: idx });
      Object.assign(data, { index: idx, oldCard: old, newCard: fresh });
      break;
    }
    default:
      return fail('Habilidade desconhecida.');
  }

  if (a.uses) {
    if (!m.abilityUses[seat]) m.abilityUses[seat] = {};
    m.abilityUses[seat][abilityId] = (m.abilityUses[seat][abilityId] || 0) + 1;
  } else {
    if (!m.abilityReadyAt[seat]) m.abilityReadyAt[seat] = {};
    m.abilityReadyAt[seat][abilityId] = m.handNo + a.cooldown;
  }
  if (!h.abilityTrick[seat] || typeof h.abilityTrick[seat] !== 'object') h.abilityTrick[seat] = {};
  h.abilityTrick[seat][abilityId] = h.tricks.length - 1;
  if (!m.abilityLog) m.abilityLog = [];
  m.abilityLog.push({ handNo: m.handNo, seat, ability: abilityId, target: data.target ?? null });
  if (m.abilityLog.length > 60) m.abilityLog.shift();
  return { ok: true, events, data };
}

/**
 * O adversário ainda pode usar esta habilidade nesta mão? Usado pela IA para
 * não confiar cegamente no que vê (por exemplo, a mão do Makoto lida pela
 * Telepatia ainda pode mudar com o Moldar Sombras). Só usa informação pública:
 * recarga e usos aparecem na plaquinha de cada um, e quem já usou habilidade
 * na vaza é anunciado na mesa.
 */
function couldUseThisHand(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  const h = m && m.hand;
  if (!a || !h || m.phase !== 'playing' || h.special === 'iron' || honestyAtTable(m)) return false;
  const cards = h.cards[seat];
  if (!cards || cards.length === 0) return false;
  if (a.uses ? usesLeft(m, seat, abilityId) <= 0 : readyIn(m, seat, abilityId) > 0) return false;
  // sem vira (a Luci comeu) não há o que comer nem o que trocar
  if ((abilityId === 'comer_vira' || abilityId === 'troca_rapida') && !h.vira) return false;
  const cur = h.tricks[h.tricks.length - 1];
  const playedNow = cur.plays.some((p) => p.seat === seat);
  const usedNow = !a.uses && usedThisTrick(h, seat, abilityId);
  // já usou uma nesta vaza: só volta a poder na próxima, se ainda tiver carta para ela
  if (usedNow && cards.length - (playedNow ? 0 : 1) <= 0) return false;
  return true;
}

function bestIdx(cards, pw) {
  let bi = 0;
  for (let k = 1; k < cards.length; k++) if (pw(cards[k]) > pw(cards[bi])) bi = k;
  return bi;
}

module.exports = {
  DESTROY,
  PASSIVES,
  passiveForBot,
  passiveForAvatar,
  listPassives,
  isImmune,
  honestyAtTable,
  applyImmunity,
  usesLeft, totalUses, applyOwners, ghostCards, playedCards, shadowPool, tierOf,
  couldUseThisHand,
  ABILITIES, abilitiesForAvatar, abilitiesForBot, abilityForAvatar, abilityForBot, list,
  status, useAbility, readyIn, blockReason, remainingDeck, targetsFor,
};
