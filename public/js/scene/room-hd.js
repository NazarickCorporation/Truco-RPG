// A taverna em alta resolução: o salão renderizado offline (tools/hd) como imagem de fundo
// e, por cima, tudo o que se mexe — fogo da lareira, brasas, velas, tocha, lanternas,
// luar, estrelas, frequentadores, fumaça e poeira — desenhado na resolução da tela.
import { WORLD } from './camera.js';

// Painéis do salão: f = pixels por unidade do plano da imagem; (x0, y0) = canto superior
// esquerdo em tangentes (x para a direita, y para baixo), igual ao Camera.ray.
export const ROOM_PANOS = {
  land: { src: 'assets/scene/room_land.webp', f: 1000, x0: -1.45, y0: -0.82 },
  port: { src: 'assets/scene/room_port.webp', f: 1000, x0: -0.52, y0: -0.9 },
};

const images = {};
function loadPano(kind) {
  if (images[kind]) return images[kind];
  const img = new Image();
  const rec = { img, ready: false, failed: false };
  img.onload = () => { rec.ready = true; if (rec.onready) rec.onready(); };
  img.onerror = () => { rec.failed = true; };
  img.decoding = 'async';
  img.src = ROOM_PANOS[kind].src;
  images[kind] = rec;
  return rec;
}

// pontos de luz e cenografia (os mesmos do renderizador offline)
const FIRE = { x0: -1.88, x1: -1.32, y: -1.07, z: 4.86 };
const CANDLES = [
  { x: -2.2, y: 0.58, z: 4.8, s: 1 },
  { x: -1.0, y: 0.58, z: 4.8, s: 1 },
  { x: 1.58, y: -0.445, z: 3.42, s: 0.9 },
];
const TORCH = { x: -3.1, y: 0.63, z: 3.3 };
const LANTERNS = [
  { x: -1.1, y: 0.95, z: 2.4 },
  { x: 1.1, y: 0.95, z: 2.4 },
  { x: 1.2, y: 0.78, z: 3.9 },
  { x: 2.5, y: 0.38, z: 3.6 },
];
const WINDOWS = [{ x0: 0.2, x1: 0.95, y0: -0.2, y1: 0.85 }, { x0: 1.45, x1: 2.2, y0: -0.2, y1: 0.85 }];
const MOON = (() => { const v = [0.42, 0.78, 0.5]; const l = Math.hypot(...v); return v.map((c) => c / l); })();

// ruído suave 1D (soma de senos com frequências incomensuráveis)
const wob = (t, k) => Math.sin(t * 1.7 + k * 3.1) * 0.5 + Math.sin(t * 2.9 + k * 1.3) * 0.3 + Math.sin(t * 5.3 + k * 0.7) * 0.2;

const PATRONS = [
  { x: -1.78, z: 3.25, dir: 1, seat: -0.83, hat: 'hood', cloak: [58, 74, 108], skin: [214, 160, 120], hair: [70, 46, 30], phase: 0.3, mug: true, light: 'fire' },
  { x: -0.86, z: 3.25, dir: -1, seat: -0.83, hat: 'cap', cloak: [116, 62, 44], skin: [182, 124, 90], hair: [52, 34, 24], beard: true, phase: 1.7, mug: true, light: 'fire' },
  { x: 1.25, z: 3.55, dir: 1, seat: -0.83, hat: 'bald', cloak: [74, 92, 52], skin: [204, 144, 104], hair: [120, 110, 100], beard: true, phase: 2.4, mug: true, pipe: true, light: 'lamp' },
  { x: 2.92, z: 3.75, dir: -1, seat: -0.19, stand: true, hat: 'band', cloak: [128, 110, 92], skin: [214, 164, 124], hair: [60, 40, 26], beard: true, phase: 0.9, bartender: true, light: 'lamp' },
];

const rgba = (c, a = 1, k = 1) => `rgba(${(c[0] * k) | 0},${(c[1] * k) | 0},${(c[2] * k) | 0},${a})`;

export class RoomHD {
  constructor() {
    this.kind = null;
    this.rec = null;
    this.static = null;      // fundo já escalado para a tela (com margem para o parallax)
    this.margin = 0;
    this.pc = document.createElement('canvas');     // rascunho de cada frequentador (meia resolução = contorno suave)
    this.embers = [];
    this.smoke = [];
    this.dust = Array.from({ length: 70 }, () => this.newMote(true));
    this.stars = [];
    this.onready = null;
  }

  /** Começa a carregar o painel da orientação atual. */
  prepare(portrait) {
    const kind = portrait ? 'port' : 'land';
    if (this.kind !== kind) { this.kind = kind; this.static = null; }
    this.rec = loadPano(kind);
    if (!this.rec.ready) this.rec.onready = () => { this.static = null; if (this.onready) this.onready(); };
    return this.rec.ready;
  }

  get ready() { return !!(this.rec && this.rec.ready); }

  /** Monta (uma vez por tamanho) o fundo estático na resolução do canvas. */
  buildStatic(cam, u, W, H, underlay) {
    const pano = ROOM_PANOS[this.kind];
    const M = Math.ceil(Math.max(W, H) * 0.035);
    const c = document.createElement('canvas');
    c.width = W + 2 * M; c.height = H + 2 * M;
    const g = c.getContext('2d');
    g.fillStyle = '#140c08';
    g.fillRect(0, 0, c.width, c.height);
    if (underlay) {
      // a versão de baixa resolução só aparece se a tela for mais larga que o painel
      g.imageSmoothingEnabled = true;
      g.drawImage(underlay.canvas, -underlay.ox * u + M, -underlay.oy * u + M, underlay.canvas.width * u, underlay.canvas.height * u);
    }
    const img = this.rec.img;
    const k = (cam.f * u) / pano.f;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (cam.cx + pano.x0 * cam.f) * u + M, (cam.cy + pano.y0 * cam.f) * u + M, img.width * k, img.height * k);
    this.static = c;
    this.margin = M;
    this.staticKey = `${W}x${H}|${cam.f}|${u}|${this.kind}`;
  }

  newMote(init) {
    return {
      x: Math.random() * 5.6 - 2.8, y: Math.random() * 2.3 - 1.0, z: 2.0 + Math.random() * 2.8,
      vx: (Math.random() - 0.5) * 0.03, vy: (Math.random() - 0.35) * 0.02, life: init ? Math.random() * 12 : 12, r: 0.6 + Math.random() * 0.9,
    };
  }

  /**
   * Desenha o fundo e a camada animada. `shift` = deslocamento do parallax + tremor (px do canvas).
   */
  draw(ctx, cam, u, shift, t, dt, quality) {
    const M = this.margin;
    ctx.drawImage(this.static, Math.round(shift.x - M), Math.round(shift.y - M));
    // projeção com a câmera parada: o fundo inteiro já está deslocado
    const P = (x, y, z) => {
      const p = cam.project(x, y, z, false);
      return { x: p.x * u + shift.x, y: p.y * u + shift.y, s: p.s * u };
    };
    const fl = 0.82 + 0.18 * wob(t * 3.1, 0.4); // tremular comum do fogo
    const front = [];
    ctx.save();
    // luzes atrás dos frequentadores
    ctx.globalCompositeOperation = 'lighter';
    this.drawBeams(ctx, P, t, quality);
    this.drawStars(ctx, P, t, dt);
    this.drawFire(ctx, P, t, dt, fl, quality);
    for (const c of CANDLES) {
      if (c.z < 3.5) front.push(() => this.flame(ctx, P(c.x, c.y, c.z), t + c.x * 3, 0.06 * c.s, 1));
      else this.flame(ctx, P(c.x, c.y, c.z), t + c.x * 3, 0.06 * c.s, 1);
    }
    this.flame(ctx, P(TORCH.x, TORCH.y, TORCH.z), t * 1.3 + 2, 0.15, 1.4);
    for (const L of LANTERNS) { if (L.z < 3) front.push(() => this.lantern(ctx, P, L, t)); else this.lantern(ctx, P, L, t); }
    // frequentadores (desenhados em meia resolução: contorno suave como o fundo) e fumaça
    ctx.globalCompositeOperation = 'source-over';
    for (const pt of PATRONS) this.softPatron(ctx, front, P, pt, t);
    if (quality > 0) this.drawSmoke(ctx, P, t, dt);
    // luzes na frente deles
    ctx.globalCompositeOperation = 'lighter';
    for (const fn of front) fn();
    if (quality > 0) this.drawDust(ctx, P, t, dt);
    ctx.restore();
  }

  softPatron(ctx, front, P, pt, t) {
    const base = P(pt.x, pt.seat, pt.z);
    const S = base.s, k = 0.5;
    const x0 = base.x - 0.62 * S, y0 = base.y - 0.98 * S, x1 = base.x + 0.62 * S, y1 = base.y + (pt.stand ? 0.1 : 0.47) * S;
    const w = Math.ceil((x1 - x0) * k) + 4, h = Math.ceil((y1 - y0) * k) + 4;
    if (this.pc.width < w || this.pc.height < h) { this.pc.width = Math.max(this.pc.width, w); this.pc.height = Math.max(this.pc.height, h); }
    const pc = this.pc.getContext('2d');
    pc.setTransform(1, 0, 0, 1, 0, 0);
    pc.clearRect(0, 0, w, h);
    pc.setTransform(k, 0, 0, k, -x0 * k + 2, -y0 * k + 2);
    this.patron(pc, front, ctx, P, pt, t);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.pc, 0, 0, w, h, x0 - 2 / k, y0 - 2 / k, w / k, h / k);
  }

  // ---------------------------------------------------------------- fogo
  drawFire(g, P, t, dt, fl, quality) {
    const base = P((FIRE.x0 + FIRE.x1) / 2, FIRE.y, FIRE.z);
    const S = base.s;
    // clarão que pulsa sobre a lareira e o chão em volta
    const rg = g.createRadialGradient(base.x, base.y - 0.1 * S, 0, base.x, base.y - 0.1 * S, 0.95 * S);
    rg.addColorStop(0, `rgba(255,130,50,${0.20 * fl})`);
    rg.addColorStop(0.45, `rgba(255,96,30,${0.07 * fl})`);
    rg.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = rg;
    g.fillRect(base.x - S, base.y - 1.1 * S, 2 * S, 2 * S);
    // línguas de fogo: camada larga e avermelhada atrás, núcleos claros na frente
    const N = 9;
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < N; i++) {
        const k = (i + 0.5) / N;
        const x = FIRE.x0 + 0.06 + k * (FIRE.x1 - FIRE.x0 - 0.12);
        const p = P(x, FIRE.y, FIRE.z - layer * 0.03);
        const mid = 1 - Math.abs(k - 0.5) * 1.6;
        const hgt = (layer ? 0.17 : 0.27) * (0.55 + 0.45 * mid) * (0.75 + 0.3 * wob(t * (2.2 + i * 0.13), i * 1.7)) * p.s;
        const wid = (layer ? 0.05 : 0.085) * p.s * (0.8 + 0.2 * mid);
        const sway = wob(t * 2.6, i * 2.3 + layer) * wid * 0.55;
        this.tongue(g, p.x, p.y, wid, hgt, sway, layer ? 1 : 0, fl);
      }
    }
    // brasas subindo
    if (quality > 0 && Math.random() < dt * 9) {
      this.embers.push({ x: FIRE.x0 + 0.1 + Math.random() * (FIRE.x1 - FIRE.x0 - 0.2), y: FIRE.y + 0.05, z: FIRE.z - 0.04, vx: (Math.random() - 0.5) * 0.08, vy: 0.22 + Math.random() * 0.3, life: 1 + Math.random() * 1.3, max: 2.3 });
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= dt; e.y += e.vy * dt; e.x += e.vx * dt + Math.sin(t * 4 + i) * 0.003; e.vy *= 1 - dt * 0.3;
      if (e.life <= 0 || e.y > -0.3) { this.embers.splice(i, 1); continue; }
      const p = P(e.x, e.y, e.z);
      const a = Math.min(1, e.life * 1.4);
      const r = Math.max(0.6, 0.006 * p.s);
      g.fillStyle = `rgba(255,${150 + ((e.life * 50) | 0)},60,${0.85 * a})`;
      g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(255,120,40,${0.18 * a})`;
      g.beginPath(); g.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); g.fill();
    }
  }

  tongue(g, x, y, w, h, sway, core, fl) {
    const grd = g.createLinearGradient(0, y, 0, y - h);
    if (core) {
      grd.addColorStop(0, `rgba(255,250,220,${0.95 * fl})`);
      grd.addColorStop(0.35, `rgba(255,214,110,${0.8 * fl})`);
      grd.addColorStop(1, 'rgba(255,150,40,0)');
    } else {
      grd.addColorStop(0, `rgba(255,170,60,${0.85 * fl})`);
      grd.addColorStop(0.4, `rgba(240,90,24,${0.6 * fl})`);
      grd.addColorStop(1, 'rgba(160,30,8,0)');
    }
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x - w / 2, y);
    g.bezierCurveTo(x - w / 2, y - h * 0.45, x + sway * 0.5 - w * 0.22, y - h * 0.72, x + sway, y - h);
    g.bezierCurveTo(x + sway * 0.5 + w * 0.22, y - h * 0.72, x + w / 2, y - h * 0.45, x + w / 2, y);
    g.closePath();
    g.fill();
  }

  /** Chama de vela/tocha: gota com núcleo claro e halo. h = altura em metros. */
  flame(g, p, t, h, glow) {
    const f = 0.85 + 0.15 * wob(t * 5, 1.1);
    const H = h * p.s * f, W = H * 0.42;
    const sway = wob(t * 3.3, 2.2) * W * 0.35;
    const halo = g.createRadialGradient(p.x, p.y - H * 0.5, 0, p.x, p.y - H * 0.5, H * 3.2 * glow);
    halo.addColorStop(0, `rgba(255,170,80,${0.22 * f})`);
    halo.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = halo;
    g.fillRect(p.x - H * 3.3 * glow, p.y - H * 0.5 - H * 3.3 * glow, H * 6.6 * glow, H * 6.6 * glow);
    const grd = g.createLinearGradient(0, p.y, 0, p.y - H);
    grd.addColorStop(0, 'rgba(120,140,255,0.5)');
    grd.addColorStop(0.18, 'rgba(255,236,190,0.95)');
    grd.addColorStop(0.6, 'rgba(255,170,60,0.8)');
    grd.addColorStop(1, 'rgba(255,110,30,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.bezierCurveTo(p.x - W, p.y - H * 0.15, p.x - W * 0.6 + sway * 0.4, p.y - H * 0.7, p.x + sway, p.y - H);
    g.bezierCurveTo(p.x + W * 0.6 + sway * 0.4, p.y - H * 0.7, p.x + W, p.y - H * 0.15, p.x, p.y);
    g.fill();
  }

  lantern(g, P, L, t) {
    const f = 0.88 + 0.12 * wob(t * 4.2, L.x * 3);
    const p = P(L.x, L.y - 0.075, L.z);
    const R = 0.42 * p.s;
    const rg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    rg.addColorStop(0, `rgba(255,190,100,${0.16 * f})`);
    rg.addColorStop(0.3, `rgba(255,160,70,${0.06 * f})`);
    rg.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = rg;
    g.fillRect(p.x - R, p.y - R, 2 * R, 2 * R);
    // chama dentro do vidro
    this.flame(g, P(L.x, L.y - 0.12, L.z), t * 1.1 + L.x, 0.06, 0.6);
  }

  // ---------------------------------------------------------------- luar e estrelas
  drawBeams(g, P, t, quality) {
    if (quality <= 0) return;
    const a = 0.055 + 0.012 * Math.sin(t * 0.6);
    for (const w of WINDOWS) {
      const corners = [[w.x0 + 0.05, w.y1 - 0.12], [w.x1 - 0.05, w.y1 - 0.12], [w.x1 - 0.05, w.y0 + 0.03], [w.x0 + 0.05, w.y0 + 0.03]];
      const pts = [];
      for (const [x, y] of corners) {
        pts.push(P(x, y, WORLD.backZ));
        const k = (y - WORLD.floorY) / MOON[1];
        pts.push(P(x - MOON[0] * k, WORLD.floorY, WORLD.backZ - MOON[2] * k));
      }
      const hull = convexHull(pts);
      const top = P((w.x0 + w.x1) / 2, w.y1 - 0.1, WORLD.backZ);
      const kk = (w.y0 - WORLD.floorY) / MOON[1];
      const bot = P((w.x0 + w.x1) / 2 - MOON[0] * kk, WORLD.floorY, WORLD.backZ - MOON[2] * kk);
      const grd = g.createLinearGradient(top.x, top.y, bot.x, bot.y);
      grd.addColorStop(0, `rgba(150,170,255,${a})`);
      grd.addColorStop(0.6, `rgba(130,150,240,${a * 0.5})`);
      grd.addColorStop(1, 'rgba(120,140,230,0)');
      g.fillStyle = grd;
      g.beginPath();
      hull.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.closePath();
      g.fill();
    }
  }

  drawStars(g, P, t, dt) {
    if (this.stars.length < 7 && Math.random() < dt * 2.5) {
      const w = WINDOWS[Math.random() < 0.5 ? 0 : 1];
      this.stars.push({ x: w.x0 + 0.08 + Math.random() * (w.x1 - w.x0 - 0.16), y: w.y0 + 0.62 + Math.random() * 0.25, life: 0, max: 0.8 + Math.random() * 1.6 });
    }
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const st = this.stars[i];
      st.life += dt;
      if (st.life > st.max) { this.stars.splice(i, 1); continue; }
      const k = Math.sin((st.life / st.max) * Math.PI);
      const p = P(st.x, st.y, WORLD.backZ + 0.14);
      const r = 0.018 * p.s * k;
      g.fillStyle = `rgba(255,250,230,${0.9 * k})`;
      g.fillRect(p.x - r, p.y - 0.4, r * 2, 0.8);
      g.fillRect(p.x - 0.4, p.y - r, 0.8, r * 2);
      g.beginPath(); g.arc(p.x, p.y, Math.max(0.5, r * 0.25), 0, Math.PI * 2); g.fill();
    }
  }

  drawDust(g, P, t, dt) {
    for (const m of this.dust) {
      m.x += m.vx * dt; m.y += m.vy * dt + Math.sin(t * 0.7 + m.z * 3) * 0.002; m.life -= dt * 0.3;
      if (m.life <= 0 || Math.abs(m.x) > 2.9 || m.y > 1.3 || m.y < -1.2) Object.assign(m, this.newMote(false));
      const p = P(m.x, m.y, m.z);
      // dentro do facho de luar: mais visível e azulado
      const k = (m.y - WORLD.floorY) / MOON[1];
      const wx = m.x + MOON[0] * k, wz = m.z + MOON[2] * k;
      const inBeam = wz > 4.6 && WINDOWS.some((w) => wx > w.x0 && wx < w.x1);
      const a = Math.min(1, m.life) * (inBeam ? 0.7 : 0.22);
      g.fillStyle = inBeam ? `rgba(210,220,255,${a})` : `rgba(255,210,150,${a})`;
      const r = Math.max(0.4, 0.0035 * p.s * m.r);
      g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    }
  }

  drawSmoke(s, P, t, dt) {
    const pipe = PATRONS.find((p) => p.pipe && p.pipeTip);
    if (pipe && Math.random() < dt * 1.4) this.smoke.push({ ...pipe.pipeTip, r: 0.015, life: 3.2, max: 3.2, seed: Math.random() * 9 });
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const m = this.smoke[i];
      m.life -= dt; m.y += dt * 0.1; m.x += Math.sin(t * 0.9 + m.seed) * dt * 0.025; m.r += dt * 0.035;
      if (m.life <= 0) { this.smoke.splice(i, 1); continue; }
      const p = P(m.x, m.y, m.z);
      const r = m.r * p.s;
      const a = 0.16 * (m.life / m.max) * Math.min(1, (m.max - m.life) * 3);
      const rg = s.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      rg.addColorStop(0, `rgba(196,186,176,${a})`);
      rg.addColorStop(1, 'rgba(196,186,176,0)');
      s.fillStyle = rg;
      s.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
    }
  }

  // ---------------------------------------------------------------- frequentadores
  patron(s, front, f, P, pt, t) {
    const base = P(pt.x, pt.seat, pt.z);
    const S = base.s;
    const dir = pt.dir;
    const cycle = (t * 0.2 + pt.phase) % 1;
    const drinking = pt.mug && cycle > 0.82;
    const lift = drinking ? Math.sin(((cycle - 0.82) / 0.18) * Math.PI) : 0;
    const laugh = !pt.bartender && Math.sin(t * 0.37 + pt.phase * 5) > 0.93;
    const bob = laugh ? Math.abs(Math.sin(t * 16)) * 0.012 : Math.sin(t * 1.3 + pt.phase * 3) * 0.004;
    const dim = pt.light === 'fire' ? 0.34 : 0.42;
    const rim = pt.light === 'fire' ? [255, 146, 64] : [255, 198, 132];
    // direção da luz de contorno (na tela)
    let lx, ly;
    if (pt.light === 'fire') { const fp = P(-1.6, -0.6, 4.8); lx = Math.sign(fp.x - base.x) || 1; ly = -0.35; }
    else { lx = -0.55; ly = -0.85; }
    const off = Math.max(0.7, 0.007 * S);
    // gradiente vertical (luz de cima) e lateral (lado da luz mais claro)
    const shade = (c, col, k1, k2) => {
      const gr = c.createLinearGradient(-0.2 * lx * dir, -0.6, 0.2 * lx * dir, 0.1);
      gr.addColorStop(0, rgba(col, 1, dim * k1));
      gr.addColorStop(1, rgba(col, 1, dim * k2));
      return gr;
    };
    const hy = -bob;
    const sh = -0.52 + hy;
    const hx = 0.035 - 0.02 * lift, hcy = sh - 0.13 - lift * 0.015;
    const shapes = (c, rimMode) => {
      const col = (rgb, k1 = 1.25, k2 = 0.7) => (rimMode ? rgba(rim, 0.9, 0.9) : shade(c, rgb, k1, k2));
      c.save();
      c.translate(base.x, base.y);
      c.scale(S * dir, S);
      const fill = (st, fn) => { c.fillStyle = st; c.beginPath(); fn(); c.fill(); };
      if (!pt.stand) {
        fill(col([62, 46, 38]), () => { c.moveTo(-0.08, -0.03); c.quadraticCurveTo(0.2, -0.07, 0.37, -0.04); c.lineTo(0.385, 0.36); c.lineTo(0.29, 0.37); c.lineTo(0.28, 0.07); c.quadraticCurveTo(0.1, 0.09, -0.08, 0.08); c.closePath(); });
        fill(col([44, 28, 20], 1, 0.6), () => { c.moveTo(0.27, 0.29); c.lineTo(0.4, 0.29); c.quadraticCurveTo(0.5, 0.33, 0.51, 0.42); c.lineTo(0.27, 0.42); c.closePath(); });
      }
      // braço de trás (apoiado)
      fill(col(pt.cloak, 0.9, 0.5), () => { c.moveTo(-0.12, sh + 0.08); c.quadraticCurveTo(-0.2, -0.26 + hy, -0.04, -0.17 + hy); c.lineTo(0.05, -0.2 + hy); c.quadraticCurveTo(-0.09, -0.26 + hy, -0.05, sh + 0.12); c.closePath(); });
      // tronco
      fill(col(pt.cloak), () => {
        c.moveTo(-0.14, 0.04);
        c.bezierCurveTo(-0.17, -0.2 + hy, -0.22, -0.36 + hy, -0.19, sh + 0.05);
        c.quadraticCurveTo(-0.15, sh - 0.025, 0.02, sh - 0.025);
        c.quadraticCurveTo(0.19, sh - 0.02, 0.21, sh + 0.07);
        c.bezierCurveTo(0.235, -0.3 + hy, 0.18, -0.15 + hy, 0.15, 0.04);
        c.closePath();
      });
      if (!rimMode) {
        // dobras e cinto
        c.strokeStyle = rgba(pt.cloak, 0.5, dim * 0.5); c.lineWidth = 0.012;
        c.beginPath(); c.moveTo(-0.05, sh + 0.08); c.quadraticCurveTo(-0.08, -0.25 + hy, -0.04, -0.02); c.stroke();
        c.beginPath(); c.moveTo(0.09, sh + 0.1); c.quadraticCurveTo(0.12, -0.3 + hy, 0.08, -0.05); c.stroke();
        fill(rgba([52, 34, 22], 1, dim), () => { c.rect(-0.16, -0.13 + hy * 0.5, 0.33, 0.036); });
        fill(rgba([200, 160, 80], 1, dim), () => { c.rect(0.02, -0.128 + hy * 0.5, 0.03, 0.03); });
      }
      // pescoço e cabeça de perfil (nariz para a frente, orelha atrás)
      fill(col(pt.skin, 1.1, 0.8), () => { c.rect(-0.02, sh - 0.07, 0.07, 0.09); });
      fill(col(pt.skin, 1.2, 0.85), () => {
        c.ellipse(hx, hcy, 0.082, 0.102, -0.12 * lift, 0, Math.PI * 2);
        c.moveTo(hx + 0.07, hcy - 0.02); c.lineTo(hx + 0.105, hcy + 0.025); c.lineTo(hx + 0.075, hcy + 0.035); c.closePath();
      });
      if (!rimMode) {
        fill(rgba(pt.skin, 1, dim * 0.75), () => { c.ellipse(hx - 0.035, hcy + 0.005, 0.018, 0.026, 0, 0, Math.PI * 2); });
        fill('rgba(12,8,6,0.85)', () => { c.ellipse(hx + 0.045, hcy - 0.012, 0.011, laugh ? 0.004 : 0.008, 0, 0, Math.PI * 2); });
        c.strokeStyle = rgba(pt.hair, 0.9, dim * 0.8); c.lineWidth = 0.01;
        c.beginPath(); c.moveTo(hx + 0.025, hcy - 0.035); c.lineTo(hx + 0.07, hcy - 0.033); c.stroke();
        c.strokeStyle = 'rgba(40,14,10,0.8)'; c.lineWidth = 0.008;
        c.beginPath();
        if (laugh) { c.ellipse(hx + 0.06, hcy + 0.055, 0.016, 0.012, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(30,8,6,0.9)'; c.fill(); }
        else { c.moveTo(hx + 0.045, hcy + 0.055); c.lineTo(hx + 0.072, hcy + 0.052); c.stroke(); }
      }
      if (pt.beard) fill(col(pt.hair, 1.1, 0.7), () => { c.moveTo(hx - 0.045, hcy + 0.01); c.quadraticCurveTo(hx - 0.02, hcy + 0.15, hx + 0.06, hcy + 0.12); c.quadraticCurveTo(hx + 0.09, hcy + 0.08, hx + 0.085, hcy + 0.045); c.quadraticCurveTo(hx + 0.04, hcy + 0.075, hx + 0.02, hcy + 0.04); c.closePath(); });
      if (pt.hat === 'hood') {
        fill(col(pt.cloak, 1.15, 0.6), () => { c.moveTo(hx - 0.13, hcy + 0.17); c.quadraticCurveTo(hx - 0.16, hcy - 0.16, hx + 0.02, hcy - 0.145); c.quadraticCurveTo(hx + 0.13, hcy - 0.13, hx + 0.1, hcy - 0.02); c.quadraticCurveTo(hx + 0.03, hcy - 0.085, hx - 0.01, hcy + 0.0); c.quadraticCurveTo(hx - 0.02, hcy + 0.12, hx + 0.02, hcy + 0.18); c.closePath(); });
      } else if (pt.hat === 'cap') {
        fill(col([96, 42, 30]), () => { c.moveTo(hx - 0.095, hcy - 0.03); c.quadraticCurveTo(hx - 0.06, hcy - 0.16, hx + 0.06, hcy - 0.125); c.quadraticCurveTo(hx + 0.15, hcy - 0.09, hx + 0.14, hcy - 0.035); c.closePath(); });
        fill(col([96, 42, 30]), () => { c.ellipse(hx - 0.09, hcy - 0.11, 0.035, 0.03, 0, 0, Math.PI * 2); });
        fill(col(pt.hair), () => { c.moveTo(hx - 0.085, hcy - 0.035); c.lineTo(hx - 0.02, hcy - 0.035); c.lineTo(hx - 0.06, hcy + 0.03); c.closePath(); });
      } else if (pt.hat === 'band') {
        fill(col(pt.hair), () => { c.moveTo(hx - 0.09, hcy + 0.01); c.quadraticCurveTo(hx - 0.085, hcy - 0.125, hx + 0.03, hcy - 0.11); c.quadraticCurveTo(hx + 0.1, hcy - 0.1, hx + 0.085, hcy - 0.045); c.lineTo(hx - 0.03, hcy - 0.05); c.lineTo(hx - 0.06, hcy + 0.02); c.closePath(); });
        fill(col([160, 54, 38]), () => { c.rect(hx - 0.087, hcy - 0.075, 0.175, 0.028); });
      } else {
        fill(col(pt.hair), () => { c.moveTo(hx - 0.08, hcy + 0.02); c.quadraticCurveTo(hx - 0.09, hcy - 0.03, hx - 0.06, hcy - 0.05); c.lineTo(hx - 0.045, hcy + 0.03); c.closePath(); });
      }
      // braço da frente com a caneca (ou o pano do taverneiro)
      if (pt.bartender) {
        const wipe = Math.sin(t * 2.2) * 0.08;
        fill(col(pt.cloak), () => { c.moveTo(0.1, sh + 0.08); c.quadraticCurveTo(0.24, -0.25, 0.22 + wipe, -0.03); c.lineTo(0.16 + wipe, -0.02); c.quadraticCurveTo(0.17, -0.22, 0.04, sh + 0.12); c.closePath(); });
        fill(col([210, 200, 170], 1.1, 0.8), () => { c.ellipse(0.22 + wipe, 0.0, 0.065, 0.022, 0, 0, Math.PI * 2); });
      } else if (pt.mug) {
        const hxp = 0.27 - 0.13 * lift, hyp = -0.24 - 0.36 * lift;
        fill(col(pt.cloak, 1.3, 0.8), () => { c.moveTo(0.1, sh + 0.08); c.quadraticCurveTo(0.2 + 0.05 * lift, -0.2 - 0.2 * lift, hxp, hyp + 0.02); c.lineTo(hxp - 0.03, hyp + 0.07); c.quadraticCurveTo(0.12, -0.18 - 0.15 * lift, 0.03, sh + 0.12); c.closePath(); });
        fill(col(pt.skin), () => { c.ellipse(hxp, hyp + 0.03, 0.03, 0.028, 0, 0, Math.PI * 2); });
        c.save();
        c.translate(hxp + 0.02, hyp);
        c.rotate(-0.9 * lift);
        fill(col([140, 92, 48], 1.3, 0.8), () => { c.rect(-0.035, -0.09, 0.07, 0.11); });
        if (!rimMode) {
          fill(rgba([70, 66, 62], 1, dim), () => { c.rect(-0.035, -0.07, 0.07, 0.012); c.rect(-0.035, -0.012, 0.07, 0.012); });
          fill(rgba([245, 236, 205], 1, dim * 1.5), () => { c.ellipse(0, -0.09, 0.037, 0.014, 0, 0, Math.PI * 2); });
        }
        c.restore();
      }
      if (pt.pipe) fill(col([46, 30, 18]), () => { c.moveTo(hx + 0.07, hcy + 0.05); c.lineTo(hx + 0.18, hcy + 0.08); c.lineTo(hx + 0.18, hcy + 0.035); c.lineTo(hx + 0.215, hcy + 0.035); c.lineTo(hx + 0.215, hcy + 0.1); c.lineTo(hx + 0.07, hcy + 0.07); c.closePath(); });
      c.restore();
    };
    // contorno de luz: a silhueta deslocada para o lado da luz, coberta depois pelo corpo
    s.save();
    s.translate(lx * off, ly * off);
    shapes(s, true);
    s.restore();
    shapes(s, false);
    // brilho quente no rosto e brasa do cachimbo (luzes da frente)
    const hp = { x: base.x + hx * S * dir, y: base.y + hcy * S };
    front.push(() => {
      const rg = f.createRadialGradient(hp.x + lx * 0.05 * S, hp.y - 0.03 * S, 0, hp.x, hp.y, 0.1 * S);
      rg.addColorStop(0, rgba(rim, 0.12));
      rg.addColorStop(1, rgba(rim, 0));
      f.fillStyle = rg;
      f.beginPath(); f.ellipse(hp.x, hp.y, 0.085 * S, 0.105 * S, 0, 0, Math.PI * 2); f.fill();
    });
    if (pt.pipe) {
      pt.pipeTip = { x: pt.x + dir * (hx + 0.2), y: pt.seat - (hcy + 0.035), z: pt.z };
      const tip = P(pt.pipeTip.x, pt.pipeTip.y, pt.z);
      const k = 0.6 + 0.4 * Math.max(0, Math.sin(t * 1.4 + 1));
      front.push(() => {
        f.fillStyle = `rgba(255,120,40,${0.55 * k})`;
        f.beginPath(); f.arc(tip.x, tip.y, Math.max(0.8, 0.012 * S), 0, Math.PI * 2); f.fill();
      });
    }
  }
}

function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
