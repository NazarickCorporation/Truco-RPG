// Habilidades especiais: textos para a interface e ícones em pixel art (16×16).
// As regras e a recarga valem o que o servidor mandar no catálogo; isto é só
// a apresentação (com valores de reserva para a tela de escolha).
import { drawBitmap } from './pixel.js';

export const ABILITY_INFO = {
  clarividencia: {
    id: 'clarividencia', avatar: 'elfo', name: 'Clarividência', cooldown: 3, color: '#7cff8a',
    short: 'Vê as cartas de um adversário até o fim da mão.',
    long: 'Os olhos de Meia Noite brilham com magia da natureza e ele passa a ver as cartas de um adversário até o fim da mão (em dupla, escolhe qual dos dois).',
  },
  reflexao: {
    id: 'reflexao', avatar: 'guerreiro', name: 'Reflexão', cooldown: 3, color: '#fff3a0',
    short: 'Ofusca um adversário: na próxima jogada ele joga às cegas.',
    long: 'Seirios reflete a luz no escudo e ofusca um adversário. Na próxima jogada dele (nesta mão ou na seguinte) ele não vê as próprias cartas, não pode cobrir e joga às cegas.',
  },
  pancada: {
    id: 'pancada', avatar: 'lupina', bots: ['dara'], name: 'Pancada', cooldown: null, uses: 10, color: '#ff8a5a',
    short: 'Bate na mesa e embaralha as cartas de todos.',
    long: 'Luci soca a mesa: todas as cartas que ainda estão nas mãos voam, se misturam no ar e são redistribuídas — cada um fica com a mesma quantidade, mas com cartas sorteadas. Cada carta leva o verso de quem a recebeu na distribuição, então dá para ver de quem eram as cartas que foram parar em cada mão. Como depende da sorte, não tem recarga: são 10 usos por partida, quando e quantas vezes quiser (até na mesma vaza).',
  },
  manga: {
    id: 'manga', avatar: 'cartomante', bots: ['tovin'], name: 'Carta na Manga', cooldown: null, uses: 6, color: '#d79bff',
    short: 'Troca uma carta sua por outra sempre mais forte.',
    long: 'Kennay escolhe uma carta da mão e a troca por uma do monte. A força da nova é sorteada, mas ela é sempre mais forte que a trocada. Como depende da sorte, não tem recarga: são 6 usos por partida, quando e quantas vezes quiser (até na mesma vaza).',
  },
  moldar: {
    id: 'moldar', avatar: 'andarilho', name: 'Moldar Sombras', cooldown: 6, color: '#a898ff',
    short: 'Transforma uma carta sua em qualquer carta que você quiser.',
    long: 'Makoto escolhe uma das suas cartas de sombra e a molda na carta que quiser, até mesmo o Zap. A sombra é uma cópia: se a carta verdadeira estiver com outro jogador e as duas caírem na mesma vaza, elas empatam. Ao ser jogada aberta, a carta moldada aparece na mesa envolta em sombra.',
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
  honestidade: {
    id: 'honestidade', bots: ['leni'], name: 'Honestidade', passive: true, color: '#f3dc8a',
    short: 'Passiva: com ela na mesa, nenhuma habilidade funciona.',
    long: 'A única honesta da taverna. Com a Leni sentada à mesa, ninguém usa habilidade nenhuma, nem os parceiros dela, nem as habilidades que só mexem nas próprias cartas: os botões ficam apagados e os bots jogam só no truco. Se ela chegar no meio de uma mão, quem estava ofuscado, persuadido ou vendo as cartas de alguém volta ao normal na hora. Não tem botão nem recarga: está sempre ativa.',
  },
};

export const ABILITY_BY_AVATAR = Object.fromEntries(Object.values(ABILITY_INFO).filter((a) => a.avatar).map((a) => [a.avatar, a]));
/** Habilidades de cada bot (alguns têm mais de uma). */
export const ABILITIES_BY_BOT = {};
for (const a of Object.values(ABILITY_INFO)) for (const b of a.bots || []) (ABILITIES_BY_BOT[b] = ABILITIES_BY_BOT[b] || []).push(a);

/** Junta os dados do servidor (recarga oficial) com os textos locais. */
export function abilityInfo(app, id) {
  const local = ABILITY_INFO[id];
  const remote = app && app.catalog && app.catalog.abilities ? app.catalog.abilities.find((a) => a.id === id) : null;
  return local ? { ...local, ...(remote ? { cooldown: remote.cooldown, name: remote.name } : {}) } : remote;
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
