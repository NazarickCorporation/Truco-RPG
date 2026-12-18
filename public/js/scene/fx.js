// Efeitos: partículas, faixas de texto (TRUCO!, SEIS!...), clarões e tremores.
import { textSpriteHD } from '../text-hd.js';

const BET_STYLE = {
  3: { text: 'TRUCO!', color: '#ffd36b', outline: '#5a1206', inner: '#fff3c0', scale: 1.0, shake: 6, flash: 'rgba(255,200,90,0.25)', parts: 30 },
  6: { text: 'SEIS!', color: '#ff9a3a', outline: '#4a0a04', inner: '#ffe0a0', scale: 1.2, shake: 10, flash: 'rgba(255,140,60,0.32)', parts: 55 },
  9: { text: 'NOVE!', color: '#ff5a3a', outline: '#3a0602', inner: '#ffc0a0', scale: 1.4, shake: 15, flash: 'rgba(255,90,50,0.4)', parts: 90, lightning: true },
  12: { text: 'DOZE!', color: '#ff2a4a', outline: '#200008', inner: '#ffd0e0', scale: 1.65, shake: 22, flash: 'rgba(255,255,255,0.6)', parts: 150, lightning: true, embers: true },
};

// Tipos de partícula: cores, velocidade, gravidade, vida, tamanho.
const KINDS = {
  spark: { colors: ['#ffd24a', '#ffb347', '#fff3c0'], speed: 120, flat: 1, lift: 20, g: 160, life: [0.6, 0.7], size: 1, drag: 0.99 },
  dust: { colors: ['#8a6a4a', '#a8865c', '#6b4f36'], speed: 40, flat: 0.4, lift: 20, g: 10, life: [0.6, 0.7], size: 1.8, drag: 0.94 },
  confetti: { colors: ['#d1342b', '#e0a83a', '#3f8a5a', '#4a6ab8', '#fff4dc'], speed: 120, flat: 1, lift: 120, g: 90, life: [2.2, 1], size: 1.4, drag: 0.99 },
  ember: { colors: ['#ff7a2a', '#ffb347', '#ff4a1a'], speed: 120, flat: 1, lift: 60, g: -30, life: [0.6, 0.7], size: 1, drag: 0.99 },
  coin: { colors: ['#e6b84a', '#fff0a8'], speed: 120, flat: 1, lift: 20, g: 160, life: [0.6, 0.7], size: 1, drag: 0.99 },
  // habilidades
  nature: { colors: ['#7cff8a', '#3fd16b', '#c8ff9a', '#ffe680', '#a0ffd0'], speed: 70, flat: 0.8, lift: 40, g: -25, life: [0.9, 0.9], size: 1.2, drag: 0.97, twinkle: true, wob: true },
  light: { colors: ['#ffffff', '#fff7d0', '#ffe27a', '#d8f0ff'], speed: 170, flat: 1, lift: 10, g: 40, life: [0.4, 0.5], size: 1.2, drag: 0.95, twinkle: true },
  arcane: { colors: ['#c77dff', '#ff7ae0', '#8a5cff', '#f0d0ff', '#7ae8ff'], speed: 80, flat: 1, lift: 35, g: -40, life: [0.7, 0.8], size: 1.2, drag: 0.96, twinkle: true, wob: true },
  splinter: { colors: ['#7a4a26', '#a8703c', '#5a3418', '#c89058'], speed: 150, flat: 0.7, lift: 110, g: 380, life: [0.7, 0.5], size: 1.6, drag: 0.99 },
  shadow: { colors: ['#0e0a18', '#1e1630', '#2e2248', '#4a3a78', '#7a68c8'], speed: 55, flat: 0.8, lift: 45, g: -50, life: [1.0, 0.9], size: 2.6, drag: 0.95, wob: true },
  petal: { colors: ['#c77dff', '#8a3fd0', '#ff7ae0', '#e9c8ff', '#b45cff'], speed: 95, flat: 1, lift: 45, g: 55, life: [1.1, 0.9], size: 1.7, drag: 0.96, wob: true },
  beer: { colors: ['#f0b840', '#ffd36b', '#fff6e0', '#c88a20', '#fffaf0'], speed: 130, flat: 1, lift: 110, g: 340, life: [0.7, 0.6], size: 1.7, drag: 0.98 },
  gold: { colors: ['#ffd24a', '#fff3c0', '#e0a83a', '#ffffff'], speed: 90, flat: 1, lift: 30, g: 20, life: [0.7, 0.7], size: 1.3, drag: 0.95, twinkle: true },
  star: { colors: ['#fff3a0', '#ffffff', '#ffd24a'], speed: 60, flat: 1, lift: 10, g: 0, life: [0.5, 0.6], size: 1.4, drag: 0.92, twinkle: true },
  // magias da Elsa e a velocidade da Reina
  fire: { colors: ['#ff4a1a', '#ff7a2a', '#ffb347', '#ffe27a', '#fff6d0'], speed: 85, flat: 0.9, lift: 55, g: -120, life: [0.45, 0.5], size: 1.7, drag: 0.95 },
  ash: { colors: ['#1a1412', '#2e2622', '#4a3e38', '#6a5a50', '#ff7a2a'], speed: 60, flat: 0.8, lift: 20, g: 120, life: [0.8, 0.8], size: 1.5, drag: 0.96, wob: true },
  volt: { colors: ['#f4f0ff', '#b9a4ff', '#8a6cff', '#7ad8ff', '#5a8cff'], speed: 230, flat: 1, lift: 0, g: 0, life: [0.16, 0.3], size: 1.2, drag: 0.86, twinkle: true },
  ice: { colors: ['#ffffff', '#dff6ff', '#bfeaff', '#7ad8ff', '#4aa8e8'], speed: 160, flat: 0.9, lift: 90, g: 420, life: [0.6, 0.6], size: 1.8, drag: 0.985 },
  frost: { colors: ['#ffffff', '#eaf8ff', '#bfeaff', '#9fd8ff'], speed: 45, flat: 0.8, lift: 12, g: 26, life: [0.8, 0.9], size: 1.2, drag: 0.94, twinkle: true, wob: true },
  // Sentinela e Mãos Fantasmas: fiapos espectrais que sobem devagar; Comer Vira: migalhas de carta
  spectral: { colors: ['#ffffff', '#e8fffa', '#8ff0dc', '#8ad8ff', '#5ab8e8'], speed: 55, flat: 0.9, lift: 30, g: -46, life: [0.7, 0.9], size: 1.4, drag: 0.95, twinkle: true, wob: true },
  crumb: { colors: ['#f7f0dc', '#e8d8a8', '#d8c690', '#c0392b', '#fff8e8'], speed: 120, flat: 0.9, lift: 110, g: 520, life: [0.6, 0.7], size: 1.6, drag: 0.985 },
  wind: { colors: ['#ffffff', '#c8f4ff', '#7ae8ff', '#5ad8ff'], speed: 320, flat: 0.12, lift: 0, g: 0, life: [0.14, 0.2], size: 1.3, drag: 0.9, streak: 5 },
};

/** Traço suave entre dois pontos (usa a cor de preenchimento atual). */
function pixLine(ctx, a, b, s) {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = s * 0.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.restore();
}
const TAU = Math.PI * 2;
// partículas que brilham (somadas à cena) e as que são matéria (pó, farpas, cinza...)
const GLOWING = new Set(['spark', 'ember', 'nature', 'light', 'arcane', 'gold', 'star', 'fire', 'volt', 'frost', 'spectral', 'wind', 'coin']);
function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** Caminho em zigue-zague de um ponto a outro. */
function zigzag(from, to, amp, n) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const o = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 2 * amp * len;
    pts.push({ x: from.x + dx * t + nx * o, y: from.y + dy * t + ny * o });
  }
  return pts;
}

export class FX {
  constructor() {
    this.parts = [];
    this.banners = [];
    this.shakeAmp = 0;
    this.flash = null;
    this.bolts = [];
    this.beams = [];
    this.flares = [];
    this.rings = [];
    this.strikes = [];
    this.quality = 1;
  }

  get shakeOffset() {
    if (this.shakeAmp < 0.2) return { x: 0, y: 0 };
    return { x: (Math.random() * 2 - 1) * this.shakeAmp, y: (Math.random() * 2 - 1) * this.shakeAmp };
  }

  shake(px) { this.shakeAmp = Math.max(this.shakeAmp, px); }

  doFlash(color, dur = 0.35) { this.flash = { color, start: performance.now() / 1000, dur }; }

  burst(x, y, n, kind = 'spark', u = 3) {
    n = Math.round(n * (this.quality > 0 ? 1 : 0.3));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const K = KINDS[kind] || KINDS.spark;
      const sp = K.speed * (0.3 + Math.random()) * u / 3;
      this.parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * K.flat - K.lift * u / 3,
        g: K.g,
        life: K.life[0] + Math.random() * K.life[1], age: 0,
        color: K.colors[Math.floor(Math.random() * K.colors.length)], size: Math.max(1, Math.round(u * K.size)),
        kind, drag: K.drag, twinkle: !!K.twinkle, wob: K.wob ? Math.random() * 6 : 0, streak: K.streak || 0,
      });
    }
  }

  /** Faixa de texto animada no centro (ou em y). */
  banner(text, { color = '#ffd36b', outline = '#2a1206', inner = null, scale = 1, hold = 1.1, y = 0.42, small = false } = {}) {
    const spr = textSpriteHD(text, { color, outline, inner });
    this.banners.push({ spr, start: performance.now() / 1000, scale, hold, y, small });
  }

  betBanner(value, x, y, u) {
    const st = BET_STYLE[value] || BET_STYLE[3];
    this.banner(st.text, { color: st.color, outline: st.outline, inner: st.inner, scale: st.scale, hold: 1.0 + st.scale * 0.3 });
    this.shake(st.shake * u / 3);
    this.doFlash(st.flash, 0.3 + st.scale * 0.1);
    this.burst(x, y, st.parts, 'spark', u);
    if (st.embers) this.burst(x, y, 60, 'ember', u);
    if (st.lightning) this.lightning(u);
  }

  lightning(u) {
    const now = performance.now() / 1000;
    for (let k = 0; k < 2; k++) {
      const pts = [];
      let x = Math.random();
      for (let i = 0; i <= 10; i++) { pts.push([x, i / 10 * 0.55]); x += (Math.random() - 0.5) * 0.06; }
      this.bolts.push({ pts, start: now + k * 0.08, dur: 0.25, u });
    }
  }

  /**
   * Feixe entre dois pontos (px do dispositivo).
   * kind 'motes': luzinhas que viajam numa curva; 'ray': raio de luz largo.
   */
  beam(from, to, { kind = 'motes', colors = ['#7cff8a', '#c8ff9a'], dur = 0.9, delay = 0, width = 6, u = 3, curve = 0.25, count = 26 } = {}) {
    this.beams.push({ from, to, kind, colors, dur, start: performance.now() / 1000 + delay, width, u, curve, count, seed: Math.random() * 10 });
  }

  /** Raio em zigue-zague entre dois pontos (px), refeito várias vezes por segundo enquanto dura. */
  strike(from, to, { colors = ['#8a6cff', '#7ad8ff', '#f4f0ff'], dur = 0.5, delay = 0, u = 3, forks = 2, amp = 0.07 } = {}) {
    this.strikes.push({ from, to, colors, dur, start: performance.now() / 1000 + delay, u, forks, amp, paths: null, next: 0 });
  }

  drawStrikes(ctx, now) {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      const k = (now - s.start) / s.dur;
      if (k > 1) { this.strikes.splice(i, 1); continue; }
      if (k < 0) continue;
      if (!s.paths || now >= s.next) {
        const main = zigzag(s.from, s.to, s.amp, 9);
        s.paths = [main];
        for (let f = 0; f < s.forks; f++) {
          const a = main[2 + Math.floor(Math.random() * 6)];
          const len = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) * (0.18 + Math.random() * 0.2);
          const ang = Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x) + (Math.random() - 0.5) * 1.6;
          s.paths.push(zigzag(a, { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len }, 0.16, 4));
        }
        s.next = now + 0.055;
      }
      const fade = (k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35) * (0.7 + 0.3 * Math.random());
      const px = Math.max(2, Math.round(s.u));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      s.paths.forEach((pts, pi) => {
        const thin = pi > 0;
        for (const [w, a, c] of [[px * (thin ? 2 : 4), 0.22, s.colors[0]], [px * (thin ? 1 : 2), 0.55, s.colors[1]], [thin ? Math.max(1, px - 1) : px, 1, s.colors[2]]]) {
          ctx.globalAlpha = a * fade;
          ctx.fillStyle = c;
          for (let j = 0; j < pts.length - 1; j++) pixLine(ctx, pts[j], pts[j + 1], w);
        }
      });
      ctx.restore();
    }
  }

  /** Clarão com raios girando (reflexo de luz). */
  flare(x, y, { color = '255,250,220', radius = 120, dur = 0.9, rays = 8, delay = 0 } = {}) {
    this.flares.push({ x, y, color, radius, dur, rays, start: performance.now() / 1000 + delay, rot: Math.random() * Math.PI });
  }

  /** Onda de choque em anel de pixels. */
  ring(x, y, { color = '#ffd24a', radius = 160, dur = 0.6, u = 3, delay = 0, squash = 0.45 } = {}) {
    this.rings.push({ x, y, color, radius, dur, u, start: performance.now() / 1000 + delay, squash });
  }

  drawBeams(ctx, now) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      const k = (now - b.start) / b.dur;
      if (k > 1.25) { this.beams.splice(i, 1); continue; }
      if (k < 0) continue;
      const dx = b.to.x - b.from.x, dy = b.to.y - b.from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const at = (t) => {
        const bend = Math.sin(t * Math.PI) * b.curve * len;
        return { x: b.from.x + dx * t + nx * bend, y: b.from.y + dy * t + ny * bend };
      };
      if (b.kind === 'ray') {
        const grow = Math.min(1, k / 0.2);
        const fade = k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.65) : 1;
        const tip = { x: b.from.x + dx * grow, y: b.from.y + dy * grow };
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [w, a] of [[b.width * 3.2, 0.18], [b.width * 1.6, 0.35], [b.width * 0.6, 0.9]]) {
          ctx.globalAlpha = a * fade;
          ctx.fillStyle = b.colors[0];
          ctx.beginPath();
          ctx.moveTo(b.from.x + nx * w * 0.35, b.from.y + ny * w * 0.35);
          ctx.lineTo(tip.x + nx * w, tip.y + ny * w);
          ctx.lineTo(tip.x - nx * w, tip.y - ny * w);
          ctx.lineTo(b.from.x - nx * w * 0.35, b.from.y - ny * w * 0.35);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      if (b.kind === 'fireball') {
        // bolinha de fogo: viaja numa curva deixando brasas
        if (k > 1) { this.beams.splice(i, 1); continue; }
        const e = k * k * (3 - 2 * k);
        const p = at(e);
        if (Math.random() < 0.9) this.burst(p.x, p.y, 2, 'fire', b.u);
        const r = b.width * b.u * (0.85 + 0.15 * Math.sin(now * 40));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.4);
        fg.addColorStop(0, 'rgba(255,250,225,1)'); fg.addColorStop(0.25, 'rgba(255,200,90,0.95)'); fg.addColorStop(0.55, 'rgba(255,110,40,0.55)'); fg.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.4, 0, TAU); ctx.fill();
        ctx.restore();
        continue;
      }
      if (b.kind === 'gust') {
        // rajada constante: o ar gelado sai fino da origem e abre até o alvo enquanto durar
        if (k > 1) { this.beams.splice(i, 1); continue; }
        const envl = Math.min(1, k / 0.12) * (k > 0.85 ? Math.max(0, (1 - k) / 0.15) : 1);
        const reach = Math.min(1, k / 0.16);
        const px = Math.max(2, Math.round(b.u));
        const tsec = now - b.start;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // corpo do sopro: um cone de ar frio, fino na origem e largo no alvo
        const tip = { x: b.from.x + dx * reach, y: b.from.y + dy * reach };
        for (const [wide, a, c] of [[2.4, 0.1, '#7ad8ff'], [1.5, 0.14, '#bfeaff'], [0.7, 0.2, '#ffffff']]) {
          const w0 = b.width * b.u * 0.18 * wide, w1 = b.width * b.u * (0.18 + 0.82 * reach) * wide * (0.92 + 0.08 * Math.sin(tsec * 31));
          ctx.globalAlpha = a * envl;
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(b.from.x + nx * w0, b.from.y + ny * w0);
          ctx.lineTo(tip.x + nx * w1, tip.y + ny * w1);
          ctx.lineTo(tip.x - nx * w1, tip.y - ny * w1);
          ctx.lineTo(b.from.x - nx * w0, b.from.y - ny * w0);
          ctx.closePath();
          ctx.fill();
        }
        for (let j = 0; j < b.count; j++) {
          const sp = 1.6 + ((j * 37) % 11) / 11 * 1.4;
          const t = (tsec * sp + j / b.count + b.seed) % 1;
          if (t > reach) continue;
          const side = (((j * 53) % 17) / 8 - 1) + Math.sin(tsec * 9 + j) * 0.25;
          const spread = (0.15 + t * 0.85) * b.width * b.u * 2.2;
          const x = b.from.x + dx * t + nx * side * spread;
          const y = b.from.y + dy * t + ny * side * spread;
          ctx.globalAlpha = envl * Math.min(1, (1 - t) * 4 + 0.25) * (0.45 + 0.55 * (((j * 29) % 7) / 7));
          ctx.fillStyle = b.colors[j % b.colors.length];
          if (j % 3 === 0) {
            // risco de vento: alguns pixels na direção do sopro
            const l = px * (3 + (j % 4));
            pixLine(ctx, { x, y }, { x: x + dx / len * l, y: y + dy / len * l }, px);
          } else {
            const q = px * (1 + (j % 2));
            ctx.beginPath(); ctx.arc(x, y, q * 0.6, 0, TAU); ctx.fill();
          }
        }
        ctx.restore();
        continue;
      }
      // luzinhas viajando
      const s = Math.max(2, Math.round(b.u * 1.3));
      for (let j = 0; j < b.count; j++) {
        const t = k * 1.25 - j / b.count * 0.5;
        if (t < 0 || t > 1) continue;
        const p = at(t);
        const wob = Math.sin((t * 14 + j * 1.7 + b.seed)) * b.width * b.u * 0.6;
        ctx.globalAlpha = Math.min(1, (1 - t) * 3) * (0.6 + 0.4 * Math.sin(now * 25 + j));
        ctx.fillStyle = b.colors[j % b.colors.length];
        const lx = p.x + nx * wob, ly = p.y + ny * wob;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath(); ctx.arc(lx, ly, s * 0.6, 0, TAU); ctx.fill();
        ctx.globalAlpha *= 0.3; ctx.beginPath(); ctx.arc(lx, ly, s * 1.6, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  drawFlares(ctx, now) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      const k = (now - f.start) / f.dur;
      if (k > 1) { this.flares.splice(i, 1); continue; }
      if (k < 0) continue;
      const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const r = f.radius * (0.6 + 0.6 * Math.min(1, k * 3));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, `rgba(${f.color},${0.95 * a})`);
      g.addColorStop(0.25, `rgba(${f.color},${0.45 * a})`);
      g.addColorStop(1, `rgba(${f.color},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(f.x - r, f.y - r, r * 2, r * 2);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot + k * 1.2);
      ctx.fillStyle = `rgba(${f.color},${0.55 * a})`;
      for (let q = 0; q < f.rays; q++) {
        ctx.rotate((Math.PI * 2) / f.rays);
        const L = r * (q % 2 ? 1.5 : 2.4);
        ctx.beginPath(); ctx.moveTo(0, -r * 0.04); ctx.lineTo(L, 0); ctx.lineTo(0, r * 0.04); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  drawRings(ctx, now) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      const k = (now - r.start) / r.dur;
      if (k > 1) { this.rings.splice(i, 1); continue; }
      if (k < 0) continue;
      const e = 1 - Math.pow(1 - k, 2);
      const R = r.radius * e;
      const s = Math.max(2, Math.round(r.u * 1.5 * (1 - k * 0.5)));
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color; ctx.lineWidth = s * 0.9;
      ctx.shadowColor = r.color; ctx.shadowBlur = s * 3;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, Math.max(0.1, R), Math.max(0.1, R * r.squash), 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  draw(ctx, W, H, u, now, dt, portrait = false) {
    this.drawFlares(ctx, now);
    this.drawRings(ctx, now);
    this.drawBeams(ctx, now);
    // partículas
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.age += dt;
      if (p.age > p.life) { this.parts.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.wob) p.x += Math.sin(p.age * 7 + p.wob) * 18 * dt * p.size;
      p.vx *= p.drag ?? 0.99;
      ctx.globalAlpha = Math.min(1, (p.life - p.age) / 0.3) * (p.twinkle ? 0.55 + 0.45 * Math.sin(p.age * 30 + p.wob * 9) : 1);
      ctx.fillStyle = p.color;
      const s = p.size * (p.kind === 'dust' ? 1 + p.age * 2 : 1);
      const glow = GLOWING.has(p.kind);
      ctx.globalCompositeOperation = glow ? 'lighter' : 'source-over';
      if (p.streak) {
        ctx.save(); ctx.strokeStyle = p.color; ctx.lineWidth = s * 0.7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + s * p.streak * Math.sign(p.vx || 1), p.y); ctx.stroke(); ctx.restore();
      } else if (p.kind === 'confetti' || p.kind === 'splinter' || p.kind === 'crumb') {
        // pedacinhos que giram
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.age * 9 + p.wob * 3);
        ctx.fillRect(-s * 0.6, -s * 0.3, s * 1.2, s * 0.6 * (0.4 + 0.6 * Math.abs(Math.cos(p.age * 7 + p.wob))));
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.55, 0, TAU); ctx.fill();
        if (glow) { const a = ctx.globalAlpha; ctx.globalAlpha = a * 0.28; ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.5, 0, TAU); ctx.fill(); ctx.globalAlpha = a; }
      }
      if (p.twinkle && s >= 2 && Math.sin(p.age * 30 + p.wob * 9) > 0.6) sparkle(ctx, p.x, p.y, s * 1.8);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    this.drawStrikes(ctx, now);
    // raios
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const k = (now - b.start) / b.dur;
      if (k > 1) { this.bolts.splice(i, 1); continue; }
      if (k < 0) continue;
      const s = Math.max(2, b.u);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const [w, a] of [[s * 4, 0.18], [s * 1.8, 0.45], [s * 0.7, 1]]) {
        ctx.strokeStyle = `rgba(${w > s * 2 ? '160,180,255' : '235,242,255'},${a * (1 - k)})`; ctx.lineWidth = w;
        ctx.beginPath();
        b.pts.forEach(([x, y], j) => (j ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
        ctx.stroke();
      }
      ctx.restore();
    }
    // clarão
    if (this.flash) {
      const k = (now - this.flash.start) / this.flash.dur;
      if (k >= 1) this.flash = null;
      else {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = this.flash.color;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    // faixas
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      const t = now - b.start;
      const total = 0.25 + b.hold + 0.35;
      if (t > total) { this.banners.splice(i, 1); continue; }
      // (nomes compridos, como EXTRAÇÃO SOMBRIA, encolhem para caber na largura da tela do celular)
      const kk = b.spr.k || 1; // pixels do sprite por "pixel" da arte original
      const fit = Math.max(1, Math.floor((W * 0.95) / (b.spr.width / kk)));
      const base = Math.min(fit, Math.max(2, Math.floor((Math.min(W * (portrait ? 1.5 : 1), H * 1.8) * (b.small ? 0.05 : 0.11)) / 7)) * b.scale);
      let s = base;
      let alpha = 1;
      if (t < 0.25) s = base * (2.2 - 1.2 * (t / 0.25));
      else if (t > 0.25 + b.hold) { alpha = 1 - (t - 0.25 - b.hold) / 0.35; s = base * (1 + 0.2 * (1 - alpha)); }
      const px = Math.max(1, Math.round(s / 1)) ;
      const w = (b.spr.width / kk) * px, h = (b.spr.height / kk) * px;
      const jit = t < 0.5 ? (Math.random() - 0.5) * px * 0.6 : 0;
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(b.spr, W / 2 - w / 2 + jit, H * (portrait ? b.y * 0.85 + 0.08 : b.y) - h / 2 + jit, w, h);
      ctx.globalAlpha = 1;
    }
    this.shakeAmp *= Math.pow(0.02, dt);
  }
}
