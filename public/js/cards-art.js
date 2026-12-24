// Arte das cartas em pixel art, gerada no próprio navegador (sem imagens externas).
// Cada jogador humano tem um baralho próprio, ligado ao seu avatar; a Dália e o Oren também; os outros bots usam o clássico.
import { drawCardHD } from './cards-hd.js';
import { drawText, hash2, vnoise } from './pixel.js';
import { GLYPHS } from './font-data.js';

export const RANKS = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
/** Valores do baralho completo, na ordem das sequências (T = 10): o Pife usa todos. */
export const RANKS_52 = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
export const SUIT_GLYPH = { o: '♦', e: '♠', c: '♥', p: '♣' };
export const SUIT_NAME = { o: 'Ouros', e: 'Espadas', c: 'Copas', p: 'Paus' };
export const RANK_NAME = { 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', T: '10', Q: 'Dama', J: 'Valete', K: 'Rei', A: 'Ás', 2: '2', 3: '3' };
export const MANILHA_NAME = { p: 'Zap', c: 'Copas', e: 'Espadilha', o: 'Pica-fumo' };

// ----------------------------------------------------------------- baralhos
export const DECKS = {
  normal: { id: 'normal', name: 'Clássico da taverna', desc: 'O baralho da casa.' },
  madeira: { id: 'madeira', name: 'Madeira encantada', desc: 'Cartas de madeira com inscrições que brilham como magia da natureza.' },
  rustico: { id: 'rustico', name: 'Rústico de campanha', desc: 'Cartas rústicas, gastas por muitas noites de acampamento.' },
  sangue: { id: 'sangue', name: 'Marcado de sangue', desc: 'Cartas comuns, levemente manchadas de sangue.' },
  metal: { id: 'metal', name: 'Lâminas de aço', desc: 'Cartas de metal com desenhos coloridos e bordas afiadas.' },
  sombra: { id: 'sombra', name: 'Tecidas de sombra', desc: 'Cartas feitas de escuridão viva: a fumaça escorre pelas bordas e as inscrições brilham pálidas no breu.' },
  violeta: { id: 'violeta', name: 'Arcano violeta', desc: 'Veludo roxo cortado por filetes de energia mágica; as inscrições brilham em violeta e magenta, e o verso traz uma dália de luz.' },
  luxo: { id: 'luxo', name: 'Reserva do taverneiro', desc: 'Papel de linho marfim, bordas de folha de ouro, tintas carmim e ébano e verso de veludo bordô com o cervo dourado.' },
  elemental: { id: 'elemental', name: 'Tríade elemental', desc: 'Páginas de grimório verde-musgo com a borda indo do fogo ao raio e ao gelo. Copas e ouros ardem em chamas, espadas são de gelo e paus estalam em relâmpago.' },
  alcateia: { id: 'alcateia', name: 'Aço da alcateia', desc: 'Couro azul-noite em moldura de aço rebitada, com tufos de pelo, marcas de garra e riscos de velocidade. As inscrições em prata e carmim deixam um rastro.' },
};
export const DECK_BY_BOT = { dalia: 'violeta', oren: 'luxo' };
export const DECK_BY_AVATAR = { elfo: 'madeira', guerreiro: 'rustico', lupina: 'sangue', cartomante: 'metal', andarilho: 'sombra', maga: 'elemental', berserk: 'alcateia' };
// baralhos escuros em que as inscrições são de luz (sem painel claro atrás das figuras)
const GLOW_DECKS = { madeira: true, sombra: true, violeta: true, elemental: true, alcateia: true };

/** Baralho usado por um assento (informação pública: depende só do personagem). */
export function deckForSeat(seat) {
  if (!seat) return 'normal';
  // personagens jogáveis sentados como bots usam o baralho deles
  if (seat.kind === 'bot') return DECK_BY_BOT[seat.botId] || DECK_BY_AVATAR[seat.botId] || 'normal';
  if (seat.kind !== 'human') return 'normal';
  return DECK_BY_AVATAR[seat.avatar] || 'normal';
}

/** Cores da magia da natureza por naipe (baralho de madeira). */
export const SUIT_GLOW = {
  p: { deep: [24, 92, 48], mid: [58, 190, 98], bright: [130, 255, 160], core: [228, 255, 232], css: '#62f08c' },
  c: { deep: [120, 22, 52], mid: [232, 70, 110], bright: [255, 140, 172], core: [255, 232, 240], css: '#ff6f9c' },
  o: { deep: [130, 84, 12], mid: [236, 168, 40], bright: [255, 214, 96], core: [255, 248, 214], css: '#ffc84a' },
  e: { deep: [24, 64, 130], mid: [64, 160, 236], bright: [130, 214, 255], core: [230, 248, 255], css: '#6cc8ff' },
};
const NATURE = SUIT_GLOW.p;

// ----------------------------------------------------------------- cores base
const RED = '#b3261e';
const BLACK = '#1f1a2e';
const INK = '#2b170c';
const PAPER = '#f2e3c2';
const PAPER2 = '#e7d3a8';
const GOLD = '#e0a83a';
const GOLD_D = '#9a6a1c';

export const SIZES = { lg: [44, 62], sm: [22, 30] };

const SMALL_SUIT = {
  c: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  o: ['..#..', '.###.', '#####', '.###.', '..#..'],
  e: ['..#..', '.###.', '#####', '..#..', '.###.'],
  p: ['.###.', '.###.', '#####', '#.#.#', '.###.'],
};

const suitColor = (s) => (s === 'c' || s === 'o' ? RED : BLACK);
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const rgb = (c, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);

function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function nextRank(r) {
  return RANKS[(RANKS.indexOf(r) + 1) % RANKS.length];
}

export function cardName(id, manilhaRank) {
  if (!id) return 'Carta coberta';
  const base = `${RANK_NAME[id[0]]} de ${SUIT_NAME[id[1]]}`;
  return manilhaRank && id[0] === manilhaRank ? `${base} — manilha (${MANILHA_NAME[id[1]]})` : base;
}

function glyph(ctx, ch, x, y, color, scale = 1) {
  drawText(ctx, ch, x, y, { color, scale });
}

function smallSuit(ctx, s, x, y, color) {
  const rows = SMALL_SUIT[s];
  ctx.fillStyle = color;
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 5; c++) if (rows[r][c] === '#') ctx.fillRect(x + c, y + r, 1, 1);
}

/** Silhueta da carta com cantos arredondados de 1 px. */
function silhouette(ctx, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(1, 0, w - 2, h);
  ctx.fillRect(0, 1, w, h - 2);
}

function rectLine(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
}

// =================================================================== superfícies
function surfacePaper(ctx, w, h, seed) {
  silhouette(ctx, w, h, INK);
  ctx.fillStyle = PAPER;
  ctx.fillRect(1, 1, w - 2, h - 2);
  ctx.fillStyle = PAPER2;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) if (hash2(x + seed, y * 7 + seed) > 0.93) ctx.fillRect(x, y, 1, 1);
  rectLine(ctx, 2, 2, w - 4, h - 4, '#d6bd8c');
}

function surfaceRustic(ctx, w, h, seed, rnd) {
  silhouette(ctx, w, h, '#3a2414');
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      let c = [214, 190, 142];
      const n = vnoise(x * 0.35 + seed % 97, y * 0.35) * 26 - 13;
      c = c.map((v) => v + n);
      if (hash2(x * 3 + seed, y * 5 + seed) > 0.86) c = c.map((v) => v - 18);
      if (edge < 4) c = mix(c, [150, 110, 64], (4 - edge) / 5);
      ctx.fillStyle = rgb(c);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // manchas de umidade
  for (let k = 0; k < 3; k++) {
    const cx = rnd() * w, cy = rnd() * h, r = (w > 30 ? 4 : 2) + rnd() * (w > 30 ? 6 : 3);
    ctx.fillStyle = 'rgba(130,90,44,0.16)';
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r && x > 1 && y > 1 && x < w - 2 && y < h - 2) ctx.fillRect(x, y, 1, 1);
    }
  }
  // moldura interna falhada
  ctx.fillStyle = '#7a5a36';
  const inset = w > 30 ? 2 : 2;
  for (let x = inset; x < w - inset; x++) {
    if (rnd() > 0.18) ctx.fillRect(x, inset, 1, 1);
    if (rnd() > 0.18) ctx.fillRect(x, h - inset - 1, 1, 1);
  }
  for (let y = inset; y < h - inset; y++) {
    if (rnd() > 0.18) ctx.fillRect(inset, y, 1, 1);
    if (rnd() > 0.18) ctx.fillRect(w - inset - 1, y, 1, 1);
  }
  // vinco de dobra
  const fy = Math.round(h * (0.45 + rnd() * 0.1));
  for (let x = 3; x < w - 3; x++) {
    if (rnd() < 0.8) { ctx.fillStyle = 'rgba(245,232,200,0.55)'; ctx.fillRect(x, fy, 1, 1); }
    if (rnd() < 0.8) { ctx.fillStyle = 'rgba(120,86,46,0.35)'; ctx.fillRect(x, fy + 1, 1, 1); }
  }
}

function surfaceWood(ctx, w, h, seed) {
  silhouette(ctx, w, h, '#1e1008');
  const pw = w > 30 ? 11 : 6;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const plank = Math.floor((x + (seed % 5)) / pw);
      const fx = ((x + (seed % 5)) % pw) / pw;
      const base = hash2(plank, seed % 31);
      const g = vnoise(x * 0.7 + plank * 13.1, y * 0.11 + (seed % 17));
      let c = mix([84, 50, 28], [124, 78, 42], base * 0.5 + g * 0.5);
      const ring = (g * 7) % 1;
      if (ring < 0.12) c = c.map((v) => v * 0.78);
      if (fx < 0.06) c = c.map((v) => v * 0.55);
      ctx.fillStyle = rgb(c);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // moldura entalhada
  rectLine(ctx, 1, 1, w - 2, h - 2, '#3e2414');
  rectLine(ctx, 2, 2, w - 4, h - 4, '#4a2c17');
  rectLine(ctx, 3, 3, w - 6, h - 6, w > 30 ? '#9a6a3a' : '#7a4e2c');
}

function surfaceMetal(ctx, w, h, seed, opts = {}) {
  const dark = !!opts.dark;
  silhouette(ctx, w, h, '#22262f');
  for (let y = 1; y < h - 1; y++) {
    const row = (hash2(y * 31, seed % 101) - 0.5) * 14;
    for (let x = 1; x < w - 1; x++) {
      let b = dark ? lerp(98, 62, y / h) : lerp(228, 150, y / h);
      b += row + (hash2(x >> 2, y + seed) - 0.5) * 5;
      const band = x + y * 0.6;
      if (band > w * 0.35 && band < w * 0.62) b += dark ? 12 : 26;
      ctx.fillStyle = rgb([b * 0.93, b * 0.96, b * 1.04]);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // bisel
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillRect(1, 1, w - 2, 1); ctx.fillRect(1, 1, 1, h - 2);
  ctx.fillStyle = dark ? '#1a1d24' : '#59606f';
  ctx.fillRect(1, h - 2, w - 2, 1); ctx.fillRect(w - 2, 1, 1, h - 2);
  // friso gravado
  const i = w > 30 ? 3 : 2;
  rectLine(ctx, i, i, w - 2 * i, h - 2 * i, dark ? '#2a2e38' : '#7a808f');
  ctx.fillStyle = dark ? 'rgba(180,190,210,0.35)' : 'rgba(250,252,255,0.8)';
  ctx.fillRect(i + 1, i + 1, w - 2 * i - 2, 1);
}

/**
 * Escuridão viva: fumaça violeta girando sobre o breu e bordas que se
 * desfazem em fiapos (alfa irregular), em vez de um contorno limpo.
 */
function surfaceShadow(ctx, w, h, seed) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const so = (seed % 997) * 0.37;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      // fumaça: ruído deformado por outro ruído (redemoinhos)
      const warp = vnoise(x * 0.09 + so, y * 0.07) * 4;
      const n = vnoise(x * 0.16 + warp + so, y * 0.1 - warp * 0.5);
      const n2 = vnoise(x * 0.45 + 40 + so, y * 0.32 + so);
      let k = Math.max(0, n * 1.25 - 0.45) + n2 * 0.12;
      // um pouco mais claro no meio, mais fundo perto das bordas
      const cxn = Math.abs(x / (w - 1) - 0.5) * 2, cyn = Math.abs(y / (h - 1) - 0.5) * 2;
      k *= 1 - 0.45 * Math.max(cxn, cyn) ** 2;
      const c = mix([9, 6, 15], [58, 44, 92], Math.min(1, k));
      let a = 255;
      if (edge <= 2) {
        // borda esfarrapada: fiapos de fumaça escapando
        const r = hash2(x * 7 + seed, y * 13 + (seed >> 3));
        const lim = [0.6, 0.3, 0.1][edge];
        if (r < lim) a = edge === 0 ? 0 : edge === 1 ? 90 : 170;
        else if (edge === 0) a = 200;
      }
      // cantos arredondados
      if ((x < 2 || x > w - 3) && (y < 2 || y > h - 3) && edge === 0) a = 0;
      d[i] = edge === 0 ? c[0] * 0.5 : c[0];
      d[i + 1] = edge === 0 ? c[1] * 0.5 : c[1];
      d[i + 2] = edge === 0 ? c[2] * 0.6 : c[2];
      d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Arcano violeta: veludo roxo com filetes de energia (curvas de nível de um
 * ruído) e faíscas; borda com aro luminoso e gemas nos cantos.
 */
function surfaceViolet(ctx, w, h, seed) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const so = (seed % 991) * 0.31;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const t = (x / w + y / h) / 2;
      let c = mix([30, 8, 54], [64, 18, 104], t);
      const n = vnoise(x * 0.13 + so, y * 0.13 - so);
      c = c.map((v) => v + (n - 0.5) * 22);
      // filetes de energia: onde o ruído cruza um nível
      const e = vnoise(x * 0.09 + so * 1.7, y * 0.07 + 11);
      const dist = Math.abs(((e * 5) % 1) - 0.5);
      if (dist < 0.04) c = mix(c, [150, 84, 230], 0.6);
      else if (dist < 0.08) c = mix(c, [120, 56, 200], 0.25);
      if (hash2(x * 5 + seed, y * 9 + seed) > 0.993) c = [236, 210, 255];
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      let a = 255;
      if (edge === 0) c = [16, 4, 32];
      else if (edge === 1) c = mix([199, 125, 255], [255, 122, 224], hash2(x, y) * 0.5);
      if (edge === 0 && (x < 1 || x > w - 2) && (y < 1 || y > h - 2)) a = 0;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  // gemas nos cantos
  ctx.fillStyle = '#ff7ae0';
  for (const [x, y] of [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]]) ctx.fillRect(x, y, 1, 1);
}

/** Tinta de energia violeta: magenta nos naipes vermelhos, lilás nos pretos. */
export const VIOLET_INK = {
  red: { deep: [92, 10, 72], mid: [255, 74, 200], bright: [255, 156, 236], core: [255, 238, 252] },
  dark: { deep: [52, 22, 112], mid: [172, 112, 255], bright: [222, 192, 255], core: [252, 246, 255] },
};
const violetPal = (suit) => (suit === 'c' || suit === 'o' ? VIOLET_INK.red : VIOLET_INK.dark);

/** Reserva do taverneiro: marfim de linho, folha de ouro na borda e filete carmim. */
function surfaceLuxury(ctx, w, h, seed) {
  silhouette(ctx, w, h, '#3a1a08');
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      let c;
      if (edge === 1) {
        // folha de ouro com brilho diagonal
        const shine = Math.max(0, 1 - Math.abs(((x - y + 200) % 24) - 12) / 4);
        c = mix([196, 146, 48], [255, 240, 168], shine * 0.8 + (hash2(x + seed, y) > 0.8 ? 0.2 : 0));
      } else {
        c = [248, 241, 222];
        if ((x + y) % 2 === 0 && hash2(x * 3 + seed, y) > 0.55) c = [240, 230, 205]; // trama de linho
        if (hash2(x * 11 + seed, y * 7) > 0.992) c = [232, 220, 192];
      }
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // filete carmim fino, interrompido nos cantos para não cruzar os índices
  const lg = w > 30;
  const m = lg ? 3 : 2, gx = lg ? 9 : 6, gy = lg ? 13 : 9;
  ctx.fillStyle = '#8e1426';
  ctx.fillRect(gx, m, w - 2 * gx, 1); ctx.fillRect(gx, h - 1 - m, w - 2 * gx, 1);
  ctx.fillRect(m, gy, 1, h - 2 * gy); ctx.fillRect(w - 1 - m, gy, 1, h - 2 * gy);
  // losangos de ouro no meio de cada lado
  ctx.fillStyle = '#c99a32';
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  for (const [x, y] of [[cx, m], [cx, h - 1 - m], [m, cy], [w - 1 - m, cy]]) {
    ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3);
  }
}

/** Tintas de luxo: carmim profundo e ébano, com brilho de ouro nas figuras. */
function luxuryInk(ctx, ink, w, h) {
  const src = ink.getContext('2d').getImageData(0, 0, w, h);
  const s = src.data;
  for (let i = 0; i < s.length; i += 4) {
    if (s[i + 3] < 40) continue;
    const r = s[i], g = s[i + 1], b = s[i + 2];
    if (r > 140 && g < 90 && b < 90) { s[i] = 150; s[i + 1] = 14; s[i + 2] = 36; }
    else if (r < 70 && g < 70 && b < 90) { s[i] = 22; s[i + 1] = 16; s[i + 2] = 26; }
    else if (r > 200 && g > 140 && b < 110) { s[i] = 232; s[i + 1] = 184; s[i + 2] = 72; }
  }
  const tmp = canvas(w, h);
  tmp.getContext('2d').putImageData(src, 0, 0);
  ctx.drawImage(tmp, 0, 0);
}

/** Fiapos de fumaça subindo pela carta (camada clara e translúcida). */
function shadowWisps(ctx, w, h, rnd, lg) {
  const n = lg ? 3 : 1;
  for (let k = 0; k < n; k++) {
    let x = 3 + rnd() * (w - 6);
    const amp = 1.5 + rnd() * 2.5, freq = 0.12 + rnd() * 0.12, ph = rnd() * 6;
    const len = h * (0.35 + rnd() * 0.35);
    for (let t = 0; t < len; t++) {
      const y = h - 2 - t;
      const xx = Math.round(x + Math.sin(t * freq + ph) * amp * (t / len + 0.4));
      if (xx < 1 || xx >= w - 1) continue;
      const fade = 1 - t / len;
      ctx.fillStyle = `rgba(150,130,210,${0.32 * fade})`;
      ctx.fillRect(xx, y, 1, 1);
      if (t % 3 === 0) { ctx.fillStyle = `rgba(110,90,170,${0.2 * fade})`; ctx.fillRect(xx + 1, y, 1, 1); }
    }
  }
}

/** Tinta das sombras: luz pálida saindo do breu (carmim nos naipes vermelhos, lavanda nos pretos). */
export const SHADOW_INK = {
  red: { deep: [64, 10, 28], mid: [196, 48, 92], bright: [255, 128, 156], core: [255, 228, 236] },
  dark: { deep: [28, 22, 66], mid: [118, 106, 204], bright: [206, 200, 255], core: [246, 244, 255] },
};
const shadowPal = (suit) => (suit === 'c' || suit === 'o' ? SHADOW_INK.red : SHADOW_INK.dark);

// ------------------------------------------------------------------- Tríade elemental (Elsa Sylwood)
/** Cada naipe é um elemento: copas é fogo, ouros é brasa dourada, espadas é gelo e paus é relâmpago. */
export const ELEMENT_CSS = { c: '#ff7a2a', o: '#ffc040', e: '#7ad0ff', p: '#a88cff' };
export const ELEMENT_INK = {
  c: { deep: [110, 20, 8], mid: [255, 96, 36], bright: [255, 168, 72], core: [255, 240, 200] },
  o: { deep: [120, 64, 6], mid: [255, 176, 40], bright: [255, 222, 110], core: [255, 250, 220] },
  e: { deep: [16, 70, 110], mid: [96, 200, 255], bright: [176, 232, 255], core: [240, 252, 255] },
  p: { deep: [44, 24, 120], mid: [150, 116, 255], bright: [200, 180, 255], core: [246, 240, 255] },
};
const EL_FIRE = [255, 140, 50], EL_BOLT = [150, 116, 255], EL_ICE = [110, 210, 255];
/** Cor da borda numa altura da carta: fogo em cima, raio no meio, gelo embaixo. */
const elementAt = (t) => (t < 0.5 ? mix(EL_FIRE, EL_BOLT, t * 2) : mix(EL_BOLT, EL_ICE, (t - 0.5) * 2));

/**
 * Página de grimório verde-musgo (a cor do capuz dela). A borda vai do fogo ao raio e ao gelo,
 * e o fundo ganha o clima do elemento do naipe: brasas subindo, geada nos cantos ou estalos de raio.
 */
function surfaceElemental(ctx, w, h, seed, suit = null) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const so = (seed % 977) * 0.37;
  const warm = suit === 'c' || suit === 'o';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const ty = y / (h - 1);
      let c = mix([13, 26, 23], [22, 44, 37], (x / w + ty) / 2);
      const n = vnoise(x * 0.16 + so, y * 0.16 - so);
      c = c.map((v) => v + (n - 0.5) * 16);
      if (warm) {
        // brasas: o calor sobe de baixo em línguas irregulares
        const lick = (ty - 0.62) / 0.38 + (vnoise(x * 0.32 + so, y * 0.2 + so) - 0.5) * 0.55;
        if (lick > 0) c = mix(c, suit === 'o' ? [150, 88, 12] : [150, 44, 12], Math.min(0.5, lick * 0.55));
      } else if (suit === 'e') {
        // geada: cristais claros crescendo dos cantos
        const corner = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y);
        const frost = 1 - corner / (9 + vnoise(x * 0.5 + so, y * 0.5) * 7);
        if (frost > 0) c = mix(c, [176, 228, 250], Math.min(0.42, frost * 0.5));
      } else if (suit === 'p') {
        // estalos: filetes roxo-azulados onde o ruído cruza um nível
        const e = vnoise(x * 0.11 + so * 1.3, y * 0.08 + 7);
        const dist = Math.abs(((e * 4) % 1) - 0.5);
        if (dist < 0.03) c = mix(c, [112, 92, 214], 0.3);
      }
      // faíscas: pontinhos da cor do elemento daquela altura
      if (hash2(x * 7 + seed, y * 11 + seed) > 0.992) c = mix(elementAt(ty), [255, 255, 255], 0.3);
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      let a = 255;
      if (edge === 0) c = [6, 12, 12];
      else if (edge === 1) c = mix(elementAt(ty), [255, 255, 255], hash2(x, y) * 0.25);
      if (edge === 0 && (x < 1 || x > w - 2) && (y < 1 || y > h - 2)) a = 0;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  // gemas nos cantos, uma de cada elemento
  for (const [x, y, c] of [[2, 2, EL_FIRE], [w - 3, 2, EL_FIRE], [2, h - 3, EL_ICE], [w - 3, h - 3, EL_ICE]]) { ctx.fillStyle = rgb(mix(c, [255, 255, 255], 0.45)); ctx.fillRect(x, y, 1, 1); }
}

// ------------------------------------------------------------------- Aço da alcateia (Reina Kurasaki)
/** Prata fria nos naipes pretos e carmim vivo nos vermelhos, sobre o couro azul-noite. */
export const PACK_INK = {
  red: { deep: [96, 14, 22], mid: [232, 62, 68], bright: [255, 132, 124], core: [255, 236, 230] },
  dark: { deep: [58, 78, 108], mid: [172, 198, 228], bright: [224, 238, 252], core: [255, 255, 255] },
};
const packPal = (suit) => (suit === 'c' || suit === 'o' ? PACK_INK.red : PACK_INK.dark);

/**
 * Couro azul-noite (o tecido dela) dentro de uma moldura de aço rebitada (a armadura), com
 * tufos de pelo junto às bordas, três marcas de garra e riscos de velocidade atravessando.
 */
function surfaceSteelFur(ctx, w, h, seed, lg, claws = true) {
  silhouette(ctx, w, h, '#0c1018');
  const f = lg ? 2 : 1; // espessura da moldura
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let c = mix([20, 32, 58], [32, 52, 90], y / h);
      const k = ((x + y) % 4 === 0 ? 7 : 0) + ((x - y + 400) % 4 === 0 ? -5 : 0) + (hash2(x + seed, y * 3 + seed) - 0.5) * 8;
      c = c.map((v) => v + k);
      ctx.fillStyle = rgb(c);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // riscos de velocidade: traços horizontais que somem para a esquerda
  const rs = rng(seed ^ 0x51ed);
  const lines = lg ? 9 : 4;
  for (let k = 0; k < lines; k++) {
    const y = f + 2 + Math.floor(rs() * (h - 2 * f - 4));
    const len = (lg ? 7 : 4) + Math.floor(rs() * (lg ? 14 : 6));
    const x1 = f + 2 + len + Math.floor(rs() * Math.max(1, w - 2 * f - 4 - len));
    for (let t = 0; t < len; t++) {
      ctx.fillStyle = `rgba(120,190,240,${0.34 * (1 - t / len)})`;
      ctx.fillRect(x1 - t, y, 1, 1);
    }
  }
  if (lg && claws) {
    // marcas de garra: três rasgos paralelos na diagonal
    for (let k = 0; k < 3; k++) {
      const x0 = 30 + k * 4, y0 = 17 + k;
      for (let t = 0; t < 17; t++) {
        const x = x0 - Math.round(t * 0.55), y = y0 + t;
        const a = Math.sin((t / 16) * Math.PI);
        ctx.fillStyle = `rgba(150,200,240,${0.3 * a})`; ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = `rgba(6,10,20,${0.45 * a})`; ctx.fillRect(x + 1, y, 1, 1);
      }
    }
  }
  // moldura de aço com bisel: clara em cima e à esquerda, escura embaixo e à direita
  for (let k = 0; k < f; k++) {
    const o = 1 + k;
    const hi = k === 0 ? '#e2e8f2' : '#aab4c6', lo = k === 0 ? '#6c7688' : '#48505f';
    ctx.fillStyle = hi; ctx.fillRect(o, o, w - 2 * o, 1); ctx.fillRect(o, o, 1, h - 2 * o);
    ctx.fillStyle = lo; ctx.fillRect(o, h - 1 - o, w - 2 * o, 1); ctx.fillRect(w - 1 - o, o, 1, h - 2 * o);
  }
  if (lg) {
    // rebites nos cantos
    for (const [x, y] of [[3, 3], [w - 5, 3], [3, h - 5], [w - 5, h - 5]]) {
      ctx.fillStyle = '#2a303c'; ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = '#f4f8ff'; ctx.fillRect(x, y, 1, 1);
    }
  }
  // tufos de pelo junto à moldura, em cima e embaixo
  const FUR = ['#a8aab8', '#6e7084', '#474a5a', '#8c8ea0'];
  for (let x = f + 1 + (lg ? 3 : 0); x < w - f - 1 - (lg ? 3 : 0); x++) {
    const tall = lg ? 1 + Math.floor(hash2(x * 13, seed % 89) * 3) : 1;
    for (let t = 0; t < tall; t++) {
      ctx.fillStyle = FUR[(x + t * 2 + (hash2(x, t + seed) > 0.5 ? 1 : 0)) % FUR.length];
      ctx.fillRect(x, f + 1 + t, 1, 1);
      ctx.fillRect(w - 1 - x, h - f - 2 - t, 1, 1);
    }
  }
}

/** Tinta veloz: cada traço deixa um vulto para a direita, como se a carta ainda estivesse em movimento. */
function swiftInk(ctx, ink, fig, w, h, suit, rnd, lg) {
  const pal = packPal(suit);
  const trail = canvas(w, h);
  const tc = trail.getContext('2d');
  tc.drawImage(ink, 0, 0);
  tc.globalCompositeOperation = 'source-in';
  tc.fillStyle = rgb(pal.mid);
  tc.fillRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(2, 2, w - 4, h - 4); ctx.clip();
  const steps = lg ? [[1, 0.3], [2, 0.17], [3, 0.08]] : [[1, 0.22]];
  for (const [dx, a] of steps) { ctx.globalAlpha = a; ctx.drawImage(trail, dx, 0); }
  ctx.restore();
  if (fig) magicInk(ctx, fig, w, h, pal, rnd, 0.4, 'tone');
  magicInk(ctx, ink, w, h, pal, rnd, 0.45);
}

// =================================================================== inscrições
const PIPS = {
  2: [[18, 12], [18, 42]],
  3: [[18, 12], [18, 27], [18, 42]],
  4: [[11, 12], [26, 12], [11, 42], [26, 42]],
  5: [[11, 12], [26, 12], [18, 27], [11, 42], [26, 42]],
  6: [[11, 12], [26, 12], [11, 27], [26, 27], [11, 42], [26, 42]],
  7: [[11, 12], [26, 12], [18, 19], [11, 27], [26, 27], [11, 42], [26, 42]],
};

function courtFigure(ctx, rank, suit, x0, y0) {
  // metade superior de uma figura (desenhada e depois espelhada a 180°)
  const cloth = suitColor(suit) === RED ? '#b3261e' : '#2e3a6e';
  const clothD = suitColor(suit) === RED ? '#7a1712' : '#1c2448';
  const skin = '#e9b48a', skinD = '#c98e66', hair = rank === 'Q' ? '#c9822b' : '#6b3a1f';
  const cx = x0 + 13;
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  R(cx - 10, y0 + 15, 20, 7, cloth);
  R(cx - 10, y0 + 15, 20, 1, clothD);
  R(cx - 1, y0 + 15, 2, 7, GOLD);
  if (rank === 'Q') { R(cx - 5, y0 + 14, 10, 2, '#fff4dc'); }
  R(cx - 2, y0 + 12, 4, 3, skinD);
  R(cx - 4, y0 + 5, 8, 8, skin);
  R(cx - 4, y0 + 12, 8, 1, skinD);
  R(cx - 2, y0 + 8, 1, 1, INK);
  R(cx + 1, y0 + 8, 1, 1, INK);
  R(cx - 1, y0 + 10, 2, 1, '#a8503a');
  if (rank === 'K') {
    R(cx - 4, y0 + 10, 8, 3, hair);
    R(cx - 1, y0 + 10, 2, 1, '#a8503a');
    R(cx - 5, y0 + 2, 10, 3, GOLD);
    R(cx - 5, y0 + 0, 2, 2, GOLD); R(cx - 1, y0 + 0, 2, 2, GOLD); R(cx + 3, y0 + 0, 2, 2, GOLD);
    R(cx - 1, y0 + 3, 2, 1, '#d1342b');
    R(cx + 7, y0 + 6, 1, 16, GOLD_D); R(cx + 6, y0 + 4, 3, 3, GOLD);
  } else if (rank === 'Q') {
    R(cx - 5, y0 + 4, 2, 11, hair); R(cx + 3, y0 + 4, 2, 11, hair); R(cx - 4, y0 + 4, 8, 2, hair);
    R(cx - 3, y0 + 2, 6, 2, GOLD); R(cx - 1, y0 + 1, 2, 1, GOLD);
    R(cx - 8, y0 + 17, 3, 3, '#d1342b'); R(cx - 7, y0 + 20, 1, 2, '#3f7a3a');
  } else {
    R(cx - 5, y0 + 3, 10, 3, cloth); R(cx - 4, y0 + 2, 7, 1, cloth);
    R(cx + 4, y0 + 0, 2, 4, '#fff4dc'); R(cx + 5, y0 - 1, 1, 2, GOLD);
    R(cx - 4, y0 + 5, 8, 1, hair);
    R(cx - 9, y0 + 8, 1, 14, '#c7c7d6'); R(cx - 10, y0 + 15, 3, 1, GOLD_D);
  }
}

function inscriptionsLg(ctx, id, w, h, deck, figCtx = null, L = {}) {
  const rank = id[0], suit = id[1];
  const col = suitColor(suit);
  const ic = L.idx || ctx;
  const corner = () => {
    glyph(ic, rank, 4, 4, col);
    smallSuit(ic, suit, 4, 13, col);
  };
  corner();
  ic.save(); ic.translate(w, h); ic.rotate(Math.PI); corner(); ic.restore();
  const sg = SUIT_GLYPH[suit];
  if (PIPS[rank]) {
    for (const [x, y] of PIPS[rank]) {
      if (y > 30) { ctx.save(); ctx.translate(x + 7, y + 7); ctx.rotate(Math.PI); glyph(ctx, sg, 0, 0, col); ctx.restore(); }
      else glyph(ctx, sg, x, y, col);
    }
  } else if (rank === 'A') {
    ctx.fillStyle = GOLD;
    ctx.fillRect(12, 18, 20, 1); ctx.fillRect(12, 44, 20, 1);
    ctx.fillRect(21, 15, 2, 2); ctx.fillRect(21, 46, 2, 2);
    glyph(ctx, sg, 12, 21, col, 3);
  } else {
    if (!GLOW_DECKS[deck]) {
      const panel = deck === 'rustico' ? (col === RED ? '#e6c3a6' : '#cbc6c8') : deck === 'luxo' ? (col === RED ? '#f4e2c4' : '#e6e2d4') : col === RED ? '#f6d7c8' : '#d9ddf0';
      const pc = L.panel || ctx;
      pc.fillStyle = panel;
      pc.fillRect(9, 9, 26, 44);
    }
    const fc = figCtx || ctx;
    for (const flip of [false, true]) {
      fc.save();
      if (flip) { fc.translate(w, h); fc.rotate(Math.PI); }
      fc.beginPath(); fc.rect(9, 9, 26, 22); fc.clip();
      courtFigure(fc, rank, suit, 9, 10);
      fc.restore();
    }
    ctx.fillStyle = GOLD_D;
    ctx.fillRect(9, 31, 26, 1);
    rectLine(ctx, 8, 8, 28, 46, GOLD);
    smallSuit(ic, suit, 28, 11, col);
  }
}

function inscriptionsSm(ctx, id, L = {}) {
  const rank = id[0], suit = id[1];
  const col = suitColor(suit);
  const ic = L.idx || ctx;
  glyph(ic, rank, 3, 3, col);
  smallSuit(ic, suit, 3, 12, col);
  glyph(ctx, SUIT_GLYPH[suit], 12, 19, col);
  if (rank === 'K' || rank === 'Q' || rank === 'J') {
    ctx.fillStyle = GOLD;
    ctx.fillRect(11, 4, 8, 2); ctx.fillRect(11, 3, 1, 1); ctx.fillRect(14, 3, 2, 1); ctx.fillRect(18, 3, 1, 1);
  }
}

// =================================================================== tinta por baralho
/** Brilho mágico: recolore a camada e cria um halo em volta de cada traço. */
function magicInk(ctx, ink, w, h, pal, rnd, strength = 1, mode = 'bright') {
  const src = ink.getContext('2d').getImageData(0, 0, w, h).data;
  const out = new ImageData(w, h);
  const d = out.data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (src[i * 4 + 3] > 40) mask[i] = 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i]) {
        const L = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11);
        let c;
        if (mode === 'tone') {
          // figuras: mantém o desenho (contornos escuros, áreas claras brilhantes)
          c = L < 60 ? mix(pal.deep, pal.mid, L / 60) : mix(pal.mid, pal.core, Math.min(1, (L - 60) / 170));
        } else {
          c = mix(pal.mid, pal.bright, 0.55 + 0.45 * (L / 255));
          if (L > 200 || rnd() < 0.05) c = mix(c, pal.core, 0.55);
        }
        d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
        continue;
      }
      let near = 0;
      for (let dy = -2; dy <= 2 && near < 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !mask[yy * w + xx]) continue;
          near = Math.max(near, Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? 2 : 1);
        }
      }
      if (near) {
        const a = (near === 2 ? 0.5 : 0.2) * strength;
        d[i * 4] = pal.mid[0]; d[i * 4 + 1] = pal.mid[1]; d[i * 4 + 2] = pal.mid[2]; d[i * 4 + 3] = a * 255;
      }
    }
  }
  const tmp = canvas(w, h);
  tmp.getContext('2d').putImageData(out, 0, 0);
  ctx.drawImage(tmp, 0, 0);
}

/** Tinta desbotada e falhada (baralho rústico). */
function worn(ctx, ink, w, h, rnd) {
  const ic = ink.getContext('2d');
  const img = ic.getImageData(0, 0, w, h);
  const d = img.data;
  const fade = [128, 96, 60];
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] < 40) continue;
    if (rnd() < 0.08) { d[i * 4 + 3] = 0; continue; }
    const c = mix([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], fade, 0.28 + rnd() * 0.12);
    d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2];
  }
  ic.putImageData(img, 0, 0);
  ctx.drawImage(ink, 0, 0);
}

/** Gravação no metal: sombra acima e reflexo abaixo de cada traço. */
function engraved(ctx, ink, w, h) {
  const tint = (color) => {
    const t = canvas(w, h);
    const tc = t.getContext('2d');
    tc.drawImage(ink, 0, 0);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = color;
    tc.fillRect(0, 0, w, h);
    return t;
  };
  ctx.drawImage(tint('rgba(255,255,255,0.75)'), 0, 1);
  ctx.drawImage(tint('rgba(20,24,34,0.45)'), 0, -1);
  ctx.drawImage(ink, 0, 0);
}

// =================================================================== detalhes
function rusticWear(ctx, w, h, rnd, lg) {
  // arranhões
  const scratches = lg ? 3 : 1;
  for (let k = 0; k < scratches; k++) {
    let x = 4 + rnd() * (w - 8), y = 4 + rnd() * (h - 8);
    const dx = rnd() < 0.5 ? 1 : -1, len = (lg ? 4 : 2) + rnd() * (lg ? 7 : 3);
    ctx.fillStyle = k === 0 ? 'rgba(96,64,32,0.4)' : 'rgba(252,242,218,0.6)';
    for (let i = 0; i < len; i++) { ctx.fillRect(Math.round(x), Math.round(y), 1, 1); x += dx; y += 0.6 + rnd() * 0.5; }
  }
  // marca de caneca
  if (lg && rnd() < 0.55) {
    const cx = 10 + rnd() * (w - 20), cy = 18 + rnd() * (h - 36), r = 5 + rnd() * 4;
    ctx.fillStyle = 'rgba(140,96,48,0.35)';
    for (let a = 0; a < Math.PI * 2 * 0.75; a += 0.12) ctx.fillRect(Math.round(cx + Math.cos(a + rnd() * 0.05) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
  // lascas nas bordas e cantos
  const chips = lg ? 4 + Math.floor(rnd() * 3) : 2;
  for (let k = 0; k < chips; k++) {
    const side = Math.floor(rnd() * 4);
    const t = rnd();
    const x = side === 0 ? 0 : side === 1 ? w - 1 : Math.round(2 + t * (w - 4));
    const y = side === 2 ? 0 : side === 3 ? h - 1 : Math.round(2 + t * (h - 4));
    ctx.clearRect(x, y, 1, 1);
    if (rnd() < 0.5) ctx.clearRect(side === 0 ? 1 : side === 1 ? w - 2 : x + 1, side === 2 ? 1 : side === 3 ? h - 2 : y, 1, 1);
  }
  for (const [x, y] of [[1, 0], [0, 1], [w - 2, 0], [w - 1, 1], [0, h - 2], [1, h - 1], [w - 1, h - 2], [w - 2, h - 1]]) if (rnd() < 0.5) ctx.clearRect(x, y, 1, 1);
}

function metalEdges(ctx, w, h, rnd, lg) {
  const k = lg ? 3 : 2;
  // cantos chanfrados: pontas retas, como a ponta de uma lâmina
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k - i; j++) {
      ctx.clearRect(i, j, 1, 1); ctx.clearRect(w - 1 - i, j, 1, 1);
      ctx.clearRect(i, h - 1 - j, 1, 1); ctx.clearRect(w - 1 - i, h - 1 - j, 1, 1);
    }
  }
  // fio da lâmina: linha contínua e reta na borda (luz em cima/esquerda)
  const edgeHi = '#f6f9ff', edgeLo = '#c9d0de';
  ctx.fillStyle = edgeHi;
  ctx.fillRect(k, 0, w - 2 * k, 1);
  ctx.fillRect(0, k, 1, h - 2 * k);
  ctx.fillStyle = edgeLo;
  ctx.fillRect(k, h - 1, w - 2 * k, 1);
  ctx.fillRect(w - 1, k, 1, h - 2 * k);
  // chanfro (bisel da afiação) logo atrás do fio
  ctx.fillStyle = 'rgba(70,78,94,0.85)';
  ctx.fillRect(k, 1, w - 2 * k, 1); ctx.fillRect(1, k, 1, h - 2 * k);
  ctx.fillStyle = 'rgba(52,58,72,0.9)';
  ctx.fillRect(k, h - 2, w - 2 * k, 1); ctx.fillRect(w - 2, k, 1, h - 2 * k);
  // diagonais das pontas
  for (let i = 0; i <= k; i++) {
    ctx.fillStyle = edgeHi;
    ctx.fillRect(i, k - i, 1, 1);
    ctx.fillRect(w - 1 - i, k - i, 1, 1);
    ctx.fillStyle = edgeLo;
    ctx.fillRect(i, h - 1 - (k - i), 1, 1);
    ctx.fillRect(w - 1 - i, h - 1 - (k - i), 1, 1);
  }
  // reflexo correndo pelo fio superior e lateral
  ctx.fillStyle = '#ffffff';
  const run = Math.round(w * (0.25 + rnd() * 0.3));
  ctx.fillRect(run, 0, lg ? 6 : 3, 1);
  ctx.fillRect(0, Math.round(h * (0.3 + rnd() * 0.3)), 1, lg ? 7 : 3);
  // brilho em estrela
  const gx = Math.round(w - k - 3 - rnd() * 4), gy = Math.round(k + 2 + rnd() * 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(gx, gy, 1, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(gx - 1, gy, 1, 1); ctx.fillRect(gx + 1, gy, 1, 1); ctx.fillRect(gx, gy - 1, 1, 1); ctx.fillRect(gx, gy + 1, 1, 1);
}

const LEAF = ['.##', '###', '##.'];
function woodLeaves(ctx, w, h, pal, lg) {
  const ink = canvas(w, h);
  const ic = ink.getContext('2d');
  ic.fillStyle = '#fff';
  const put = (x0, y0, flip) => LEAF.forEach((row, r) => [...row].forEach((c, q) => { if (c === '#') ic.fillRect(x0 + (flip ? 2 - q : q), y0 + r, 1, 1); }));
  if (lg) {
    put(w - 9, 4, false); put(w - 12, 6, true);
    put(5, h - 7, true); put(8, h - 9, false);
    // gavinha ao longo da moldura
    for (let y = 9; y < 20; y++) ic.fillRect(w - 5 + Math.round(Math.sin(y * 0.8)), y, 1, 1);
    for (let y = h - 20; y < h - 9; y++) ic.fillRect(4 + Math.round(Math.sin(y * 0.8)), y, 1, 1);
  } else {
    put(w - 6, 3, false);
    put(3, h - 6, true);
  }
  magicInk(ctx, ink, w, h, pal, () => 0.5, 0.8);
}

function manilhaMark(ctx, w, h, lg) {
  ctx.fillStyle = '#ffd24a';
  ctx.fillRect(1, 0, w - 2, 1); ctx.fillRect(1, h - 1, w - 2, 1); ctx.fillRect(0, 1, 1, h - 2); ctx.fillRect(w - 1, 1, 1, h - 2);
  ctx.fillStyle = '#f3b52a';
  ctx.fillRect(1, 1, w - 2, 1); ctx.fillRect(1, h - 2, w - 2, 1); ctx.fillRect(1, 1, 1, h - 2); ctx.fillRect(w - 2, 1, 1, h - 2);
  if (lg) {
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(w - 8, 3, 3, 3); ctx.fillRect(w - 7, 2, 1, 5); ctx.fillRect(w - 9, 4, 5, 1);
  }
}

// =================================================================== frente
function drawFace(ctx, id, w, h, size, manilha, deck) {
  const lg = size === 'lg';
  const suit = id[1];
  const seed = strHash(`${id}|${deck}|${size}`);
  const rnd = rng(seed);
  if (deck === 'madeira') surfaceWood(ctx, w, h, seed);
  else if (deck === 'rustico') surfaceRustic(ctx, w, h, seed, rnd);
  else if (deck === 'metal') surfaceMetal(ctx, w, h, seed);
  else if (deck === 'sombra') surfaceShadow(ctx, w, h, seed);
  else if (deck === 'violeta') surfaceViolet(ctx, w, h, seed);
  else if (deck === 'luxo') surfaceLuxury(ctx, w, h, seed);
  else if (deck === 'elemental') surfaceElemental(ctx, w, h, seed, suit);
  else if (deck === 'alcateia') surfaceSteelFur(ctx, w, h, seed, lg);
  else surfacePaper(ctx, w, h, seed % 1000);

  if (deck === 'sombra') shadowWisps(ctx, w, h, rnd, lg);
  const ink = canvas(w, h);
  const ic = ink.getContext('2d');
  const fig = GLOW_DECKS[deck] && lg ? canvas(w, h) : null;
  if (lg) inscriptionsLg(ic, id, w, h, deck, fig ? fig.getContext('2d') : null); else inscriptionsSm(ic, id);
  if (deck === 'madeira') {
    if (fig) magicInk(ctx, fig, w, h, SUIT_GLOW[suit], rnd, 0.7, 'tone');
    magicInk(ctx, ink, w, h, SUIT_GLOW[suit], rnd);
  }
  else if (deck === 'sombra') {
    if (fig) magicInk(ctx, fig, w, h, shadowPal(suit), rnd, 0.6, 'tone');
    magicInk(ctx, ink, w, h, shadowPal(suit), rnd, 0.9);
  }
  else if (deck === 'violeta') {
    if (fig) magicInk(ctx, fig, w, h, violetPal(suit), rnd, 0.75, 'tone');
    magicInk(ctx, ink, w, h, violetPal(suit), rnd, 1);
  }
  else if (deck === 'elemental') {
    if (fig) magicInk(ctx, fig, w, h, ELEMENT_INK[suit], rnd, 0.7, 'tone');
    magicInk(ctx, ink, w, h, ELEMENT_INK[suit], rnd, 0.9);
  }
  else if (deck === 'alcateia') swiftInk(ctx, ink, fig, w, h, suit, rnd, lg);
  else if (deck === 'rustico') worn(ctx, ink, w, h, rnd);
  else if (deck === 'metal') engraved(ctx, ink, w, h);
  else if (deck === 'luxo') luxuryInk(ctx, ink, w, h);
  else ctx.drawImage(ink, 0, 0);

  if (deck === 'madeira') woodLeaves(ctx, w, h, SUIT_GLOW[suit], lg);
  if (manilha) manilhaMark(ctx, w, h, lg);
  if (deck === 'rustico') rusticWear(ctx, w, h, rnd, lg);
  if (deck === 'metal') metalEdges(ctx, w, h, rnd, lg);
}

// =================================================================== verso
function drawBackClassic(ctx, w, h, size) {
  silhouette(ctx, w, h, INK);
  ctx.fillStyle = '#6e1a1a';
  ctx.fillRect(1, 1, w - 2, h - 2);
  ctx.fillStyle = '#521010';
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) if (((x + y) % 6 === 0) || ((x - y + 600) % 6 === 0)) ctx.fillRect(x, y, 1, 1);
  ctx.fillStyle = GOLD_D;
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) if ((x + y) % 6 === 0 && (x - y + 600) % 6 === 0) ctx.fillRect(x, y, 1, 1);
  rectLine(ctx, 2, 2, w - 4, h - 4, GOLD);
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  if (size === 'lg') {
    ctx.fillStyle = INK; ctx.fillRect(cx - 9, cy - 10, 18, 20);
    ctx.fillStyle = GOLD; ctx.fillRect(cx - 8, cy - 9, 16, 18);
    ctx.fillStyle = '#6e1a1a'; ctx.fillRect(cx - 7, cy - 8, 14, 16);
    ctx.fillStyle = '#f5e6b8'; ctx.fillRect(cx - 5, cy - 6, 7, 3);
    ctx.fillStyle = '#c98a2c'; ctx.fillRect(cx - 5, cy - 3, 7, 8);
    ctx.fillStyle = '#8a5a1c'; ctx.fillRect(cx - 5, cy - 1, 7, 1); ctx.fillRect(cx - 5, cy + 3, 7, 1);
    ctx.fillStyle = '#c98a2c'; ctx.fillRect(cx + 2, cy - 2, 2, 1); ctx.fillRect(cx + 3, cy - 2, 1, 5); ctx.fillRect(cx + 2, cy + 2, 2, 1);
  } else {
    ctx.fillStyle = GOLD; ctx.fillRect(cx - 3, cy - 4, 6, 8);
    ctx.fillStyle = '#6e1a1a'; ctx.fillRect(cx - 2, cy - 3, 4, 6);
  }
}

const TREE = ['...#...', '..###..', '.#####.', '#######', '.#####.', '..#.#..', '...#...', '...#...', '.#####.'];
const CHEVRON = ['#.......#', '##.....##', '.##...##.', '..##.##..', '...###...', '....#....'];
const SPADE = ['....#....', '...###...', '..#####..', '.#######.', '#########', '#########', '.##.#.##.', '....#....', '..#####..'];

function bitmap(ctx, rows, x0, y0, color, scale = 1) {
  ctx.fillStyle = color;
  rows.forEach((row, r) => [...row].forEach((c, q) => { if (c === '#') ctx.fillRect(x0 + q * scale, y0 + r * scale, scale, scale); }));
}

function drawBackWood(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceWood(ctx, w, h, 4242);
  const ink = canvas(w, h);
  const ic = ink.getContext('2d');
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  if (lg) {
    bitmap(ic, TREE, cx - 7, cy - 9, '#fff', 2);
    // círculo de runas
    for (let a = 0; a < Math.PI * 2; a += 0.21) ic.fillRect(Math.round(cx + Math.cos(a) * 16), Math.round(cy + Math.sin(a) * 18), 1, 1);
  } else {
    bitmap(ic, TREE, cx - 3, cy - 4, '#fff', 1);
  }
  magicInk(ctx, ink, w, h, NATURE, rng(7));
  woodLeaves(ctx, w, h, NATURE, lg);
}

function drawBackRustic(ctx, w, h, size) {
  const lg = size === 'lg';
  const rnd = rng(9090 + w);
  silhouette(ctx, w, h, '#24140a');
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const n = vnoise(x * 0.5, y * 0.5) * 22 + hash2(x, y) * 10;
    const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
    let c = [92 + n, 58 + n * 0.7, 32 + n * 0.4];
    if (edge < 3) c = c.map((v) => v * (0.75 + edge * 0.08));
    ctx.fillStyle = rgb(c);
    ctx.fillRect(x, y, 1, 1);
  }
  // costura
  ctx.fillStyle = '#c9a46a';
  const i = lg ? 3 : 2;
  for (let x = i; x < w - i; x += 2) { ctx.fillRect(x, i, 1, 1); ctx.fillRect(x, h - i - 1, 1, 1); }
  for (let y = i; y < h - i; y += 2) { ctx.fillRect(i, y, 1, 1); ctx.fillRect(w - i - 1, y, 1, 1); }
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  if (lg) {
    // escudo redondo com a divisa dourada (gasto)
    for (let y = -10; y <= 10; y++) for (let x = -10; x <= 10; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d > 10.5) continue;
      ctx.fillStyle = d > 8.6 ? '#7a1c16' : d > 7.6 ? '#4a3a36' : rgb([148 + y * 2, 146 + y * 2, 150 + y * 2]);
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
    const ink = canvas(w, h);
    bitmap(ink.getContext('2d'), CHEVRON, cx - 9, cy - 5, '#ffd25a', 2);
    const wr = rng(4321);
    worn(ctx, ink, w, h, wr);
  } else {
    const ink = canvas(w, h);
    bitmap(ink.getContext('2d'), CHEVRON, cx - 4, cy - 3, '#ffd25a', 1);
    worn(ctx, ink, w, h, rnd);
  }
  rusticWear(ctx, w, h, rnd, lg);
}

function drawBackMetal(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceMetal(ctx, w, h, 777, { dark: true });
  // treliça esmaltada violeta
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) {
    if ((x + y) % 7 === 0 || (x - y + 700) % 7 === 0) { ctx.fillStyle = '#5a3a8a'; ctx.fillRect(x, y, 1, 1); }
    if ((x + y) % 7 === 0 && (x - y + 700) % 7 === 0) { ctx.fillStyle = '#d9a441'; ctx.fillRect(x, y, 1, 1); }
  }
  rectLine(ctx, 3, 3, w - 6, h - 6, '#d9a441');
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  if (lg) {
    // medalhão com o naipe de espadas
    for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d > 11.4) continue;
      ctx.fillStyle = d > 9.6 ? '#d9a441' : d > 8.8 ? '#8a6a1c' : '#241c30';
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
    const ink = canvas(w, h);
    glyph(ink.getContext('2d'), '♠', cx - 7, cy - 7, '#f0c45a', 2);
    engraved(ctx, ink, w, h);
  } else {
    ctx.fillStyle = '#262033'; ctx.fillRect(cx - 3, cy - 4, 6, 8);
    ctx.fillStyle = '#e6b84a'; ctx.fillRect(cx - 1, cy - 2, 2, 4); ctx.fillRect(cx - 2, cy - 1, 4, 2);
  }
  metalEdges(ctx, w, h, rng(31 + w), lg);
}

/** Verso de sombra: redemoinho de fumaça e uma lua crescente pálida no centro. */
function drawBackShadow(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceShadow(ctx, w, h, 6661 + w);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  // espiral de fumaça clara
  for (let t = 0; t < (lg ? 46 : 22); t += lg ? 0.12 : 0.2) {
    const r = (lg ? 1.6 : 0.9) + t * (lg ? 0.42 : 0.42);
    const x = Math.round(cx + Math.cos(t * 0.55) * r), y = Math.round(cy + Math.sin(t * 0.55) * r * 1.3);
    if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue;
    ctx.fillStyle = `rgba(140,120,210,${0.45 * (1 - t / 46)})`;
    ctx.fillRect(x, y, 1, 1);
  }
  const ink = canvas(w, h);
  const ic = ink.getContext('2d');
  ic.fillStyle = '#fff';
  // lua crescente: disco menos disco deslocado
  const R = lg ? 8 : 4, off = lg ? 3.5 : 1.8;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    if (x * x + y * y <= R * R + R * 0.6 && (x - off) ** 2 + (y + off * 0.4) ** 2 > (R - 1) ** 2) ic.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
  }
  if (lg) {
    // estrelinhas e o círculo de runas apagadas
    for (const [sx, sy] of [[cx + 7, cy - 9], [cx - 10, cy + 10], [cx + 10, cy + 12]]) ic.fillRect(Math.round(sx), Math.round(sy), 1, 1);
    for (let a = 0; a < Math.PI * 2; a += 0.26) if (Math.sin(a * 5) > -0.2) ic.fillRect(Math.round(cx + Math.cos(a) * 15), Math.round(cy + Math.sin(a) * 21), 1, 1);
  }
  magicInk(ctx, ink, w, h, SHADOW_INK.dark, rng(5), 0.9);
  shadowWisps(ctx, w, h, rng(77 + w), lg);
}

/** Verso arcano: veludo roxo e uma dália de luz violeta num círculo de runas. */
function drawBackViolet(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceViolet(ctx, w, h, 4242 + w);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const ink = canvas(w, h);
  const ic = ink.getContext('2d');
  ic.fillStyle = '#fff';
  const dot = (x, y) => ic.fillRect(Math.round(x), Math.round(y), 1, 1);
  if (lg) {
    // dália: anéis de pétalas
    for (const [r, n, len] of [[3, 6, 2], [6, 10, 2.5], [9.5, 14, 3]]) {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r * 0.3;
        for (let t = 0; t <= len; t += 0.5) dot(cx + Math.cos(a) * (r + t), cy + Math.sin(a) * (r + t) * 1.15);
      }
    }
    dot(cx, cy); dot(cx + 1, cy); dot(cx, cy + 1); dot(cx + 1, cy + 1);
    // círculo de runas
    for (let a = 0; a < Math.PI * 2; a += 0.12) if (Math.sin(a * 7) > -0.3) dot(cx + Math.cos(a) * 16, cy + Math.sin(a) * 22);
    for (const [x, y] of [[cx, 5], [cx, h - 6], [5, cy], [w - 6, cy]]) { dot(x, y); dot(x - 1, y); dot(x + 1, y); dot(x, y - 1); dot(x, y + 1); }
  } else {
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; dot(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3.5); dot(cx + Math.cos(a) * 5, cy + Math.sin(a) * 6); }
    dot(cx, cy);
  }
  magicInk(ctx, ink, w, h, VIOLET_INK.dark, rng(9), 1);
}

const STAG = [
  '#.#.....#.#',
  '#.#.#.#.#.#',
  '.###...###.',
  '...#...#...',
  '#...###...#',
  '.#.#####.#.',
  '...#.#.#...',
  '...#####...',
  '....###....',
  '....###....',
  '.....#.....',
];

/** Verso de luxo: veludo bordô, damasco de ouro e o cervo dourado do Oren. */
function drawBackLuxury(ctx, w, h, size) {
  const lg = size === 'lg';
  silhouette(ctx, w, h, '#2a0a10');
  ctx.fillStyle = '#5a0f1e';
  ctx.fillRect(1, 1, w - 2, h - 2);
  // damasco: losangos finos de ouro velho
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) {
    const a = (x + y) % 8, b = (x - y + 800) % 8;
    if (a === 0 || b === 0) { ctx.fillStyle = '#7a1a2a'; ctx.fillRect(x, y, 1, 1); }
    if (a === 0 && b === 0) { ctx.fillStyle = '#d4a548'; ctx.fillRect(x, y, 1, 1); }
    if (a === 4 && b === 4) { ctx.fillStyle = '#9a6a1c'; ctx.fillRect(x, y, 1, 1); }
  }
  // moldura dupla de ouro
  rectLine(ctx, 1, 1, w - 2, h - 2, '#c99a32');
  rectLine(ctx, 3, 3, w - 6, h - 6, '#f0cf6a');
  const cx = (w / 2) | 0, cy = (h / 2) | 0;
  if (lg) {
    // medalhão oval com o cervo
    for (let y = -14; y <= 14; y++) for (let x = -13; x <= 13; x++) {
      const dd = (x / 13.4) ** 2 + (y / 14.4) ** 2;
      if (dd > 1) continue;
      ctx.fillStyle = dd > 0.78 ? '#f0cf6a' : dd > 0.68 ? '#9a6a1c' : '#3a0812';
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
    bitmap(ctx, STAG, cx - 11, cy - 11, '#fff0a8', 2);
    bitmap(ctx, STAG, cx - 11, cy - 10, '#d9a441', 2);
  } else {
    ctx.fillStyle = '#f0cf6a'; ctx.fillRect(cx - 3, cy - 4, 6, 8);
    ctx.fillStyle = '#3a0812'; ctx.fillRect(cx - 2, cy - 3, 4, 6);
    ctx.fillStyle = '#e8bf58'; ctx.fillRect(cx - 2, cy - 3, 1, 2); ctx.fillRect(cx + 1, cy - 3, 1, 2); ctx.fillRect(cx - 1, cy - 1, 2, 3);
  }
}

// Tríade elemental: o orbe do cajado no centro e os três elementos em volta
const FLAME = ['..y..', '..o..', '.oo..', '.oyo.', 'ooyoo', 'oyyyo', 'oywyo', '.ooo.'];
const BOLT = ['...vv', '..vv.', '.vv..', 'vvvvv', '..vv.', '.vv..', 'vv...', 'v....'];
const FLAKE = ['...c...', '.c.c.c.', '..ccc..', 'cccwccc', '..ccc..', '.c.c.c.', '...c...'];
const EL_PAL = { o: '#ff7a2a', y: '#ffd24a', w: '#ffffff', v: '#a890ff', c: '#8adcff' };
function sprite(ctx, rows, x0, y0, pal) {
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    const ch = rows[r][c];
    if (ch === '.') continue;
    ctx.fillStyle = pal[ch]; ctx.fillRect(x0 + c, y0 + r, 1, 1);
  }
}
function drawBackElemental(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceElemental(ctx, w, h, 7373 + w, null);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const dot = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };
  // orbe azul do cajado
  const R = lg ? 6 : 3;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const r = Math.hypot(x, y);
    if (r > R + 0.3) continue;
    const t = Math.min(1, Math.hypot(x + R * 0.35, y + R * 0.4) / (R * 1.5));
    dot(cx + x, cy + y, r > R - 0.7 ? '#d6ecff' : rgb(mix([170, 220, 255], [28, 62, 170], t)));
  }
  dot(cx - R * 0.4, cy - R * 0.45, '#ffffff');
  if (lg) {
    dot(cx - 1, cy - 3, '#ffffff');
    for (let a = 0; a < 5; a += 0.35) dot(cx + Math.cos(a + 1) * (1 + a * 0.7), cy + Math.sin(a + 1) * (1 + a * 0.7), 'rgba(214,236,255,0.6)');
    // círculo de runas pontilhado ligando os três elementos
    for (let a = 0; a < Math.PI * 2; a += 0.11) if (Math.sin(a * 9) > -0.2) dot(cx + Math.cos(a) * 15, cy + Math.sin(a) * 21, rgb(elementAt((Math.sin(a) + 1) / 2), 0.75));
    sprite(ctx, FLAME, Math.round(cx) - 2, 6, EL_PAL);
    sprite(ctx, BOLT, 6, h - 21, EL_PAL);
    sprite(ctx, FLAKE, w - 13, h - 20, EL_PAL);
    // estrelinhas nos outros dois pontos do triângulo, para o desenho não pesar para um lado
    for (const [x, y, c] of [[cx, h - 8, '#8adcff'], [6, 14, '#ff9a4a'], [w - 7, 14, '#ff9a4a']]) { dot(x, y, c); dot(x - 1, y, c); dot(x + 1, y, c); dot(x, y - 1, c); dot(x, y + 1, c); }
  } else {
    for (const [x, y, c] of [[cx, 5, '#ff9a4a'], [5, h - 8, '#a890ff'], [w - 6, h - 8, '#8adcff']]) { dot(x, y, c); dot(x, y + 1, c); dot(x + (x > cx ? -1 : x < cx ? 1 : 0), y + (x === cx ? -1 : 0), c); }
  }
}

// Aço da alcateia: cabeça de loba em prata, olhos azuis, sobre três rasgos de garra
const WOLF = [
  's.............s',
  'ss...........ss',
  'sds.........sds',
  'sdds.......sdds',
  'sssss.....sssss',
  'sssssssssssssss',
  'sssssssssssssss',
  'sseessssssseess',
  'ssseessssseesss',
  'dsssssssssssssd',
  '.d.sssssssss.d.',
  '...sssssssss...',
  '....sssnsss....',
  '.....snnns.....',
  '......sss......',
  '.......d.......',
];
const WOLF_SM = ['s.....s', 'ss...ss', 'sssssss', 'sessses', '.sssss.', '..sns..', '...d...'];
const WOLF_PAL = { s: '#dfe6f0', d: '#8a94a8', e: '#5ad8ff', n: '#141a26' };
function drawBackPack(ctx, w, h, size) {
  const lg = size === 'lg';
  surfaceSteelFur(ctx, w, h, 9191 + w, lg, false);
  const cx = Math.round((w - 1) / 2), cy = Math.round((h - 1) / 2);
  if (lg) {
    // três rasgos de garra atravessando o verso
    for (let k = -1; k <= 1; k++) {
      for (let t = -19; t <= 19; t++) {
        const x = cx + k * 6 - Math.round(t * 0.42), y = cy + t;
        const a = Math.cos((t / 19) * Math.PI / 2);
        ctx.fillStyle = `rgba(90,216,255,${0.5 * a})`; ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = `rgba(4,8,18,${0.55 * a})`; ctx.fillRect(x + 1, y, 1, 1);
      }
    }
    // medalhão escuro e a cabeça da loba
    ctx.fillStyle = '#0e1624';
    for (let y = -10; y <= 10; y++) for (let x = -11; x <= 11; x++) if ((x * x) / 121 + (y * y) / 100 <= 1) ctx.fillRect(cx + x, cy + y, 1, 1);
    for (let a = 0; a < Math.PI * 2; a += 0.09) { ctx.fillStyle = '#aab4c6'; ctx.fillRect(Math.round(cx + Math.cos(a) * 11.4), Math.round(cy + Math.sin(a) * 10.4), 1, 1); }
    sprite(ctx, WOLF, cx - 7, cy - 8, WOLF_PAL);
  } else {
    ctx.fillStyle = '#0e1624'; ctx.fillRect(cx - 4, cy - 4, 9, 9);
    sprite(ctx, WOLF_SM, cx - 3, cy - 3, WOLF_PAL);
  }
}

function drawBack(ctx, w, h, size, deck) {
  if (deck === 'sombra') drawBackShadow(ctx, w, h, size);
  else if (deck === 'violeta') drawBackViolet(ctx, w, h, size);
  else if (deck === 'luxo') drawBackLuxury(ctx, w, h, size);
  else if (deck === 'madeira') drawBackWood(ctx, w, h, size);
  else if (deck === 'rustico') drawBackRustic(ctx, w, h, size);
  else if (deck === 'metal') drawBackMetal(ctx, w, h, size);
  else if (deck === 'elemental') drawBackElemental(ctx, w, h, size);
  else if (deck === 'alcateia') drawBackPack(ctx, w, h, size);
  else drawBackClassic(ctx, w, h, size);
}


// =================================================================== baralho de sangue
// Pintado em alta resolução com textura suave; os índices dos cantos ficam por cima,
// com contorno claro, para a carta continuar fácil de ler.
const BLOOD_K = { lg: 6, sm: 4 };

function blob(ctx, cx, cy, r, rnd, spikes = 0) {
  const n = 22;
  const ph = rnd() * 10;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let rr = r * (0.8 + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 7 + ph * 2) + (rnd() - 0.5) * 0.12);
    if (spikes && rnd() < spikes) rr *= 1.25 + rnd() * 0.5;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function paintBlood(o, W, H, rnd, lg, onBack) {
  const U = W / 44; // unidade (≈ pixel de arte da carta grande)
  const fresh = onBack ? '#d01a1a' : '#9c0d0d';
  const dark = onBack ? '#3a0000' : '#5a0303';
  o.save();
  o.globalCompositeOperation = onBack ? 'source-over' : 'multiply';
  // 1) mancha encharcada vindo de um canto/borda
  if (rnd() < 0.85) {
    const corner = Math.floor(rnd() * 4);
    const cx = corner % 2 ? W * (0.85 + rnd() * 0.2) : W * (-0.05 + rnd() * 0.2);
    const cy = corner < 2 ? H * (0.6 + rnd() * 0.45) : H * (-0.05 + rnd() * 0.35);
    const r = W * (0.32 + rnd() * 0.22);
    const g = o.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, onBack ? 'rgba(40,0,0,0.85)' : 'rgba(120,6,6,0.75)');
    g.addColorStop(0.65, onBack ? 'rgba(60,0,0,0.6)' : 'rgba(150,20,20,0.5)');
    g.addColorStop(1, 'rgba(160,30,30,0)');
    o.fillStyle = g;
    blob(o, cx, cy, r, rnd);
    o.fill();
    o.strokeStyle = onBack ? 'rgba(20,0,0,0.5)' : 'rgba(90,0,0,0.35)';
    o.lineWidth = U * 0.6;
    o.stroke();
  }
  // 2) respingos principais com gotículas
  const splats = lg ? 2 + Math.floor(rnd() * 2) : 1 + Math.floor(rnd() * 2);
  for (let k = 0; k < splats; k++) {
    const cx = W * (0.15 + rnd() * 0.7), cy = H * (0.15 + rnd() * 0.7);
    const r = U * (2.2 + rnd() * 3.2) * (lg ? 1 : 1.4);
    o.fillStyle = fresh;
    o.globalAlpha = 0.92;
    blob(o, cx, cy, r, rnd, 0.3);
    o.fill();
    o.globalAlpha = 0.5;
    o.fillStyle = dark;
    blob(o, cx + r * 0.15, cy + r * 0.1, r * 0.55, rnd);
    o.fill();
    const drops = 10 + Math.floor(rnd() * 12);
    for (let i = 0; i < drops; i++) {
      const a = rnd() * Math.PI * 2, d = r * (1.2 + rnd() * 2.6);
      const dr = U * (0.25 + rnd() * 0.9) * (lg ? 1 : 1.3);
      o.globalAlpha = 0.75 + rnd() * 0.2;
      o.fillStyle = rnd() < 0.3 ? dark : fresh;
      o.beginPath();
      o.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, dr * (1.4 + rnd()), dr, a, 0, Math.PI * 2);
      o.fill();
    }
  }
  // 3) escorridos a partir da borda de cima
  const drips = lg ? 2 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 2);
  for (let k = 0; k < drips; k++) {
    const x = W * (0.12 + rnd() * 0.76), len = H * (0.12 + rnd() * 0.4), wd = U * (0.8 + rnd() * 1.1) * (lg ? 1 : 1.3);
    const g = o.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, dark); g.addColorStop(0.3, fresh); g.addColorStop(1, fresh);
    o.globalAlpha = 0.9;
    o.fillStyle = g;
    o.beginPath();
    o.moveTo(x - wd * 1.8, 0);
    o.quadraticCurveTo(x - wd * 0.4, len * 0.25, x - wd * 0.5, len - wd);
    o.arc(x, len - wd, wd * 1.05, Math.PI, 0, true);
    o.quadraticCurveTo(x + wd * 0.4, len * 0.25, x + wd * 1.8, 0);
    o.closePath();
    o.fill();
  }
  // 4) arrasto (marca de dedo/lâmina) na diagonal
  if (rnd() < (lg ? 0.8 : 0.5)) {
    const x0 = W * (0.1 + rnd() * 0.3), y0 = H * (0.35 + rnd() * 0.35);
    const ang = -0.5 + rnd() * 0.5, len = W * (0.5 + rnd() * 0.35), thick = U * (2.5 + rnd() * 2);
    o.globalAlpha = 0.28;
    o.fillStyle = fresh;
    for (let t = 0; t < 1; t += 0.03) {
      o.beginPath();
      o.ellipse(x0 + Math.cos(ang) * len * t, y0 + Math.sin(ang) * len * t, thick * (1 - t * 0.6), thick * 0.55 * (1 - t * 0.5), ang, 0, Math.PI * 2);
      o.fill();
    }
    o.globalAlpha = 0.18;
    o.fillStyle = dark;
    for (let t = 0.05; t < 0.8; t += 0.05) {
      o.beginPath();
      o.ellipse(x0 + Math.cos(ang) * len * t, y0 + Math.sin(ang) * len * t, thick * 0.6 * (1 - t * 0.6), thick * 0.25 * (1 - t * 0.4), ang, 0, Math.PI * 2);
      o.fill();
    }
  }
  o.restore();
  // 5) brilho de sangue fresco nas gotas maiores
  o.save();
  o.globalAlpha = onBack ? 0.35 : 0.22;
  o.fillStyle = '#ffffff';
  for (let k = 0; k < (lg ? 3 : 1); k++) {
    o.beginPath();
    o.ellipse(W * (0.2 + rnd() * 0.6), H * (0.2 + rnd() * 0.6), U * 0.7, U * 0.35, -0.6, 0, Math.PI * 2);
    o.fill();
  }
  o.restore();
}

function tintCanvas(src, color) {
  const t = canvas(src.width, src.height);
  const tc = t.getContext('2d');
  tc.drawImage(src, 0, 0);
  tc.globalCompositeOperation = 'source-in';
  tc.fillStyle = color;
  tc.fillRect(0, 0, t.width, t.height);
  return t;
}

function bloodCard(id, size, manilha) {
  const [w, h] = SIZES[size];
  const lg = size === 'lg';
  const K = BLOOD_K[size];
  const rnd = rng(strHash(`${id || 'back'}|sangue|${size}`));
  // camadas em resolução de pixel art
  const base = canvas(w, h), bc = base.getContext('2d');
  const art = canvas(w, h), ac = art.getContext('2d');
  const idx = canvas(w, h), xc = idx.getContext('2d');
  if (id) {
    surfacePaper(bc, w, h, strHash(id) % 1000);
    if (lg) inscriptionsLg(ac, id, w, h, 'sangue', null, { idx: xc, panel: bc });
    else inscriptionsSm(ac, id, { idx: xc });
  } else {
    drawBackClassic(bc, w, h, size);
  }
  const out = canvas(w * K, h * K);
  const o = out.getContext('2d');
  o.imageSmoothingEnabled = false;
  o.drawImage(base, 0, 0, w * K, h * K);
  paintBlood(o, w * K, h * K, rnd, lg, !id);
  if (id) {
    // desenhos por cima do sangue, com leve contorno claro
    const ah = tintCanvas(art, 'rgba(242,227,194,0.55)');
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) o.drawImage(ah, dx * K, dy * K, w * K, h * K);
    o.drawImage(art, 0, 0, w * K, h * K);
    // índices dos cantos: contorno claro forte, sempre legíveis
    const xh = tintCanvas(idx, '#f2e3c2');
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) o.drawImage(xh, dx * K, dy * K, w * K, h * K);
    o.drawImage(idx, 0, 0, w * K, h * K);
  }
  if (manilha) {
    const m = canvas(w, h);
    manilhaMark(m.getContext('2d'), w, h, lg);
    o.drawImage(m, 0, 0, w * K, h * K);
  }
  // recorta no formato da carta
  o.globalCompositeOperation = 'destination-in';
  o.drawImage(base, 0, 0, w * K, h * K);
  return out;
}

/** Todos os baralhos são desenhados em alta resolução (exibir com suavização). */
export function isSmoothDeck() {
  return true;
}

// =================================================================== API
const cache = new Map();

/**
 * Gera (e guarda em cache) a imagem de uma carta.
 * @param {string|null} id  carta ("4p", ou "4pa" no Pife) ou null para o verso
 * @param {object} o  { size: 'lg'|'md'|'sm', manilha: bool, deck: 'normal'|'madeira'|'rustico'|'sangue'|'metal' }
 */
export function cardCanvas(id, { size = 'lg', manilha = false, deck = 'normal' } = {}) {
  if (!DECKS[deck]) deck = 'normal';
  if (id) id = id.slice(0, 2); // no Pife há duas cópias de cada carta ("Tca" e "Tcb"): o desenho é um só
  const key = `${id || 'back'}|${size}|${manilha ? 1 : 0}|${deck}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; } // mais recente no fim (LRU)
  const c = drawCardHD(id, size, manilha, deck);
  cache.set(key, c);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return c;
}
const CACHE_MAX = 200;

/** A versão antiga em pixel art (mantida para referência e comparação). */
export function cardCanvasPixel(id, { size = 'lg', manilha = false, deck = 'normal' } = {}) {
  if (!DECKS[deck]) deck = 'normal';
  if (deck === 'sangue') return bloodCard(id, size, manilha);
  const [w, h] = SIZES[size];
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  if (!id) drawBack(ctx, w, h, size, deck);
  else drawFace(ctx, id, w, h, size, manilha, deck);
  return c;
}

const urlCache = new Map();
export function cardDataURL(id, opts = {}) {
  if (id) id = id.slice(0, 2);
  const key = `${id || 'back'}|${opts.size || 'lg'}|${opts.manilha ? 1 : 0}|${opts.deck || 'normal'}`;
  let url = urlCache.get(key);
  if (url) { urlCache.delete(key); urlCache.set(key, url); return url; }
  const c = cardCanvas(id, opts);
  // WebP é bem menor que PNG (quem não sabe gerar WebP devolve PNG)
  url = c.toDataURL('image/webp', 0.92);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL();
  urlCache.set(key, url);
  if (urlCache.size > 140) urlCache.delete(urlCache.keys().next().value);
  return url;
}

/** Pequeno ícone de naipe como texto da fonte (para a interface). */
export function suitGlyph(s) {
  return SUIT_GLYPH[s];
}

export { GLYPHS };
