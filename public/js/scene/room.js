// A taverna: cenário estático renderizado por raios (perspectiva correta, luz
// pontilhada em Bayer) + elementos animados (fogo, lanternas, frequentadores, poeira).
import { WORLD } from './camera.js';
import { PixelBuffer, hash2, vnoise, BAYER4, fillPoly, drawText, textWidth } from '../pixel.js';

const LIGHTS = [
  { p: [-1.6, -0.75, 4.75], c: [1.0, 0.55, 0.25], i: 2.6, r: 1.5 },   // lareira
  { p: [-1.1, 0.95, 2.4], c: [1.0, 0.78, 0.45], i: 1.0, r: 1.15 },    // lanternas
  { p: [1.1, 0.95, 2.4], c: [1.0, 0.78, 0.45], i: 1.0, r: 1.15 },
  { p: [0.3, 1.05, 3.9], c: [1.0, 0.75, 0.42], i: 0.8, r: 1.2 },
  { p: [-0.3, -0.25, 1.27], c: [1.0, 0.7, 0.35], i: 0.55, r: 0.55 },  // vela da mesa
  { p: [1.3, 0.35, 4.85], c: [0.55, 0.62, 1.0], i: 0.45, r: 1.3 },    // luar
  { p: [2.7, 0.2, 3.6], c: [1.0, 0.72, 0.4], i: 0.6, r: 1.0 },        // balcão
];
const AMBIENT = [0.30, 0.22, 0.19];

// Regiões especiais na parede do fundo (Z = backZ)
const FIRE = { x0: -2.35, x1: -0.85, y1: 0.32, ox0: -2.0, ox1: -1.2, oy1: -0.42 };
const WINDOWS = [{ x0: 0.2, x1: 0.95, y0: -0.2, y1: 0.85, moon: true }, { x0: 1.45, x1: 2.2, y0: -0.2, y1: 0.85 }];
const SIGN = { x0: 0.15, x1: 2.25, y0: 1.0, y1: 1.32 };
const SHIELD = { x: -1.6, y: 0.95, r: 0.24 };

function lightAt(x, y, z) {
  let r = AMBIENT[0], g = AMBIENT[1], b = AMBIENT[2];
  for (const L of LIGHTS) {
    const dx = x - L.p[0], dy = y - L.p[1], dz = z - L.p[2];
    const d2 = (dx * dx + dy * dy + dz * dz) / (L.r * L.r);
    const k = L.i / (1 + d2 * 1.6);
    r += L.c[0] * k; g += L.c[1] * k; b += L.c[2] * k;
  }
  return [r, g, b];
}

function woodPlank(u, v, pw, len, seedA, base) {
  const i = Math.floor((u + 50) / pw);
  const fu = (u + 50) / pw - i;
  const off = hash2(i, seedA) * len;
  const j = Math.floor((v + off) / len);
  const fv = (v + off) / len - j;
  const h = hash2(i, j + seedA);
  const grain = vnoise(u * 9 + i * 5, v * 26) * 16 - 8;
  let r = base[0] + h * 24 + grain, g = base[1] + h * 14 + grain * 0.6, b = base[2] + h * 8 + grain * 0.4;
  if (fu < 0.07 || fv < 0.015) { r *= 0.45; g *= 0.45; b *= 0.45; }
  else if (fu > 0.9) { r *= 1.08; g *= 1.08; b *= 1.08; }
  return [r, g, b];
}

function stone(u, y, seed) {
  const bh = 0.21, bw = 0.4;
  const row = Math.floor((y + 50) / bh);
  const fy = (y + 50) / bh - row;
  const off = (row % 2) * 0.5 + hash2(row, seed) * 0.25;
  const col = Math.floor((u + 50) / bw + off);
  const fx = (u + 50) / bw + off - col;
  if (fy < 0.13 || fx < 0.07) return [50, 42, 38];
  const h = hash2(col, row + seed * 31);
  const n = vnoise(u * 16, y * 16) * 20 - 6;
  const edge = fy > 0.86 || fx > 0.93 ? -10 : fy < 0.22 ? 8 : 0;
  const v = 80 + h * 36 + n + edge;
  return [v * 1.03, v * 0.92, v * 0.83];
}

function wallTex(u, y, seed) {
  if (y < -0.33 && y > -0.39) return [74, 44, 26]; // rodapé de madeira
  if (y <= -0.39) return woodPlank(u, y, 0.16, 3, seed + 3, [84, 50, 30]);
  return stone(u, y, seed);
}

function windowTex(w, x, y, out) {
  const wx = (x - w.x0) / (w.x1 - w.x0);
  const wy = (y - w.y0) / (w.y1 - w.y0);
  // topo em arco
  const ax = (wx - 0.5) * 2, ay = (wy - 0.8) / 0.2;
  if (wy > 0.8 && ax * ax + ay * ay > 1) return null;
  const frame = wx < 0.06 || wx > 0.94 || wy < 0.05 || (wy > 0.8 && ax * ax + ay * ay > 0.82) ||
    Math.abs(wx - 0.5) < 0.028 || Math.abs(wy - 0.42) < 0.022 || Math.abs(wy - 0.74) < 0.022;
  out.emissive = !frame;
  if (frame) return [66, 40, 22];
  // céu de entardecer
  let r, g, b;
  const t = wy;
  if (t > 0.55) { const k = (t - 0.55) / 0.45; r = 52 - 26 * k; g = 40 - 12 * k; b = 92 - 12 * k; }
  else if (t > 0.3) { const k = (t - 0.3) / 0.25; r = 150 - 98 * k; g = 76 - 36 * k; b = 96 - 4 * k; }
  else { const k = t / 0.3; r = 232 - 82 * k; g = 140 - 64 * k; b = 72 + 24 * k; }
  // estrelas
  if (t > 0.5 && hash2(Math.floor(x * 140), Math.floor(y * 140)) > 0.985) { r = 255; g = 240; b = 210; }
  // lua
  if (w.moon) {
    const mx = wx - 0.7, my = wy - 0.66;
    if (mx * mx + my * my < 0.012) { r = 246; g = 236; b = 200; if ((mx + 0.03) * (mx + 0.03) + my * my < 0.006) { r = 220; g = 210; b = 180; } }
  }
  // silhuetas da vila
  const cell = Math.floor(x * 9);
  const fx = x * 9 - cell;
  const hb = 0.16 + hash2(cell, 3) * 0.14;
  const roof = hb + (0.5 - Math.abs(fx - 0.5)) * 0.16;
  const chimney = hash2(cell, 5) > 0.6 && fx > 0.66 && fx < 0.76 ? hb + 0.11 : 0;
  if (wy < Math.max(roof, chimney)) {
    r = 30; g = 22; b = 36;
    if (wy < hb - 0.03 && hash2(Math.floor(x * 70), Math.floor(y * 60)) > 0.9) { r = 255; g = 196; b = 92; }
  }
  // colinas
  if (wy < 0.1 + Math.sin(x * 4) * 0.03) { r = 24; g = 20; b = 30; }
  return [r, g, b];
}

function backWallTex(x, y, out) {
  // lareira
  if (x > FIRE.x0 && x < FIRE.x1 && y < FIRE.y1) {
    if (x > FIRE.ox0 && x < FIRE.ox1 && y < FIRE.oy1) {
      const cx = (FIRE.ox0 + FIRE.ox1) / 2;
      const ax = (x - cx) / ((FIRE.ox1 - FIRE.ox0) / 2), ay = (y - (FIRE.oy1 - 0.18)) / 0.18;
      if (y < FIRE.oy1 - 0.18 || ax * ax + ay * ay < 1) {
        out.emissive = true;
        const k = Math.max(0, (y - WORLD.floorY) / (FIRE.oy1 - WORLD.floorY));
        if (y < WORLD.floorY + 0.12) {
          const lg = hash2(Math.floor(x * 30), Math.floor(y * 40));
          return lg > 0.5 ? [92, 48, 24] : [60, 30, 16];
        }
        return [90 - 64 * k, 28 - 18 * k, 10 - 6 * k];
      }
    }
    const s = stone(x * 0.8, y * 0.85, 11);
    return [s[0] * 1.15, s[1] * 1.08, s[2] * 1.0];
  }
  if (x > FIRE.x0 - 0.15 && x < FIRE.x1 + 0.15 && y >= FIRE.y1 && y < FIRE.y1 + 0.12) {
    return woodPlank(y * 3, x, 0.5, 4, 21, y > FIRE.y1 + 0.09 ? [120, 76, 44] : [86, 52, 30]);
  }
  // escudo sobre a lareira
  const sx = x - SHIELD.x, sy = y - SHIELD.y;
  const d = Math.sqrt(sx * sx + sy * sy);
  if (d < SHIELD.r) {
    if (d > SHIELD.r * 0.86) return [196, 150, 70];
    if (Math.abs(sx) < 0.03 || Math.abs(sy) < 0.03) return [210, 168, 80];
    return sx * sy > 0 ? [138, 32, 28] : [40, 54, 98];
  }
  // chaminé
  if (x > FIRE.x0 + 0.25 && x < FIRE.x1 - 0.25 && y >= FIRE.y1 + 0.12) return stone(x * 0.9, y, 17).map((v) => v * 1.05);
  // placa
  if (x > SIGN.x0 && x < SIGN.x1 && y > SIGN.y0 && y < SIGN.y1) {
    const edge = x < SIGN.x0 + 0.04 || x > SIGN.x1 - 0.04 || y < SIGN.y0 + 0.04 || y > SIGN.y1 - 0.04;
    return edge ? [64, 38, 20] : woodPlank(y * 2, x, 0.11, 6, 41, [112, 70, 38]);
  }
  for (const w of WINDOWS) {
    if (x > w.x0 && x < w.x1 && y > w.y0 && y < w.y1) {
      const c = windowTex(w, x, y, out);
      if (c) return c;
    }
    // peitoril
    if (x > w.x0 - 0.06 && x < w.x1 + 0.06 && y > w.y0 - 0.07 && y <= w.y0) return [104, 66, 38];
  }
  return wallTex(x, y, 1);
}

/** Renderiza o cenário estático (sem animações) num canvas de baixa resolução. */
export function renderRoom(cam) {
  const W = Math.ceil(cam.W) + 24, H = Math.ceil(cam.H) + 16; // margem para o parallax
  const ox = 12, oy = 8;
  const buf = new PixelBuffer(W, H);
  const out = { emissive: false };
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const [dx, dy, dz] = cam.ray(px - ox + 0.5, py - oy + 0.5);
      let t = Infinity, kind = 0;
      if (dy < 0) { const tt = WORLD.floorY / dy; if (tt < t) { t = tt; kind = 1; } }
      if (dy > 0) { const tt = WORLD.ceilY / dy; if (tt < t) { t = tt; kind = 2; } }
      if (dz > 0) { const tt = WORLD.backZ / dz; if (tt < t) { t = tt; kind = 3; } }
      if (dx < 0) { const tt = -WORLD.sideX / dx; if (tt < t) { t = tt; kind = 4; } }
      if (dx > 0) { const tt = WORLD.sideX / dx; if (tt < t) { t = tt; kind = 5; } }
      const x = dx * t, y = dy * t, z = dz * t;
      out.emissive = false;
      let c;
      if (kind === 1) c = woodPlank(x, z, 0.26, 1.8, 7, [96, 60, 34]);
      else if (kind === 2) {
        const bz = (z + 50) / 1.3 % 1;
        if (bz < 0.16) c = bz < 0.03 ? [40, 24, 14] : [70, 44, 26];
        else c = woodPlank(z, x, 0.3, 3, 13, [46, 30, 19]);
      } else if (kind === 3) c = backWallTex(x, y, out);
      else if (kind === 4) c = wallTex(z, y, 4);
      else c = rightWallTex(z, y);
      let r = c[0], g = c[1], b = c[2];
      if (!out.emissive) {
        const L = lightAt(x, y, z);
        const bay = BAYER4[py & 3][px & 3];
        const q = (v) => Math.floor(v * 7 + bay) / 7;
        r *= q(L[0]); g *= q(L[1]); b *= q(L[2]);
        const fog = Math.min(0.55, Math.max(0, (t - 2.5) / 9));
        r += (20 - r) * fog; g += (12 - g) * fog; b += (10 - b) * fog;
      }
      buf.set(px, py, r, g, b);
    }
  }
  const canvas = buf.toCanvas();
  const ctx = canvas.getContext('2d');
  ctx.translate(ox, oy);
  drawStaticProps(ctx, cam);
  return { canvas, ox, oy };
}

function rightWallTex(z, y) {
  // prateleiras atrás do balcão
  for (const sy of [0.22, 0.68]) {
    if (z > 2.5 && z < 4.85 && y > sy - 0.04 && y < sy) return [118, 74, 40];
    if (z > 2.5 && z < 4.85 && y > sy - 0.07 && y <= sy - 0.04) return [62, 36, 20];
  }
  return wallTex(z, y, 9);
}

// ---------------------------------------------------------------- objetos estáticos
function P(cam, x, y, z) { return cam.project(x, y, z, false); }

function quad(ctx, cam, pts, color) {
  fillPoly(ctx, pts.map(([x, y, z]) => P(cam, x, y, z)), color);
}

function box(ctx, cam, x0, x1, y0, y1, z0, z1, cols) {
  // faces visíveis a partir da origem
  if (x0 > 0) quad(ctx, cam, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], cols.side);
  if (x1 < 0) quad(ctx, cam, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], cols.side);
  if (y1 < 0) quad(ctx, cam, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], cols.top);
  quad(ctx, cam, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], cols.front);
}

function barrel(ctx, cam, x, z, r, h) {
  const top = P(cam, x, WORLD.floorY + h, z);
  const bot = P(cam, x, WORLD.floorY, z);
  const w = r * top.s;
  const x0 = Math.round(top.x - w), x1 = Math.round(top.x + w);
  for (let px = x0; px <= x1; px++) {
    const k = (px - top.x) / w;
    const shade = 0.55 + 0.45 * Math.cos(k * 1.3 - 0.4);
    const bulge = Math.sqrt(Math.max(0, 1 - k * k));
    ctx.fillStyle = `rgb(${(110 * shade) | 0},${(66 * shade) | 0},${(34 * shade) | 0})`;
    const yt = Math.round(top.y + 2 * (1 - bulge)), yb = Math.round(bot.y - 1 * (1 - bulge));
    ctx.fillRect(px, yt, 1, yb - yt);
  }
  ctx.fillStyle = '#2b2522';
  for (const f of [0.18, 0.5, 0.82]) {
    const yy = Math.round(top.y + (bot.y - top.y) * f);
    ctx.fillRect(x0, yy, x1 - x0 + 1, 1);
  }
  ctx.fillStyle = '#7a4a26';
  ctx.fillRect(x0 + 1, Math.round(top.y) - 1, x1 - x0 - 1, 2);
}

function drawBanner(ctx, cam, x, z, col, emblem) {
  const w = 0.24;
  const a = P(cam, x - w, 1.45, z), b = P(cam, x + w, 1.45, z), c = P(cam, x + w, 0.55, z), d = P(cam, x - w, 0.55, z);
  const m = P(cam, x, 0.68, z);
  fillPoly(ctx, [a, b, c, m, d], col);
  ctx.fillStyle = '#d9a441';
  ctx.fillRect(Math.round(a.x) - 1, Math.round(a.y) - 1, Math.round(b.x - a.x) + 2, 2);
  const e = P(cam, x, 1.08, z);
  const s = Math.max(1, Math.round(e.s * 0.012));
  const em = EMBLEMS[emblem];
  for (let r = 0; r < em.length; r++) for (let q = 0; q < em[r].length; q++) {
    if (em[r][q] !== '#') continue;
    ctx.fillRect(Math.round(e.x - (em[0].length * s) / 2 + q * s), Math.round(e.y - (em.length * s) / 2 + r * s), s, s);
  }
  // borda inferior dourada
  ctx.fillStyle = '#b88a35';
  fillPoly(ctx, [P(cam, x - w, 0.6, z), P(cam, x - w, 0.55, z), m, P(cam, x, 0.73, z)], '#b88a35');
}

const EMBLEMS = {
  deer: ['#.....#', '##...##', '.#.#.#.', '..###..', '..###..', '...#...', '...#...'],
  tree: ['..###..', '.#####.', '#######', '.#####.', '...#...', '...#...', '.#####.'],
  pine: ['...#...', '..###..', '.#####.', '..###..', '.#####.', '#######', '...#...'],
};

function drawStaticProps(ctx, cam) {
  // placa "TAVERNA" sobre as janelas
  const sc = P(cam, (SIGN.x0 + SIGN.x1) / 2, (SIGN.y0 + SIGN.y1) / 2, WORLD.backZ);
  const txt = 'JAVALI DOURADO';
  const s = Math.max(1, Math.floor((sc.s * 0.17) / 7));
  if (textWidth(txt) * s < (SIGN.x1 - SIGN.x0) * sc.s * 0.95) {
    drawText(ctx, txt, sc.x + s, sc.y - 3 * s + s, { scale: s, color: '#2a1408', align: 'center' });
    drawText(ctx, txt, sc.x, sc.y - 3 * s, { scale: s, color: '#e6b04a', align: 'center' });
  }
  // estandartes
  drawBanner(ctx, cam, -2.75, 4.7, '#2f5a32', 'tree');
  drawBanner(ctx, cam, -0.35, 4.7, '#7d1d1a', 'deer');
  drawBanner(ctx, cam, 2.75, 4.7, '#24305e', 'pine');
  // barris no canto esquerdo
  barrel(ctx, cam, -2.75, 4.35, 0.26, 0.62);
  barrel(ctx, cam, -2.2, 4.55, 0.26, 0.62);
  barrel(ctx, cam, -2.5, 4.45, 0.24, 1.15);
  barrel(ctx, cam, -2.9, 3.4, 0.25, 0.6);
  // pilares
  for (const px of [-1.95, 1.95]) {
    const z = 2.7;
    box(ctx, cam, px - 0.1, px + 0.1, WORLD.floorY, WORLD.ceilY, z, z + 0.2, { front: '#5a3820', side: '#3d2514', top: '#6b4426' });
    ctx.fillStyle = '#7a4e2c';
    const a = P(cam, px - 0.1, 0.0, z), b = P(cam, px + 0.1, 0.0, z);
    ctx.fillRect(Math.round(a.x), Math.round(a.y), 1, Math.round(P(cam, px, WORLD.floorY, z).y - a.y));
    void b;
  }
  // balcão do bar (lado direito)
  box(ctx, cam, 2.25, 3.2, WORLD.floorY, -0.2, 2.4, 4.95, { front: '#5e3a20', side: '#4a2c17', top: '#8a5a32' });
  for (let z = 2.6; z < 4.9; z += 0.35) {
    const a = P(cam, 2.25, -0.25, z), b = P(cam, 2.25, WORLD.floorY, z);
    ctx.fillStyle = '#3a2212';
    ctx.fillRect(Math.round(a.x), Math.round(a.y), 1, Math.round(b.y - a.y));
  }
  // garrafas nas prateleiras
  for (const sy of [0.22, 0.68]) {
    for (let z = 2.65; z < 4.8; z += 0.17) {
      const p = P(cam, 3.15, sy, z);
      const h = Math.max(3, Math.round(p.s * 0.2));
      const w = Math.max(1, Math.round(p.s * 0.05));
      const cols = ['#3d6b3a', '#6b2a2a', '#8a6a2a', '#2f4f6b', '#5a3a6b'];
      ctx.fillStyle = cols[Math.floor(hash2(Math.round(z * 10), Math.round(sy * 10)) * cols.length)];
      ctx.fillRect(Math.round(p.x) - w, Math.round(p.y) - h, w * 2, h);
      ctx.fillRect(Math.round(p.x) - Math.max(1, w >> 1), Math.round(p.y) - h - Math.round(h * 0.4), Math.max(1, w), Math.round(h * 0.4));
      ctx.fillStyle = 'rgba(255,240,200,0.5)';
      ctx.fillRect(Math.round(p.x) - w, Math.round(p.y) - h + 1, 1, h - 2);
    }
  }
  // velas sobre a lareira (base)
  for (const cx of [-2.2, -1.0]) {
    const p = P(cam, cx, FIRE.y1 + 0.12, WORLD.backZ - 0.05);
    ctx.fillStyle = '#e8dcc0';
    const h = Math.max(2, Math.round(p.s * 0.12));
    ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - h, 2, h);
  }
}

// ---------------------------------------------------------------- camada animada
const FIRE_W = 26, FIRE_H = 20;
const FIRE_PAL = [
  [0, 0, 0, 0], [40, 8, 4, 120], [90, 16, 6, 200], [150, 34, 8, 255], [200, 64, 12, 255], [230, 104, 20, 255],
  [246, 146, 34, 255], [252, 190, 60, 255], [255, 226, 120, 255], [255, 246, 200, 255],
];

export class RoomAnimator {
  constructor() {
    this.fire = new Uint8Array(FIRE_W * FIRE_H);
    this.fireCanvas = document.createElement('canvas');
    this.fireCanvas.width = FIRE_W; this.fireCanvas.height = FIRE_H;
    this.fireCtx = this.fireCanvas.getContext('2d');
    this.fireImg = this.fireCtx.createImageData(FIRE_W, FIRE_H);
    this.fireAcc = 0;
    this.dust = Array.from({ length: 46 }, () => this.newMote(true));
    this.embers = [];
    this.patrons = [
      { x: -1.62, z: 3.25, side: 1, hat: 'hood', cloak: '#3b4a6b', skin: '#d39a72', phase: 0.3, mug: true },
      { x: -1.02, z: 3.25, side: -1, hat: 'cap', cloak: '#6b3b2a', skin: '#b07a56', phase: 1.7, mug: true },
      { x: 1.25, z: 3.55, side: 1, hat: 'bald', cloak: '#4a5a32', skin: '#c88a64', phase: 2.4, mug: true, pipe: true },
      { x: 2.72, z: 3.75, side: -1, hat: 'band', cloak: '#7a6a5a', skin: '#d4a07a', phase: 0.9, bartender: true },
    ];
    this.smoke = [];
  }

  newMote(init) {
    return { x: Math.random() * 6 - 3, y: Math.random() * 2.4 - 1.0, z: 1.8 + Math.random() * 3, vx: (Math.random() - 0.5) * 0.03, vy: (Math.random() - 0.3) * 0.02, life: init ? Math.random() * 10 : 10 };
  }

  stepFire() {
    const f = this.fire;
    for (let x = 0; x < FIRE_W; x++) {
      const edge = Math.min(x, FIRE_W - 1 - x);
      f[(FIRE_H - 1) * FIRE_W + x] = edge < 2 ? 3 : Math.random() < 0.85 ? 9 : 6;
    }
    for (let y = 0; y < FIRE_H - 1; y++) {
      for (let x = 0; x < FIRE_W; x++) {
        const src = (y + 1) * FIRE_W + x;
        const decay = Math.random() < 0.55 ? 1 : 0;
        const dx = Math.round(Math.random() * 2 - 1);
        const nx = Math.min(FIRE_W - 1, Math.max(0, x + dx));
        f[y * FIRE_W + nx] = Math.max(0, f[src] - decay - (Math.random() < 0.12 ? 1 : 0));
      }
    }
    const d = this.fireImg.data;
    for (let i = 0; i < f.length; i++) {
      const p = FIRE_PAL[Math.min(9, f[i])];
      d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = p[3];
    }
    this.fireCtx.putImageData(this.fireImg, 0, 0);
  }

  /** Desenha os elementos animados do fundo (no buffer de baixa resolução). */
  draw(ctx, cam, t, dt, quality) {
    // fogo da lareira
    this.fireAcc += dt;
    if (this.fireAcc > 0.06) { this.fireAcc = 0; this.stepFire(); }
    const a = cam.project(FIRE.ox0 + 0.06, FIRE.oy1 - 0.05, WORLD.backZ);
    const b = cam.project(FIRE.ox1 - 0.06, WORLD.floorY + 0.05, WORLD.backZ);
    const fw = Math.round(b.x - a.x), fh = Math.round(b.y - a.y);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.fireCanvas, Math.round(a.x), Math.round(a.y), fw, fh);
    // brasas
    if (quality > 0 && Math.random() < dt * 6) {
      this.embers.push({ x: FIRE.ox0 + 0.2 + Math.random() * 0.4, y: -1.0, z: WORLD.backZ - 0.1, vy: 0.25 + Math.random() * 0.3, vx: (Math.random() - 0.5) * 0.1, life: 1.2 + Math.random() });
    }
    ctx.fillStyle = '#ffb347';
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= dt; e.y += e.vy * dt; e.x += e.vx * dt + Math.sin(t * 3 + i) * 0.002;
      if (e.life <= 0 || e.y > 0.3) { this.embers.splice(i, 1); continue; }
      const p = cam.project(e.x, e.y, e.z);
      ctx.globalAlpha = Math.min(1, e.life);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    // velas da lareira
    for (const cx of [-2.2, -1.0]) this.flame(ctx, cam.project(cx, FIRE.y1 + 0.12 + 0.13, WORLD.backZ - 0.05), t + cx);
    // brilho das estrelas e janelas da vila
    for (const w of WINDOWS) {
      for (let k = 0; k < 3; k++) {
        const sx = w.x0 + 0.1 + hash2(k, Math.floor(t * 0.7) + (w.moon ? 0 : 9)) * (w.x1 - w.x0 - 0.2);
        const sy = w.y0 + 0.58 + hash2(k + 4, Math.floor(t * 0.7)) * 0.3;
        const p = cam.project(sx, sy, WORLD.backZ);
        ctx.fillStyle = 'rgba(255,250,220,0.9)';
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
    // fachos de luz das janelas
    if (quality > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const w of WINDOWS) {
        const al = 0.05 + 0.015 * Math.sin(t * 0.8);
        ctx.fillStyle = `rgba(140,150,220,${al})`;
        const p1 = cam.project(w.x0 + 0.08, w.y1 - 0.15, WORLD.backZ), p2 = cam.project(w.x1 - 0.08, w.y1 - 0.15, WORLD.backZ);
        const p3 = cam.project(w.x1 - 0.5, WORLD.floorY, WORLD.backZ - 1.6), p4 = cam.project(w.x0 - 0.6, WORLD.floorY, WORLD.backZ - 1.6);
        fillPoly(ctx, [p1, p2, p3, p4], ctx.fillStyle);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // mesa dos fundos e frequentadores
    this.drawBackTable(ctx, cam);
    for (const pt of this.patrons) this.drawPatron(ctx, cam, pt, t);
    // lanternas penduradas
    for (const [lx, ly, lz] of [[-1.1, 0.95, 2.4], [1.1, 0.95, 2.4], [0.3, 1.05, 3.9]]) this.lantern(ctx, cam, lx, ly, lz, t);
    // fumaça do cachimbo
    if (quality > 0) this.drawSmoke(ctx, cam, t, dt);
    // poeira iluminada
    if (quality > 0) {
      for (const m of this.dust) {
        m.x += m.vx * dt; m.y += m.vy * dt + Math.sin(t * 0.7 + m.z) * 0.0015; m.life -= dt * 0.3;
        if (m.life <= 0 || Math.abs(m.x) > 3 || m.y > 1.4 || m.y < -1.2) Object.assign(m, this.newMote(false));
        const p = cam.project(m.x, m.y, m.z);
        const inBeam = m.x > 0 && m.x < 2.4 && m.z > 3;
        ctx.fillStyle = inBeam ? 'rgba(230,230,255,0.75)' : 'rgba(255,214,150,0.45)';
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
  }

  flame(ctx, p, t) {
    const fl = Math.sin(t * 13) * 0.5 + Math.sin(t * 7.3) * 0.5;
    const h = Math.max(2, Math.round(p.s * 0.07 + fl * 0.6));
    const x = Math.round(p.x), y = Math.round(p.y);
    ctx.fillStyle = '#ff9a2e'; ctx.fillRect(x - 1, y - h, 2, h);
    ctx.fillStyle = '#ffe9a0'; ctx.fillRect(x - (fl > 0 ? 1 : 0), y - h + 1, 1, Math.max(1, h - 1));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,160,60,0.10)';
    const r = Math.round(p.s * 0.18);
    ctx.fillRect(x - r, y - h - r / 2, r * 2, r * 1.5);
    ctx.globalCompositeOperation = 'source-over';
  }

  lantern(ctx, cam, x, y, z, t) {
    const sw = Math.sin(t * 0.9 + x) * 0.012;
    const top = cam.project(x, WORLD.ceilY, z), p = cam.project(x + sw, y, z);
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(Math.round(p.x), Math.round(top.y), 1, Math.round(p.y - top.y));
    const w = Math.max(2, Math.round(p.s * 0.07)), h = Math.max(3, Math.round(p.s * 0.12));
    const x0 = Math.round(p.x - w), y0 = Math.round(p.y);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x0 - 1, y0, w * 2 + 2, 2);
    const fl = 0.85 + 0.15 * Math.sin(t * 11 + x * 3) * Math.sin(t * 5.3);
    ctx.fillStyle = `rgb(${255 * fl | 0},${200 * fl | 0},${110 * fl | 0})`;
    ctx.fillRect(x0, y0 + 2, w * 2, h);
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(x0, y0 + 2 + h, w * 2, 2);
    ctx.fillRect(Math.round(p.x), y0 + 2, 1, h);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x, y0 + h / 2, 1, p.x, y0 + h / 2, p.s * 0.55);
    g.addColorStop(0, `rgba(255,190,90,${0.28 * fl})`);
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - p.s * 0.55, y0 + h / 2 - p.s * 0.55, p.s * 1.1, p.s * 1.1);
    ctx.globalCompositeOperation = 'source-over';
  }

  drawBackTable(ctx, cam) {
    const x0 = -1.62, x1 = -1.02, z0 = 3.05, z1 = 3.45, y = -0.5;
    const pts = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]].map(([a, b, c]) => cam.project(a, b, c));
    fillPoly(ctx, pts, '#6a4226');
    const f0 = cam.project(x0, y, z0), f1 = cam.project(x1, y - 0.06, z0);
    ctx.fillStyle = '#4a2c17';
    ctx.fillRect(Math.round(f0.x), Math.round(f0.y), Math.round(f1.x - f0.x), Math.max(1, Math.round(f1.y - f0.y)));
    for (const lx of [x0 + 0.05, x1 - 0.07]) {
      const a = cam.project(lx, y, z0), b = cam.project(lx, WORLD.floorY, z0);
      ctx.fillRect(Math.round(a.x), Math.round(a.y), Math.max(1, Math.round(a.s * 0.04)), Math.round(b.y - a.y));
    }
    // canecas e prato
    for (const [mx, mz] of [[-1.45, 3.2], [-1.18, 3.3]]) {
      const m = cam.project(mx, y, mz);
      const s = Math.max(1, Math.round(m.s * 0.035));
      ctx.fillStyle = '#9a6a3a'; ctx.fillRect(Math.round(m.x) - s, Math.round(m.y) - s * 3, s * 2, s * 3);
      ctx.fillStyle = '#f5e6b8'; ctx.fillRect(Math.round(m.x) - s, Math.round(m.y) - s * 3, s * 2, 1);
    }
  }

  drawPatron(ctx, cam, pt, t) {
    const ph = t * 1.3 + pt.phase * 3;
    const cycle = (t * 0.22 + pt.phase) % 1; // gesto de beber
    const drinking = !pt.bartender && cycle > 0.8;
    const laugh = !pt.bartender && Math.sin(t * 0.37 + pt.phase * 5) > 0.93;
    const baseY = pt.bartender ? -0.15 : -0.62;
    const p = cam.project(pt.x, baseY, pt.z);
    const s = p.s; // px por metro
    const dark = (hex, k) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
    };
    const body = dark(pt.cloak, 0.55), bodyD = dark(pt.cloak, 0.35), skin = dark(pt.skin, 0.62);
    const rim = 'rgba(255,170,90,0.55)';
    const X = (x) => Math.round(p.x + x * s), Y = (y) => Math.round(p.y + y * s), L = (v) => Math.max(1, Math.round(v * s));
    // retângulo com cantos arredondados (1px), nítido
    const RR = (x, y, w, h, c) => {
      const x0 = X(x), y0 = Y(y), ww = L(w), hh = L(h);
      ctx.fillStyle = c;
      if (ww < 3 || hh < 3) { ctx.fillRect(x0, y0, ww, hh); return; }
      ctx.fillRect(x0 + 1, y0, ww - 2, hh);
      ctx.fillRect(x0, y0 + 1, ww, hh - 2);
    };
    const bob = laugh ? Math.abs(Math.sin(t * 18)) * 0.02 : Math.sin(ph) * 0.006;
    const dir = pt.side;
    // tronco (ombros mais largos que a cintura)
    RR(-0.19, -0.56 - bob, 0.38, 0.2, body);
    RR(-0.16, -0.4 - bob, 0.32, 0.42, body);
    RR(dir > 0 ? 0.06 : -0.16, -0.5 - bob, 0.1, 0.5, bodyD);
    // cabeça
    const hx = dir * 0.02, hy = -0.79 - bob + (drinking ? -0.012 : 0);
    RR(hx - 0.1, hy, 0.2, 0.22, skin);
    if (pt.hat === 'hood') { RR(hx - 0.13, hy - 0.05, 0.26, 0.13, body); RR(hx - 0.13 - dir * 0.03, hy - 0.04, 0.07, 0.27, body); }
    else if (pt.hat === 'cap') { RR(hx - 0.12, hy - 0.05, 0.24, 0.08, '#3a2618'); }
    else if (pt.hat === 'band') { RR(hx - 0.11, hy - 0.04, 0.22, 0.07, '#3a2618'); RR(hx - 0.11, hy + 0.02, 0.22, 0.03, '#7a2a1e'); }
    else RR(hx - 0.1, hy - 0.02, 0.2, 0.05, '#4a2e1e');
    if (pt.hat !== 'hood') RR(hx - 0.08 + dir * 0.02, hy + 0.14, 0.16, 0.08, '#3a2618');
    // braço e caneca
    if (pt.bartender) {
      const wipe = Math.sin(t * 2.4) * 0.12;
      RR(-0.05 + wipe, -0.3, 0.2, 0.06, body);
      RR(0.12 + wipe, -0.29, 0.1, 0.04, '#b8ad94');
    } else if (pt.mug) {
      const ay = drinking ? -0.68 : -0.32;
      const ax = dir * (drinking ? 0.12 : 0.22);
      RR(ax - 0.05, ay - bob, 0.12, 0.07, body);
      RR(ax + dir * 0.06 - 0.04, ay - 0.08 - bob, 0.09, 0.12, '#6e4a2a');
      RR(ax + dir * 0.06 - 0.04, ay - 0.08 - bob, 0.09, 0.025, '#c9bd98');
    }
    if (pt.pipe) RR(hx + dir * 0.1, hy + 0.13, dir * 0.12 || 0.12, 0.025, '#2a1a0e');
    pt.pipeTip = { x: pt.x + pt.side * 0.24, y: baseY - 0.79 + 0.1, z: pt.z };
    // luz de contorno vinda da lareira (lado esquerdo)
    ctx.fillStyle = rim;
    ctx.fillRect(X(-0.19), Y(-0.55 - bob), 1, L(0.5));
    ctx.fillRect(X(hx - 0.1), Y(hy + 0.02), 1, L(0.17));
  }

  drawSmoke(ctx, cam, t, dt) {
    const pipe = this.patrons.find((p) => p.pipe && p.pipeTip);
    if (pipe && Math.random() < dt * 1.2) this.smoke.push({ x: pipe.pipeTip.x, y: pipe.pipeTip.y, z: pipe.pipeTip.z, r: 0.02, life: 3 });
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.life -= dt; s.y += dt * 0.12; s.x += Math.sin(t + i) * dt * 0.03; s.r += dt * 0.03;
      if (s.life <= 0) { this.smoke.splice(i, 1); continue; }
      const p = cam.project(s.x, s.y, s.z);
      const r = Math.max(1, Math.round(s.r * p.s));
      ctx.fillStyle = `rgba(200,190,180,${0.12 * (s.life / 3)})`;
      ctx.fillRect(Math.round(p.x - r), Math.round(p.y - r), r * 2, r * 2);
    }
  }
}
