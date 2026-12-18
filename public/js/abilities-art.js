// Habilidades especiais: textos para a interface e ícones em pixel art (16×16).
// As regras e a recarga valem o que o servidor mandar no catálogo; isto é só
// a apresentação (com valores de reserva para a tela de escolha).
import { drawBitmap } from './pixel.js';

export const ABILITY_INFO = {
  clarividencia: {
    id: 'clarividencia', avatar: 'elfo', name: 'Clarividência', cooldown: 3, color: '#7cff8a',
    short: 'Vê as cartas de um adversário até o fim da mão. Em dupla, o parceiro também vê.',
    long: 'Os olhos de Meia Noite brilham com magia da natureza e ele passa a ver as cartas de um adversário até o fim da mão (em dupla, escolhe qual dos dois). Em dupla, as cartas do adversário escolhido aparecem também para o parceiro dele, que ganha um brilho verde mais fraco nos olhos. O alvo é avisado de quem está vendo.',
  },
  sentinela: {
    id: 'sentinela', avatar: 'elfo', name: 'Sentinela Espectral', cooldown: 2, color: '#8ad8ff',
    short: 'Invoca um espírito que vigia a mão e grita se não houver como ganhá-la.',
    long: 'Meia Noite diz "Sentinela Espectral, vigie!" e invoca um pequeno espírito encapuzado, de corpo translúcido e olhos azulados, que flutua ao redor dele até o fim da mão. O espírito enxerga as cartas de todos e analisa a mão com lógica: se concluir que a equipe não tem como ganhar aquela mão, mesmo jogando tudo certo (os adversários têm cartas boas demais ou uma habilidade pronta capaz de virar o jogo), solta um grito espectral que só Meia Noite e o parceiro ouvem. Enquanto houver chance, fica quieto. Ele não mostra carta nenhuma e reavalia a cada jogada.',
  },
  reflexao: {
    id: 'reflexao', avatar: 'guerreiro', name: 'Reflexão', cooldown: 3, color: '#fff3a0',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
    long: 'Seirios reflete a luz no escudo e ofusca um adversário. Na próxima jogada dele (nesta mão ou na seguinte) ele não vê as próprias cartas, não pode cobrir e joga às cegas.',
  },
  pancada: {
    id: 'pancada', avatar: 'lupina', bots: ['dara'], name: 'Pancada', cooldown: null, uses: 10, usesFor: { lupina: 6 }, color: '#ff8a5a',
    short: 'Bate na mesa e embaralha as cartas de todos.',
    long: 'Luci soca a mesa: todas as cartas que ainda estão nas mãos voam, se misturam no ar e são redistribuídas — cada um fica com a mesma quantidade, mas com cartas sorteadas. Cada carta leva o verso de quem a recebeu na distribuição, então dá para ver de quem eram as cartas que foram parar em cada mão. Como depende da sorte, não tem recarga: são 6 usos por partida para a Luci e 10 para a Dara, quando e quantas vezes quiserem (até na mesma vaza).',
  },
  comer_vira: {
    id: 'comer_vira', avatar: 'lupina', name: 'Comer Vira', cooldown: 3, color: '#ffc27a',
    short: 'Come a vira: até o fim da mão não existe manilha nem Zap.',
    long: 'Luci abocanha a carta virada do monte. Sem vira não há manilha: até o fim daquela mão nenhuma carta é manilha (nem o Zap, o gato) e todas valem pela ordem comum, do 3 ao 4; cartas de mesmo valor empatam. Vale na hora, até para as cartas já jogadas na vaza em andamento. Na mão seguinte há uma vira nova.',
  },
  manga: {
    id: 'manga', avatar: 'cartomante', bots: ['tovin'], name: 'Carta na Manga', cooldown: null, uses: 6, usesFor: { cartomante: 4 }, color: '#d79bff',
    short: 'Troca uma carta sua por outra sempre mais forte.',
    long: 'Kennay escolhe uma carta da mão e a troca por uma do monte. A força da nova é sorteada, mas ela é sempre mais forte que a trocada. Como depende da sorte, não tem recarga: são 4 usos por partida para o Kennay e 6 para o Tovin, quando e quantas vezes quiserem (até na mesma vaza).',
  },
  maos_fantasmas: {
    id: 'maos_fantasmas', avatar: 'cartomante', name: 'Mãos Fantasmas', cooldown: null, uses: 4, color: '#8ff0dc',
    short: 'Rouba uma carta aleatória de um adversário: ela vira uma carta extra na sua mão.',
    long: 'Duas mãos espectrais atravessam a mesa e trazem uma carta sorteada de um adversário (em dupla, ele escolhe de qual). O adversário fica com uma carta a menos e Kennay com uma a mais, com o verso de quem era a dona. A carta roubada é uma carta extra, marcada na mão dele: se ele não a jogar, ela continua com ele nas mãos seguintes, e dá para guardar até quatro ao mesmo tempo. Jogada, deixa de ser extra. Sem recarga: são 4 usos por partida, todos de uma vez se quiser.',
  },
  moldar: {
    id: 'moldar', avatar: 'andarilho', name: 'Moldar Sombras', cooldown: 6, color: '#a898ff',
    short: 'Transforma uma carta sua em qualquer carta que você quiser.',
    long: 'Makoto escolhe uma das suas cartas de sombra e a molda na carta que quiser, até mesmo o Zap. A sombra é uma cópia: se a carta verdadeira estiver com outro jogador e as duas caírem na mesma vaza, elas empatam. Ao ser jogada aberta, a carta moldada aparece na mesa envolta em sombra.',
  },
  extracao: {
    id: 'extracao', avatar: 'andarilho', name: 'Extração Sombria', cooldown: null, uses: 6, color: '#9a8cf0',
    short: 'Extrai a sombra de uma carta já jogada na mesa: uma carta extra, sorteada.',
    long: 'Makoto puxa a sombra de uma carta que já foi jogada aberta na mesa nesta mão, por ele ou por qualquer outro jogador, e ela vira uma carta de sombras extra na mão dele: uma cópia da original, que joga com a mesma força. Ele não escolhe: sorteia-se primeiro a força (fraca, média ou forte) e depois a carta. Só ele sabe de qual carta veio a sombra; os outros veem apenas que ele ficou com uma carta a mais, e a cópia aparece como sombra quando é jogada. Cartas viradas não deixam sombra, e ele não pode ter duas cópias da mesma carta. A sombra que não for jogada se desfaz no fim da mão. Sem recarga: são 6 usos por partida, quantos quiser na mesma vez.',
  },
  substituicao: {
    id: 'substituicao', bots: ['dalia'], name: 'Substituição', cooldown: 4, color: '#c77dff',
    short: 'Troca a pior carta dela pela melhor carta de um adversário.',
    long: 'Dália pisca, pétalas violeta voam e as cartas trocam de mão: a pior carta dela vai para um adversário (em dupla, ela escolhe qual) e a melhor carta dele vem para ela, cada uma com o verso de quem era a dona. Se ele não tiver nada melhor, nada muda. Ela decide sozinha quando usar; o Mestre também pode usar quando controla a Dália.',
  },
  telepatia: {
    id: 'telepatia', bots: ['dalia'], name: 'Telepatia', cooldown: 3, color: '#d79bff',
    short: 'Lê a mente de um adversário e vê as cartas dele.',
    long: 'Os olhos de Dália brilham em violeta e ondas mentais alcançam um adversário: ela vê as cartas dele até o fim da mão (em dupla, escolhe qual) e pode usar isso para decidir as outras habilidades.',
  },
  substituicao_total: {
    id: 'substituicao_total', bots: ['dalia'], name: 'Substituição Total', cooldown: 6, color: '#ff7ae0',
    short: 'Troca todas as cartas dela com as de um adversário.',
    long: 'Dália troca a mão inteira com a de um adversário que tenha o mesmo número de cartas: ele fica com as dela e ela com as dele, e as cartas mantêm os versos de quem era a dona. Depois de ler a mente do alvo, ela só troca quando sai ganhando.',
  },
  persuasao: {
    id: 'persuasao', bots: ['oren'], name: 'Persuasão', cooldown: 4, color: '#ffd27a',
    short: 'Na próxima jogada do adversário, a carta mais forte dele sai virada.',
    long: 'Com a voz mansa de taverneiro, Oren convence um adversário: na próxima jogada dele (nesta mão ou na seguinte), a carta mais forte que ele tiver sai virada, sem valer nada, seja qual for a escolha.',
  },
  falsificacao: {
    id: 'falsificacao', bots: ['oren'], name: 'Falsificação', cooldown: 6, color: '#f0cf6a',
    short: 'Falsifica uma carta dele como qualquer carta do baralho.',
    long: 'Pena, tinta e carimbo: Oren transforma uma carta da mão em qualquer carta do baralho, até o Zap. Como a sombra de Misumi Makoto, é uma cópia: se a verdadeira cair na mesma vaza, elas empatam. Ao ser jogada aberta, aparece na mesa com um selo dourado.',
  },
  cerveja: {
    id: 'cerveja', bots: ['brena'], name: 'Jogar Cerveja', cooldown: 4, color: '#f0b840',
    short: 'Derrama cerveja na melhor carta de um adversário, que fica com uma carta a menos.',
    long: 'Brena "tropeça" com a caneca e derrama cerveja na melhor carta de um adversário. A carta encharcada sai do jogo e ninguém além do dono fica sabendo qual era. Se faltar carta numa vaza, ele passa a vez sem valer nada.',
  },
  gota_fogo: {
    id: 'gota_fogo', avatar: 'maga', name: 'Gota de Fogo', cooldown: null, uses: 2, color: '#ff8a3a',
    short: 'Uma pequena bola de fogo queima uma carta aleatória de um adversário.',
    long: 'Elsa solta do orbe uma pequena bola de fogo, que cai na mão de um adversário (em dupla, ela escolhe qual) e reduz a cinzas uma carta sorteada. A carta sai do jogo e só o dono fica sabendo qual era. Sem recarga: são 2 usos por partida, quando ela quiser, até os dois na mesma vez.',
  },
  relampago: {
    id: 'relampago', avatar: 'maga', name: 'Relâmpago', cooldown: null, uses: 2, color: '#9a7cff',
    short: 'Um raio roxo-azulado fulmina uma carta aleatória de um adversário.',
    long: 'Um relâmpago roxo-azulado desce sobre a mão de um adversário e fulmina uma carta sorteada, que sai do jogo sem ser revelada. Sem recarga: são 2 usos por partida, quando ela quiser.',
  },
  fluxo_gelo: {
    id: 'fluxo_gelo', avatar: 'maga', name: 'Fluxo de Gelo', cooldown: null, uses: 2, color: '#9fe4ff',
    short: 'Uma rajada gelada congela e estilhaça uma carta aleatória de um adversário.',
    long: 'Uma rajada constante de ar azulado e branco sai do orbe, congela uma carta sorteada de um adversário e a estilhaça. Sem recarga: são 2 usos por partida, quando ela quiser. Somando as três magias, Elsa destrói até 6 cartas por partida; quem fica sem cartas passa a vez sem jogar.',
  },
  pancada_rapida: {
    id: 'pancada_rapida', avatar: 'berserk', name: 'Pancada Rápida', cooldown: null, uses: 6, color: '#7ae8ff',
    short: 'Bate na mesa em supervelocidade e embaralha as cartas de todos.',
    long: 'A Pancada da Luci, só que num piscar de olhos: a loba vira um vulto, a mesa estala e as cartas de todas as mãos já voltaram embaralhadas, cada uma com o verso de quem era a dona. Sem recarga: são 6 usos por partida, quantos ela quiser na mesma vez.',
  },
  troca_rapida: {
    id: 'troca_rapida', avatar: 'berserk', name: 'Troca Rápida', cooldown: null, uses: 4, color: '#5ad8ff',
    short: 'Troca a vira por outra carta sorteada: a manilha muda na hora.',
    long: 'Num vulto, a loba troca a carta da vira por outra sorteada do monte. A manilha passa a ser a da nova vira imediatamente, inclusive para as cartas que já estão na mesa na vaza em andamento. A carta nova é totalmente aleatória: pode até sair uma do mesmo valor, e aí a manilha não muda. Sem recarga: são 4 usos por partida.',
  },
  honestidade: {
    id: 'honestidade', bots: ['leni'], name: 'Honestidade', passive: true, color: '#f3dc8a',
    short: 'Passiva: com ela na mesa, nenhuma habilidade funciona.',
    long: 'A única honesta da taverna. Com a Leni sentada à mesa, ninguém usa habilidade nenhuma, nem os parceiros dela, nem as habilidades que só mexem nas próprias cartas: os botões ficam apagados e os bots jogam só no truco. Se ela chegar no meio de uma mão, quem estava ofuscado, persuadido ou vendo as cartas de alguém volta ao normal na hora. Não tem botão nem recarga: está sempre ativa.',
  },
};

/** Habilidades de cada aventureiro (Elsa e a Reina têm mais de uma). */
export const ABILITIES_BY_AVATAR = {};
for (const a of Object.values(ABILITY_INFO)) if (a.avatar) (ABILITIES_BY_AVATAR[a.avatar] = ABILITIES_BY_AVATAR[a.avatar] || []).push(a);
/** Habilidades de cada bot (alguns têm mais de uma). */
export const ABILITIES_BY_BOT = {};
for (const a of Object.values(ABILITY_INFO)) for (const b of a.bots || []) (ABILITIES_BY_BOT[b] = ABILITIES_BY_BOT[b] || []).push(a);

/** Junta os dados do servidor (recarga oficial) com os textos locais. */
export function abilityInfo(app, id) {
  const local = ABILITY_INFO[id];
  const remote = app && app.catalog && app.catalog.abilities ? app.catalog.abilities.find((a) => a.id === id) : null;
  return local ? { ...local, ...(remote ? { cooldown: remote.cooldown, uses: remote.uses || null, usesFor: remote.usesFor || null, name: remote.name } : {}) } : remote;
}

/** Usos por partida para um personagem (alguns têm um número próprio: a Pancada da Luci, a Manga do Kennay). */
export function usesOf(a, ownerId) {
  if (!a || !a.uses) return null;
  return (a.usesFor && a.usesFor[ownerId]) || a.uses;
}

const ICONS = {
  clarividencia: {
    pal: { k: '#0d2410', w: '#eafff0', g: '#3fd16b', d: '#06200e', y: '#ffffff', G: '#9dff9a' },
    rows: [
      '.......G........',
      '..G....G....G...',
      '...G.......G....',
      '................',
      '....kkkkkkk.....',
      '..kkwwwwwwwkk...',
      '.kwwwwgggwwwwk..',
      'kwwwwgdydgwwwwk.',
      '.kwwwwgggwwwwk..',
      '..kkwwwwwwwkk...',
      '....kkkkkkk.....',
      '................',
      '...G.......G....',
      '..G....G....G...',
      '.......G........',
      '................',
    ],
  },
  reflexao: {
    pal: { k: '#1a1208', o: '#c9a227', S: '#dfe6f0', s: '#8e9aae', w: '#ffffff', y: '#fff3a0' },
    rows: [
      'y......y......y.',
      '.kkkkkkkkkkkkk..',
      '.koooooooooook..',
      '.koSSSwSSsssok..',
      '.koSSwwwSsssok..',
      '.koSwwwwwsssok..',
      '.koSSwwwSsssok..',
      '.koSSSwSSsssok..',
      '..koSSSSsssok...',
      '..koSSSSsssok...',
      '...koSSsssok....',
      '....koSssok.....',
      '.....kossk......',
      '......kok.......',
      '.......k........',
      '................',
    ],
  },
  pancada: {
    pal: { k: '#1c0e06', f: '#b07850', F: '#e2b48a', w: '#fff4dc', y: '#ffd24a', t: '#6e4222', T: '#a8703c' },
    rows: [
      '....kkkkkkk.....',
      '...kfFfFfFfk....',
      '...kfFfFfFfk....',
      '...kffffffffk...',
      '...kfffffffk....',
      '....kwkwkwk.....',
      '.y.....y.....y..',
      '..y....y....y...',
      'y..y.......y..y.',
      'kkkkkkkkkkkkkkk.',
      'kTTTTTTTTTTTTTk.',
      'ktttttttttttttk.',
      'kkkkkkkkkkkkkkk.',
      '.kt.........tk..',
      '.kt.........tk..',
      '................',
    ],
  },
  manga: {
    pal: { k: '#160a1e', p: '#4a2272', P: '#8a4ac0', c: '#f4ecd8', r: '#c0392b', a: '#e9b8ff', m: '#c8d0dc', g: '#e0b040' },
    rows: [
      '..........a.....',
      '.........aaa....',
      '....kkkkk.a.....',
      '...kmcccmk......',
      '...kcrcrck...a..',
      '...kcrrrck......',
      '...kccrcck......',
      '...kmcccmk......',
      'kkkkkkkkkkkkk...',
      'kgggggggggggk...',
      'kPPPPPPPPPPPk...',
      'kpPpPpPpPpPpk...',
      'kppppppppppppk..',
      'kkkkkkkkkkkkkk..',
      '.a..............',
      '................',
    ],
  },
};

ICONS.moldar = {
  pal: { k: '#0a0612', d: '#2a1f44', l: '#a898ff', w: '#f0ecff', s: '#6a5a9a', S: '#b4a8e8' },
  rows: [
    '.....S...s......',
    '....s...S..s....',
    '.....s...s.S....',
    '...kkkkkkkkkk...',
    '...kddddddddk...',
    '...kddddlldtk...',
    '...kdddlwdddk...',
    '...kddlwddddk...',
    '...kddlwddddk...',
    '...kddlwddddk...',
    '...kdddlwdddk...',
    '...kddddllddk...',
    '...kddddddddk...',
    '...kdsdddsddk...',
    '...kddddddddk...',
    '...kkkkkkkkkk...',
  ].map((r) => r.replace('t', 'd')),
};

ICONS.persuasao = {
  pal: { k: '#2a1808', w: '#fff4dc', g: '#d9a441' },
  rows: [
    '................',
    '..kkkkkkkkkkkk..',
    '.kwwwwwwwwwwwwk.',
    '.kwwwggggwwwwwk.',
    '.kwwgwwwwgwwwwk.',
    '.kwwgwggwwgwwwk.',
    '.kwwgwgwgwgwwwk.',
    '.kwwgwwgwwgwwwk.',
    '.kwwwgwwwgwwwwk.',
    '.kwwwwgggwwwwwk.',
    '.kwwwwwwwwwwwwk.',
    '..kkwkkkkkkkkk..',
    '...kwk..........',
    '..kwk...........',
    '..kk............',
    '................',
  ],
};

ICONS.falsificacao = {
  pal: { k: '#1a0e06', c: '#f7f0dc', r: '#8e1426', w: '#fff8e8', q: '#2a1808', s: '#9a1020', S: '#d43a3a' },
  rows: [
    '............kk..',
    '...........kwwk.',
    '..........kwwk..',
    '..kkkkkkkkwwk...',
    '..kcccccckwk....',
    '..kcrrcckwk.....',
    '..kcrrckwk......',
    '..kccrcqk.......',
    '..kcrrqcck......',
    '..kcccccck......',
    '..kccccsssk.....',
    '..kcccsSSSs.....',
    '..kcccsSSSs.....',
    '..kkkkksssk.....',
    '................',
    '................',
  ],
};

ICONS.cerveja = {
  pal: { k: '#3a2410', b: '#8a5a2a', m: '#aab0b8', w: '#fff6e0', a: '#f0b840' },
  rows: [
    '................',
    '...ww.www.......',
    '..wwwwwwwwa.....',
    '..kbbbbbk.kk....',
    '..kmmmmmk...k...',
    '..kbbbbbk...k...',
    '..kbbbbbk..k....',
    '..kmmmmmkkk.....',
    '..kbbbbbk.......',
    '..kkkkkkk.......',
    '.........a..a...',
    '.......a..a..a..',
    '..aaaaaaaaaaaa..',
    '.aaawaaaawaaaaa.',
    '................',
    '................',
  ],
};

ICONS.substituicao = {
  pal: { k: '#1a0a24', c: '#f4ecd8', r: '#c0392b', v: '#8a3fd0', V: '#5a1f96', w: '#e9c8ff', m: '#ff7ae0' },
  rows: [
    '................',
    '...mmmmmmmmm....',
    '..m.........m...',
    '..m........mmm..',
    '.kkkkkk..kkkkkk.',
    '.kcccck..kVvvVk.',
    '.kcrrck..kvVVvk.',
    '.kcrrck..kVwwVk.',
    '.kccrck..kVwwVk.',
    '.kcrrck..kvVVvk.',
    '.kcccck..kVvvVk.',
    '.kkkkkk..kkkkkk.',
    '..mmm........m..',
    '...m........m...',
    '....mmmmmmmm....',
    '................',
  ],
};

// Honestidade: escudo de pergaminho com a pena da escrivã
ICONS.honestidade = {
  pal: { k: '#2a2010', g: '#e8c35a', w: '#f8f2e0', f: '#7a9cc8', q: '#2a1a10' },
  rows: [
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kggggggggggggk.',
    '.kgwwwwwwwwffgk.',
    '.kgwwwwwwwfffgk.',
    '.kgwwwwwwfffwgk.',
    '.kgwwwwwfffwwgk.',
    '.kgwwwwfffwwwgk.',
    '.kgwwwfffwwwwgk.',
    '..kgwwqffwwwgk..',
    '..kgwqwwwwwwgk..',
    '...kgqwwwwwgk...',
    '....kgwwwwgk....',
    '.....kggggk.....',
    '......kkkk......',
    '................',
  ],
};

// Makoto: a sombra se soltando de uma carta da mesa
ICONS.extracao = {
  pal: { k: '#0a0612', s: '#3a2a78', p: '#b4a8ff', v: '#8a78e8', w: '#f7f0dc', r: '#c0392b' },
  rows: [
    '................',
    '......kkkkkkk...',
    '......ksssssk...',
    '......kspsssk...',
    '......ksssssk...',
    '..v...ksspssk...',
    '...v..ksssssk...',
    '..v...kkkkkkk...',
    '...v....v.......',
    '.kkkkkkk..v.....',
    '.kwwwwwk.v......',
    '.kwrwwwk........',
    '.kwwwwwk........',
    '.kwwrwwk........',
    '.kwwwwwk........',
    '.kkkkkkk........',
  ],
};

// Meia Noite: o espírito encapuzado de olhos azulados
ICONS.sentinela = {
  pal: { k: '#0a1830', h: '#2a4a80', d: '#0c1428', e: '#7ae8ff', w: '#ffffff', b: '#a8d8f0' },
  rows: [
    '................',
    '.....kkkkkk.....',
    '....khhhhhhk....',
    '...khhhhhhhhk...',
    '...khddddddhk...',
    '..khdeeddeedhk..',
    '..khdewddewdhk..',
    '..khddddddddhk..',
    '..khhddddddhhk..',
    '...kbbbbbbbbk...',
    '...kbbbbbbbbk...',
    '..kbbbwbbbbbbk..',
    '..kbbbbbbwbbbk..',
    '..kbbkbbbbkbbk..',
    '...kk.kbbk.kk...',
    '.......kk.......',
  ],
};

// Kennay: a mão espectral levando uma carta
ICONS.maos_fantasmas = {
  pal: { k: '#0a2a2e', w: '#f7f0dc', r: '#c0392b', g: '#8ff0dc', G: '#e8fffa' },
  rows: [
    '................',
    '..kkkkkkk.......',
    '..kwwwwwk.......',
    '..kwrwwwk..k....',
    '..kwwwwwk.kgk.k.',
    '..kwwrwwkkkgkkgk',
    '..kwwwwkgkkgkkgk',
    '..kwwwkggkggkggk',
    '..kwwkgggggggggk',
    '..kkkkgggGgggggk',
    '.....kggggggggk.',
    '.....kgggggggk..',
    '......kgggggk...',
    '......kgggggk...',
    '.......kkkkk....',
    '................',
  ],
};

// Luci: a vira com uma mordida e as migalhas
ICONS.comer_vira = {
  pal: { k: '#1a0e06', w: '#f7f0dc', r: '#c0392b', c: '#e8d8a8' },
  rows: [
    '................',
    '...kkkkkkkk.....',
    '...kwwwwwwk.....',
    '...kwrwwwk......',
    '...kwwwwk..c....',
    '...kwwwk........',
    '...kwwwwk...c...',
    '...kwwrwwk......',
    '...kwwrrwwkk....',
    '...kwwwwrwwk....',
    '...kwwwwwwwk..c.',
    '...kwwwwwwwk....',
    '...kkkkkkkkk....',
    '................',
    '..c......c......',
    '................',
  ],
};

// Elsa Sylwood: gota de fogo, relâmpago roxo-azulado e floco de gelo ao vento
ICONS.gota_fogo = {
  pal: { r: '#8a1408', o: '#ff7a2a', y: '#ffd24a', w: '#fff6d0' },
  rows: [
    '................',
    '.......r........',
    '......rr........',
    '......ror.......',
    '.....rooor......',
    '.....rooor......',
    '....rooyoor.....',
    '....royyyor.....',
    '...rooyyyoor....',
    '...royywyyor....',
    '...royywwyor....',
    '...rooywwyor....',
    '....rooyyoor....',
    '.....rroooor....',
    '.......rrrr.....',
    '................',
  ],
};

ICONS.relampago = {
  pal: { k: '#1a0e3a', b: '#8a6cff', w: '#f0ecff', c: '#7ad8ff' },
  rows: [
    '................',
    '..c......kkkkk..',
    '........kbbwwk..',
    '.......kbbwwk...',
    '......kbbwwk....',
    '.....kbbwwkkkk..',
    '....kbbwwwwbbk..',
    '....kkkkkbwwk...',
    '........kbwk..c.',
    '.......kbwk.....',
    '......kbwk......',
    '.c...kbwk.......',
    '.....kwk........',
    '.....kk.....c...',
    '................',
    '................',
  ],
};

ICONS.fluxo_gelo = {
  pal: { k: '#0e2a4a', w: '#f2fbff', c: '#7ad8ff', b: '#bfeaff', d: '#3a8ad0' },
  rows: [
    '................',
    '.......w........',
    '....w.www.w.....',
    '.....w.w.w......',
    '..w...www...w...',
    '.www.wwcww.www..',
    '..w...www...w...',
    '.....w.w.w......',
    '....w.www.w.....',
    '.......w........',
    '................',
    '.dbbbbbbb.......',
    '...dbbbbbbbbb...',
    '.dbbbbb.........',
    '.....dbbbbbbbb..',
    '................',
  ],
};

// Reina Kurasaki: o punho da Pancada com riscos de velocidade, e a vira girando entre duas setas
ICONS.pancada_rapida = {
  pal: { k: '#1c0e06', f: '#8a8ea0', F: '#c8ccd8', w: '#fff4dc', y: '#7ae8ff', c: '#7ae8ff', t: '#6e4222', T: '#a8703c' },
  rows: [
    '................',
    'cc....kkkkkkk...',
    '.....kfFfFfFfk..',
    'cccc.kfFfFfFfk..',
    '.....kffffffffk.',
    'ccc..kfffffffk..',
    '......kwkwkwk...',
    '................',
    '.y.....y.....y..',
    'kkkkkkkkkkkkkkk.',
    'kTTTTTTTTTTTTTk.',
    'ktttttttttttttk.',
    'kkkkkkkkkkkkkkk.',
    '.kt.........tk..',
    '.kt.........tk..',
    '................',
  ],
};

ICONS.troca_rapida = {
  pal: { k: '#1a0e06', w: '#f7f0dc', r: '#c0392b', c: '#5ad8ff' },
  rows: [
    '................',
    '..........cc....',
    '..cccccccccccc..',
    '..........cc....',
    '....kkkkkkkk....',
    '....kwwwwwwk....',
    '....kwrwwwwk....',
    '....kwwrrwwk....',
    '....kwwrrwwk....',
    '....kwwwwrwk....',
    '....kwwwwwwk....',
    '....kkkkkkkk....',
    '....cc..........',
    '..cccccccccccc..',
    '....cc..........',
    '................',
  ],
};

// Telepatia: o olho da Clarividência em violeta; Substituição Total: as duas cartas em violeta e setas de ouro
ICONS.telepatia = { pal: { k: '#1c0830', w: '#f6eaff', g: '#b46cff', d: '#2a0a48', y: '#ffffff', G: '#e0a0ff' }, rows: ICONS.clarividencia.rows };
ICONS.substituicao_total = { pal: { ...ICONS.substituicao.pal, c: '#5a1f96', r: '#ff7ae0', m: '#ffd24a' }, rows: ICONS.substituicao.rows };

const cache = new Map();

/** Ícone da habilidade como data URL. gray = em recarga. */
export function abilityIconURL(id, { gray = false, size = 16 } = {}) {
  const key = `${id}|${gray}|${size}`;
  if (cache.has(key)) return cache.get(key);
  const icon = ICONS[id];
  if (!icon) return '';
  const c = document.createElement('canvas');
  const s = Math.max(1, Math.floor(size / 16));
  c.width = 16 * s; c.height = 16 * s;
  const ctx = c.getContext('2d');
  drawBitmap(ctx, icon.rows, 0, 0, icon.pal, s);
  if (gray) {
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      d[i] = d[i + 1] = d[i + 2] = l * 0.7;
    }
    ctx.putImageData(img, 0, 0);
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** Desenha o ícone num contexto (para efeitos na cena). */
export function drawAbilityIcon(ctx, id, x, y, scale) {
  const icon = ICONS[id];
  if (icon) drawBitmap(ctx, icon.rows, x, y, icon.pal, scale);
}
