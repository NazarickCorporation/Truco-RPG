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
