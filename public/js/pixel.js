// Utilitários de desenho em pixel art: texto bitmap, buffer de pixels e ruído.
import { GLYPHS } from './font-data.js';

/** Largura (em pixels de arte) de um texto na fonte bitmap. */
export function textWidth(str) {
  let w = 0;
  for (const ch of str) {
    const g = GLYPHS[ch] || GLYPHS['?'];
    w += g[0] + 1;
  }
  return Math.max(0, w - 1);
}

/**
 * Desenha texto bitmap em um contexto 2D (retângulos inteiros: nítido).
 * y é o topo das maiúsculas. scale = tamanho do pixel.
 */
export function drawText(ctx, str, x, y, { scale = 1, color = '#fff', align = 'left' } = {}) {
  const w = textWidth(str) * scale;
  let cx = align === 'center' ? Math.round(x - w / 2) : align === 'right' ? Math.round(x - w) : Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = color;
  for (const ch of str) {
    const g = GLYPHS[ch] || GLYPHS['?'];
    const [gw, above, , rows] = g;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const py = y + (r - above) * scale;
      let c = 0;
      while (c < row.length) {
        if (row[c] === '1') {
          const c0 = c;
          while (c < row.length && row[c] === '1') c++;
          ctx.fillRect(cx + c0 * scale, py, (c - c0) * scale, scale);
        } else c++;
      }
    }
    cx += (gw + 1) * scale;
  }
  return w;
}

/** Texto com contorno e sombra, pré-renderizado num canvas (cacheado). */
const textCache = new Map();
export function textSprite(str, { color = '#ffd36b', outline = '#2a1206', shadow = '#000', inner = null } = {}) {
  const key = [str, color, outline, shadow, inner].join('|');
  if (textCache.has(key)) return textCache.get(key);
  const w = textWidth(str) + 4;
  const h = 7 + 2 + 2 + 4 + 1; // acentos + descendentes + contorno + sombra
  const c = document.createElement('canvas');
  c.width = w + 1; c.height = h;
  const ctx = c.getContext('2d');
  const oy = 4;
  if (shadow) drawText(ctx, str, 2, oy + 2, { color: shadow });
  if (outline) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) drawText(ctx, str, 2 + dx, oy + dy, { color: outline });
  drawText(ctx, str, 2, oy, { color });
  if (inner) {
    // brilho nas duas primeiras linhas das letras
    ctx.save();
    ctx.beginPath(); ctx.rect(0, oy, c.width, 2); ctx.clip();
    drawText(ctx, str, 2, oy, { color: inner });
    ctx.restore();
  }
  textCache.set(key, c);
  return c;
}

/** Desenha bitmap de linhas ('#' ou caracteres de paleta) num contexto. */
export function drawBitmap(ctx, rows, x, y, palette, scale = 1) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
    }
  }
}

// ----------------------------------------------------------------- ruído
export function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const s = (t) => t * t * (3 - 2 * t);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  const u = s(xf), v = s(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16));

/** Buffer RGBA simples com primitivas nítidas (sem antialias). */
export class PixelBuffer {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  set(x, y, r, g, b, a = 255) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (a >= 255) { this.data[i] = r; this.data[i + 1] = g; this.data[i + 2] = b; this.data[i + 3] = 255; return; }
    const t = a / 255, d = this.data;
    d[i] = d[i] + (r - d[i]) * t; d[i + 1] = d[i + 1] + (g - d[i + 1]) * t; d[i + 2] = d[i + 2] + (b - d[i + 2]) * t;
    d[i + 3] = Math.max(d[i + 3], a);
  }
  toCanvas(canvas) {
    const c = canvas || document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    c.getContext('2d').putImageData(new ImageData(this.data, this.w, this.h), 0, 0);
    return c;
  }
}

/** Preenche um polígono com retângulos inteiros (scanline, nítido). */
export function fillPoly(ctx, pts, color) {
  if (pts.length < 3) return;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  minY = Math.max(Math.floor(minY), -2000); maxY = Math.min(Math.ceil(maxY), 4000);
  ctx.fillStyle = color;
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy)) xs.push(a.x + ((sy - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.round(xs[i]), x1 = Math.round(xs[i + 1]);
      if (x1 > x0) ctx.fillRect(x0, y, x1 - x0, 1);
    }
  }
}

export function rgb(r, g, b, a = 1) {
  return a >= 1 ? `rgb(${r | 0},${g | 0},${b | 0})` : `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}
