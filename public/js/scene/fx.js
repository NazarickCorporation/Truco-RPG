// Efeitos: partículas, faixas de texto (TRUCO!, SEIS!...), clarões e tremores.
import { textSprite } from '../pixel.js';

const BET_STYLE = {
  3: { text: 'TRUCO!', color: '#ffd36b', outline: '#5a1206', inner: '#fff3c0', scale: 1.0, shake: 6, flash: 'rgba(255,200,90,0.25)', parts: 30 },
  6: { text: 'SEIS!', color: '#ff9a3a', outline: '#4a0a04', inner: '#ffe0a0', scale: 1.2, shake: 10, flash: 'rgba(255,140,60,0.32)', parts: 55 },
  9: { text: 'NOVE!', color: '#ff5a3a', outline: '#3a0602', inner: '#ffc0a0', scale: 1.4, shake: 15, flash: 'rgba(255,90,50,0.4)', parts: 90, lightning: true },
  12: { text: 'DOZE!', color: '#ff2a4a', outline: '#200008', inner: '#ffd0e0', scale: 1.65, shake: 22, flash: 'rgba(255,255,255,0.6)', parts: 150, lightning: true, embers: true },
};

export class FX {
  constructor() {
    this.parts = [];
    this.banners = [];
    this.shakeAmp = 0;
    this.flash = null;
    this.bolts = [];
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
      const sp = (kind === 'dust' ? 40 : 120) * (0.3 + Math.random()) * u / 3;
      const colors = {
        spark: ['#ffd24a', '#ffb347', '#fff3c0'],
        dust: ['#8a6a4a', '#a8865c', '#6b4f36'],
        confetti: ['#d1342b', '#e0a83a', '#3f8a5a', '#4a6ab8', '#fff4dc'],
        ember: ['#ff7a2a', '#ffb347', '#ff4a1a'],
        coin: ['#e6b84a', '#fff0a8'],
      }[kind] || ['#fff'];
      this.parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * (kind === 'dust' ? 0.4 : 1) - (kind === 'confetti' ? 120 : kind === 'ember' ? 60 : 20) * u / 3,
        g: kind === 'ember' ? -30 : kind === 'confetti' ? 90 : kind === 'dust' ? 10 : 160,
        life: kind === 'confetti' ? 2.2 + Math.random() : 0.6 + Math.random() * 0.7, age: 0,
        color: colors[Math.floor(Math.random() * colors.length)], size: Math.max(1, Math.round(u * (kind === 'confetti' ? 1.4 : kind === 'dust' ? 1.8 : 1))),
        kind,
      });
    }
  }

  /** Faixa de texto animada no centro (ou em y). */
  banner(text, { color = '#ffd36b', outline = '#2a1206', inner = null, scale = 1, hold = 1.1, y = 0.42, small = false } = {}) {
    const spr = textSprite(text, { color, outline, inner });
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

  draw(ctx, W, H, u, now, dt, portrait = false) {
    // partículas
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.age += dt;
      if (p.age > p.life) { this.parts.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= p.kind === 'dust' ? 0.94 : 0.99;
      ctx.globalAlpha = Math.min(1, (p.life - p.age) / 0.3);
      ctx.fillStyle = p.color;
      const s = p.size * (p.kind === 'dust' ? 1 + p.age * 2 : 1);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(s), Math.round(s));
    }
    ctx.globalAlpha = 1;
    // raios
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const k = (now - b.start) / b.dur;
      if (k > 1) { this.bolts.splice(i, 1); continue; }
      if (k < 0) continue;
      ctx.fillStyle = `rgba(230,240,255,${1 - k})`;
      const s = Math.max(2, Math.round(b.u));
      for (let j = 0; j < b.pts.length - 1; j++) {
        const [x0, y0] = b.pts[j], [x1, y1] = b.pts[j + 1];
        const n = 8;
        for (let q = 0; q <= n; q++) {
          ctx.fillRect(Math.round((x0 + (x1 - x0) * q / n) * W), Math.round((y0 + (y1 - y0) * q / n) * H), s, s);
        }
      }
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
      const base = Math.max(2, Math.floor((Math.min(W * (portrait ? 1.5 : 1), H * 1.8) * (b.small ? 0.05 : 0.11)) / 7)) * b.scale;
      let s = base;
      let alpha = 1;
      if (t < 0.25) s = base * (2.2 - 1.2 * (t / 0.25));
      else if (t > 0.25 + b.hold) { alpha = 1 - (t - 0.25 - b.hold) / 0.35; s = base * (1 + 0.2 * (1 - alpha)); }
      const px = Math.max(1, Math.round(s / 1)) ;
      const w = b.spr.width * px, h = b.spr.height * px;
      const jit = t < 0.5 ? (Math.random() - 0.5) * px * 0.6 : 0;
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(b.spr, Math.round(W / 2 - w / 2 + jit), Math.round(H * (portrait ? b.y * 0.85 + 0.08 : b.y) - h / 2 + jit), w, h);
      ctx.globalAlpha = 1;
    }
    this.shakeAmp *= Math.pow(0.02, dt);
  }
}
