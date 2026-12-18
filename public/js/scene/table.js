// A mesa de madeira em perspectiva (duas camadas: parte de trás e da frente,
// para que os jogadores laterais fiquem corretamente "atrás" ou "na frente" do tampo).
import { WORLD } from './camera.js';
import { PixelBuffer, hash2, vnoise, BAYER4 } from '../pixel.js';

const TLIGHTS = [
  { p: [-0.3, -0.22, 1.27], c: [1.0, 0.72, 0.38], i: 1.0, r: 0.42 },
  { p: [-1.1, 0.95, 2.4], c: [1.0, 0.78, 0.45], i: 0.7, r: 1.4 },
  { p: [1.1, 0.95, 2.4], c: [1.0, 0.78, 0.45], i: 0.7, r: 1.4 },
  { p: [0, 0.6, 0.6], c: [1.0, 0.86, 0.66], i: 0.55, r: 1.3 },
];

const STAINS = [[-0.2, 1.05, 0.055], [0.38, 0.5, 0.05], [-0.55, 1.25, 0.045], [0.15, 0.36, 0.06]];

function tableTex(x, z, hw) {
  const far = WORLD.tableFar;
  // borda chanfrada
  const edgeX = hw - Math.abs(x), edgeZ = far - z;
  const edge = Math.min(edgeX, edgeZ);
  if (edge < 0.045) {
    const hi = edge > 0.03;
    const g = vnoise(x * 30, z * 30) * 10;
    return hi ? [150 + g, 98 + g, 56] : [82 + g, 48 + g * 0.6, 26];
  }
  const pw = 0.15;
  const i = Math.floor((x + 5) / pw);
  const fu = (x + 5) / pw - i;
  const h = hash2(i, 77);
  const grain = vnoise(x * 14 + i * 7, z * 3.2) * 30 + vnoise(x * 60, z * 9) * 10 - 18;
  let r = 112 + h * 30 + grain, g = 70 + h * 18 + grain * 0.62, b = 40 + h * 10 + grain * 0.35;
  if (fu < 0.05) { r *= 0.5; g *= 0.5; b *= 0.5; } else if (fu < 0.09) { r *= 1.1; g *= 1.08; b *= 1.04; }
  // nós da madeira
  const kx = (x + 5) * 3.3, kz = z * 2.2;
  const kn = hash2(Math.floor(kx), Math.floor(kz));
  if (kn > 0.86) {
    const dx = kx - Math.floor(kx) - 0.5, dz = (kz - Math.floor(kz) - 0.5) * 2.4;
    const d = dx * dx + dz * dz;
    if (d < 0.04) { r *= 0.6; g *= 0.58; b *= 0.55; } else if (d < 0.07) { r *= 0.82; g *= 0.8; b *= 0.78; }
  }
  // marcas de caneca
  for (const [sx, sz, sr] of STAINS) {
    const d = Math.hypot(x - sx, z - sz);
    if (Math.abs(d - sr) < 0.006) { r *= 0.72; g *= 0.7; b *= 0.68; }
  }
  return [r, g, b];
}

function light(x, z) {
  const y = WORLD.tableY;
  let r = 0.42, g = 0.33, b = 0.28;
  for (const L of TLIGHTS) {
    const dx = x - L.p[0], dy = y - L.p[1], dz = z - L.p[2];
    const k = L.i / (1 + ((dx * dx + dy * dy + dz * dz) / (L.r * L.r)) * 1.8);
    r += L.c[0] * k; g += L.c[1] * k; b += L.c[2] * k;
  }
  return [r, g, b];
}

/** Renderiza as duas camadas estáticas do tampo. splitZ separa trás/frente. */
export function renderTable(cam, splitZ) {
  // vela e caneca acompanham a largura da mesa
  CANDLE.x = -Math.min(0.3, cam.tableHalfW - 0.09);
  TLIGHTS[0].p[0] = CANDLE.x;
  const W = Math.ceil(cam.W) + 24, H = Math.ceil(cam.H) + 16;
  const ox = 12, oy = 8;
  const far = new PixelBuffer(W, H), near = new PixelBuffer(W, H);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const hit = cam.rayToPlaneY(px - ox + 0.5, py - oy + 0.5, WORLD.tableY);
      if (!hit) continue;
      const { x, z } = hit;
      if (Math.abs(x) > cam.tableHalfW || z > WORLD.tableFar || z < WORLD.tableNear - 0.6) continue;
      const c = tableTex(x, z, cam.tableHalfW);
      const L = light(x, z);
      const bay = BAYER4[py & 3][px & 3];
      const q = (v) => Math.floor(v * 8 + bay) / 8;
      const vign = Math.max(0.55, 1 - Math.max(0, 0.42 - z) * 0.9);
      (z >= splitZ ? far : near).set(px, py, c[0] * q(L[0]) * vign, c[1] * q(L[1]) * vign, c[2] * q(L[2]) * vign);
    }
  }
  const farC = far.toCanvas(), nearC = near.toCanvas();
  drawProps(farC.getContext('2d'), nearC.getContext('2d'), cam, splitZ, ox, oy);
  return { far: farC, near: nearC, ox, oy };
}

export const CANDLE = { x: -0.3, z: 1.27, h: 0.13 };

function drawProps(farCtx, nearCtx, cam, splitZ, ox, oy) {
  const P = (x, y, z) => { const p = cam.project(x, y, z, false); return { ...p, x: p.x + ox, y: p.y + oy }; };
  const pick = (z) => (z >= splitZ ? farCtx : nearCtx);
  // castiçal com vela
  {
    const ctx = pick(CANDLE.z);
    const b = P(CANDLE.x, WORLD.tableY, CANDLE.z);
    const s = b.s;
    const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(b.x + x * s), Math.round(b.y + y * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))); };
    R(-0.06, -0.012, 0.12, 0.02, '#8a6a2a');
    R(-0.05, -0.018, 0.1, 0.008, '#d9a441');
    R(-0.016, -CANDLE.h, 0.032, CANDLE.h - 0.012, '#efe4c8');
    R(-0.016, -CANDLE.h, 0.008, CANDLE.h - 0.012, '#fff8e6');
    R(0.006, -CANDLE.h + 0.02, 0.01, 0.05, '#e2d3ad');
  }
  // caneca de cerveja
  {
    const mx = Math.min(0.3, cam.tableHalfW - 0.1), mz = 1.27;
    const ctx = pick(mz);
    const b = P(mx, WORLD.tableY, mz);
    const s = b.s;
    const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(b.x + x * s), Math.round(b.y + y * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))); };
    R(-0.045, -0.14, 0.09, 0.14, '#8a5a2a');
    R(-0.045, -0.14, 0.02, 0.14, '#a8743a');
    R(-0.045, -0.1, 0.09, 0.012, '#3a3a3a');
    R(-0.045, -0.04, 0.09, 0.012, '#3a3a3a');
    R(-0.05, -0.165, 0.1, 0.03, '#f5ecd0');
    R(0.045, -0.115, 0.03, 0.012, '#8a5a2a');
    R(0.065, -0.115, 0.012, 0.07, '#8a5a2a');
    R(0.045, -0.05, 0.03, 0.012, '#8a5a2a');
  }
}

// ---------------------------------------------------------------- Martelada (Dara)
// Cada martelada abre rachaduras novas no tampo (e, a partir da sétima, buracos cada vez maiores);
// nas últimas, uma racha atravessa a mesa de ponta a ponta. O desenho é fixo (semente própria):
// a 15ª deixa a mesa quase em pedaços.
function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let CRACK_PLAN = null;
function crackPlan(hw) {
  if (CRACK_PLAN && CRACK_PLAN.hw === hw) return CRACK_PLAN;
  const rnd = mulberry(20261218);
  const near = WORLD.tableNear + 0.08, far = WORLD.tableFar - 0.06, lim = hw - 0.06;
  const inside = (x, z) => Math.abs(x) < lim && z > near && z < far;
  // pontos dos golpes: uma grade 5×3 com variação, em ordem sorteada
  const pts = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) pts.push([-lim * 0.82 + (i + 0.2 + rnd() * 0.6) * ((lim * 1.64) / 5), 0.42 + (j + 0.15 + rnd() * 0.7) * ((far - 0.45) / 3)]);
  }
  for (let i = pts.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [pts[i], pts[k]] = [pts[k], pts[i]]; }
  const impacts = [];
  for (let n = 0; n < 15; n++) {
    const [cx, cz] = pts[n];
    const segs = [];
    const arms = 4 + Math.floor(rnd() * 3) + (n >= 9 ? 2 : 0);
    for (let a = 0; a < arms; a++) {
      let ang = (a / arms) * Math.PI * 2 + rnd() * 0.8;
      let x = cx, z = cz;
      const len = 0.1 + rnd() * 0.22 + n * 0.014;
      const steps = 5 + Math.floor(rnd() * 4);
      for (let k = 0; k < steps; k++) {
        ang += (rnd() - 0.5) * 0.9;
        const l = len / steps;
        const nx = x + Math.cos(ang) * l, nz = z + Math.sin(ang) * l * 1.3;
        if (!inside(nx, nz)) break;
        segs.push([x, z, nx, nz, k < 2 && n >= 5 ? 2 : 1]);
        if (rnd() < 0.28) {
          // ramificação
          let bx = nx, bz = nz, ba = ang + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.6);
          for (let q = 0; q < 3; q++) {
            const ex = bx + Math.cos(ba) * l * 0.7, ez = bz + Math.sin(ba) * l * 0.9;
            if (!inside(ex, ez)) break;
            segs.push([bx, bz, ex, ez, 1]);
            bx = ex; bz = ez; ba += (rnd() - 0.5) * 0.8;
          }
        }
        x = nx; z = nz;
      }
    }
    const holes = [];
    if (n >= 6) {
      const r = 0.016 + (n - 6) * 0.0055 + rnd() * 0.01;
      const poly = [];
      const m = 7 + Math.floor(rnd() * 4);
      for (let k = 0; k < m; k++) {
        const a = (k / m) * Math.PI * 2;
        const rr = r * (0.55 + rnd() * 0.75);
        poly.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr * 1.3]);
      }
      holes.push(poly);
    }
    impacts.push({ segs, holes });
  }
  // a racha que atravessa a mesa
  const split = [];
  let x = (rnd() - 0.5) * 0.12, z = near;
  while (z < far) {
    const nz = Math.min(far, z + 0.035 + rnd() * 0.04);
    const nx = Math.max(-lim, Math.min(lim, x + (rnd() - 0.5) * 0.07));
    split.push([x, z, nx, nz]);
    x = nx; z = nz;
  }
  CRACK_PLAN = { hw, impacts, split };
  return CRACK_PLAN;
}

/** Camadas (trás/frente) com as rachaduras de `damage` marteladas, no tamanho das camadas do tampo. */
export function renderCracks(cam, splitZ, damage, table) {
  const W = table.far.width, H = table.far.height, ox = table.ox, oy = table.oy;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const far = mk(), near = mk();
  const fctx = far.getContext('2d'), nctx = near.getContext('2d');
  const pick = (z) => (z >= splitZ ? fctx : nctx);
  const P = (x, z) => { const p = cam.project(x, WORLD.tableY, z, false); return [p.x + ox, p.y + oy]; };
  const plan = crackPlan(cam.tableHalfW);
  const dmg = Math.max(0, Math.min(15, damage));
  const deep = dmg >= 10;
  // linha de pixels (Bresenham) com uma borda clara embaixo, como madeira lascada
  const line = (ctx, a, b, w, dark) => {
    let [x0, y0] = a.map(Math.round);
    const [x1, y1] = b.map(Math.round);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 4000; guard++) {
      ctx.fillStyle = 'rgba(200,146,90,0.5)';
      ctx.fillRect(x0, y0 + w, w, 1);
      ctx.fillStyle = dark;
      ctx.fillRect(x0, y0, w, w);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  const hole = (poly) => {
    const ctx = pick(poly[0][1]);
    const pts = poly.map(([x, z]) => P(x, z));
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(160,104,58,0.9)';
    ctx.fill();
    ctx.save();
    ctx.translate(0, -1);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = '#0b0502';
    ctx.fill();
    ctx.restore();
  };
  for (let n = 0; n < dmg; n++) {
    const im = plan.impacts[n];
    for (const [x1, z1, x2, z2, w] of im.segs) {
      const ww = deep && w > 1 ? 2 : w;
      line(pick((z1 + z2) / 2), P(x1, z1), P(x2, z2), ww, deep ? 'rgba(10,4,2,0.95)' : 'rgba(22,10,4,0.9)');
    }
  }
  // depois da 11ª, a racha que atravessa a mesa vai se abrindo
  if (dmg >= 11) {
    const k = Math.min(1, (dmg - 10) / 5);
    const nSeg = Math.ceil(plan.split.length * k);
    for (let i = 0; i < nSeg; i++) {
      const [x1, z1, x2, z2] = plan.split[i];
      line(pick((z1 + z2) / 2), P(x1, z1), P(x2, z2), dmg >= 14 ? 3 : 2, 'rgba(8,3,1,0.97)');
    }
  }
  for (let n = 0; n < dmg; n++) for (const poly of plan.impacts[n].holes) hole(poly);
  return { far, near, level: dmg };
}

// =================================================================== alta resolução
// Tampo desenhado na resolução da tela: textura de madeira (tools/hd/table_texture.py),
// relevo tirado da luminância, luz da vela e das lanternas com brilho especular,
// borda chanfrada e sombras de contato. Feito uma vez a cada redimensionamento.
const TEX = { src: 'assets/scene/table_wood.webp', X0: -0.8, X1: 0.8, Z0: -0.5, Z1: 1.4 };
let wood = null; // { w, h, data }
let woodWaiters = [];
export function loadTableTexture(cb) {
  if (wood) { cb(); return; }
  woodWaiters.push(cb);
  if (woodWaiters.length > 1) return;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    wood = { w: img.width, h: img.height, data: g.getImageData(0, 0, img.width, img.height).data };
    const ws = woodWaiters; woodWaiters = [];
    for (const f of ws) f();
  };
  img.onerror = () => { woodWaiters = []; };
  img.src = TEX.src;
}
export const tableTextureReady = () => !!wood;

// luzes sobre o tampo (mundo): vela, lanternas e um preenchimento quente vindo de cima
const HD_LIGHTS = [
  { p: [-0.3, -0.27, 1.27], c: [1.0, 0.64, 0.3], i: 0.075, soft: 0.004, spec: 1 },
  { p: [-1.1, 0.88, 2.4], c: [1.0, 0.7, 0.4], i: 0.95, soft: 0.05, spec: 1 },
  { p: [1.1, 0.88, 2.4], c: [1.0, 0.7, 0.4], i: 0.95, soft: 0.05, spec: 1 },
  { p: [0.0, 1.1, 0.4], c: [1.0, 0.82, 0.6], i: 0.42, soft: 0.2, spec: 0 },
];
const AMB_T = [0.05, 0.038, 0.032];
const aces = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));

/** Camadas trás/frente do tampo em pixels do canvas (com margem M para o parallax). */
export function renderTableHD(cam, splitZ, u, Wc, Hc, quality = 1) {
  CANDLE.x = -Math.min(0.3, cam.tableHalfW - 0.09);
  HD_LIGHTS[0].p[0] = CANDLE.x;
  const mugX = Math.min(0.3, cam.tableHalfW - 0.1);
  const res = quality > 0 ? 1 : 0.5;              // qualidade baixa: metade da resolução
  const M = Math.ceil(Math.max(Wc, Hc) * 0.035);
  const W = Math.ceil((Wc + 2 * M) * res), H = Math.ceil((Hc + 2 * M) * res);
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const farC = mk(), nearC = mk();
  const fctx = farC.getContext('2d'), nctx = nearC.getContext('2d');
  const fImg = fctx.createImageData(W, H), nImg = nctx.createImageData(W, H);
  const fd = fImg.data, nd = nImg.data;
  const hw = cam.tableHalfW, far = WORLD.tableFar, near = WORLD.tableNear, Y = WORLD.tableY;
  const tw = wood.w, th = wood.h, td = wood.data;
  const sx = tw / (TEX.X1 - TEX.X0), sz = th / (TEX.Z1 - TEX.Z0);
  const lum = (ix, iz) => {
    ix = ix < 0 ? 0 : ix >= tw ? tw - 1 : ix; iz = iz < 0 ? 0 : iz >= th ? th - 1 : iz;
    const o = (iz * tw + ix) * 4;
    return td[o] * 0.5 + td[o + 1] * 0.4 + td[o + 2] * 0.1;
  };
  const cos = cam.cos, sin = cam.sin, f = cam.f, cx = cam.cx, cy = cam.cy;
  const props = [[CANDLE.x, CANDLE.z, 0.055], [mugX, 1.27, 0.06]];
  const bounds = { far: [W, H, 0, 0], near: [W, H, 0, 0] };
  for (let py = 0; py < H; py++) {
    const ly = (py / res - M) / u;
    const yc = -(ly - cy) / f;
    const d1 = yc * cos - sin, d2 = yc * sin + cos;
    if (d1 >= -1e-6) continue;
    const t = Y / d1;
    const z = d2 * t;
    if (z > far || z < near - 0.6) continue;
    const dst = z >= splitZ ? fd : nd;
    const bb = z >= splitZ ? bounds.far : bounds.near;
    let rowMin = W, rowMax = -1;
    const tzf = (z - TEX.Z0) * sz;
    const iz = Math.max(0, Math.min(th - 2, Math.floor(tzf))), fz = Math.min(1, Math.max(0, tzf - iz));
    const vign = Math.max(0.5, 1 - Math.max(0, 0.45 - z) * 0.95);
    for (let px = 0; px < W; px++) {
      const lx = (px / res - M) / u;
      const xc = (lx - cx) / f;
      const x = xc * t;
      const ax = Math.abs(x);
      if (ax > hw) continue;
      // cor (bilinear)
      const txf = (x - TEX.X0) * sx;
      const ix = Math.max(0, Math.min(tw - 2, Math.floor(txf))), fx = txf - ix;
      const o00 = (iz * tw + ix) * 4, o10 = o00 + 4, o01 = o00 + tw * 4, o11 = o01 + 4;
      const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
      let r = td[o00] * w00 + td[o10] * w10 + td[o01] * w01 + td[o11] * w11;
      let g = td[o00 + 1] * w00 + td[o10 + 1] * w10 + td[o01 + 1] * w01 + td[o11 + 1] * w11;
      let b = td[o00 + 2] * w00 + td[o10 + 2] * w10 + td[o01 + 2] * w01 + td[o11 + 2] * w11;
      // relevo pela luminância
      const gx = (lum(ix + 2, iz) - lum(ix - 1, iz)) * 0.0035;
      const gz = (lum(ix, iz + 2) - lum(ix, iz - 1)) * 0.0022;
      let nx = -gx, ny = 1, nz = -gz;
      // chanfro da borda
      const eX = hw - ax, eZ = far - z;
      const edge = eX < eZ ? eX : eZ;
      if (edge < 0.035) {
        const k = 1 - edge / 0.035;
        if (eX < eZ) nx += (x > 0 ? 1 : -1) * k * 1.4; else nz += k * 1.4;
        const lift = 1 + 0.18 * (1 - k);
        r *= lift; g *= lift; b *= lift;
        if (edge < 0.005) { r *= 0.45; g *= 0.42; b *= 0.4; }
      }
      const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= nl; ny *= nl; nz *= nl;
      // luz
      const vx = -x, vy = -Y, vz = -z;
      const vl = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      let lr = AMB_T[0], lg = AMB_T[1], lb = AMB_T[2], sr = 0, sg = 0, sb = 0;
      for (let li = 0; li < HD_LIGHTS.length; li++) {
        const L = HD_LIGHTS[li];
        let Lx = L.p[0] - x, Ly = L.p[1] - Y, Lz = L.p[2] - z;
        const d2 = Lx * Lx + Ly * Ly + Lz * Lz;
        const il = 1 / Math.sqrt(d2);
        Lx *= il; Ly *= il; Lz *= il;
        const ndl = nx * Lx + ny * Ly + nz * Lz;
        if (ndl <= 0) continue;
        const E = L.i / (d2 + L.soft);
        lr += L.c[0] * E * ndl; lg += L.c[1] * E * ndl; lb += L.c[2] * E * ndl;
        if (L.spec) {
          let hx = Lx + vx * vl, hy = Ly + vy * vl, hz = Lz + vz * vl;
          const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz);
          const ndh = (nx * hx + ny * hy + nz * hz) * hl;
          if (ndh > 0.8) {
            const sp = Math.pow(ndh, 60) * 3.2 * E * ndl;
            sr += L.c[0] * sp; sg += L.c[1] * sp; sb += L.c[2] * sp;
          }
        }
      }
      // sombras de contato da vela e da caneca
      let occ = vign;
      for (let k = 0; k < props.length; k++) {
        const dx = x - props[k][0], dz = (z - props[k][1]) * 1.3;
        const q = (dx * dx + dz * dz) / (props[k][2] * props[k][2]);
        if (q < 4) occ *= 1 - 0.5 * Math.exp(-q * 1.5);
      }
      const fr = (r / 255), fg = (g / 255), fb = (b / 255);
      const o = (py * W + px) * 4;
      dst[o] = Math.sqrt(aces((fr * fr * lr + sr * 0.04) * occ)) * 255;
      dst[o + 1] = Math.sqrt(aces((fg * fg * lg + sg * 0.04) * occ)) * 255;
      dst[o + 2] = Math.sqrt(aces((fb * fb * lb + sb * 0.04) * occ)) * 255;
      dst[o + 3] = 255;
      if (px < rowMin) rowMin = px;
      rowMax = px;
    }
    if (rowMax >= 0) {
      if (rowMin < bb[0]) bb[0] = rowMin;
      if (rowMax + 1 > bb[2]) bb[2] = rowMax + 1;
      if (py < bb[1]) bb[1] = py;
      if (py + 1 > bb[3]) bb[3] = py + 1;
    }
  }
  fctx.putImageData(fImg, 0, 0);
  nctx.putImageData(nImg, 0, 0);
  const P = (x, y, z) => { const p = cam.project(x, y, z, false); return { x: (p.x * u + M) * res, y: (p.y * u + M) * res, s: p.s * u * res }; };
  const pick = (z) => (z >= splitZ ? fctx : nctx);
  drawCandleHD(pick(CANDLE.z), P);
  drawMugHD(pick(1.27), P, mugX, 1.27);
  // recorta cada camada na área pintada (o resto é transparente): menos pixels por quadro
  const fb = bounds.far, nb = bounds.near;
  for (const [z, bb] of [[CANDLE.z, CANDLE.z >= splitZ ? fb : nb], [1.27, 1.27 >= splitZ ? fb : nb]]) {
    const top = P(z === CANDLE.z ? CANDLE.x : mugX, WORLD.tableY + 0.2, z), bot = P(z === CANDLE.z ? CANDLE.x : mugX, WORLD.tableY, z);
    bb[0] = Math.min(bb[0], top.x - 0.12 * top.s); bb[2] = Math.max(bb[2], top.x + 0.12 * top.s);
    bb[1] = Math.min(bb[1], top.y); bb[3] = Math.max(bb[3], bot.y + 0.03 * bot.s);
  }
  const crop = (src, bb) => {
    const x0 = Math.max(0, Math.floor(bb[0]) - 2), y0 = Math.max(0, Math.floor(bb[1]) - 2);
    const x1 = Math.min(W, Math.ceil(bb[2]) + 2), y1 = Math.min(H, Math.ceil(bb[3]) + 2);
    if (x1 <= x0 || y1 <= y0) { const c = document.createElement('canvas'); c.width = 1; c.height = 1; return { c, x: 0, y: 0 }; }
    const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
    c.getContext('2d').drawImage(src, -x0, -y0);
    return { c, x: x0, y: y0 };
  };
  const fc = crop(farC, fb), nc = crop(nearC, nb);
  return { far: fc.c, near: nc.c, farOff: { x: fc.x, y: fc.y }, nearOff: { x: nc.x, y: nc.y }, W, H, ox: M / u, oy: M / u, hd: true, scale: 1 / res, M, res };
}

function drawCandleHD(ctx, P) {
  const b = P(CANDLE.x, WORLD.tableY, CANDLE.z);
  const s = b.s;
  ctx.save();
  ctx.translate(b.x, b.y);
  // prato de latão
  const pg = ctx.createLinearGradient(-0.065 * s, 0, 0.065 * s, 0);
  pg.addColorStop(0, '#5a3c14'); pg.addColorStop(0.35, '#e0b25a'); pg.addColorStop(0.55, '#fff0b8'); pg.addColorStop(1, '#6a4818');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.ellipse(0, -0.006 * s, 0.065 * s, 0.022 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(60,36,10,0.9)';
  ctx.beginPath(); ctx.ellipse(0, -0.012 * s, 0.05 * s, 0.015 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.ellipse(0, -0.014 * s, 0.046 * s, 0.0135 * s, 0, 0, Math.PI * 2); ctx.fill();
  // alça
  ctx.strokeStyle = '#b98a3a'; ctx.lineWidth = Math.max(1, 0.008 * s);
  ctx.beginPath(); ctx.ellipse(0.075 * s, -0.012 * s, 0.018 * s, 0.012 * s, 0, 0, Math.PI * 2); ctx.stroke();
  // vela
  const h = CANDLE.h, w = 0.017;
  const cg = ctx.createLinearGradient(-w * s, 0, w * s, 0);
  cg.addColorStop(0, '#fff3d6'); cg.addColorStop(0.45, '#f3e2b8'); cg.addColorStop(1, '#a8906a');
  ctx.fillStyle = cg;
  ctx.fillRect(-w * s, -h * s, 2 * w * s, (h - 0.012) * s);
  ctx.fillStyle = '#fff7e2';
  ctx.beginPath(); ctx.ellipse(0, -h * s, w * s, 0.005 * s, 0, 0, Math.PI * 2); ctx.fill();
  // escorridos de cera
  ctx.fillStyle = '#f8ebcc';
  for (const [dx, len] of [[-0.012, 0.035], [0.006, 0.055], [0.013, 0.02]]) {
    ctx.beginPath();
    ctx.moveTo((dx - 0.004) * s, -h * s);
    ctx.lineTo((dx - 0.004) * s, (-h + len) * s);
    ctx.arc(dx * s, (-h + len) * s, 0.004 * s, Math.PI, 0, true);
    ctx.lineTo((dx + 0.004) * s, -h * s);
    ctx.fill();
  }
  // brilho quente na cera perto da chama
  const gg = ctx.createRadialGradient(0, -h * s, 0, 0, -h * s, 0.05 * s);
  gg.addColorStop(0, 'rgba(255,200,110,0.55)'); gg.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = gg;
  ctx.fillRect(-w * s, -h * s, 2 * w * s, 0.05 * s);
  // pavio
  ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = Math.max(1, 0.003 * s);
  ctx.beginPath(); ctx.moveTo(0, -h * s); ctx.lineTo(0.002 * s, (-h - 0.012) * s); ctx.stroke();
  ctx.restore();
}

function drawMugHD(ctx, P, mx, mz) {
  const b = P(mx, WORLD.tableY, mz);
  const s = b.s;
  const r = 0.047, h = 0.14;
  ctx.save();
  ctx.translate(b.x, b.y);
  // alça (atrás e do lado direito)
  ctx.strokeStyle = '#5a3818'; ctx.lineWidth = 0.016 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(r * 0.8 * s, -0.115 * s); ctx.bezierCurveTo((r + 0.05) * s, -0.115 * s, (r + 0.05) * s, -0.035 * s, r * 0.8 * s, -0.035 * s); ctx.stroke();
  ctx.strokeStyle = '#8a5a2c'; ctx.lineWidth = 0.007 * s;
  ctx.beginPath(); ctx.moveTo(r * 0.8 * s, -0.112 * s); ctx.bezierCurveTo((r + 0.044) * s, -0.112 * s, (r + 0.044) * s, -0.038 * s, r * 0.8 * s, -0.038 * s); ctx.stroke();
  // corpo de aduelas
  const bg = ctx.createLinearGradient(-r * s, 0, r * s, 0);
  bg.addColorStop(0, '#c08a4c'); bg.addColorStop(0.3, '#9a6634'); bg.addColorStop(0.75, '#6a4220'); bg.addColorStop(1, '#3e2410');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-r * s, -h * s); ctx.lineTo(r * s, -h * s); ctx.lineTo(r * 1.04 * s, 0); ctx.ellipse(0, 0, r * 1.04 * s, 0.014 * s, 0, 0, Math.PI); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,20,8,0.55)'; ctx.lineWidth = Math.max(1, 0.0025 * s);
  for (let k = -3; k <= 3; k++) {
    const xx = Math.sin((k / 4) * Math.PI / 2) * r * s;
    ctx.beginPath(); ctx.moveTo(xx, -h * s); ctx.lineTo(xx * 1.04, 0.01 * s); ctx.stroke();
  }
  // aros de ferro
  for (const yy of [-0.112, -0.04]) {
    const ig = ctx.createLinearGradient(-r * s, 0, r * s, 0);
    ig.addColorStop(0, '#8a8a8a'); ig.addColorStop(0.3, '#55534f'); ig.addColorStop(1, '#1e1d1b');
    ctx.fillStyle = ig;
    ctx.beginPath(); ctx.ellipse(0, (yy + 0.007) * s, r * 1.03 * s, 0.012 * s, 0, 0, Math.PI); ctx.lineTo(-r * 1.03 * s, (yy - 0.005) * s); ctx.ellipse(0, (yy - 0.005) * s, r * 1.03 * s, 0.012 * s, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  }
  // espuma
  const fg = ctx.createRadialGradient(-0.015 * s, -(h + 0.01) * s, 0, 0, -h * s, r * 1.3 * s);
  fg.addColorStop(0, '#fffaf0'); fg.addColorStop(0.7, '#efe2c2'); fg.addColorStop(1, '#c9b48c');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.ellipse(0, -h * s, r * 1.06 * s, 0.017 * s, 0, 0, Math.PI * 2);
  for (const [dx, dy, rr] of [[-0.025, -0.012, 0.018], [0.0, -0.018, 0.02], [0.024, -0.011, 0.017], [-0.01, -0.006, 0.016], [0.035, -0.003, 0.012]]) {
    ctx.moveTo((dx + rr) * s, (-h + dy) * s); ctx.arc(dx * s, (-h + dy) * s, rr * s, 0, Math.PI * 2);
  }
  ctx.fill();
  // espuma escorrendo
  ctx.fillStyle = '#f3e8cf';
  ctx.beginPath(); ctx.moveTo(-0.03 * s, -h * s); ctx.quadraticCurveTo(-0.032 * s, (-h + 0.03) * s, -0.024 * s, (-h + 0.032) * s); ctx.quadraticCurveTo(-0.018 * s, (-h + 0.02) * s, -0.016 * s, -h * s); ctx.fill();
  ctx.restore();
}

/** Rachaduras da Martelada em alta resolução (mesmo plano das camadas HD do tampo). */
export function renderCracksHD(cam, splitZ, damage, table, u) {
  const W = table.W, H = table.H, M = table.M, res = table.res;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const farC = mk(), nearC = mk();
  const fctx = farC.getContext('2d'), nctx = nearC.getContext('2d');
  const pick = (z) => (z >= splitZ ? fctx : nctx);
  const P = (x, z) => { const p = cam.project(x, WORLD.tableY, z, false); return { x: (p.x * u + M) * res, y: (p.y * u + M) * res, s: p.s * u * res }; };
  const plan = crackPlan(cam.tableHalfW);
  const dmg = Math.max(0, Math.min(15, damage));
  const deep = dmg >= 10;
  const seg = (ctx, a, b, w, dark) => {
    const lw = Math.max(1, w * 0.0026 * (a.s + b.s) / 2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(214,160,104,0.55)';   // lasca clara embaixo
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath(); ctx.moveTo(a.x, a.y + lw * 0.7); ctx.lineTo(b.x, b.y + lw * 0.7); ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  for (let n = 0; n < dmg; n++) {
    for (const [x1, z1, x2, z2, w] of plan.impacts[n].segs) {
      seg(pick((z1 + z2) / 2), P(x1, z1), P(x2, z2), deep && w > 1 ? 2.2 : w * 1.1, deep ? 'rgba(10,4,2,0.95)' : 'rgba(26,12,5,0.9)');
    }
  }
  if (dmg >= 11) {
    const k = Math.min(1, (dmg - 10) / 5);
    const nSeg = Math.ceil(plan.split.length * k);
    for (let i = 0; i < nSeg; i++) {
      const [x1, z1, x2, z2] = plan.split[i];
      seg(pick((z1 + z2) / 2), P(x1, z1), P(x2, z2), dmg >= 14 ? 3.4 : 2.4, 'rgba(8,3,1,0.97)');
    }
  }
  for (let n = 0; n < dmg; n++) {
    for (const poly of plan.impacts[n].holes) {
      const ctx = pick(poly[0][1]);
      const pts = poly.map(([x, z]) => P(x, z));
      const path = () => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); };
      path(); ctx.fillStyle = 'rgba(176,118,66,0.95)'; ctx.fill();
      ctx.save(); ctx.translate(0, -Math.max(1, 0.006 * pts[0].s)); path();
      const cxm = pts.reduce((a, q) => a + q.x, 0) / pts.length, cym = pts.reduce((a, q) => a + q.y, 0) / pts.length;
      const rg = ctx.createRadialGradient(cxm, cym, 0, cxm, cym, Math.max(2, 0.05 * pts[0].s));
      rg.addColorStop(0, '#000'); rg.addColorStop(1, '#1a0c05');
      ctx.fillStyle = rg; ctx.fill(); ctx.restore();
    }
  }
  return { far: farC, near: nearC, level: dmg };
}
