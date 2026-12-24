// Cartas em alta resolução: desenho vetorial (naipes, figuras, molduras) com a fonte Cinzel
// em contornos, para os dez baralhos da taverna. Cada baralho mantém a identidade da versão
// em pixel art: superfície, tinta, verso e detalhes próprios.
import { CARD_GLYPHS } from './card-glyphs.js';

// md: as cartas da mesa (mesmo desenho simplificado da sm, com o dobro de pixels, para ficar nítida em tela HiDPI)
export const HD_SIZES = { lg: [300, 422], md: [256, 350], sm: [128, 175] };

// ------------------------------------------------------------------ utilidades
const TAU = Math.PI * 2;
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
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const isRed = (s) => s === 'c' || s === 'o';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ------------------------------------------------------------------ naipes (caixa unitária centrada)
const SUIT_PATH = {};
function suitPath(s) {
  if (SUIT_PATH[s]) return SUIT_PATH[s];
  const p = new Path2D();
  if (s === 'c') { // copas
    p.moveTo(0, 0.5);
    p.bezierCurveTo(-0.1, 0.36, -0.5, 0.12, -0.5, -0.17);
    p.bezierCurveTo(-0.5, -0.38, -0.34, -0.5, -0.19, -0.5);
    p.bezierCurveTo(-0.08, -0.5, -0.02, -0.43, 0, -0.33);
    p.bezierCurveTo(0.02, -0.43, 0.08, -0.5, 0.19, -0.5);
    p.bezierCurveTo(0.34, -0.5, 0.5, -0.38, 0.5, -0.17);
    p.bezierCurveTo(0.5, 0.12, 0.1, 0.36, 0, 0.5);
  } else if (s === 'o') { // ouros
    p.moveTo(0, -0.54);
    p.quadraticCurveTo(0.16, -0.22, 0.42, 0);
    p.quadraticCurveTo(0.16, 0.22, 0, 0.54);
    p.quadraticCurveTo(-0.16, 0.22, -0.42, 0);
    p.quadraticCurveTo(-0.16, -0.22, 0, -0.54);
  } else if (s === 'e') { // espadas
    p.moveTo(0, -0.52);
    p.bezierCurveTo(0.1, -0.36, 0.5, -0.14, 0.5, 0.1);
    p.bezierCurveTo(0.5, 0.3, 0.35, 0.38, 0.21, 0.38);
    p.bezierCurveTo(0.11, 0.38, 0.05, 0.33, 0.03, 0.27);
    p.quadraticCurveTo(0.06, 0.44, 0.2, 0.52);
    p.lineTo(-0.2, 0.52);
    p.quadraticCurveTo(-0.06, 0.44, -0.03, 0.27);
    p.bezierCurveTo(-0.05, 0.33, -0.11, 0.38, -0.21, 0.38);
    p.bezierCurveTo(-0.35, 0.38, -0.5, 0.3, -0.5, 0.1);
    p.bezierCurveTo(-0.5, -0.14, -0.1, -0.36, 0, -0.52);
  } else { // paus
    p.arc(0, -0.25, 0.225, 0, TAU);
    p.moveTo(-0.05, 0.08); p.arc(-0.25, 0.08, 0.225, 0, TAU);
    p.moveTo(0.475, 0.08); p.arc(0.25, 0.08, 0.225, 0, TAU);
    p.moveTo(-0.08, -0.05); p.lineTo(0.08, -0.05); p.lineTo(0.08, 0.15); p.lineTo(-0.08, 0.15); p.closePath();
    p.moveTo(-0.035, 0.12);
    p.quadraticCurveTo(-0.02, 0.4, -0.2, 0.52);
    p.lineTo(0.2, 0.52);
    p.quadraticCurveTo(0.02, 0.4, 0.035, 0.12);
    p.closePath();
  }
  SUIT_PATH[s] = p;
  return p;
}

/** Naipe centrado em (x, y) com largura `size`. */
function suit(ctx, s, x, y, size, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(size, size);
  ctx.fill(suitPath(s));
  ctx.restore();
}

// ------------------------------------------------------------------ letras (Cinzel em contornos)
const GLYPH_PATH = {};
function glyphPath(ch) {
  if (!GLYPH_PATH[ch]) GLYPH_PATH[ch] = new Path2D(CARD_GLYPHS.bold.glyphs[ch].d);
  return GLYPH_PATH[ch];
}
const CAP = 710;
const NARROW = { Q: 0.86, T: 0.66 }; // o "10" tem dois algarismos: estreita para caber no canto
/** Largura do índice em alturas de maiúscula. */
export const rankWidth = (r) => (CARD_GLYPHS.bold.glyphs[r].w * (NARROW[r] || 1)) / CAP;
/** O "10" é mais largo: anda para a direita até começar na mesma margem dos outros números. */
export const rankShift = (r) => (r === 'T' ? (rankWidth('T') - rankWidth('8')) / 2 : 0);
/** Índice (posto) com altura de maiúscula `h`, centrado em x, linha de base em y. */
function rankText(ctx, ch, x, y, h, mode = 'fill') {
  const g = CARD_GLYPHS.bold.glyphs[ch];
  const k = h / CAP;
  const narrow = NARROW[ch] || 1;
  ctx.save();
  ctx.translate(x + rankShift(ch) * h - (g.w * k * narrow) / 2, y);
  ctx.scale(k * narrow, k);
  if (mode === 'stroke') ctx.stroke(glyphPath(ch)); else ctx.fill(glyphPath(ch));
  ctx.restore();
}

// ------------------------------------------------------------------ figuras (Rei, Dama, Valete)
// Meia figura desenhada no retângulo (x, y, w, h); a outra metade é a mesma girada 180°.
function courtHalf(ctx, rank, s, x, y, w, h, P) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const lw = P.lw / w;
  const line = (width = 1) => { ctx.lineWidth = lw * width; ctx.strokeStyle = P.line; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; };
  const F = (col, fn, stroke = true) => { ctx.beginPath(); fn(); ctx.fillStyle = col; ctx.fill(); if (stroke) { line(); ctx.stroke(); } };
  const ar = h / w; // círculos corrigidos
  // atributo atrás do ombro
  if (rank === 'K') { // cetro
    F(P.gold, () => { ctx.rect(0.805, 0.3, 0.03, 0.72); });
    F(P.gold, () => { ctx.ellipse(0.82, 0.27, 0.05, 0.05 / ar, 0, 0, TAU); });
    F(P.accent, () => { ctx.ellipse(0.82, 0.27, 0.022, 0.022 / ar, 0, 0, TAU); }, false);
    F(P.gold, () => { ctx.moveTo(0.82, 0.13); ctx.lineTo(0.84, 0.2); ctx.lineTo(0.82, 0.22); ctx.lineTo(0.8, 0.2); ctx.closePath(); });
  } else if (rank === 'J') { // alabarda
    F(P.wood, () => { ctx.rect(0.19, 0.12, 0.028, 0.9); });
    F(P.steel, () => { ctx.moveTo(0.204, 0.02); ctx.lineTo(0.225, 0.13); ctx.lineTo(0.183, 0.13); ctx.closePath(); });
    F(P.steel, () => { ctx.moveTo(0.218, 0.16); ctx.quadraticCurveTo(0.33, 0.17, 0.31, 0.27); ctx.quadraticCurveTo(0.27, 0.23, 0.218, 0.25); ctx.closePath(); });
    F(P.steel, () => { ctx.moveTo(0.19, 0.17); ctx.lineTo(0.12, 0.2); ctx.lineTo(0.19, 0.23); ctx.closePath(); });
  }
  // cabelo longo da dama (atrás)
  if (rank === 'Q') F(P.hair, () => { ctx.moveTo(0.36, 0.3); ctx.bezierCurveTo(0.3, 0.5, 0.31, 0.68, 0.27, 0.8); ctx.lineTo(0.73, 0.8); ctx.bezierCurveTo(0.69, 0.68, 0.7, 0.5, 0.64, 0.3); ctx.bezierCurveTo(0.6, 0.16, 0.4, 0.16, 0.36, 0.3); });
  // tronco e roupa (lados quase retos: ao espelhar, vira um traje e não um ovo)
  const body = ctx.createLinearGradient(0, 0.62, 0, 1.0);
  body.addColorStop(0, P.cloth); body.addColorStop(1, P.clothD);
  F(body, () => { ctx.moveTo(0.13, 1.01); ctx.lineTo(0.15, 0.8); ctx.quadraticCurveTo(0.18, 0.7, 0.32, 0.665); ctx.quadraticCurveTo(0.5, 0.63, 0.68, 0.665); ctx.quadraticCurveTo(0.82, 0.7, 0.85, 0.8); ctx.lineTo(0.87, 1.01); ctx.closePath(); });
  // mangas
  const sleeve = (sx) => F(P.clothD, () => { ctx.moveTo(0.5 + sx * 0.36, 0.72); ctx.quadraticCurveTo(0.5 + sx * 0.39, 0.86, 0.5 + sx * 0.37, 0.98); ctx.lineTo(0.5 + sx * 0.27, 0.98); ctx.quadraticCurveTo(0.5 + sx * 0.28, 0.86, 0.5 + sx * 0.26, 0.76); ctx.closePath(); });
  sleeve(-1); sleeve(1);
  for (const sx of [-1, 1]) {
    F(P.gold, () => { ctx.rect(0.5 + sx * 0.32 - 0.055, 0.9, 0.11, 0.035); });
    if (!(rank === 'K' && sx > 0) && !(rank === 'J' && sx < 0) && !(rank === 'Q' && sx < 0)) F(P.skin, () => { ctx.ellipse(0.5 + sx * 0.32, 0.965, 0.045, 0.045 / ar * 0.8, 0, 0, TAU); });
  }
  // detalhes da roupa
  if (rank === 'K') {
    F(P.trim, () => { ctx.moveTo(0.46, 0.66); ctx.lineTo(0.54, 0.66); ctx.lineTo(0.56, 1.01); ctx.lineTo(0.44, 1.01); ctx.closePath(); });
    for (let i = 0; i < 4; i++) F(P.gold, () => { ctx.ellipse(0.5, 0.72 + i * 0.08, 0.014, 0.014 / ar, 0, 0, TAU); }, false);
    ctx.fillStyle = P.gold;
    for (const [dx, dy] of [[0.27, 0.86], [0.35, 0.94], [0.65, 0.94], [0.73, 0.86], [0.31, 0.78], [0.69, 0.78]]) { ctx.beginPath(); ctx.moveTo(dx, dy - 0.025); ctx.lineTo(dx + 0.018, dy); ctx.lineTo(dx, dy + 0.025); ctx.lineTo(dx - 0.018, dy); ctx.closePath(); ctx.fill(); }
    // gola de arminho
    F(P.white, () => { ctx.moveTo(0.24, 0.71); ctx.quadraticCurveTo(0.5, 0.6, 0.76, 0.71); ctx.quadraticCurveTo(0.77, 0.79, 0.7, 0.8); ctx.quadraticCurveTo(0.5, 0.71, 0.3, 0.8); ctx.quadraticCurveTo(0.23, 0.79, 0.24, 0.71); });
    ctx.fillStyle = P.line;
    for (const [ex, ey] of [[0.31, 0.73], [0.4, 0.69], [0.6, 0.69], [0.69, 0.73], [0.5, 0.67]]) { ctx.beginPath(); ctx.ellipse(ex, ey, 0.008, 0.018, 0, 0, TAU); ctx.fill(); }
  } else if (rank === 'Q') {
    F(P.trim, () => { ctx.moveTo(0.34, 0.68); ctx.quadraticCurveTo(0.5, 0.86, 0.66, 0.68); ctx.lineTo(0.7, 0.7); ctx.quadraticCurveTo(0.5, 0.95, 0.3, 0.7); ctx.closePath(); });
    // gola de renda
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (1 - i / 8);
      const px = 0.5 + Math.cos(a) * 0.2, py = 0.67 + Math.sin(a) * -0.035;
      ctx.moveTo(px + 0.025, py); ctx.ellipse(px, py, 0.028, 0.028 / ar, 0, 0, TAU);
    }
    ctx.fillStyle = P.white; ctx.fill(); line(0.7); ctx.stroke();
    // colar
    for (let i = 0; i < 7; i++) F(P.gold, () => { ctx.ellipse(0.38 + i * 0.04, 0.75 + Math.sin((i / 6) * Math.PI) * 0.035, 0.01, 0.01 / ar, 0, 0, TAU); }, false);
    // rosa na mão
    F(P.leaf, () => { ctx.moveTo(0.17, 0.98); ctx.quadraticCurveTo(0.17, 0.9, 0.2, 0.84); ctx.lineTo(0.215, 0.85); ctx.quadraticCurveTo(0.19, 0.92, 0.185, 0.98); ctx.closePath(); });
    F(P.skin, () => { ctx.ellipse(0.18, 0.95, 0.045, 0.045 / ar * 0.8, 0, 0, TAU); });
    F(P.accent, () => { ctx.ellipse(0.205, 0.81, 0.05, 0.05 / ar, 0, 0, TAU); });
    ctx.strokeStyle = P.line; ctx.lineWidth = lw * 0.7;
    ctx.beginPath(); ctx.arc(0.205, 0.81, 0.022, 0.3, 4.5); ctx.stroke();
  } else {
    F(P.trim, () => { ctx.moveTo(0.4, 0.64); ctx.lineTo(0.5, 0.8); ctx.lineTo(0.6, 0.64); ctx.lineTo(0.64, 0.66); ctx.lineTo(0.5, 0.88); ctx.lineTo(0.36, 0.66); ctx.closePath(); });
    // cinto com fivela
    F(P.goldD, () => { ctx.rect(0.15, 0.925, 0.7, 0.04); });
    F(P.gold, () => { ctx.rect(0.47, 0.918, 0.06, 0.054); });
  }
  if (rank === 'K') { F(P.gold, () => { ctx.rect(0.805, 0.82, 0.03, 0.2); }); F(P.skin, () => { ctx.ellipse(0.82, 0.92, 0.05, 0.05 / ar * 0.8, 0, 0, TAU); }); }
  if (rank === 'J') { F(P.wood, () => { ctx.rect(0.19, 0.8, 0.028, 0.22); }); F(P.skin, () => { ctx.ellipse(0.204, 0.92, 0.05, 0.05 / ar * 0.8, 0, 0, TAU); }); }
  // pescoço e cabeça
  F(P.skinD, () => { ctx.moveTo(0.455, 0.54); ctx.lineTo(0.545, 0.54); ctx.lineTo(0.55, 0.65); ctx.quadraticCurveTo(0.5, 0.68, 0.45, 0.65); ctx.closePath(); });
  const hg = ctx.createRadialGradient(0.47, 0.36, 0.01, 0.5, 0.42, 0.16);
  hg.addColorStop(0, P.skinL); hg.addColorStop(1, P.skin);
  F(hg, () => { ctx.ellipse(0.5, 0.42, 0.112, 0.112 / ar * 1.12, 0, 0, TAU); });
  // rosto
  const eyeY = 0.405;
  ctx.fillStyle = P.white;
  for (const ex of [0.457, 0.543]) { ctx.beginPath(); ctx.ellipse(ex, eyeY, 0.024, 0.011, 0, 0, TAU); ctx.fill(); }
  ctx.fillStyle = P.iris;
  for (const ex of [0.46, 0.546]) { ctx.beginPath(); ctx.ellipse(ex, eyeY, 0.011, 0.011, 0, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = P.line; ctx.lineWidth = lw * 0.9;
  for (const ex of [0.457, 0.543]) { ctx.beginPath(); ctx.ellipse(ex, eyeY, 0.025, 0.012, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  ctx.lineWidth = lw * 1.1;
  ctx.beginPath(); ctx.moveTo(0.43, 0.375); ctx.quadraticCurveTo(0.455, 0.36, 0.48, 0.372); ctx.moveTo(0.52, 0.372); ctx.quadraticCurveTo(0.545, 0.36, 0.57, 0.375); ctx.stroke();
  ctx.lineWidth = lw * 0.8;
  ctx.beginPath(); ctx.moveTo(0.505, 0.415); ctx.quadraticCurveTo(0.515, 0.455, 0.5, 0.465); ctx.lineTo(0.49, 0.462); ctx.stroke();
  ctx.fillStyle = P.blush;
  for (const ex of [0.44, 0.56]) { ctx.beginPath(); ctx.ellipse(ex, 0.455, 0.022, 0.014, 0, 0, TAU); ctx.fill(); }
  if (rank !== 'K') { ctx.fillStyle = P.lips; ctx.beginPath(); ctx.ellipse(0.5, 0.5, 0.022, 0.009, 0, 0, TAU); ctx.fill(); }
  // cabelo, barba e chapéus
  if (rank === 'K') {
    F(P.hair, () => { ctx.moveTo(0.395, 0.42); ctx.bezierCurveTo(0.39, 0.57, 0.45, 0.62, 0.5, 0.625); ctx.bezierCurveTo(0.55, 0.62, 0.61, 0.57, 0.605, 0.42); ctx.quadraticCurveTo(0.6, 0.5, 0.56, 0.48); ctx.quadraticCurveTo(0.5, 0.46, 0.44, 0.48); ctx.quadraticCurveTo(0.4, 0.5, 0.395, 0.42); });
    F(P.hair, () => { ctx.moveTo(0.44, 0.49); ctx.quadraticCurveTo(0.5, 0.465, 0.56, 0.49); ctx.quadraticCurveTo(0.5, 0.5, 0.44, 0.49); });
    ctx.fillStyle = P.lips; ctx.beginPath(); ctx.ellipse(0.5, 0.505, 0.016, 0.006, 0, 0, TAU); ctx.fill();
    F(P.hair, () => { ctx.moveTo(0.39, 0.42); ctx.quadraticCurveTo(0.38, 0.3, 0.42, 0.28); ctx.lineTo(0.58, 0.28); ctx.quadraticCurveTo(0.62, 0.3, 0.61, 0.42); ctx.quadraticCurveTo(0.6, 0.34, 0.57, 0.32); ctx.lineTo(0.43, 0.32); ctx.quadraticCurveTo(0.4, 0.34, 0.39, 0.42); });
    // coroa
    F(P.gold, () => {
      ctx.moveTo(0.37, 0.3); ctx.lineTo(0.37, 0.15); ctx.lineTo(0.42, 0.22); ctx.lineTo(0.46, 0.1); ctx.lineTo(0.5, 0.2); ctx.lineTo(0.54, 0.1); ctx.lineTo(0.58, 0.22); ctx.lineTo(0.63, 0.15); ctx.lineTo(0.63, 0.3); ctx.closePath();
    });
    F(P.goldD, () => { ctx.rect(0.37, 0.265, 0.26, 0.035); });
    for (const [jx, jy, c] of [[0.5, 0.282, P.accent], [0.43, 0.282, P.jewel], [0.57, 0.282, P.jewel]]) F(c, () => { ctx.ellipse(jx, jy, 0.013, 0.013 / ar, 0, 0, TAU); }, false);
    for (const jx of [0.37, 0.46, 0.54, 0.63]) F(P.white, () => { ctx.ellipse(jx, jx === 0.37 || jx === 0.63 ? 0.15 : 0.1, 0.009, 0.009 / ar, 0, 0, TAU); }, false);
  } else if (rank === 'Q') {
    F(P.hair, () => { ctx.moveTo(0.385, 0.45); ctx.bezierCurveTo(0.37, 0.28, 0.45, 0.25, 0.5, 0.26); ctx.bezierCurveTo(0.55, 0.25, 0.63, 0.28, 0.615, 0.45); ctx.quadraticCurveTo(0.6, 0.33, 0.52, 0.31); ctx.quadraticCurveTo(0.47, 0.33, 0.44, 0.31); ctx.quadraticCurveTo(0.39, 0.34, 0.385, 0.45); });
    // tiara com véu
    F(P.veil, () => { ctx.moveTo(0.4, 0.26); ctx.bezierCurveTo(0.3, 0.3, 0.26, 0.5, 0.24, 0.66); ctx.lineTo(0.3, 0.66); ctx.bezierCurveTo(0.33, 0.5, 0.37, 0.36, 0.44, 0.29); ctx.closePath(); });
    F(P.veil, () => { ctx.moveTo(0.6, 0.26); ctx.bezierCurveTo(0.7, 0.3, 0.74, 0.5, 0.76, 0.66); ctx.lineTo(0.7, 0.66); ctx.bezierCurveTo(0.67, 0.5, 0.63, 0.36, 0.56, 0.29); ctx.closePath(); });
    F(P.gold, () => { ctx.moveTo(0.41, 0.27); ctx.quadraticCurveTo(0.5, 0.22, 0.59, 0.27); ctx.lineTo(0.56, 0.2); ctx.lineTo(0.53, 0.23); ctx.lineTo(0.5, 0.13); ctx.lineTo(0.47, 0.23); ctx.lineTo(0.44, 0.2); ctx.closePath(); });
    F(P.accent, () => { ctx.ellipse(0.5, 0.215, 0.013, 0.013 / ar, 0, 0, TAU); }, false);
    for (const ex of [0.392, 0.608]) F(P.gold, () => { ctx.ellipse(ex, 0.49, 0.01, 0.018, 0, 0, TAU); }, false);
  } else {
    F(P.hair, () => { ctx.moveTo(0.39, 0.44); ctx.quadraticCurveTo(0.38, 0.32, 0.45, 0.3); ctx.lineTo(0.6, 0.31); ctx.quadraticCurveTo(0.62, 0.36, 0.61, 0.44); ctx.quadraticCurveTo(0.6, 0.38, 0.57, 0.36); ctx.lineTo(0.43, 0.36); ctx.quadraticCurveTo(0.4, 0.38, 0.39, 0.44); });
    // boina com pena
    F(P.cap, () => { ctx.ellipse(0.49, 0.28, 0.15, 0.06, -0.12, 0, TAU); });
    F(P.goldD, () => { ctx.moveTo(0.37, 0.31); ctx.quadraticCurveTo(0.5, 0.35, 0.63, 0.29); ctx.lineTo(0.63, 0.31); ctx.quadraticCurveTo(0.5, 0.375, 0.37, 0.33); ctx.closePath(); });
    F(P.feather, () => { ctx.moveTo(0.56, 0.25); ctx.bezierCurveTo(0.64, 0.12, 0.78, 0.08, 0.86, 0.12); ctx.bezierCurveTo(0.78, 0.13, 0.7, 0.18, 0.6, 0.27); ctx.closePath(); });
    ctx.strokeStyle = P.line; ctx.lineWidth = lw * 0.6;
    ctx.beginPath(); ctx.moveTo(0.58, 0.26); ctx.bezierCurveTo(0.66, 0.16, 0.76, 0.11, 0.86, 0.12); ctx.stroke();
    ctx.fillStyle = P.lips; ctx.beginPath(); ctx.ellipse(0.5, 0.5, 0.02, 0.008, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function courtPalette(s, tone) {
  if (tone) {
    // baralhos de tinta luminosa: a figura em tons da própria tinta
    const d = tone.deep, m = tone.mid, b = tone.bright, c = tone.core;
    return {
      cloth: rgb(mixc(d, m, 0.35)), clothD: rgb(shade(d, 0.7)), trim: rgb(m), gold: rgb(b), goldD: rgb(m), accent: rgb(c), jewel: rgb(b),
      white: rgb(mixc(m, c, 0.6)), skin: rgb(mixc(d, m, 0.55)), skinL: rgb(mixc(m, b, 0.35)), skinD: rgb(mixc(d, m, 0.3)), hair: rgb(shade(d, 0.85)),
      iris: rgb(c), lips: rgb(b, 0.7), blush: rgb(b, 0.18), line: rgb(b), veil: rgb(m, 0.45), leaf: rgb(m), wood: rgb(m), steel: rgb(b), cap: rgb(mixc(d, m, 0.5)), feather: rgb(b),
    };
  }
  const red = isRed(s);
  return {
    cloth: red ? '#b3261e' : '#2e3f7e', clothD: red ? '#6e1410' : '#1a2350', trim: red ? '#2e3f7e' : '#b3261e',
    gold: '#e8b23e', goldD: '#a8761c', accent: red ? '#2f6fc0' : '#d0342b', jewel: '#3fa35a',
    white: '#fbf4e2', skin: '#e3a984', skinL: '#f6d0b0', skinD: '#c48a66', hair: s === 'c' || s === 'p' ? '#7a3f1c' : '#3a2416',
    iris: '#3b2a1a', lips: '#b4483a', blush: 'rgba(230,110,100,0.25)', line: '#24160c', veil: 'rgba(255,250,240,0.55)', leaf: '#3f7a3a',
    wood: '#7a4a22', steel: '#d4d8de', cap: red ? '#2e3f7e' : '#b3261e', feather: '#f3e6c2',
  };
}

// ------------------------------------------------------------------ desenho da tinta (índices, pips, ás, figuras)
export const PIPS = {
  2: [[0.5, 0.25], [0.5, 0.75]],
  3: [[0.5, 0.25], [0.5, 0.5], [0.5, 0.75]],
  4: [[0.34, 0.25], [0.66, 0.25], [0.34, 0.75], [0.66, 0.75]],
  5: [[0.34, 0.25], [0.66, 0.25], [0.5, 0.5], [0.34, 0.75], [0.66, 0.75]],
  6: [[0.34, 0.25], [0.66, 0.25], [0.34, 0.5], [0.66, 0.5], [0.34, 0.75], [0.66, 0.75]],
  7: [[0.34, 0.25], [0.66, 0.25], [0.5, 0.375], [0.34, 0.5], [0.66, 0.5], [0.34, 0.75], [0.66, 0.75]],
  // 8, 9 e 10 (só no Pife): fileiras mais espalhadas e naipes um pouco menores
  8: [[0.32, 0.2], [0.68, 0.2], [0.5, 0.35], [0.32, 0.5], [0.68, 0.5], [0.5, 0.65], [0.32, 0.8], [0.68, 0.8]],
  9: [[0.32, 0.15], [0.68, 0.15], [0.32, 0.383], [0.68, 0.383], [0.5, 0.5], [0.32, 0.617], [0.68, 0.617], [0.32, 0.85], [0.68, 0.85]],
  T: [[0.32, 0.14], [0.68, 0.14], [0.5, 0.26], [0.32, 0.38], [0.68, 0.38], [0.32, 0.62], [0.68, 0.62], [0.5, 0.74], [0.32, 0.86], [0.68, 0.86]],
};
/** Tamanho do naipe no meio da carta grande (unidades de uma carta de 240 de largura). */
export const pipSize = (r) => ({ 2: 46, 3: 46, 9: 36, T: 36 }[r] || 40);

/**
 * Desenha a tinta da frente em `ctx` (cores já resolvidas): índices, pips/ás e a moldura da figura.
 * As figuras vão em `fig` (pode ser o mesmo contexto).
 */
function drawInk(ctx, fig, id, W, H, size, T, opts = {}) {
  const r = id[0], s = id[1];
  const k = W / 240;
  const col = T.inkColor(s);
  ctx.fillStyle = col;
  if (size !== 'lg') {
    // carta da mesa: índice grande e o naipe grande embaixo, em todas (nas figuras também, é o naipe
    // que decide a manilha); a figura ganha só um emblema pequeno no canto de cima
    const ks = W / 120;
    rankText(ctx, r, 22 * ks, 44 * ks, 34 * ks);
    suit(ctx, s, 22 * ks, (SM_SUIT_Y[r] || 64) * ks, 22 * ks);
    if ('KQJ'.includes(r)) {
      ctx.save(); ctx.translate(88 * ks, 38 * ks); ctx.scale(ks * 0.68, ks * 0.68); courtBadge(ctx, r, col); ctx.restore();
    }
    suit(ctx, s, 74 * ks, 112 * ks, 60 * ks);
    return;
  }
  // índices nos dois cantos
  const corner = () => {
    rankText(ctx, r, 24 * k, 46 * k, 30 * k);
    suit(ctx, s, 24 * k, 66 * k, 21 * k);
  };
  corner();
  ctx.save(); ctx.translate(W, H); ctx.rotate(Math.PI); corner(); ctx.restore();
  const ax = 46 * k, ay = 34 * k, aw = W - 92 * k, ah = H - 68 * k; // área central
  if (PIPS[r]) {
    const ps = pipSize(r) * k;
    for (const [px, py] of PIPS[r]) suit(ctx, s, ax + px * aw, ay + py * ah, ps, py > 0.5 ? Math.PI : 0);
  } else if (r === 'A') {
    T.ace(ctx, s, W / 2, H / 2, k, col, opts);
  } else {
    T.courtFrame(ctx, fig, r, s, ax - 4 * k, ay, aw + 8 * k, ah, k, col);
  }
}

// o J e a Q descem abaixo da linha (o gancho do J, a cauda da Q): o naipe pequeno vai mais para baixo
// para não grudar na letra
const SM_SUIT_Y = { J: 73, Q: 70 };

/** Pequeno emblema da figura para as cartas pequenas (coroa, tiara, boina). */
function courtBadge(ctx, r, col) {
  ctx.save();
  ctx.fillStyle = col;
  ctx.beginPath();
  if (r === 'K') { ctx.moveTo(-26, 16); ctx.lineTo(-26, -12); ctx.lineTo(-13, 2); ctx.lineTo(0, -22); ctx.lineTo(13, 2); ctx.lineTo(26, -12); ctx.lineTo(26, 16); ctx.closePath(); ctx.fill(); ctx.fillRect(-28, 20, 56, 8); }
  else if (r === 'Q') { ctx.moveTo(-24, 14); ctx.quadraticCurveTo(0, 0, 24, 14); ctx.lineTo(18, -6); ctx.lineTo(9, 4); ctx.lineTo(0, -20); ctx.lineTo(-9, 4); ctx.lineTo(-18, -6); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, -24, 5, 0, TAU); ctx.fill(); ctx.fillRect(-24, 18, 48, 7); }
  else {
    // boina com pena: copa arredondada, aba e a pena subindo para trás
    ctx.ellipse(-2, 8, 24, 17, 0, Math.PI, TAU); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-30, 7, 56, 8, 4); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, -6); ctx.bezierCurveTo(10, -26, 24, -34, 34, -30); ctx.bezierCurveTo(26, -25, 18, -16, 14, -3); ctx.closePath(); ctx.fill();
    ctx.fillRect(-28, 20, 56, 8);
  }
  ctx.restore();
}

// moldura padrão das figuras (painel com a meia figura espelhada)
function courtFrameStd(panelFill, figTone) {
  return (ctx, fig, r, s, x, y, w, h, k, col) => {
    const P = courtPalette(s, figTone ? figTone(s) : null);
    P.lw = 1.5 * k;
    if (panelFill) {
      fig.save();
      roundRect(fig, x, y, w, h, 6 * k);
      fig.fillStyle = panelFill(s, fig, x, y, w, h);
      fig.fill();
      fig.restore();
    }
    for (const flip of [false, true]) {
      fig.save();
      if (flip) { fig.translate(x + w / 2, y + h / 2); fig.rotate(Math.PI); fig.translate(-(x + w / 2), -(y + h / 2)); }
      fig.beginPath(); fig.rect(x, y, w, h / 2); fig.clip();
      courtHalf(fig, r, s, x, y + 2 * k, w, h / 2 - 2 * k, P);
      fig.restore();
    }
    // divisória e moldura
    ctx.save();
    ctx.strokeStyle = figTone ? col : '#a8761c';
    ctx.lineWidth = 2 * k;
    roundRect(ctx, x, y, w, h, 6 * k); ctx.stroke();
    ctx.lineWidth = 1.2 * k;
    ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
    ctx.restore();
  };
}

// ás padrão: naipe grande com uma grinalda fina
function aceStd(ornament) {
  return (ctx, s, cx, cy, k, col) => {
    ctx.save();
    ctx.strokeStyle = ornament || col;
    ctx.lineWidth = 1.6 * k;
    ctx.beginPath(); ctx.ellipse(cx, cy, 70 * k, 92 * k, 0, 0, TAU); ctx.stroke();
    ctx.lineWidth = 0.8 * k;
    ctx.beginPath(); ctx.ellipse(cx, cy, 64 * k, 86 * k, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = ornament || col;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ctx.save(); ctx.translate(cx + Math.cos(a) * 67 * k, cy + Math.sin(a) * 89 * k); ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.ellipse(0, 0, 2.6 * k, 6 * k, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = col;
    suit(ctx, s, cx, cy, 96 * k);
  };
}

// ------------------------------------------------------------------ superfícies e verso por baralho
function speckles(ctx, W, H, rnd, n, color, a0, a1, r0, r1) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rgb(color, a0 + rnd() * (a1 - a0));
    ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, r0 + rnd() * (r1 - r0), 0, TAU); ctx.fill();
  }
}

function grainLines(ctx, W, H, rnd, n, color, a0, a1, vertical = true, wav = 6) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const p0 = rnd() * (vertical ? W : H);
    const amp = (1 + rnd() * wav) * (W / 240);
    const ph = rnd() * 6;
    ctx.strokeStyle = rgb(color, a0 + rnd() * (a1 - a0));
    ctx.lineWidth = (0.5 + rnd() * 1.6) * (W / 240);
    ctx.beginPath();
    const L = vertical ? H : W;
    for (let t = 0; t <= L; t += L / 24) {
      const off = Math.sin(t / L * 6 + ph) * amp + Math.sin(t / L * 17 + ph * 2) * amp * 0.3;
      if (vertical) (t ? ctx.lineTo(p0 + off, t) : ctx.moveTo(p0 + off, t)); else (t ? ctx.lineTo(t, p0 + off) : ctx.moveTo(t, p0 + off));
    }
    ctx.stroke();
  }
  ctx.restore();
}

function paperBase(ctx, W, H, rnd, base, edge) {
  const g = ctx.createRadialGradient(W * 0.45, H * 0.4, W * 0.1, W / 2, H / 2, W * 0.9);
  g.addColorStop(0, rgb(mixc(base, [255, 255, 255], 0.25)));
  g.addColorStop(1, rgb(base));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  speckles(ctx, W, H, rnd, (W * H) / 260, edge, 0.03, 0.09, 0.3 * (W / 240), 0.9 * (W / 240));
  grainLines(ctx, W, H, rnd, 18, edge, 0.02, 0.05, false, 2);
}

function innerFrame(ctx, W, H, k, color, inset = 9, r = 8, lw = 1.3) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw * k;
  roundRect(ctx, inset * k, inset * k, W - 2 * inset * k, H - 2 * inset * k, r * k); ctx.stroke();
  ctx.restore();
}

// glifo luminoso: desenha a tinta com halo colorido e um núcleo claro
function glowComposite(ctx, ink, pal, k, strength = 1) {
  ctx.save();
  ctx.shadowColor = rgb(pal.mid, 0.95);
  ctx.shadowBlur = 9 * k * strength;
  ctx.drawImage(ink, 0, 0);
  ctx.shadowBlur = 3 * k * strength;
  ctx.shadowColor = rgb(pal.bright, 0.9);
  ctx.drawImage(ink, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 * strength;
  ctx.drawImage(ink, 0, 0);
  ctx.restore();
}

export const SUIT_GLOW_HD = {
  p: { deep: [24, 92, 48], mid: [58, 190, 98], bright: [130, 255, 160], core: [228, 255, 232] },
  c: { deep: [120, 22, 52], mid: [232, 70, 110], bright: [255, 140, 172], core: [255, 232, 240] },
  o: { deep: [130, 84, 12], mid: [236, 168, 40], bright: [255, 214, 96], core: [255, 248, 214] },
  e: { deep: [24, 64, 130], mid: [64, 160, 236], bright: [130, 214, 255], core: [230, 248, 255] },
};
const SHADOW_PAL = {
  red: { deep: [64, 10, 28], mid: [196, 48, 92], bright: [255, 128, 156], core: [255, 228, 236] },
  dark: { deep: [28, 22, 66], mid: [118, 106, 204], bright: [206, 200, 255], core: [246, 244, 255] },
};
const VIOLET_PAL = {
  red: { deep: [92, 10, 72], mid: [255, 74, 200], bright: [255, 156, 236], core: [255, 238, 252] },
  dark: { deep: [52, 22, 112], mid: [172, 112, 255], bright: [222, 192, 255], core: [252, 246, 255] },
};
const ELEMENT_PAL = {
  c: { deep: [110, 20, 8], mid: [255, 96, 36], bright: [255, 168, 72], core: [255, 240, 200] },
  o: { deep: [120, 64, 6], mid: [255, 176, 40], bright: [255, 222, 110], core: [255, 250, 220] },
  e: { deep: [16, 70, 110], mid: [96, 200, 255], bright: [176, 232, 255], core: [240, 252, 255] },
  p: { deep: [44, 24, 120], mid: [150, 116, 255], bright: [200, 180, 255], core: [246, 240, 255] },
};
const PACK_PAL = {
  red: { deep: [96, 14, 22], mid: [232, 62, 68], bright: [255, 132, 124], core: [255, 236, 230] },
  dark: { deep: [58, 78, 108], mid: [172, 198, 228], bright: [224, 238, 252], core: [255, 255, 255] },
};

// ---- verso: utilidades
function backFrame(ctx, W, H, k, gold, inset = 10) {
  ctx.save();
  ctx.strokeStyle = gold; ctx.lineWidth = 2.4 * k;
  roundRect(ctx, inset * k, inset * k, W - 2 * inset * k, H - 2 * inset * k, 9 * k); ctx.stroke();
  ctx.lineWidth = 1 * k;
  roundRect(ctx, (inset + 5) * k, (inset + 5) * k, W - 2 * (inset + 5) * k, H - 2 * (inset + 5) * k, 6 * k); ctx.stroke();
  ctx.restore();
}
function lattice(ctx, W, H, k, color, step = 18) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 1 * k;
  for (let i = -H; i < W + H; i += step * k) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - H, H); ctx.stroke();
  }
  ctx.restore();
}
function medallion(ctx, cx, cy, r, k, fill, rim) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, fill[0]); g.addColorStop(1, fill[1]);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  const rg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rg.addColorStop(0, rim[0]); rg.addColorStop(0.5, rim[1]); rg.addColorStop(1, rim[2]);
  ctx.strokeStyle = rg; ctx.lineWidth = 4 * k;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1.2 * k;
  ctx.beginPath(); ctx.arc(cx, cy, r - 5 * k, 0, TAU); ctx.stroke();
}
function goldGrad(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#8a5e14'); g.addColorStop(0.3, '#f6d27a'); g.addColorStop(0.5, '#fff1c0'); g.addColorStop(0.7, '#d9a441'); g.addColorStop(1, '#7a5010');
  return g;
}
function star4(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

// caneca (verso clássico)
function mugEmblem(ctx, cx, cy, k) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.fillStyle = goldGrad(ctx, -20, -20, 20, 20);
  ctx.strokeStyle = '#3a1406'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(14, -14); ctx.lineTo(16, 22); ctx.lineTo(-18, 22); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(15, -8); ctx.bezierCurveTo(30, -8, 30, 14, 16, 14); ctx.lineWidth = 6; ctx.strokeStyle = '#3a1406'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = '#e7b34a'; ctx.stroke();
  ctx.fillStyle = '#fff6dc';
  ctx.beginPath(); ctx.arc(-10, -17, 7, 0, TAU); ctx.arc(0, -20, 8, 0, TAU); ctx.arc(10, -17, 7, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a1406'; ctx.lineWidth = 1.5;
  for (const x of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(x, -8); ctx.lineTo(x, 18); ctx.stroke(); }
  ctx.restore();
}

// cervo dourado (verso de luxo)
function stagEmblem(ctx, cx, cy, k) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  ctx.fillStyle = goldGrad(ctx, -30, -40, 30, 40);
  ctx.strokeStyle = '#4a0a14'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 30); ctx.bezierCurveTo(-6, 26, -11, 14, -12, 2); ctx.bezierCurveTo(-20, 0, -24, -4, -22, -8); ctx.bezierCurveTo(-16, -8, -12, -6, -10, -4);
  ctx.quadraticCurveTo(-8, -10, 0, -11); ctx.quadraticCurveTo(8, -10, 10, -4); ctx.bezierCurveTo(12, -6, 16, -8, 22, -8); ctx.bezierCurveTo(24, -4, 20, 0, 12, 2); ctx.bezierCurveTo(11, 14, 6, 26, 0, 30);
  ctx.fill(); ctx.stroke();
  // galhada
  ctx.lineWidth = 4.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#4a0a14';
  const antler = (sx) => {
    ctx.beginPath(); ctx.moveTo(sx * 6, -10); ctx.bezierCurveTo(sx * 10, -22, sx * 18, -30, sx * 30, -38);
    ctx.moveTo(sx * 11, -21); ctx.lineTo(sx * 20, -20);
    ctx.moveTo(sx * 16, -28); ctx.lineTo(sx * 15, -42);
    ctx.moveTo(sx * 23, -33); ctx.lineTo(sx * 33, -28);
  };
  for (const sx of [-1, 1]) { antler(sx); ctx.stroke(); }
  ctx.lineWidth = 2.6; ctx.strokeStyle = '#f3cd6e';
  for (const sx of [-1, 1]) { antler(sx); ctx.stroke(); }
  ctx.fillStyle = '#4a0a14';
  ctx.beginPath(); ctx.ellipse(-5, 4, 1.8, 2.4, 0, 0, TAU); ctx.ellipse(5, 4, 1.8, 2.4, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 26, 3.5, 2.5, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

function wolfEmblem(ctx, cx, cy, k) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  const g = ctx.createLinearGradient(-30, -30, 30, 30);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#c9d3e2'); g.addColorStop(1, '#7d889c');
  ctx.fillStyle = g; ctx.strokeStyle = '#0c111c'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 34); ctx.lineTo(-10, 22); ctx.lineTo(-22, 14); ctx.lineTo(-30, -2); ctx.lineTo(-28, -34); ctx.lineTo(-14, -18); ctx.lineTo(0, -22); ctx.lineTo(14, -18); ctx.lineTo(28, -34); ctx.lineTo(30, -2); ctx.lineTo(22, 14); ctx.lineTo(10, 22); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a94a8';
  ctx.beginPath(); ctx.moveTo(-24, -26); ctx.lineTo(-16, -16); ctx.lineTo(-24, -12); ctx.closePath(); ctx.moveTo(24, -26); ctx.lineTo(16, -16); ctx.lineTo(24, -12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5ad8ff'; ctx.shadowColor = '#5ad8ff'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(-16, -2); ctx.lineTo(-6, 2); ctx.lineTo(-15, 4); ctx.closePath(); ctx.moveTo(16, -2); ctx.lineTo(6, 2); ctx.lineTo(15, 4); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#141a26';
  ctx.beginPath(); ctx.moveTo(-6, 18); ctx.lineTo(6, 18); ctx.lineTo(0, 26); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#4a5468'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 12); ctx.moveTo(-8, 8); ctx.lineTo(-14, 14); ctx.moveTo(8, 8); ctx.lineTo(14, 14); ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ baralhos
const PAPER = [242, 228, 196];
const T_NORMAL = {
  surface(ctx, W, H, rnd) { paperBase(ctx, W, H, rnd, PAPER, [120, 84, 40]); },
  frame(ctx, W, H, k, s) { innerFrame(ctx, W, H, k, isRed(s) ? 'rgba(179,38,30,0.55)' : 'rgba(31,26,46,0.5)'); },
  inkColor: (s) => (isRed(s) ? '#b3261e' : '#1f1a2e'),
  compose(ctx, ink) { ctx.drawImage(ink, 0, 0); },
  ace: aceStd('#a8761c'),
  edge: '#2b170c',
  back(ctx, W, H, k, rnd) {
    const g = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#8e2424'); g.addColorStop(1, '#4e1010');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    lattice(ctx, W, H, k, 'rgba(240,190,110,0.16)', 16);
    backFrame(ctx, W, H, k, '#d9a441');
    medallion(ctx, W / 2, H / 2, 40 * k, k, ['#6e1a1a', '#3a0a0a'], ['#8a5e14', '#f6d27a', '#7a5010']);
    mugEmblem(ctx, W / 2, H / 2 + 2 * k, 1.2 * k);
  },
};
T_NORMAL.courtFrame = courtFrameStd((s) => (isRed(s) ? '#f6dccd' : '#dfe2f2'));

const T_LUXO = {
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#fbf5e6'); g.addColorStop(1, '#efe3c8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // trama do linho
    ctx.save(); ctx.globalAlpha = 0.07; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 0.6 * k;
    for (let i = 0; i < W; i += 2.4 * k) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke(); }
    for (let i = 0; i < H; i += 2.4 * k) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(W, i); ctx.stroke(); }
    ctx.restore();
  },
  frame(ctx, W, H, k) {
    ctx.save();
    ctx.strokeStyle = goldGrad(ctx, 0, 0, W, H); ctx.lineWidth = 5 * k;
    roundRect(ctx, 6 * k, 6 * k, W - 12 * k, H - 12 * k, 10 * k); ctx.stroke();
    ctx.lineWidth = 1.2 * k;
    roundRect(ctx, 12 * k, 12 * k, W - 24 * k, H - 24 * k, 7 * k); ctx.stroke();
    // cantoneiras
    ctx.fillStyle = goldGrad(ctx, 0, 0, W, H);
    for (const [x, y, a] of [[12, 12, 0], [W / k - 12, 12, Math.PI / 2], [W / k - 12, H / k - 12, Math.PI], [12, H / k - 12, -Math.PI / 2]]) {
      ctx.save(); ctx.translate(x * k, y * k); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(14 * k, 2 * k, 18 * k, 0); ctx.quadraticCurveTo(10 * k, 5 * k, 5 * k, 5 * k); ctx.quadraticCurveTo(5 * k, 10 * k, 0, 18 * k); ctx.quadraticCurveTo(2 * k, 14 * k, 0, 0); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  },
  inkColor: (s) => (isRed(s) ? '#9e1b2e' : '#1a1414'),
  compose(ctx, ink, k) {
    ctx.save();
    ctx.shadowColor = 'rgba(214,164,65,0.9)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0.8 * k; ctx.shadowOffsetY = 0.8 * k;
    ctx.drawImage(ink, 0, 0);
    ctx.restore();
  },
  ace(ctx, s, cx, cy, k, col) {
    aceStd('#b8892c')(ctx, s, cx, cy, k, col);
    ctx.save(); ctx.fillStyle = goldGrad(ctx, cx - 20 * k, cy - 20 * k, cx + 20 * k, cy + 20 * k); suit(ctx, s, cx, cy, 34 * k); ctx.restore();
  },
  edge: '#8a6a1c',
  back(ctx, W, H, k, rnd) {
    const g = ctx.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#7a1428'); g.addColorStop(1, '#3a0610');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    speckles(ctx, W, H, rnd, 900, [255, 200, 210], 0.02, 0.06, 0.4 * k, 1 * k);
    ctx.save(); ctx.strokeStyle = 'rgba(230,180,90,0.22)'; ctx.lineWidth = 1 * k;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(W / 2, H / 2, (60 + i * 14) * k, (80 + i * 18) * k, 0, 0, TAU); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = goldGrad(ctx, 0, 0, W, H); ctx.lineWidth = 4 * k; roundRect(ctx, 9 * k, 9 * k, W - 18 * k, H - 18 * k, 9 * k); ctx.stroke(); ctx.lineWidth = 1.2 * k; roundRect(ctx, 16 * k, 16 * k, W - 32 * k, H - 32 * k, 6 * k); ctx.stroke(); ctx.restore();
    medallion(ctx, W / 2, H / 2, 50 * k, k, ['#8a1a30', '#4a0812'], ['#8a5e14', '#f6d27a', '#7a5010']);
    stagEmblem(ctx, W / 2, H / 2 + 6 * k, 1.15 * k);
  },
};
T_LUXO.courtFrame = courtFrameStd((s, c, x, y, w, h) => { const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, isRed(s) ? '#f7e6cc' : '#ece8da'); g.addColorStop(0.5, isRed(s) ? '#f1d9b8' : '#e2dcc8'); g.addColorStop(1, isRed(s) ? '#f7e6cc' : '#ece8da'); return g; });

const T_RUSTICO = {
  surface(ctx, W, H, rnd, k) {
    paperBase(ctx, W, H, rnd, [226, 204, 160], [110, 72, 30]);
    // manchas de chá e sujeira
    for (let i = 0; i < 7; i++) {
      const x = rnd() * W, y = rnd() * H, r = (14 + rnd() * 40) * k;
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, 'rgba(120,80,30,0.16)'); g.addColorStop(0.85, 'rgba(120,80,30,0.08)'); g.addColorStop(1, 'rgba(120,80,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // vinheta de bordas gastas
    const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.85);
    v.addColorStop(0, 'rgba(90,50,10,0)'); v.addColorStop(1, 'rgba(90,50,10,0.45)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    // vincos
    ctx.save(); ctx.lineWidth = 1 * k;
    for (let i = 0; i < 3; i++) {
      const y = H * (0.25 + rnd() * 0.5), a = (rnd() - 0.5) * 0.3;
      ctx.strokeStyle = 'rgba(255,245,220,0.35)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + a * W); ctx.stroke();
      ctx.strokeStyle = 'rgba(90,60,20,0.2)'; ctx.beginPath(); ctx.moveTo(0, y + 1.2 * k); ctx.lineTo(W, y + a * W + 1.2 * k); ctx.stroke();
    }
    ctx.restore();
  },
  frame(ctx, W, H, k) { innerFrame(ctx, W, H, k, 'rgba(110,60,24,0.45)', 10, 4, 1.6); },
  inkColor: (s) => (isRed(s) ? '#8e2a1a' : '#2e2218'),
  compose(ctx, ink, k, rnd) {
    // tinta desbotada e falhada
    const c = canvas(ink.width, ink.height), g = c.getContext('2d');
    g.drawImage(ink, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.6})`; g.beginPath(); g.arc(rnd() * c.width, rnd() * c.height, (0.4 + rnd() * 1.6) * k, 0, TAU); g.fill(); }
    ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(c, 0, 0); ctx.restore();
  },
  ace: aceStd('rgba(110,60,24,0.75)'),
  edge: '#6a4420',
  after(ctx, W, H, k, rnd) {
    // canto rasgado e marcas de dobra
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.moveTo(W, H - 26 * k); ctx.lineTo(W - 6 * k, H - 18 * k); ctx.lineTo(W - 4 * k, H - 10 * k); ctx.lineTo(W - 14 * k, H - 4 * k); ctx.lineTo(W - 22 * k, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    const g = ctx.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#7a5232'); g.addColorStop(1, '#3e2614');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    speckles(ctx, W, H, rnd, 2200, [20, 10, 0], 0.05, 0.15, 0.4 * k, 1.2 * k);
    speckles(ctx, W, H, rnd, 500, [255, 220, 170], 0.03, 0.08, 0.4 * k, 1 * k);
    // costura
    ctx.save(); ctx.strokeStyle = 'rgba(236,210,160,0.75)'; ctx.lineWidth = 1.6 * k; ctx.setLineDash([5 * k, 4 * k]);
    roundRect(ctx, 12 * k, 12 * k, W - 24 * k, H - 24 * k, 8 * k); ctx.stroke(); ctx.restore();
    // escudo com divisa
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k);
    const sh = () => { ctx.beginPath(); ctx.moveTo(-40, -46); ctx.lineTo(40, -46); ctx.lineTo(40, -4); ctx.bezierCurveTo(40, 26, 18, 42, 0, 52); ctx.bezierCurveTo(-18, 42, -40, 26, -40, -4); ctx.closePath(); };
    sh(); const sg = ctx.createLinearGradient(-40, -46, 40, 52); sg.addColorStop(0, '#5e7894'); sg.addColorStop(1, '#2c3c52'); ctx.fillStyle = sg; ctx.fill();
    ctx.save(); sh(); ctx.clip();
    ctx.fillStyle = '#c9a25a'; ctx.beginPath(); ctx.moveTo(-44, 10); ctx.lineTo(0, -22); ctx.lineTo(44, 10); ctx.lineTo(44, 30); ctx.lineTo(0, -2); ctx.lineTo(-44, 30); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
    sh(); ctx.strokeStyle = '#9aa4ae'; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = '#2a2420'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  },
};
T_RUSTICO.courtFrame = courtFrameStd((s) => (isRed(s) ? 'rgba(230,192,160,0.8)' : 'rgba(200,196,198,0.8)'));

const T_METAL = {
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#e9edf1'); g.addColorStop(0.35, '#aab2bb'); g.addColorStop(0.55, '#d6dbe0'); g.addColorStop(0.8, '#8f98a2'); g.addColorStop(1, '#c4cad0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // escovado
    ctx.save();
    for (let i = 0; i < 260; i++) {
      const y = rnd() * H;
      ctx.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.05 + rnd() * 0.12})` : `rgba(40,48,60,${0.04 + rnd() * 0.08})`;
      ctx.lineWidth = (0.4 + rnd() * 0.8) * k;
      ctx.beginPath(); ctx.moveTo(rnd() * W * 0.3, y); ctx.lineTo(W * (0.6 + rnd() * 0.4), y + (rnd() - 0.5) * 2 * k); ctx.stroke();
    }
    ctx.restore();
  },
  frame(ctx, W, H, k) {
    ctx.save();
    // chanfro afiado
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.moveTo(4 * k, H - 16 * k); ctx.lineTo(4 * k, 16 * k); ctx.lineTo(16 * k, 4 * k); ctx.lineTo(W - 16 * k, 4 * k); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,46,56,0.7)';
    ctx.beginPath(); ctx.moveTo(W - 4 * k, 16 * k); ctx.lineTo(W - 4 * k, H - 16 * k); ctx.lineTo(W - 16 * k, H - 4 * k); ctx.lineTo(16 * k, H - 4 * k); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,66,80,0.55)'; ctx.lineWidth = 1.2 * k;
    ctx.beginPath(); ctx.moveTo(10 * k, 18 * k); ctx.lineTo(18 * k, 10 * k); ctx.lineTo(W - 18 * k, 10 * k); ctx.lineTo(W - 10 * k, 18 * k); ctx.lineTo(W - 10 * k, H - 18 * k); ctx.lineTo(W - 18 * k, H - 10 * k); ctx.lineTo(18 * k, H - 10 * k); ctx.lineTo(10 * k, H - 18 * k); ctx.closePath(); ctx.stroke();
    // rebites
    for (const [x, y] of [[18, 18], [W / k - 18, 18], [18, H / k - 18], [W / k - 18, H / k - 18]]) {
      const rg = ctx.createRadialGradient((x - 1) * k, (y - 1) * k, 0, x * k, y * k, 3.4 * k);
      rg.addColorStop(0, '#ffffff'); rg.addColorStop(1, '#5a626e');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x * k, y * k, 3.2 * k, 0, TAU); ctx.fill();
    }
    ctx.restore();
  },
  inkColor: (s) => (isRed(s) ? '#c0281e' : '#1a2034'),
  compose(ctx, ink, k) {
    // esmalte embutido: sombra escura acima/esquerda, brilho claro embaixo/direita
    const hi = tint(ink, 'rgba(255,255,255,0.85)'), lo = tint(ink, 'rgba(30,34,44,0.75)');
    ctx.drawImage(lo, -1 * k, -1 * k);
    ctx.drawImage(hi, 1 * k, 1 * k);
    ctx.drawImage(ink, 0, 0);
    ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.restore();
  },
  ace: aceStd('rgba(60,66,80,0.6)'),
  edge: '#4a525e',
  back(ctx, W, H, k, rnd) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#4a3478'); g.addColorStop(0.5, '#2e1e50'); g.addColorStop(1, '#4a3478');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    lattice(ctx, W, H, k, 'rgba(200,170,255,0.14)', 14);
    backFrame(ctx, W, H, k, '#d9a441');
    medallion(ctx, W / 2, H / 2, 42 * k, k, ['#3e2a66', '#1e1236'], ['#8a5e14', '#f6d27a', '#7a5010']);
    ctx.save(); ctx.fillStyle = goldGrad(ctx, W / 2 - 25 * k, H / 2 - 25 * k, W / 2 + 25 * k, H / 2 + 25 * k); suit(ctx, 'e', W / 2, H / 2, 50 * k); ctx.restore();
    T_METAL.frame(ctx, W, H, k);
  },
};
T_METAL.courtFrame = courtFrameStd((s, c, x, y, w, h) => { const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, isRed(s) ? '#f0d2cc' : '#d2d8ea'); g.addColorStop(1, isRed(s) ? '#c89c96' : '#9ea8c4'); return g; });

function tint(src, color) {
  const t = canvas(src.width, src.height), g = t.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
  return t;
}

// ---- baralhos de tinta luminosa
function glowDeck({ surface, pal, frame, back, figGlow = 0.55, extra }) {
  const T = {
    surface, frame, back, pal,
    inkColor: (s) => rgb(pal(s).bright),
    compose(ctx, ink, k, rnd, s) { glowComposite(ctx, ink, pal(s), k, 1); },
    ace(ctx, s, cx, cy, k, col) {
      const P = pal(s);
      ctx.save();
      ctx.strokeStyle = rgb(P.mid, 0.8); ctx.lineWidth = 1.4 * k;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(cx, cy, (54 + i * 9) * k, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = rgb(P.bright);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; star4(ctx, cx + Math.cos(a) * 72 * k, cy + Math.sin(a) * 72 * k, 4 * k); }
      ctx.restore();
      ctx.fillStyle = col;
      suit(ctx, s, cx, cy, 88 * k);
      ctx.fillStyle = rgb(P.core);
      suit(ctx, s, cx, cy, 40 * k);
    },
    edge: 'rgba(0,0,0,0.9)',
    figGlow, extra,
  };
  T.courtFrame = courtFrameStd(null, pal);
  return T;
}

const T_MADEIRA = glowDeck({
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#3a2312'); g.addColorStop(0.5, '#4e301a'); g.addColorStop(1, '#3a2312');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    grainLines(ctx, W, H, rnd, 70, [20, 10, 4], 0.15, 0.45, true, 8);
    grainLines(ctx, W, H, rnd, 30, [140, 90, 50], 0.05, 0.14, true, 8);
    // tábuas
    ctx.fillStyle = 'rgba(10,5,2,0.55)';
    for (const x of [W * 0.34, W * 0.67]) ctx.fillRect(x, 0, 1.4 * k, H);
    const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.85);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  },
  pal: (s) => SUIT_GLOW_HD[s],
  frame(ctx, W, H, k, s) {
    const P = SUIT_GLOW_HD[s];
    ctx.save();
    ctx.strokeStyle = 'rgba(160,110,60,0.55)'; ctx.lineWidth = 2 * k;
    roundRect(ctx, 7 * k, 7 * k, W - 14 * k, H - 14 * k, 9 * k); ctx.stroke();
    // trepadeira luminosa nos cantos (só nas cartas grandes)
    if (k < 0.75) { ctx.restore(); return; }
    ctx.shadowColor = rgb(P.mid); ctx.shadowBlur = 6 * k;
    ctx.strokeStyle = rgb(P.bright, 0.85); ctx.fillStyle = rgb(P.bright, 0.85); ctx.lineWidth = 1.4 * k;
    for (const [x, y, a] of [[W - 14 * k, 14 * k, Math.PI / 2], [14 * k, H - 14 * k, -Math.PI / 2]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(14 * k, 4 * k, 22 * k, 16 * k, 34 * k, 18 * k); ctx.stroke();
      for (let i = 1; i <= 3; i++) { ctx.save(); ctx.translate(i * 9 * k, i * 5 * k); ctx.rotate(0.6 + i * 0.2); ctx.beginPath(); ctx.ellipse(0, -4 * k, 2.4 * k, 5 * k, 0, 0, TAU); ctx.fill(); ctx.restore(); }
      ctx.restore();
    }
    ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    T_MADEIRA.surface(ctx, W, H, rnd, k);
    const P = SUIT_GLOW_HD.p;
    ctx.save();
    ctx.strokeStyle = 'rgba(160,110,60,0.6)'; ctx.lineWidth = 2.2 * k;
    roundRect(ctx, 9 * k, 9 * k, W - 18 * k, H - 18 * k, 9 * k); ctx.stroke();
    ctx.shadowColor = rgb(P.mid); ctx.shadowBlur = 12 * k;
    ctx.strokeStyle = rgb(P.bright, 0.9); ctx.lineWidth = 2 * k;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 62 * k, 0, TAU); ctx.stroke();
    ctx.setLineDash([2 * k, 7 * k]); ctx.lineWidth = 3 * k;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 74 * k, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = rgb(P.bright);
    suit(ctx, 'p', W / 2, H / 2, 84 * k);
    ctx.fillStyle = rgb(P.core); ctx.shadowBlur = 4 * k;
    suit(ctx, 'p', W / 2, H / 2, 36 * k);
    ctx.restore();
  },
});

const T_SOMBRA = glowDeck({
  surface(ctx, W, H, rnd, k) {
    ctx.fillStyle = '#0c0912'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = rnd() * H, r = (20 + rnd() * 60) * k;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = rnd() < 0.5 ? [70, 56, 100] : [40, 34, 60];
      g.addColorStop(0, rgb(c, 0.22)); g.addColorStop(1, rgb(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // fiapos de fumaça
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      ctx.strokeStyle = `rgba(150,140,190,${0.06 + rnd() * 0.08})`; ctx.lineWidth = (3 + rnd() * 8) * k;
      const x = rnd() * W;
      ctx.beginPath(); ctx.moveTo(x, H); ctx.bezierCurveTo(x + (rnd() - 0.5) * 60 * k, H * 0.7, x + (rnd() - 0.5) * 80 * k, H * 0.4, x + (rnd() - 0.5) * 50 * k, H * (0.1 + rnd() * 0.3)); ctx.stroke();
    }
    ctx.restore();
  },
  pal: (s) => (isRed(s) ? SHADOW_PAL.red : SHADOW_PAL.dark),
  frame(ctx, W, H, k, s) {
    const P = isRed(s) ? SHADOW_PAL.red : SHADOW_PAL.dark;
    ctx.save(); ctx.shadowColor = rgb(P.mid); ctx.shadowBlur = 6 * k;
    ctx.strokeStyle = rgb(P.bright, 0.4); ctx.lineWidth = 1.2 * k;
    roundRect(ctx, 8 * k, 8 * k, W - 16 * k, H - 16 * k, 10 * k); ctx.stroke(); ctx.restore();
  },
  extra(ctx, W, H, k, rnd) {
    // bordas esfumaçadas escorrendo
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 40; i++) {
      const side = Math.floor(rnd() * 4), t = rnd();
      const x = side === 0 ? t * W : side === 1 ? W : side === 2 ? t * W : 0;
      const y = side === 0 ? 0 : side === 1 ? t * H : side === 2 ? H : t * H;
      const r = (2 + rnd() * 5) * k;
      ctx.fillStyle = `rgba(0,0,0,${0.4 + rnd() * 0.5})`; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    T_SOMBRA.surface(ctx, W, H, rnd, k);
    ctx.save();
    ctx.fillStyle = '#e8e4ff';
    for (let i = 0; i < 40; i++) { ctx.globalAlpha = 0.3 + rnd() * 0.7; star4(ctx, rnd() * W, rnd() * H, (1 + rnd() * 3) * k); }
    ctx.globalAlpha = 1;
    // lua crescente
    const moon = canvas(W, H), mc = moon.getContext('2d');
    const mg = mc.createRadialGradient(W / 2 - 14 * k, H / 2 + 6 * k, 4 * k, W / 2, H / 2, 40 * k);
    mg.addColorStop(0, '#ffffff'); mg.addColorStop(1, '#cfc6ff');
    mc.fillStyle = mg; mc.beginPath(); mc.arc(W / 2, H / 2, 40 * k, 0, TAU); mc.fill();
    mc.globalCompositeOperation = 'destination-out';
    mc.beginPath(); mc.arc(W / 2 + 16 * k, H / 2 - 10 * k, 34 * k, 0, TAU); mc.fill();
    ctx.shadowColor = '#b9b0ff'; ctx.shadowBlur = 20 * k;
    ctx.drawImage(moon, 0, 0);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(200,190,255,0.35)'; ctx.lineWidth = 1.2 * k;
    roundRect(ctx, 9 * k, 9 * k, W - 18 * k, H - 18 * k, 10 * k); ctx.stroke();
    ctx.restore();
  },
});

const T_VIOLETA = glowDeck({
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 10, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#4a1a6e'); g.addColorStop(1, '#1c0630');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    speckles(ctx, W, H, rnd, 1400, [255, 200, 255], 0.02, 0.06, 0.3 * k, 0.9 * k);
    // filetes de energia
    ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = '#ff4ac8'; ctx.shadowBlur = 6 * k;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = `rgba(255,${120 + rnd() * 80},240,${0.25 + rnd() * 0.3})`; ctx.lineWidth = (0.6 + rnd() * 1.2) * k;
      let x = rnd() * W, y = 0;
      ctx.beginPath(); ctx.moveTo(x, y);
      while (y < H) { x += (rnd() - 0.5) * 30 * k; y += (10 + rnd() * 24) * k; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
  },
  pal: (s) => (isRed(s) ? VIOLET_PAL.red : VIOLET_PAL.dark),
  frame(ctx, W, H, k, s) {
    const P = isRed(s) ? VIOLET_PAL.red : VIOLET_PAL.dark;
    ctx.save(); ctx.shadowColor = rgb(P.mid); ctx.shadowBlur = 8 * k;
    ctx.strokeStyle = rgb(P.bright, 0.75); ctx.lineWidth = 1.6 * k;
    roundRect(ctx, 7 * k, 7 * k, W - 14 * k, H - 14 * k, 10 * k); ctx.stroke(); ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    T_VIOLETA.surface(ctx, W, H, rnd, k);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.shadowColor = '#ff4ac8'; ctx.shadowBlur = 14 * k;
    for (let ring = 0; ring < 3; ring++) {
      const n = 10 + ring * 4, len = (88 - ring * 22) * k;
      for (let i = 0; i < n; i++) {
        ctx.save(); ctx.rotate((i / n) * TAU + ring * 0.2);
        const g = ctx.createLinearGradient(0, 0, 0, -len);
        g.addColorStop(0, `rgba(255,240,255,${0.9 - ring * 0.15})`); g.addColorStop(1, 'rgba(255,74,200,0.15)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.22, -len * 0.55, 0, -len); ctx.quadraticCurveTo(-len * 0.22, -len * 0.55, 0, 0); ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = '#fff2fc'; ctx.beginPath(); ctx.arc(0, 0, 6 * k, 0, TAU); ctx.fill();
    ctx.restore();
    T_VIOLETA.frame(ctx, W, H, k, 'c');
  },
});

const T_ELEMENTAL = glowDeck({
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#3c4a2a'); g.addColorStop(1, '#1c2414');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    speckles(ctx, W, H, rnd, 1800, [200, 230, 160], 0.02, 0.06, 0.3 * k, 1 * k);
    grainLines(ctx, W, H, rnd, 14, [10, 20, 6], 0.1, 0.2, false, 3);
  },
  pal: (s) => ELEMENT_PAL[s],
  frame(ctx, W, H, k) {
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ff8c32'); g.addColorStop(0.5, '#a890ff'); g.addColorStop(1, '#6ed2ff');
    ctx.shadowColor = '#c0a0ff'; ctx.shadowBlur = 6 * k;
    ctx.strokeStyle = g; ctx.lineWidth = 2.4 * k;
    roundRect(ctx, 7 * k, 7 * k, W - 14 * k, H - 14 * k, 10 * k); ctx.stroke();
    ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    T_ELEMENTAL.surface(ctx, W, H, rnd, k);
    T_ELEMENTAL.frame(ctx, W, H, k);
    const cx = W / 2, cy = H / 2;
    ctx.save();
    // orbe
    const og = ctx.createRadialGradient(cx - 10 * k, cy - 10 * k, 2 * k, cx, cy, 34 * k);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.4, '#9ad8ff'); og.addColorStop(1, '#2a5aa8');
    ctx.shadowColor = '#7ad0ff'; ctx.shadowBlur = 20 * k;
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(cx, cy, 30 * k, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(200,230,255,0.5)'; ctx.lineWidth = 1.2 * k;
    ctx.beginPath(); ctx.ellipse(cx, cy, 58 * k, 20 * k, -0.3, 0, TAU); ctx.stroke();
    // chama, raio e floco em volta
    const sym = (x, y, kind) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
      if (kind === 'fire') { ctx.shadowColor = '#ff7a2a'; ctx.shadowBlur = 10; const fg = ctx.createLinearGradient(0, 14, 0, -16); fg.addColorStop(0, '#ffd24a'); fg.addColorStop(1, '#ff5a1a'); ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-12, 10, -10, -4, 0, -16); ctx.bezierCurveTo(2, -6, 12, -2, 10, 6); ctx.bezierCurveTo(9, 12, 4, 14, 0, 14); ctx.fill(); }
      else if (kind === 'bolt') { ctx.shadowColor = '#a890ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#d8ccff'; ctx.beginPath(); ctx.moveTo(4, -16); ctx.lineTo(-8, 2); ctx.lineTo(0, 2); ctx.lineTo(-4, 16); ctx.lineTo(9, -3); ctx.lineTo(1, -3); ctx.closePath(); ctx.fill(); }
      else { ctx.shadowColor = '#8adcff'; ctx.shadowBlur = 10; ctx.strokeStyle = '#dff6ff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 14); ctx.moveTo(-4, -10); ctx.lineTo(0, -6); ctx.lineTo(4, -10); ctx.moveTo(-4, 10); ctx.lineTo(0, 6); ctx.lineTo(4, 10); ctx.stroke(); } }
      ctx.restore();
    };
    sym(cx, cy - 74 * k, 'fire'); sym(cx - 62 * k, cy + 52 * k, 'bolt'); sym(cx + 62 * k, cy + 52 * k, 'ice');
    ctx.restore();
  },
});

const T_ALCATEIA = glowDeck({
  surface(ctx, W, H, rnd, k) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1e2a40'); g.addColorStop(1, '#111827');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    speckles(ctx, W, H, rnd, 2400, [0, 0, 0], 0.08, 0.2, 0.4 * k, 1.1 * k);
    speckles(ctx, W, H, rnd, 600, [160, 190, 230], 0.03, 0.07, 0.4 * k, 1 * k);
    // riscos de velocidade
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { ctx.strokeStyle = `rgba(170,200,240,${0.05 + rnd() * 0.08})`; ctx.lineWidth = (0.6 + rnd()) * k; const y = rnd() * H, x = rnd() * W * 0.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (30 + rnd() * 70) * k, y); ctx.stroke(); }
    // marcas de garra
    const cx = W * (0.55 + rnd() * 0.25), cy = H * (0.6 + rnd() * 0.2);
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2.6 * k; ctx.beginPath(); ctx.moveTo(cx + i * 7 * k, cy - 22 * k); ctx.quadraticCurveTo(cx + i * 7 * k - 6 * k, cy, cx + i * 7 * k - 14 * k, cy + 22 * k); ctx.stroke(); ctx.strokeStyle = 'rgba(200,215,240,0.22)'; ctx.lineWidth = 0.8 * k; ctx.stroke(); }
    ctx.restore();
  },
  pal: (s) => (isRed(s) ? PACK_PAL.red : PACK_PAL.dark),
  frame(ctx, W, H, k) {
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#dfe6f0'); g.addColorStop(0.5, '#6d7890'); g.addColorStop(1, '#c4ccd8');
    ctx.strokeStyle = g; ctx.lineWidth = 5 * k;
    roundRect(ctx, 5 * k, 5 * k, W - 10 * k, H - 10 * k, 10 * k); ctx.stroke();
    ctx.fillStyle = '#e6ecf4';
    const rv = [];
    for (let i = 0; i <= 6; i++) { rv.push([5 + (i / 6) * (W / k - 10), 5], [5 + (i / 6) * (W / k - 10), H / k - 5]); }
    for (let i = 1; i < 8; i++) { rv.push([5, 5 + (i / 8) * (H / k - 10)], [W / k - 5, 5 + (i / 8) * (H / k - 10)]); }
    for (const [x, y] of rv) { ctx.beginPath(); ctx.arc(x * k, y * k, 1.5 * k, 0, TAU); ctx.fill(); }
    // tufos de pelo nos cantos
    ctx.strokeStyle = 'rgba(220,228,240,0.6)'; ctx.lineWidth = 1 * k; ctx.lineCap = 'round';
    for (const [x, y, a] of [[10, 10, 0.8], [W / k - 10, H / k - 10, 0.8 + Math.PI]]) {
      for (let i = 0; i < 9; i++) { const aa = a + (i - 4) * 0.12; ctx.beginPath(); ctx.moveTo(x * k, y * k); ctx.quadraticCurveTo((x + Math.cos(aa) * 9) * k, (y + Math.sin(aa) * 6) * k, (x + Math.cos(aa) * 16) * k, (y + Math.sin(aa) * 16) * k); ctx.stroke(); }
    }
    ctx.restore();
  },
  back(ctx, W, H, k, rnd) {
    T_ALCATEIA.surface(ctx, W, H, rnd, k);
    T_ALCATEIA.frame(ctx, W, H, k);
    medallion(ctx, W / 2, H / 2, 48 * k, k, ['#26324a', '#0c121e'], ['#e6ecf4', '#6d7890', '#c4ccd8']);
    wolfEmblem(ctx, W / 2, H / 2, 1.05 * k);
  },
});
// a tinta da alcateia deixa um rastro de velocidade
T_ALCATEIA.compose = (ctx, ink, k, rnd, s) => {
  const P = isRed(s) ? PACK_PAL.red : PACK_PAL.dark;
  ctx.save();
  for (let i = 4; i >= 1; i--) { ctx.globalAlpha = 0.12 * (5 - i) / 4; ctx.drawImage(ink, -i * 3.5 * k, 0); }
  ctx.restore();
  glowComposite(ctx, ink, P, k, 0.7);
};

const THEMES = { normal: T_NORMAL, madeira: T_MADEIRA, rustico: T_RUSTICO, sangue: T_NORMAL, metal: T_METAL, sombra: T_SOMBRA, violeta: T_VIOLETA, luxo: T_LUXO, elemental: T_ELEMENTAL, alcateia: T_ALCATEIA };

// ------------------------------------------------------------------ sangue
function blob(ctx, cx, cy, r, rnd, spikes = 0) {
  const n = 22, ph = rnd() * 10;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    let rr = r * (0.8 + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 7 + ph * 2) + (rnd() - 0.5) * 0.12);
    if (spikes && rnd() < spikes) rr *= 1.25 + rnd() * 0.5;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
function paintBlood(o, W, H, rnd, lg, onBack) {
  const U = W / 44;
  const fresh = onBack ? '#d01a1a' : '#9c0d0d', dark = onBack ? '#3a0000' : '#5a0303';
  o.save();
  o.globalCompositeOperation = onBack ? 'source-over' : 'multiply';
  if (rnd() < 0.85) {
    const corner = Math.floor(rnd() * 4);
    const cx = corner % 2 ? W * (0.85 + rnd() * 0.2) : W * (-0.05 + rnd() * 0.2);
    const cy = corner < 2 ? H * (0.6 + rnd() * 0.45) : H * (-0.05 + rnd() * 0.35);
    const r = W * (0.32 + rnd() * 0.22);
    const g = o.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, onBack ? 'rgba(40,0,0,0.85)' : 'rgba(120,6,6,0.75)');
    g.addColorStop(0.65, onBack ? 'rgba(60,0,0,0.6)' : 'rgba(150,20,20,0.5)');
    g.addColorStop(1, 'rgba(160,30,30,0)');
    o.fillStyle = g; blob(o, cx, cy, r, rnd); o.fill();
  }
  const splats = lg ? 2 + Math.floor(rnd() * 2) : 1 + Math.floor(rnd() * 2);
  for (let kk = 0; kk < splats; kk++) {
    const cx = W * (0.15 + rnd() * 0.7), cy = H * (0.15 + rnd() * 0.7);
    const r = U * (2.2 + rnd() * 3.2) * (lg ? 1 : 1.4);
    o.fillStyle = fresh; o.globalAlpha = 0.92; blob(o, cx, cy, r, rnd, 0.3); o.fill();
    o.globalAlpha = 0.5; o.fillStyle = dark; blob(o, cx + r * 0.15, cy + r * 0.1, r * 0.55, rnd); o.fill();
    const drops = 10 + Math.floor(rnd() * 12);
    for (let i = 0; i < drops; i++) {
      const a = rnd() * TAU, d = r * (1.2 + rnd() * 2.6), dr = U * (0.25 + rnd() * 0.9) * (lg ? 1 : 1.3);
      o.globalAlpha = 0.75 + rnd() * 0.2; o.fillStyle = rnd() < 0.3 ? dark : fresh;
      o.beginPath(); o.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, dr * (1.4 + rnd()), dr, a, 0, TAU); o.fill();
    }
  }
  const drips = lg ? 2 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 2);
  for (let kk = 0; kk < drips; kk++) {
    const x = W * (0.12 + rnd() * 0.76), len = H * (0.12 + rnd() * 0.4), wd = U * (0.8 + rnd() * 1.1) * (lg ? 1 : 1.3);
    const g = o.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, dark); g.addColorStop(0.3, fresh); g.addColorStop(1, fresh);
    o.globalAlpha = 0.9; o.fillStyle = g;
    o.beginPath(); o.moveTo(x - wd * 1.8, 0); o.quadraticCurveTo(x - wd * 0.4, len * 0.25, x - wd * 0.5, len - wd); o.arc(x, len - wd, wd * 1.05, Math.PI, 0, true); o.quadraticCurveTo(x + wd * 0.4, len * 0.25, x + wd * 1.8, 0); o.closePath(); o.fill();
  }
  if (rnd() < (lg ? 0.8 : 0.5)) {
    const x0 = W * (0.1 + rnd() * 0.3), y0 = H * (0.35 + rnd() * 0.35);
    const ang = -0.5 + rnd() * 0.5, len = W * (0.5 + rnd() * 0.35), thick = U * (2.5 + rnd() * 2);
    o.globalAlpha = 0.28; o.fillStyle = fresh;
    for (let t = 0; t < 1; t += 0.03) { o.beginPath(); o.ellipse(x0 + Math.cos(ang) * len * t, y0 + Math.sin(ang) * len * t, thick * (1 - t * 0.6), thick * 0.55 * (1 - t * 0.5), ang, 0, TAU); o.fill(); }
  }
  o.restore();
  o.save();
  o.globalAlpha = onBack ? 0.35 : 0.22; o.fillStyle = '#ffffff';
  for (let kk = 0; kk < (lg ? 3 : 1); kk++) { o.beginPath(); o.ellipse(W * (0.2 + rnd() * 0.6), H * (0.2 + rnd() * 0.6), U * 0.7, U * 0.35, -0.6, 0, TAU); o.fill(); }
  o.restore();
}

// ------------------------------------------------------------------ manilha
function manilhaHD(ctx, W, H, k) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,210,80,0.95)'; ctx.shadowBlur = 8 * k;
  ctx.strokeStyle = goldGrad(ctx, 0, 0, W, H); ctx.lineWidth = 4 * k;
  roundRect(ctx, 2 * k, 2 * k, W - 4 * k, H - 4 * k, 12 * k); ctx.stroke();
  ctx.lineWidth = 1.4 * k; ctx.strokeStyle = '#fff1c0';
  roundRect(ctx, 6.5 * k, 6.5 * k, W - 13 * k, H - 13 * k, 9 * k); ctx.stroke();
  ctx.fillStyle = '#ffe27a';
  star4(ctx, W - 20 * k, 20 * k, 9 * k);
  ctx.fillStyle = '#ffffff';
  star4(ctx, W - 20 * k, 20 * k, 4 * k);
  ctx.restore();
}

// ------------------------------------------------------------------ API
/** Desenha uma carta (ou o verso, com id = null) num canvas novo. */
export function drawCardHD(id, size, manilha, deck) {
  const [W, H] = HD_SIZES[size];
  const k = W / 240;
  const T = THEMES[deck] || T_NORMAL;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const seed = strHash(`${id || 'back'}|${deck}|${size}`);
  const rnd = rng(seed);
  const R = 13 * k;
  ctx.save();
  roundRect(ctx, 0, 0, W, H, R);
  ctx.clip();
  if (!id) {
    T.back(ctx, W, H, k, rnd);
    if (deck === 'sangue') paintBlood(ctx, W, H, rnd, size === 'lg', true);
  } else {
    const s = id[1];
    T.surface(ctx, W, H, rnd, k, s);
    if (T.frame) T.frame(ctx, W, H, k, s);
    const ink = canvas(W, H), ic = ink.getContext('2d');
    // figuras: direto na carta (as luminosas com um halo mais leve)
    const fig = canvas(W, H), fc = fig.getContext('2d');
    drawInk(ic, fc, id, W, H, size, T);
    if (T.figGlow) {
      const P = T.pal(s);
      ctx.save(); ctx.shadowColor = rgb(P.mid, 0.8); ctx.shadowBlur = 5 * k * T.figGlow; ctx.drawImage(fig, 0, 0); ctx.restore();
    } else ctx.drawImage(fig, 0, 0);
    T.compose(ctx, ink, k, rnd, s);
    if (T.extra) T.extra(ctx, W, H, k, rnd);
    if (deck === 'sangue') {
      paintBlood(ctx, W, H, rnd, size === 'lg', false);
      // índices sempre legíveis por cima do sangue
      const idx = canvas(W, H), xc = idx.getContext('2d');
      xc.fillStyle = T.inkColor(s);
      const r = id[0];
      if (size === 'lg') {
        for (const flip of [false, true]) { xc.save(); if (flip) { xc.translate(W, H); xc.rotate(Math.PI); } rankText(xc, r, 24 * k, 46 * k, 30 * k); suit(xc, s, 24 * k, 66 * k, 21 * k); xc.restore(); }
      } else { const ks = W / 120; rankText(xc, r, 22 * ks, 44 * ks, 34 * ks); suit(xc, s, 22 * ks, 64 * ks, 22 * ks); }
      ctx.save(); ctx.shadowColor = 'rgba(242,227,194,0.95)'; ctx.shadowBlur = 3 * k; ctx.drawImage(idx, 0, 0); ctx.drawImage(idx, 0, 0); ctx.restore();
    }
    if (T.after) T.after(ctx, W, H, k, rnd);
  }
  ctx.restore();
  // contorno da carta
  ctx.save();
  roundRect(ctx, 0.75 * k, 0.75 * k, W - 1.5 * k, H - 1.5 * k, R);
  ctx.strokeStyle = T.edge || 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1.5 * k;
  ctx.stroke();
  ctx.restore();
  if (id && manilha) manilhaHD(ctx, W, H, k);
  return c;
}

/** Há desenho em alta resolução para este baralho? */
export function hasThemeHD(deck) {
  return !!THEMES[deck];
}
