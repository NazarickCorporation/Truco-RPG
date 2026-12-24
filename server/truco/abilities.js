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
 *  - Telepatia (Dália): vê as cartas de UM adversário até o fim da mão.
 *  - Reflexão (Seirios): ofusca um adversário; na próxima jogada dele (nesta
 *    mão ou na seguinte) ele não vê as próprias cartas e joga às cegas.
 *  - Pancada (Luci) / Martelada (Dara): bate na mesa e embaralha as cartas de
 *    TODAS as mãos, redistribuindo a mesma quantidade para cada um. Cada
 *    Martelada racha a mesa um pouco mais (dano público, só visual).
 *  - Carta na Manga (Kennay, Tovin): troca uma carta da mão por outra do monte,
 *    de força sorteada, mas sempre maior que a trocada. O Zap sempre pode sair:
 *    se ele estiver com alguém (ou já na mesa), sai da manga uma cópia, que empata
 *    com o verdadeiro.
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
 *    monte, sempre de outro valor (a manilha sempre muda). A manilha passa a ser
 *    a da nova vira na hora, inclusive para as cartas que já estão na mesa na
 *    vaza em andamento.
 *  - Sentinela Espectral (Meia Noite): um espírito vigia a mão até o fim dela.
 *    Ele mostra a Meia Noite e ao parceiro as cartas de todos os adversários,
 *    grita quando conclui que a equipe não tem como ganhar a mão e comemora
 *    quando a vitória é certa. A análise fica em server/ai/sentinel.js.
 *  - Marca da Reverberação (Meia Noite): grava uma marca num adversário, que
 *    fica nele (de mão em mão) até ser ativada. A próxima habilidade da equipe
 *    de Meia Noite que atingir esse adversário acontece duas vezes (a segunda é
 *    o eco da marca), e a marca se apaga.
 *  - Espelho das Preces Negadas (Meia Noite): quatro espelhos protegem quem ele
 *    escolher: ele mesmo, o parceiro ou a MESA. Protegendo alguém, cada habilidade
 *    que um adversário usar contra essa pessoa é refletida de volta em quem a usou.
 *    Protegendo a mesa, as habilidades de um adversário que mexem na mesa (Pancada,
 *    Martelada, Comer/Molhar/Trocar Vira, Extração, Moldar, Falsificação, Carta na
 *    Manga) não acontecem e voltam contra ele: a carta dele (a melhor, ou a que ele
 *    escolheu) vira uma carta mais fraca, sorteada do monte. Cada reflexo gasta um espelho.
 *  - Ordem do General (Seirios): dá uma ordem a um adversário: jogar virada a
 *    carta mais forte, aceitar ou correr do próximo truco, pedir truco na vez
 *    dele, atacar o próprio parceiro com uma habilidade dele, usar uma habilidade
 *    dele a favor de Seirios (ou do parceiro de Seirios) ou guardar as
 *    habilidades até o fim da próxima mão. As ordens de truco e a carta virada
 *    ficam no alvo até serem cumpridas; o servidor as cumpre sozinho na hora certa.
 *  - Persuasão (Oren): as mesmas sete opções da Ordem do General, na conversa
 *    mansa do taverneiro (ORDER_ABILITIES). Sem escolha, a de sempre: a carta mais
 *    forte sai virada. As ordens dadas por persuasão levam `via: 'persuasao'`.
 *  - Mãos Fantasmas (Kennay): rouba uma carta ALEATÓRIA de um adversário, que
 *    fica com uma a menos. A carta roubada é uma carta extra: se ele não a
 *    jogar, ela continua com ele nas mãos seguintes (m.ghost), até 4 ao mesmo tempo.
 *  - Comer Vira (Luci) / Molhar Vira (Brena): a vira some (comida ou encharcada
 *    de cerveja). Até o fim da mão não existe manilha (nem Zap): as cartas valem
 *    só pela ordem comum.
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
const { originOf, setOrigin, dropOrigin, handSkins, passIfEmpty, isPersuaded } = require('./engine');

const teamOf = (seat) => seat % 2;
const fail = (error) => ({ ok: false, error });

// A ordem aqui define a ordem dos botões quando um personagem tem várias.
const ABILITIES = {
  sentinela: {
    id: 'sentinela', name: 'Sentinela Espectral', avatars: ['elfo'], bots: [], cooldown: 2, target: null,
    short: 'Invoca um espírito que mostra as cartas dos adversários, grita se a mão estiver perdida e comemora se estiver ganha.',
  },
  marca: {
    id: 'marca', name: 'Marca da Reverberação', avatars: ['elfo'], bots: [], cooldown: 3, target: 'opponent',
    short: 'Marca um adversário: a próxima habilidade da sua equipe nele acontece duas vezes.',
  },
  espelho: {
    id: 'espelho', name: 'Espelho das Preces Negadas', avatars: ['elfo'], bots: [], cooldown: 6, target: 'ward',
    short: 'Quatro espelhos protegem você, o parceiro ou a mesa e devolvem quatro ataques a quem os lançou.',
  },
  reflexao: {
    id: 'reflexao', name: 'Reflexão', avatars: ['guerreiro'], bots: [], cooldown: 1, target: 'opponent',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
  },
  ordem: {
    id: 'ordem', name: 'Ordem do General', avatars: ['guerreiro'], bots: [], cooldown: 4, target: 'opponent',
    short: 'Dá uma ordem a um adversário: carta forte virada, aceitar ou correr do truco, pedir truco, atacar o parceiro, ajudar você ou guardar as habilidades.',
  },
  pancada: {
    id: 'pancada', name: 'Pancada', avatars: ['lupina'], bots: [], cooldown: null, uses: 6, target: null,
    short: 'Bate na mesa e embaralha as cartas de todos os jogadores.',
  },
  martelada: {
    id: 'martelada', name: 'Martelada', avatars: [], bots: ['dara'], cooldown: null, uses: 15, target: null,
    short: 'Bate o martelo na mesa, embaralha as cartas de todos e racha a mesa.',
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
    short: 'Convence um adversário: carta forte virada, aceitar ou correr do truco, pedir truco, atacar o parceiro, ajudar você ou guardar as habilidades.',
  },
  falsificacao: {
    id: 'falsificacao', name: 'Falsificação', avatars: [], bots: ['oren'], cooldown: 6, target: 'forge',
    short: 'Falsifica uma carta dele como qualquer carta do baralho.',
  },
  cerveja: {
    id: 'cerveja', name: 'Jogar Cerveja', avatars: [], bots: ['brena'], cooldown: 4, target: 'opponent',
    short: 'Derrama cerveja na melhor carta de um adversário: ele fica com uma carta a menos.',
  },
  molhar_vira: {
    id: 'molhar_vira', name: 'Molhar Vira', avatars: [], bots: ['brena'], cooldown: 3, target: null,
    short: 'Derrama cerveja na vira: até o fim da mão não existe manilha nem Zap.',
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

const VISION = { telepatia: true };
/** Os personagens jogáveis. Também podem sentar como bots (o id do bot é o do personagem). */
const AVATAR_IDS = ['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk'];
/** Habilidades que atingem um adversário escolhido: o Espelho as reflete e a Marca as duplica. */
const TARGETED = { telepatia: true, reflexao: true, substituicao: true, substituicao_total: true, persuasao: true, cerveja: true, gota_fogo: true, relampago: true, fluxo_gelo: true, maos_fantasmas: true, marca: true, ordem: true };
// Habilidades que mexem na mesa (cartas de todos, vira, monte ou mesa): um Espelho que protege a mesa as devolve
const TABLE = { pancada: true, martelada: true, pancada_rapida: true, comer_vira: true, molhar_vira: true, troca_rapida: true, extracao: true, moldar: true, falsificacao: true, manga: true };
// Ordem do General: as ordens e, entre as habilidades do alvo, as que ele pode ser obrigado a usar
const ORDERS = ['virar', 'aceitar', 'correr', 'pedir', 'atacar', 'ajudar', 'calar'];
// habilidades que dão essas ordens: a Ordem do General e a Persuasão (as mesmas opções)
const ORDER_ABILITIES = { ordem: true, persuasao: true };
const PERSISTENT_ORDERS = { virar: true, aceitar: true, correr: true, pedir: true };
const ORDER_NAMES = {
  virar: 'jogar virada a carta mais forte', aceitar: 'aceitar o próximo truco', correr: 'correr do próximo truco',
  pedir: 'pedir truco', atacar: 'atacar o próprio parceiro', ajudar: 'usar uma habilidade a favor', calar: 'guardar as habilidades',
};
const ATTACK_ORDER = ['gota_fogo', 'relampago', 'fluxo_gelo', 'cerveja', 'maos_fantasmas', 'reflexao', 'persuasao', 'substituicao_total', 'substituicao'];
const HELP_ORDER = ['manga', 'substituicao', 'moldar', 'falsificacao', 'extracao', 'telepatia'];
const SHUFFLE = { pancada: true, martelada: true, pancada_rapida: true };
const NO_VIRA = { comer_vira: 'comida', molhar_vira: 'molhada' };
// magias que destroem uma carta aleatória do alvo (o elemento só muda a animação)
const DESTROY = { gota_fogo: 'fogo', relampago: 'raio', fluxo_gelo: 'gelo' };
const FORGE_KIND = { moldar: 'sombra', falsificacao: 'falsa' };

function abilitiesForAvatar(avatar) {
  return Object.values(ABILITIES).filter((a) => a.avatars.includes(avatar));
}
function abilitiesForBot(botId) {
  // personagem jogável sentado como bot: usa as habilidades do personagem
  if (AVATAR_IDS.includes(botId)) return abilitiesForAvatar(botId);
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
  m.persuadedLeft = {};
  m.marks = {};
  m.mirrors = {};
  m.orders = {};
  m.silenced = {};
  if (m.hand) { m.hand.vision = {}; m.hand.visionKind = {}; m.hand.visionExtra = {}; m.hand.sentinel = {}; }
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
  if (!m.persuadedLeft) m.persuadedLeft = {};
  if (!m.marks) m.marks = {};
  if (!m.mirrors) m.mirrors = {};
  if (!m.orders) m.orders = {};
  if (!m.silenced) m.silenced = {};
  // rachaduras da mesa (partidas salvas antes contavam pelos usos da Martelada)
  if (!Number.isInteger(m.cracks)) m.cracks = tableDamage(m);
  if (m.hand) {
    if (!m.hand.vision) m.hand.vision = {};
    if (!m.hand.visionExtra) m.hand.visionExtra = {};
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

/**
 * Quantas habilidades de uso limitado o assento gastou, em média, por mão nesta partida (informação
 * pública: todos veem as habilidades sendo usadas). Começa perto de 0,7 e se ajusta ao que ele faz.
 */
function limitedUseRate(m, seat) {
  const log = (m && m.abilityLog) || [];
  const used = log.filter((e) => e.seat === seat && ABILITIES[e.ability] && ABILITIES[e.ability].uses).length;
  const hands = Math.max(0, ((m && m.handNo) || 1) - 1);
  return (used + 1.4) / (hands + 2);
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
  if (abilityId === 'substituicao_total') c = c.filter((i) => m.hand.cards[i].length === m.hand.cards[seat].length);
  if (abilityId === 'marca') c = c.filter((i) => !(m.marks && m.marks[i] && m.marks[i].by === seat));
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
  if (isSilenced(m, seat)) return `${m.silenced[seat].via === 'persuasao' ? 'Persuasão' : 'Ordem do General'}: você está proibido de usar habilidades até o fim da próxima mão.`;
  if (h.pending) return 'Responda o pedido antes de usar a habilidade.';
  if (h.turn !== seat) return 'Use a habilidade na sua vez.';
  if (!h.cards[seat] || h.cards[seat].length === 0) return 'Você não tem cartas na mão.';
  // de recarga: uma vez só; de usos por partida: quantas vezes quiser, até acabarem
  if (!a.uses && usedThisTrick(h, seat, abilityId)) return `${a.name} já foi usada nesta vaza.`;
  if (VISION[abilityId] && h.vision && h.vision[seat] != null) return 'Você já está vendo as cartas de alguém.';
  if (abilityId === 'sentinela' && h.sentinel && h.sentinel[seat]) return 'A Sentinela Espectral já está vigiando esta mão.';
  if (NO_VIRA[abilityId] && !h.vira) return h.eaten && h.eaten.how === 'molhada' ? 'A vira já foi molhada nesta mão.' : 'A vira já foi comida nesta mão.';
  if (abilityId === 'espelho' && m.mirrors && m.mirrors[seat] && m.mirrors[seat].left >= 4) return 'Os quatro espelhos já estão flutuando.';
  if (abilityId === 'extracao' && !shadowPool(m, seat).length) {
    return playedCards(h).length ? 'Você já tem a sombra de todas as cartas jogadas nesta mão.' : 'Ainda não há carta jogada na mesa para extrair a sombra.';
  }
  if (abilityId === 'troca_rapida' && !h.vira) return `Não há vira para trocar: ela foi ${h.eaten && h.eaten.how === 'molhada' ? 'molhada' : 'comida'}.`;
  if (a.target === 'opponent' && targetsFor(m, seat, abilityId).length === 0) {
    if (abilityId === 'reflexao') return 'Os adversários já estão ofuscados.';
    if (abilityId === 'substituicao_total') return 'Nenhum adversário com o mesmo número de cartas que você.';
    if (abilityId === 'marca') return 'Sua marca já está no único adversário com cartas.';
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
    // Espelho: quem pode ser protegido (ele, o parceiro) ou a mesa
    ...(abilityId === 'espelho' ? { wards: wardOptions(m, seat) } : {}),
    // Ordem do General e Persuasão: as ordens que cada adversário pode receber agora (e por que não)
    ...(ORDER_ABILITIES[abilityId] && reason === null ? { orders: Object.fromEntries(targetsFor(m, seat, abilityId).map((t) => [t, orderOptions(m, seat, t)])) } : {}),
  };
}

/** Espelho: ele mesmo, o parceiro (em dupla) ou a mesa. */
function wardOptions(m, seat) {
  const out = [seat];
  if (m.n === 4) out.push((seat + 2) % 4);
  out.push('table');
  return out;
}

/** O assento está proibido (pela Ordem do General ou pela Persuasão) de usar habilidades? */
function isSilenced(m, seat) {
  const s = m.silenced && m.silenced[seat];
  return !!(s && Number.isInteger(s.until) && s.until >= m.handNo);
}

/** Habilidades do personagem que ocupa o assento (a mesa informa em m.owners). */
function abilitiesOfSeat(m, seat) {
  const owner = m && m.owners ? m.owners[seat] : null;
  return owner ? abilitiesForBot(owner) : [];
}

/** A habilidade está pronta (recarga ou usos), sem olhar vez nem vaza: para as ordens. */
function readyFor(m, seat, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a) return false;
  return a.uses ? usesLeft(m, seat, abilityId) > 0 : readyIn(m, seat, abilityId) === 0;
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

/** Total de golpes que racharam a mesa nesta partida (0 a 15). Martelada devolvida pelo espelho não racha. */
function tableDamage(m) {
  if (Number.isInteger(m.cracks)) return Math.min(15, m.cracks);
  let n = 0;
  for (const k of Object.keys(m.abilityUses || {})) n += (m.abilityUses[k] && m.abilityUses[k].martelada) || 0;
  return Math.min(15, n);
}

/** Quem o espelho protege: o assento escolhido, a mesa ('table') ou, nos espelhos antigos, a equipe do dono. */
function wardOf(mi, owner) {
  return mi && (mi.ward === 'table' || Number.isInteger(mi.ward)) ? mi.ward : { team: teamOf(owner) };
}

/** Dono de um espelho que protege o alvo contra quem ataca (ou null). */
function mirrorFor(m, attacker, target) {
  for (const k of Object.keys(m.mirrors || {})) {
    const o = Number(k);
    const mi = m.mirrors[k];
    if (!mi || mi.left <= 0 || teamOf(o) === teamOf(attacker)) continue;
    const w = wardOf(mi, o);
    if (w === target || (typeof w === 'object' && w.team === teamOf(target))) return o;
  }
  return null;
}

/** Dono de um espelho que protege a mesa contra quem usa uma habilidade de mesa (ou null). */
function tableMirrorFor(m, attacker) {
  for (const k of Object.keys(m.mirrors || {})) {
    const o = Number(k);
    const mi = m.mirrors[k];
    if (mi && mi.left > 0 && mi.ward === 'table' && teamOf(o) !== teamOf(attacker)) return o;
  }
  return null;
}

/** Gasta um espelho do dono; devolve quantos sobraram. */
function spendMirror(m, owner) {
  m.mirrors[owner].left -= 1;
  const left = Math.max(0, m.mirrors[owner].left);
  if (left <= 0) delete m.mirrors[owner];
  return left;
}

/** O Zap desta mão (null sem vira). */
function zapOf(h) {
  return h.manilhaRank ? `${h.manilhaRank}p` : null;
}

/**
 * Carta na Manga: as cartas que podem sair da manga no lugar de uma carta de força `oldPower`.
 * Do monte, as mais fortes; e o Zap sempre pode sair (cópia, se estiver com alguém ou na mesa),
 * a não ser que quem puxa já tenha um Zap na mão.
 */
function mangaPool(m, seat, oldPower) {
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const pool = remainingDeck(m).filter((c) => pw(c) > oldPower);
  const zap = zapOf(h);
  if (zap && pw(zap) > oldPower && !pool.includes(zap) && !h.cards[seat].includes(zap)) pool.push(zap);
  return pool;
}

/** Sorteia primeiro o nível de força, depois a carta (como a Carta na Manga). */
function drawByLevel(cards, pw, rng) {
  const levels = [...new Set(cards.map(pw))].sort((x, y) => x - y);
  const level = drawRandom(levels, rng);
  return drawRandom(cards.filter((c) => pw(c) === level), rng);
}

/** Troca a carta `idx` do assento por `fresh` (saída do monte), com o verso de `skin`. */
function replaceCard(h, seat, idx, fresh, skin) {
  const hand = h.cards[seat];
  const old = hand[idx];
  hand[idx] = fresh;
  dropOrigin(h, seat, old);
  setOrigin(h, seat, fresh, skin);
  if (h.forged) h.forged = h.forged.filter((f) => !(f.seat === seat && f.card === old) && h.cards[f.seat].includes(f.card));
  return old;
}

/** Carta na Manga aplicada à carta `idx` de `seat` (a nova vem com o verso de `skin`). */
function mangaSwap(m, seat, idx, rng, skin = seat) {
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const hand = h.cards[seat];
  const pool = mangaPool(m, seat, pw(hand[idx]));
  if (!pool.length) return null;
  const fresh = drawByLevel(pool, pw, rng);
  // o Zap que estava com alguém (ou já na mesa) sai da manga como cópia: as duas cartas empatam
  const copy = !remainingDeck(m).includes(fresh);
  const old = replaceCard(h, seat, idx, fresh, skin);
  if (copy) { if (!h.forged) h.forged = []; h.forged.push({ seat, card: fresh, kind: 'manga', by: seat }); }
  return { oldCard: old, newCard: fresh, copy };
}

/**
 * Espelho que protege a mesa: a habilidade de mesa volta contra quem a usou. A carta dele (a melhor,
 * ou a que escolheu) vira uma carta MAIS FRACA, sorteada do monte. Sem carta mais fraca, nada muda.
 */
function rebound(m, seat, idx, rng) {
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const hand = h.cards[seat];
  if (!hand.length) return null;
  const i = idx >= 0 && idx < hand.length ? idx : bestIdx(hand, pw);
  const worse = remainingDeck(m).filter((c) => pw(c) < pw(hand[i]));
  if (!worse.length) return null;
  const fresh = drawByLevel(worse, pw, rng);
  const old = replaceCard(h, seat, i, fresh, seat);
  return { index: i, oldCard: old, newCard: fresh };
}

/** Tira uma carta da mão (e a marca de cópia dela, se houver) e a põe fora de jogo. */
function ruin(h, seat, idx) {
  const card = h.cards[seat].splice(idx, 1)[0];
  dropOrigin(h, seat, card);
  h.discarded.push(card);
  if (h.forged) {
    const fi = h.forged.findIndex((f) => f.seat === seat && f.card === card);
    if (fi >= 0) h.forged.splice(fi, 1);
  }
  return card;
}

/**
 * Efeito de uma habilidade com alvo: `user` a usa em `victim`.
 * mode: 'normal' (quem lançou atinge o alvo), 'reflect' (o Espelho devolveu: o alvo original passa a
 * ser quem "usa" e quem lançou sofre) ou 'echo' (a Marca da Reverberação repete o golpe).
 * Devolve { did, pub, priv }: se houve efeito, os campos públicos do evento e os dados privados de `user`.
 */
function strike(m, user, victim, abilityId, rng, mode, opts = {}) {
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const none = { did: false, pub: {}, priv: {} };
  const theirs = h.cards[victim];
  switch (abilityId) {
    case 'telepatia': {
      if (mode === 'echo') {
        // o eco lê também a mente do parceiro do alvo (só existe em dupla)
        if (m.n !== 4) return none;
        const other = (victim + 2) % 4;
        if (!h.cards[other] || !h.cards[other].length || h.vision[user] === other) return none;
        const extra = h.visionExtra[user] || [];
        if (extra.includes(other)) return none;
        h.visionExtra[user] = [...extra, other];
        return { did: true, pub: { also: other }, priv: {} };
      }
      h.vision[user] = victim;
      h.visionKind[user] = 'telepatia';
      return { did: true, pub: {}, priv: {} };
    }
    case 'reflexao': {
      // ofuscado: na próxima jogada não vê as próprias cartas. Com o eco, nas duas próximas.
      m.blind[victim] = mode === 'echo' ? 2 : true;
      // as cartas mudam de posição: quem estava ofuscado não pode "decorar" a ordem
      h.cards[victim] = C.shuffle(theirs, rng);
      return { did: true, pub: mode === 'echo' ? { plays: 2 } : {}, priv: {} };
    }
    case 'persuasao':
      // as mesmas ordens da Ordem do General; sem escolha, a de sempre (carta forte virada)
      return giveOrder(m, user, victim, { ...opts, order: opts.order || 'virar', via: 'persuasao' }, rng, mode);
    case 'cerveja': {
      if (!theirs.length) return none;
      ruin(h, victim, bestIdx(theirs, pw));
      // a carta estragada não é revelada a ninguém além do dono (que vê a própria mão)
      return { did: true, pub: { left: theirs.length }, priv: {} };
    }
    case 'gota_fogo':
    case 'relampago':
    case 'fluxo_gelo': {
      if (!theirs.length) return none;
      // carta sorteada: nem quem lança sabe qual vai ser
      const di = rng(theirs.length);
      const skin = originOf(h, victim, theirs[di]);
      ruin(h, victim, di);
      // só o dono fica sabendo qual carta perdeu (ele vê a própria mão); o verso é público
      return { did: true, pub: { left: theirs.length, element: DESTROY[abilityId], skin }, priv: {} };
    }
    case 'maos_fantasmas': {
      if (!theirs.length) return none;
      const mine = h.cards[user];
      // carta sorteada: nem quem rouba escolhe. (Uma cópia forjada de carta que ele já tem não cabe
      // na mão duas vezes: só é sorteada se não houver outra, e então se desfaz no caminho.)
      const free = theirs.map((c, i) => i).filter((i) => !mine.includes(theirs[i]));
      const di = free.length ? free[rng(free.length)] : rng(theirs.length);
      const card = theirs[di];
      const skin = originOf(h, victim, card);
      const kept = free.length > 0;
      if (kept) {
        theirs.splice(di, 1);
        dropOrigin(h, victim, card);
        mine.push(card);
        // a carta muda de mão com o verso de quem era a dona
        setOrigin(h, user, card, skin);
        for (const f of h.forged || []) if (f.seat === victim && f.card === card) f.seat = user;
        if (!m.ghost[user]) m.ghost[user] = [];
        if (!m.ghost[user].includes(card)) m.ghost[user].push(card);
      } else ruin(h, victim, di);
      // público: de quem saiu, quantas sobraram e o verso; QUAL carta, só quem roubou e a vítima sabem
      return { did: true, pub: { left: theirs.length, count: mine.length, skin, kept, ...(user !== victim ? { to: user } : {}) }, priv: { card: kept ? card : null, index: kept ? mine.length - 1 : null } };
    }
    case 'substituicao': {
      const mine = h.cards[user];
      if (!mine.length || !theirs.length) return mode === 'normal' ? { did: false, pub: { swapped: false }, priv: { swapped: false, gave: null, got: null, index: 0 } } : none;
      // (mode 'favor': a Ordem do General obriga o alvo a entregar a melhor carta a quem ele ajuda)
      // pior carta de quem usa e melhor carta do alvo (empates: a primeira encontrada)
      let wi = 0;
      for (let k = 1; k < mine.length; k++) if (pw(mine[k]) < pw(mine[wi])) wi = k;
      const bi = bestIdx(theirs, pw);
      const gave = mine[wi];
      const got = theirs[bi];
      const swapped = pw(got) > pw(gave);
      if (!swapped) return mode === 'normal' ? { did: false, pub: { swapped: false }, priv: { swapped: false, gave: null, got: null, index: wi } } : none;
      const gaveOrigin = originOf(h, user, gave);
      const gotOrigin = originOf(h, victim, got);
      mine[wi] = got;
      theirs[bi] = gave;
      // cada carta muda de mão com o próprio verso
      dropOrigin(h, user, gave);
      dropOrigin(h, victim, got);
      setOrigin(h, user, got, gotOrigin);
      setOrigin(h, victim, gave, gaveOrigin);
      for (const f of h.forged || []) {
        if (f.seat === user && f.card === gave) f.seat = victim;
        else if (f.seat === victim && f.card === got) f.seat = user;
      }
      return { did: true, pub: { swapped: true, skins: { gave: gaveOrigin, got: gotOrigin } }, priv: { swapped: true, gave, got, index: wi } };
    }
    case 'substituicao_total': {
      // trocar a mão consigo mesmo não existe: o espelho só nega, e o eco não teria o que repetir
      if (mode !== 'normal') return none;
      const mine = h.cards[user];
      const skins = handSkins(h);
      const omMine = Object.fromEntries(mine.map((c) => [c, originOf(h, user, c)]));
      const omTheirs = Object.fromEntries(theirs.map((c) => [c, originOf(h, victim, c)]));
      h.cards[user] = theirs;
      h.cards[victim] = mine;
      if (!h.origin) h.origin = h.cards.map(() => ({}));
      h.origin[user] = omTheirs;
      h.origin[victim] = omMine;
      for (const f of h.forged || []) {
        if (f.seat === user) f.seat = victim;
        else if (f.seat === victim) f.seat = user;
      }
      return { did: true, pub: { count: mine.length, skins: { gave: skins[user], got: skins[victim] } }, priv: { gave: mine.slice(), got: h.cards[user].slice() } };
    }
    case 'marca': {
      if (mode === 'echo') return none;
      // uma marca por dono: marcar outro adversário apaga a anterior
      for (const k of Object.keys(m.marks)) if (m.marks[k] && m.marks[k].by === user) delete m.marks[k];
      m.marks[victim] = { by: user };
      return { did: true, pub: {}, priv: {} };
    }
    case 'ordem':
      return giveOrder(m, user, victim, opts, rng, mode);
    default:
      return none;
  }
}

// ------------------------------------------------------------------ Ordem do General

/** Habilidade de ataque que o alvo pode ser obrigado a usar no próprio parceiro (ou null). */
function attackChoice(m, seat) {
  if (m.n !== 4) return null;
  const h = m.hand;
  const ally = (seat + 2) % 4;
  if (!h.cards[ally] || !h.cards[ally].length) return null;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const own = abilitiesOfSeat(m, seat).map((a) => a.id);
  for (const id of ATTACK_ORDER) {
    if (!own.includes(id) || !readyFor(m, seat, id)) continue;
    if (id === 'reflexao' && m.blind[ally]) continue;
    if (id === 'persuasao' && (m.persuaded[ally] != null || (m.orders[ally] && m.orders[ally].kind === 'virar'))) continue;
    if (id === 'substituicao_total' && h.cards[seat].length !== h.cards[ally].length) continue;
    if (id === 'substituicao') {
      const mine = h.cards[seat];
      if (!mine.length || Math.max(...h.cards[ally].map(pw)) <= Math.min(...mine.map(pw))) continue;
    }
    return id;
  }
  return null;
}

/** Habilidade do alvo que pode ser usada a favor de `favor` (Seirios ou o parceiro dele), ou null. */
function helpChoice(m, seat, favor) {
  const h = m.hand;
  if (!Number.isInteger(favor) || !h.cards[favor] || !h.cards[favor].length) return null;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const theirs = h.cards[favor];
  const worst = Math.min(...theirs.map(pw));
  const wi = theirs.findIndex((c) => pw(c) === worst);
  const own = abilitiesOfSeat(m, seat).map((a) => a.id);
  for (const id of HELP_ORDER) {
    if (!own.includes(id) || !readyFor(m, seat, id)) continue;
    if (id === 'manga' && !mangaPool(m, favor, worst).length) continue;
    if (id === 'substituicao' && !(h.cards[seat].length && Math.max(...h.cards[seat].map(pw)) > worst)) continue;
    if ((id === 'moldar' || id === 'falsificacao') && !strongCopies(m, favor, theirs[wi]).length) continue;
    if (id === 'extracao' && !shadowPool(m, favor).length) continue;
    if (id === 'telepatia' && (h.vision[favor] != null || !h.cards[seat].length)) continue;
    return id;
  }
  return null;
}

/** Cópias fortes (A, 2, 3 e manilhas) mais fortes que a carta, que o assento ainda não tem. */
function strongCopies(m, seat, card) {
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  return C.makeDeck().filter((c) => pw(c) >= 7 && pw(c) > pw(card) && !h.cards[seat].includes(c));
}

/** As ordens que `by` pode dar a `target` agora: [{ id, ok, why, favor? }]. */
function orderOptions(m, by, target) {
  const h = m.hand;
  const out = [];
  const cur = m.orders && m.orders[target];
  const same = (k) => cur && cur.kind === k;
  const push = (id, why, extra = {}) => out.push({ id, ok: !why, why: why || null, ...extra });
  push('virar', !h.cards[target] || !h.cards[target].length ? 'Ele está sem cartas.' : isPersuaded(m, target) ? 'Ele já vai jogar a carta mais forte virada.' : null);
  push('aceitar', same('aceitar') ? 'Ele já recebeu essa ordem.' : null);
  push('correr', same('correr') ? 'Ele já recebeu essa ordem.' : null);
  push('pedir', same('pedir') ? 'Ele já recebeu essa ordem.' : null);
  push('atacar', m.n !== 4 ? 'Só existe em dupla.' : attackChoice(m, target) ? null : 'Ele não tem habilidade de ataque pronta para usar no parceiro.');
  const friends = m.n === 4 ? [by, (by + 2) % 4] : [by];
  for (const f of friends) push('ajudar', helpChoice(m, target, f) ? null : 'Ele não tem habilidade pronta que possa ajudar.', { favor: f });
  push('calar', isSilenced(m, target) ? 'Ele já está proibido de usar habilidades.' : null);
  return out;
}

/** Gasta a habilidade (recarga ou uso) e registra quem a usou. */
function spend(m, seat, abilityId, target = null) {
  const a = ABILITIES[abilityId];
  if (a.uses) {
    if (!m.abilityUses[seat]) m.abilityUses[seat] = {};
    m.abilityUses[seat][abilityId] = (m.abilityUses[seat][abilityId] || 0) + 1;
  } else {
    if (!m.abilityReadyAt[seat]) m.abilityReadyAt[seat] = {};
    m.abilityReadyAt[seat][abilityId] = m.handNo + a.cooldown;
  }
  if (!m.abilityLog) m.abilityLog = [];
  m.abilityLog.push({ handNo: m.handNo, seat, ability: abilityId, target });
  if (m.abilityLog.length > 60) m.abilityLog.shift();
}

/** Quem mandou e por qual habilidade (a Persuasão marca `via`; a Ordem do General, não). */
const orderedBy = (by, via) => (via && via !== 'ordem' ? { by, via } : { by });

/** Por ordem, `seat` usa no próprio parceiro uma habilidade de ataque dele. Devolve o evento ou null. */
function forcedAttack(m, seat, by, rng, via) {
  const id = attackChoice(m, seat);
  if (!id) return null;
  const ally = (seat + 2) % 4;
  const res = strike(m, seat, ally, id, rng, 'normal');
  if (!res.did) return null;
  spend(m, seat, id, ally);
  return { type: 'ability', ability: id, seat, handNo: m.hand.no, target: ally, ordered: orderedBy(by, via), ...res.pub };
}

/** Por ordem, `seat` usa uma habilidade dele a favor de `favor`. Devolve o evento ou null. */
function forcedHelp(m, seat, favor, by, rng, via) {
  const id = helpChoice(m, seat, favor);
  if (!id) return null;
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const theirs = h.cards[favor];
  const wi = theirs.findIndex((c) => pw(c) === Math.min(...theirs.map(pw)));
  const extra = {};
  switch (id) {
    case 'manga': {
      // a carta sai da manga do alvo (com o verso dele) para a mão de quem ele foi obrigado a ajudar
      const r = mangaSwap(m, favor, wi, rng, seat);
      if (!r) return null;
      extra.index = wi;
      break;
    }
    case 'substituicao': {
      // quem é ajudado entrega a pior carta e recebe a melhor do alvo
      const r = strike(m, favor, seat, 'substituicao', rng, 'favor');
      if (!r.did) return null;
      Object.assign(extra, r.pub);
      break;
    }
    case 'moldar':
    case 'falsificacao': {
      // a pior carta de quem é ajudado vira uma cópia forte, sorteada
      const pool = strongCopies(m, favor, theirs[wi]);
      const to = drawRandom(pool, rng);
      const skin = originOf(h, favor, theirs[wi]);
      replaceCard(h, favor, wi, to, skin);
      if (!h.forged) h.forged = [];
      h.forged.push({ seat: favor, card: to, kind: FORGE_KIND[id], by: favor });
      extra.index = wi;
      break;
    }
    case 'extracao': {
      const pool = shadowPool(m, favor);
      const tiers = ['fraca', 'media', 'forte'].filter((t) => pool.some((c) => tierOf(c, h.manilhaRank) === t));
      const tier = drawRandom(tiers, rng);
      const card = drawRandom(pool.filter((c) => tierOf(c, h.manilhaRank) === tier), rng);
      theirs.push(card);
      setOrigin(h, favor, card, favor);
      if (!h.forged) h.forged = [];
      h.forged.push({ seat: favor, card, kind: 'sombra', by: favor });
      extra.count = theirs.length;
      break;
    }
    case 'telepatia':
      // quem é ajudado lê a mente do próprio alvo da ordem
      h.vision[favor] = seat;
      h.visionKind[favor] = 'telepatia';
      break;
    default:
      return null;
  }
  spend(m, seat, id, favor);
  return { type: 'ability', ability: id, seat, handNo: h.no, target: favor, ordered: orderedBy(by, via), favor: true, ...extra };
}

/**
 * Aplica a ordem de `user` (quem manda) em `victim` (quem obedece). Com o espelho, a ordem volta para
 * quem a deu; com o eco da marca, vale em dobro (duas cartas, dois pedidos, dois golpes, duas mãos).
 * opts.via: 'persuasao' quando vem da Persuasão (avisos e histórico dizem "persuadido por").
 */
function giveOrder(m, user, victim, opts, rng, mode) {
  const none = { did: false, pub: {}, priv: {} };
  const kind = opts.order;
  const via = opts.via === 'persuasao' ? 'persuasao' : null;
  const tag = via ? { via } : {};
  const twice = mode === 'echo';
  const h = m.hand;
  if (kind === 'virar' && via) {
    // a Persuasão de sempre: a próxima carta mais forte sai virada (com o eco, as duas próximas)
    // (o eco da Marca vem logo depois do primeiro golpe: aí ele já está persuadido e passa a valer duas)
    if (!h.cards[victim].length || (!twice && isPersuaded(m, victim))) return none;
    m.persuaded[victim] = user;
    if (twice) m.persuadedLeft[victim] = 2;
    return { did: true, pub: { order: kind, ...(twice ? { plays: 2 } : {}) }, priv: {} };
  }
  if (PERSISTENT_ORDERS[kind]) {
    if (kind === 'virar' && (!h.cards[victim].length || m.persuaded[victim] != null)) return none;
    m.orders[victim] = { kind, by: user, left: twice ? 2 : 1, ...tag };
    return { did: true, pub: { order: kind }, priv: {} };
  }
  if (kind === 'calar') {
    const until = m.handNo + (twice ? 2 : 1);
    if (isSilenced(m, victim) && m.silenced[victim].until >= until) return none;
    m.silenced[victim] = { by: user, until, ...tag };
    return { did: true, pub: { order: kind, until }, priv: {} };
  }
  if (kind === 'atacar') {
    const ev = forcedAttack(m, victim, user, rng, via);
    return ev ? { did: true, pub: { order: kind }, priv: {}, follow: [ev] } : none;
  }
  if (kind === 'ajudar') {
    // devolvida pelo espelho, quem é "ajudado" é quem estava protegido
    const favor = mode === 'reflect' ? user : Number.isInteger(opts.favor) && teamOf(opts.favor) === teamOf(user) ? opts.favor : user;
    const ev = forcedHelp(m, victim, favor, user, rng, via);
    return ev ? { did: true, pub: { order: kind, helped: favor }, priv: {}, follow: [ev] } : none;
  }
  return none;
}

/**
 * Usa a habilidade. params: { target?, cardId?, index?, toCard? }
 * @returns {{ok:true, events:object[], data:object} | {ok:false, error:string}}
 */
function useAbility(m, seat, abilityId, params = {}, rng = C.secureRandomInt) {
  ensureState(m);
  const reason = blockReason(m, seat, abilityId);
  if (reason) return fail(reason);
  // ofuscado (Reflexão) também usa habilidades; ver blindAfterAbility no fim
  const blindHand = m.blind && m.blind[seat] && m.hand && m.hand.cards[seat] ? m.hand.cards[seat].slice() : null;
  // como na jogada, o ofuscado escolhe a própria carta pela posição, nunca pelo nome
  const pickOwn = ABILITIES[abilityId] && (ABILITIES[abilityId].target === 'card' || ABILITIES[abilityId].target === 'forge');
  if (blindHand && pickOwn && params && typeof params.cardId === 'string') return fail('Ofuscado, você não vê as suas cartas: escolha uma às cegas.');
  const a = ABILITIES[abilityId];
  const h = m.hand;
  const pw = (c) => C.cardPower(c, h.manilhaRank);
  const events = [];
  const data = { ability: abilityId };
  const ev = (extra = {}) => events.push({ type: 'ability', ability: abilityId, seat, handNo: h.no, ...extra });

  if (TARGETED[abilityId]) {
    // habilidade num adversário: o Espelho pode devolvê-la e a Marca pode ecoá-la
    const r = resolveTarget(m, seat, abilityId, params);
    if (r.error) return fail(r.error);
    const target = r.target;
    const opts = {};
    if (ORDER_ABILITIES[abilityId]) {
      // a ordem escolhida precisa ser possível para esse alvo agora
      // (a Persuasão sem escolha faz a de sempre: a carta mais forte sai virada)
      const order = params && typeof params.order === 'string' ? params.order : abilityId === 'persuasao' ? 'virar' : null;
      if (!ORDERS.includes(order)) return fail('Escolha qual ordem dar.');
      const favor = order === 'ajudar' ? (Number.isInteger(params.favor) ? params.favor : seat) : undefined;
      const opt = orderOptions(m, seat, target).find((o) => o.id === order && (order !== 'ajudar' || o.favor === favor));
      if (!opt) return fail('Essa ordem não pode ser dada.');
      if (!opt.ok) return fail(opt.why);
      opts.order = order;
      if (order === 'ajudar') opts.favor = favor;
    }
    const mirror = mirrorFor(m, seat, target);
    let user = seat;
    let victim = target;
    const info = { target };
    if (ORDER_ABILITIES[abilityId]) { info.order = opts.order; if (opts.favor != null) info.favor = opts.favor; }
    if (mirror !== null) {
      // um dos espelhos entra na frente e devolve: quem lançou sofre o próprio ataque
      const left = spendMirror(m, mirror);
      user = target;
      victim = seat;
      info.victim = seat;
      info.reflected = { by: mirror, left };
    }
    const res = strike(m, user, victim, abilityId, rng, mirror !== null ? 'reflect' : 'normal', opts);
    ev({ ...info, ...res.pub, ...(mirror !== null && !res.did ? { negated: true } : {}) });
    events.push(...(res.follow || []));
    if (user === seat) Object.assign(data, res.priv);
    data.target = target;
    if (mirror !== null) data.reflected = true;
    // Marca da Reverberação: atingido pela equipe de quem o marcou, o golpe ecoa uma segunda vez
    const mark = m.marks[victim];
    if (res.did && mark && abilityId !== 'marca' && teamOf(mark.by) === teamOf(user) && teamOf(mark.by) !== teamOf(victim)) {
      const echo = strike(m, user, victim, abilityId, rng, 'echo', opts);
      if (echo.did) {
        delete m.marks[victim];
        events.push({ type: 'ability', ability: abilityId, seat, handNo: h.no, target, victim, echo: { by: mark.by }, ...echo.pub });
        events.push(...(echo.follow || []));
        if (user === seat) data.echo = echo.priv;
      }
    }
  } else if (TABLE[abilityId] && tableMirrorFor(m, seat) !== null) {
    // a mesa está protegida por espelhos do outro lado: a habilidade não acontece e volta contra quem usou
    const owner = tableMirrorFor(m, seat);
    const hand = h.cards[seat];
    let idx = -1;
    if (a.target === 'card' || a.target === 'forge') {
      idx = pickIndex(hand, params);
      if (!(idx >= 0 && idx < hand.length)) return fail(a.target === 'card' ? 'Escolha uma das suas cartas para trocar.' : 'Escolha a carta que vai mudar de forma.');
    }
    const left = spendMirror(m, owner);
    const res = rebound(m, seat, idx, rng);
    const info = { victim: seat, reflected: { by: owner, left, table: true } };
    ev(res ? { ...info, index: res.index } : { ...info, negated: true });
    if (res) data.rebound = res;
    data.reflected = true;
    // a Marca da Reverberação também ecoa o reflexo da mesa
    const mark = m.marks[seat];
    if (res && mark && teamOf(mark.by) === teamOf(owner)) {
      const again = rebound(m, seat, -1, rng);
      if (again) {
        delete m.marks[seat];
        events.push({ type: 'ability', ability: abilityId, seat, handNo: h.no, victim: seat, echo: { by: mark.by }, index: again.index, table: true });
        data.echo = { rebound: again };
      }
    }
  } else switch (abilityId) {
    case 'pancada':
    case 'martelada':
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
      // Martelada: cada golpe racha a mesa um pouco mais (dano público, de 1 a 15)
      if (abilityId === 'martelada') m.cracks = Math.min(15, tableDamage(m) + 1);
      const extra = abilityId === 'martelada' ? { damage: m.cracks } : {};
      ev({ counts, skins: { before, after: handSkins(h) }, ...extra });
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
      // o espírito fica visível para todos. Ele mostra as mãos adversárias a quem invocou e ao parceiro
      // (engine.getView); o que ele conclui é calculado por server/ai/sentinel.js e só chega aos dois
      h.sentinel[seat] = { alert: false, cheer: false, screams: 0, cheers: 0, lossRate: null, winRate: null };
      ev({});
      break;
    }
    case 'espelho': {
      // quatro espelhos (ou de volta a quatro) protegendo quem ele escolheu: ele, o parceiro ou a mesa
      const ward = params && params.ward === 'table' ? 'table' : params && Number.isInteger(params.ward) ? params.ward : seat;
      if (!wardOptions(m, seat).includes(ward)) return fail('Escolha quem os espelhos vão proteger: você, seu parceiro ou a mesa.');
      m.mirrors[seat] = { left: 4, ward };
      ev({ left: 4, ward });
      data.ward = ward;
      break;
    }
    case 'comer_vira':
    case 'molhar_vira': {
      // a vira some da mesa (comida ou encharcada de cerveja): sem ela não há manilha, e as cartas
      // valem só pela ordem comum. Vale na hora, inclusive para as cartas já jogadas na vaza em andamento.
      const eaten = h.vira;
      const how = NO_VIRA[abilityId];
      h.discarded.push(eaten);
      h.eaten = { card: eaten, by: seat, how };
      h.vira = null;
      h.manilhaRank = null;
      ev({ eaten, oldRank: C.manilhaRankFor(eaten), how });
      Object.assign(data, { eaten });
      break;
    }
    case 'troca_rapida': {
      // a vira antiga volta para o monte; a nova sai dele (nunca uma carta que esteja em jogo) e é
      // sempre de outro valor: a manilha sempre muda
      const oldVira = h.vira;
      const oldRank = h.manilhaRank;
      const all = remainingDeck(m);
      const fresh = all.filter((c) => C.manilhaRankFor(c) !== oldRank);
      const pool = fresh.length ? fresh : all;
      if (pool.length === 0) return fail('Não sobrou nenhuma carta no monte para virar.');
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
      // sorteia primeiro o nível de força (qualidade aleatória), depois a carta; a carta nova sai da
      // manga de quem usou (com o verso dele). O Zap sempre pode sair, mesmo que esteja com alguém.
      const r = mangaSwap(m, seat, idx, rng, seat);
      if (!r) return fail('Não existe carta mais forte que essa no monte.');
      ev({ index: idx });
      Object.assign(data, { index: idx, oldCard: r.oldCard, newCard: r.newCard, copy: r.copy });
      break;
    }
    default:
      return fail('Habilidade desconhecida.');
  }

  spend(m, seat, abilityId, data.target ?? null);
  if (!h.abilityTrick[seat] || typeof h.abilityTrick[seat] !== 'object') h.abilityTrick[seat] = {};
  h.abilityTrick[seat][abilityId] = h.tricks.length - 1;
  if (blindHand) blindAfterAbility(m, seat, blindHand, data, rng);
  // o espelho devolveu (ou o parceiro, por ordem, levou as cartas) e quem está na vez ficou sem
  // cartas: ele passa sem jogar
  if (h.cards[h.turn].length === 0) events.push(...passIfEmpty(m));
  return { ok: true, events, data };
}

// o que a resposta da habilidade conta sobre as cartas de quem usou (qual carta, em que posição)
const OWN_CARD_FIELDS = ['index', 'oldCard', 'newCard', 'copy', 'card', 'tier', 'gave', 'got', 'rebound', 'echo'];

/**
 * Ofuscado pela Reflexão, o jogador pode usar as habilidades dele, mas continua sem ver as próprias
 * cartas até jogar. Se a habilidade mexeu na mão dele (Carta na Manga, Moldar Sombras, Mãos
 * Fantasmas, Substituição, espelho da mesa...), as cartas mudam de lugar outra vez e a resposta não
 * diz qual carta entrou nem onde: a jogada continua às cegas. `blindHand: true` avisa a interface.
 */
function blindAfterAbility(m, seat, before, data, rng) {
  if (!m.blind || !m.blind[seat]) return;
  const now = m.hand.cards[seat];
  const changed = now.length !== before.length || now.some((c, i) => c !== before[i]);
  if (!changed) return;
  if (now.length > 1) m.hand.cards[seat] = C.shuffle(now.slice(), rng);
  for (const k of OWN_CARD_FIELDS) delete data[k];
  data.blindHand = true;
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
  if (!a || !h || m.phase !== 'playing' || h.special === 'iron' || honestyAtTable(m) || isSilenced(m, seat)) return false;
  const cards = h.cards[seat];
  if (!cards || cards.length === 0) return false;
  if (a.uses ? usesLeft(m, seat, abilityId) <= 0 : readyIn(m, seat, abilityId) > 0) return false;
  // sem vira (comida ou molhada) não há o que comer, molhar nem trocar
  if ((NO_VIRA[abilityId] || abilityId === 'troca_rapida') && !h.vira) return false;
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
  usesLeft, totalUses, applyOwners, ghostCards, playedCards, shadowPool, tierOf, limitedUseRate,
  tableDamage, mirrorFor, tableMirrorFor, AVATAR_IDS, TARGETED, TABLE, ORDERS, ORDER_NAMES, ORDER_ABILITIES, orderOptions, wardOptions, isSilenced,
  attackChoice, helpChoice, zapOf,
  couldUseThisHand,
  ABILITIES, abilitiesForAvatar, abilitiesForBot, abilityForAvatar, abilityForBot, list,
  status, useAbility, readyIn, blockReason, remainingDeck, targetsFor,
};
