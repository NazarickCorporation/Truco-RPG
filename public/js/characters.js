// Catálogo dos personagens (arte original enviada) e dados de animação.
// Frações relativas ao sprite "sentado" (meio-corpo).

export const CHARACTERS = {
  brena: {
    id: 'brena', kind: 'bot', name: 'Brena', title: 'A Taverneira',
    desc: 'Ruiva, sardenta e provocadora. Adora blefar e pedir truco com teatro.',
    head: [0.53, 0.17], body: 0.48, facing: 1, scale: 1.0, eyes: [], color: '#c2452d',
    mug: [0.17, 0.22],
  },
  tovin: {
    id: 'tovin', kind: 'bot', name: 'Tovin', title: 'O Garçom',
    desc: 'Brincalhão e imprevisível. Alterna jogadas ousadas e conservadoras.',
    head: [0.585, 0.17], body: 0.6, facing: 0, scale: 1.0,
    eyes: [[0.535, 0.166, 0.035], [0.632, 0.166, 0.035]], color: '#b5651d',
    sleeve: [0.87, 0.74],
  },
  oren: {
    id: 'oren', kind: 'bot', name: 'Oren', title: 'O Taverneiro',
    desc: 'Experiente e calculista. Observa a mesa e blefa com cautela.',
    head: [0.5, 0.15], body: 0.5, facing: 0, scale: 1.04,
    eyes: [[0.455, 0.142, 0.05], [0.56, 0.155, 0.05]], color: '#8a5a2b',
    hand: [0.6, 0.62],
  },
  leni: {
    id: 'leni', kind: 'bot', name: 'Leni', title: 'A Escrivã',
    desc: 'Guarda o livro de contas da taverna. Metódica, anota cada blefe. A única honesta da casa: com ela na mesa, ninguém usa habilidades.',
    head: [0.62, 0.27], body: 0.55, facing: 1, scale: 0.8,
    eyes: [[0.615, 0.285, 0.05], [0.705, 0.335, 0.045]], color: '#b5652b',
  },
  dalia: {
    id: 'dalia', kind: 'bot', name: 'Dália', title: 'A Ilusionista',
    desc: 'Olhos violeta e mãos rápidas. Blefa com charme e troca cartas sem ninguém ver.',
    head: [0.6, 0.2], body: 0.55, facing: 1, scale: 0.93,
    eyes: [[0.585, 0.19, 0.05], [0.68, 0.23, 0.045]], color: '#9b3fd0',
    hand: [0.63, 0.38],
  },
  dara: {
    id: 'dara', kind: 'bot', name: 'Dara', title: 'A Ferreira',
    desc: 'Ferreira de braço forte e voz alta. Pede truco como quem bate na bigorna.',
    head: [0.5, 0.17], body: 0.5, facing: 1, scale: 1.03,
    eyes: [[0.47, 0.16, 0.04], [0.555, 0.17, 0.04]], color: '#d0521f',
  },
  elfo: {
    id: 'elfo', kind: 'avatar', name: 'Meia Noite', title: 'Mago Élfico',
    desc: 'Jovem elfo de cabelos prateados e cajado de cristais.',
    head: [0.72, 0.13], body: 0.68, facing: 1, scale: 1.0,
    eyes: [[0.683, 0.176, 0.04]], color: '#7c5cc4',
  },
  guerreiro: {
    id: 'guerreiro', kind: 'avatar', name: 'Seirios', title: 'Guerreiro Blindado',
    desc: 'Cavaleiro de armadura prateada, elmo de crista vermelha e escudo redondo.',
    head: [0.52, 0.27], body: 0.5, facing: 1, scale: 1.02, eyes: [], color: '#b8bcc8',
    shield: [0.3, 0.74], visor: [0.6, 0.33],
  },
  lupina: {
    id: 'lupina', kind: 'avatar', name: 'Luci', title: 'Guerreira Lupina',
    desc: 'Orelhas de loba, olhos vermelhos e uma espada gigantesca.',
    head: [0.5, 0.13], body: 0.5, facing: 0, scale: 1.06, wide: 'right',
    eyes: [[0.472, 0.181, 0.035], [0.53, 0.181, 0.035]], color: '#c22d3a',
  },
  cartomante: {
    id: 'cartomante', kind: 'avatar', name: 'Kennay', title: 'Mago das Cartas',
    desc: 'Sorriso malicioso, capa verde e dourada e cartas mágicas flutuantes.',
    head: [0.53, 0.15], body: 0.53, facing: 0, scale: 1.0,
    eyes: [[0.515, 0.208, 0.04], [0.578, 0.204, 0.032]], color: '#3f8a5a',
    sleeve: [0.6, 0.5], hand: [0.53, 0.4],
  },
  andarilho: {
    id: 'andarilho', kind: 'avatar', name: 'Misumi Makoto', title: 'Andarilho das Sombras',
    desc: 'Viajante de capa marrom e sorriso calmo. Suas cartas são feitas de sombra e mudam de forma.',
    head: [0.61, 0.2], body: 0.6, facing: 0, scale: 1.0, wide: 'left',
    eyes: [[0.555, 0.235, 0.045], [0.66, 0.235, 0.045]], color: '#6a5acd',
    hand: [0.1, 0.86],
  },
  maga: {
    id: 'maga', kind: 'avatar', name: 'Elsa Sylwood', title: 'Maga da Destruição',
    desc: 'Elfa de capuz verde e cabelos prateados. Do orbe do cajado saem fogo, raio e gelo.',
    head: [0.56, 0.17], body: 0.53, facing: -1, scale: 1.0,
    eyes: [[0.5, 0.19, 0.03], [0.585, 0.172, 0.045]], color: '#6f8fe8',
    orb: [0.12, 0.13],
  },
  berserk: {
    id: 'berserk', kind: 'avatar', name: 'Reina Kurasaki', title: 'Berserk Velocista',
    desc: 'Loba de olhos azuis, armadura prateada e machado duplo. Tão rápida que a mesa só percebe depois.',
    head: [0.47, 0.2], body: 0.56, facing: -1, scale: 1.04,
    eyes: [[0.412, 0.28, 0.03], [0.51, 0.275, 0.045]], color: '#22c3d6',
  },
};

export const AVATAR_IDS = ['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk'];
export const BOT_IDS = ['brena', 'tovin', 'oren', 'leni', 'dalia', 'dara'];

const base = 'assets/characters/';
const images = {};

function load(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Carrega todos os sprites. Retorna { id: { seated, full, portrait } }. */
export async function loadCharacterImages() {
  await Promise.all(Object.keys(CHARACTERS).map(async (id) => {
    const [seated, full, portrait] = await Promise.all([
      load(`${base}${id}_seated.png`), load(`${base}${id}_full.png`), load(`${base}${id}_portrait.png`),
    ]);
    images[id] = { seated, full, portrait };
    // cor da pálpebra: amostra logo acima de cada olho (para piscar)
    const ch = CHARACTERS[id];
    if (seated && ch.eyes.length) {
      try {
        const c = document.createElement('canvas');
        c.width = seated.width; c.height = seated.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(seated, 0, 0);
        ch.lids = ch.eyes.map(([x, y]) => {
          const px = ctx.getImageData(Math.round(x * c.width), Math.round((y - 0.028) * c.height), 1, 1).data;
          return `rgb(${px[0]},${px[1]},${px[2]})`;
        });
      } catch { ch.lids = null; }
    }
  }));
  return images;
}

export function charImages(id) {
  return images[id] || null;
}

export function portraitURL(id) {
  return `${base}${id}_portrait.png`;
}

export function fullURL(id) {
  return `${base}${id}_full.png`;
}
