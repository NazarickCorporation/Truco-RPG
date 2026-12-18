// Personagens sentados à mesa: posição em perspectiva, respiração, piscadas,
// olhares, cartas na mão, caneca e reações (truco, comemoração, raiva...).
import { WORLD } from './camera.js';
import { CHARACTERS, charImages } from '../characters.js';
import { cardCanvas } from '../cards-art.js';
import { drawText, textWidth } from '../pixel.js';

const BOTTOM_Y = -0.57; // cintura (escondida sob o tampo)

/** Assentos do fundo: 'far' (primeira pessoa) e a dupla 'farL'/'farR' (visão do espectador). */
export const isFar = (rel) => rel === 'far' || rel === 'farL' || rel === 'farR';

export function seatWorld(cam, rel) {
  if (rel === 'far') return { x: 0, z: 1.62, h: 0.8 };
  if (rel === 'farL' || rel === 'farR') return { x: (rel === 'farL' ? -1 : 1) * cam.farPairX, z: 1.66, h: 0.78 };
  const s = cam.sideSeat;
  return { x: rel === 'left' ? -s.x : s.x, z: s.z, h: 0.74 };
}

const EMOTES = {
  '!': { text: '!', color: '#c0392b' },
  '?': { text: '?', color: '#2c3e70' },
  ha: { text: 'HA!', color: '#a0522d' },
  anger: { text: '#', color: '#d1342b' },
  dots: { text: '...', color: '#555' },
  note: { text: '♪', color: '#3a6b3a' },
  heart: { text: '♥', color: '#c22d3a' },
  star: { text: '★', color: '#d9a441' },
};

// Versão do sprite com a parte de baixo esfumada (sombra sob a mesa) para os
// jogadores das laterais, cujo corte na cintura ficaria visível.
const fadedCache = new Map();
function fadedSprite(id, img) {
  if (fadedCache.has(id)) return fadedCache.get(id);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  let g = ctx.createLinearGradient(0, img.height * 0.55, 0, img.height);
  g.addColorStop(0, 'rgba(18,8,4,0)');
  g.addColorStop(1, 'rgba(18,8,4,0.75)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, img.width, img.height);
  ctx.globalCompositeOperation = 'destination-in';
  g = ctx.createLinearGradient(0, img.height * 0.7, 0, img.height * 0.97);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, img.width, img.height);
  fadedCache.set(id, c);
  return c;
}

export class Actor {
  constructor(charId, rel, seat) {
    this.charId = charId;
    this.ch = CHARACTERS[charId] || CHARACTERS.tovin;
    this.rel = rel;
    this.seat = seat;
    this.phase = Math.random() * 10;
    this.anim = null;
    this.emote = null;
    this.blinkUntil = 0;
    this.nextBlink = performance.now() / 1000 + 1 + Math.random() * 3;
    this.nextIdle = performance.now() / 1000 + 3 + Math.random() * 4;
    this.fanLift = 0;
    this.fanLiftTarget = 0;
    this.tmp = null;
    this.active = false;
    this.cards = 0;
    this.lastBox = null;
    this.deck = 'normal';
    // efeitos de habilidades
    this.glowEyes = null;    // cor dos olhos brilhando (Clarividência ativa)
    this.blinded = false;    // ofuscado pela Reflexão
    this.watched = false;    // alguém vê as cartas dele ('clarividencia' | 'telepatia')
    this.persuaded = false;  // Persuasão: a próxima carta mais forte sai virada
    this.faces = null;       // cartas reveladas (só para quem tem a visão)
    this.facesStyle = null;  // 'open' = espectador vendo as cartas (sem o contorno da Clarividência)
    this.hideFanUntil = 0;   // cartas no ar (Pancada)
  }

  /** Converte uma fração do sprite (fx, fy) em px de tela, usando o último quadro. */
  pointAt(fx, fy) {
    const b = this.lastBox;
    if (!b) return null;
    return { x: b.ox + (b.x0 + fx * b.wPx) * b.kx, y: b.oy + (-b.hPx + fy * b.hPx) * b.ky };
  }

  /** Ponto da cabeça (px de tela). */
  headPoint() {
    const b = this.lastBox;
    return b ? { x: b.headX, y: b.headY } : null;
  }

  /** Vulto de supervelocidade por alguns instantes (Reina Kurasaki). */
  blur(dur = 0.5) {
    const now = performance.now() / 1000;
    this.blurUntil = now + dur; this.blurDur = dur;
  }

  /** Inicia uma animação: slam, cheer, laugh, angry, surprised, sad, taunt, toast, glance, look. */
  play(type, intensity = 1) {
    const now = performance.now() / 1000;
    const dur = { slam: 1.1, cheer: 1.4, laugh: 1.1, angry: 0.8, surprised: 0.7, sad: 1.6, taunt: 1.3, toast: 1.2, glance: 1.6, look: 1.6, think: 1.6 }[type] || 1;
    this.anim = { type, start: now, dur: dur * (type === 'slam' ? 1 : 1), intensity, dir: Math.random() < 0.5 ? -1 : 1, fired: false };
    const emo = { cheer: 'star', laugh: 'ha', angry: 'anger', surprised: '!', sad: 'dots', think: '?', toast: 'note' }[type];
    if (emo) this.emote = { kind: emo, start: now, until: now + 1.6 };
    if (type === 'look') this.fanLiftTarget = 1;
  }

  update(now) {
    if (now > this.nextBlink) {
      this.blinkUntil = now + 0.12;
      this.nextBlink = now + 2.2 + Math.random() * 4;
      if (Math.random() < 0.15) this.nextBlink = now + 0.3; // piscada dupla
    }
    if (!this.anim && now > this.nextIdle) {
      this.nextIdle = now + 4 + Math.random() * 6;
      const opts = ['glance', 'glance'];
      if (this.cards > 0) opts.push('look', 'look');
      if (this.charId === 'brena' || this.charId === 'tovin') opts.push('toast');
      if (this.charId === 'oren' || this.charId === 'leni' || this.charId === 'dalia') opts.push('think');
      if (this.charId === 'dara') opts.push('taunt', 'cheer');
      this.play(opts[Math.floor(Math.random() * opts.length)]);
    }
    if (this.anim && now - this.anim.start > this.anim.dur) {
      if (this.anim.type === 'look') this.fanLiftTarget = 0;
      this.anim = null;
    }
    if (this.emote && now > this.emote.until) this.emote = null;
    this.fanLift += (this.fanLiftTarget - this.fanLift) * 0.12;
  }

  /** Transformações da animação atual. */
  pose(now) {
    const t = now + this.phase;
    const p = { dx: Math.sin(t * 0.55) * 0.6, dy: Math.sin(t * 1.7) * 0.25, sx: 1 - Math.sin(t * 1.7) * 0.004, sy: 1 + Math.sin(t * 1.7) * 0.011, rot: 0, tint: 0, impact: false };
    const a = this.anim;
    if (!a) return p;
    const k = (now - a.start) / a.dur;
    const env = Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
    switch (a.type) {
      case 'slam': {
        const lean = k < 0.25 ? k / 0.25 : k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
        p.sx *= 1 + 0.09 * lean * a.intensity; p.sy *= 1 + 0.09 * lean * a.intensity;
        p.dy += 10 * lean; p.rot = 0.03 * lean * a.dir;
        if (k >= 0.25 && !a.fired) { a.fired = true; p.impact = true; }
        break;
      }
      case 'cheer': p.dy -= Math.abs(Math.sin(k * Math.PI * 4)) * 9 * (1 - k * 0.5); p.sy *= 1 + 0.02 * env; break;
      case 'laugh': p.dy -= Math.abs(Math.sin(k * Math.PI * 9)) * 3; p.rot = Math.sin(k * 30) * 0.01; break;
      case 'angry': p.dx += Math.sin(k * 60) * 3 * (1 - k); p.tint = 0.3 * env; break;
      case 'surprised': p.dy -= (k < 0.3 ? Math.sin((k / 0.3) * Math.PI) * 8 : 0); p.sy *= 1 + 0.03 * env; break;
      case 'sad': p.dy += 5 * env; p.sy *= 1 - 0.02 * env; p.rot = -0.02 * env * a.dir; break;
      case 'taunt': p.sx *= 1 + 0.06 * env; p.sy *= 1 + 0.06 * env; p.dy += 5 * env; p.rot = 0.04 * env * a.dir; break;
      case 'toast': p.dy -= 4 * env; p.rot = -0.05 * env; break;
      case 'glance': p.dx += 3 * env * a.dir; p.rot = 0.02 * env * a.dir; break;
      case 'think': p.rot = -0.025 * env; p.dy -= 1 * env; break;
      default: break;
    }
    return p;
  }

  /**
   * Desenha o personagem. ctx em pixels do dispositivo; u = pixels do dispositivo por pixel lógico.
   * Retorna eventos de impacto (para tremer a câmera).
   */
  draw(ctx, cam, u, now, off) {
    const imgs = charImages(this.charId);
    if (!imgs || !imgs.seated) return null;
    const raw = imgs.seated;
    const img = isFar(this.rel) ? raw : fadedSprite(this.charId, raw);
    const sw = seatWorld(cam, this.rel);
    const top = cam.project(sw.x, BOTTOM_Y + sw.h * this.ch.scale, sw.z);
    const bot = cam.project(sw.x, BOTTOM_Y, sw.z);
    const hPx = (bot.y - top.y) * u;
    const scale = hPx / img.height;
    const wPx = img.width * scale;
    // sprites "largos" (bandeja, espada, mão estendida) viram para o lado de fora da mesa
    // (na dupla do fundo, a parte larga também fica para fora, para um não cobrir o outro)
    const onLeft = this.rel === 'left' || this.rel === 'farL';
    const onRight = this.rel === 'right' || this.rel === 'farR';
    const flip = this.ch.wide === 'right' ? onLeft
      : this.ch.wide === 'left' ? onRight
        : (this.rel === 'left' && this.ch.facing < 0) || (this.rel === 'right' && this.ch.facing > 0);
    const bodyFrac = flip ? 1 - this.ch.body : this.ch.body;
    const p = this.pose(now);
    const baseX = bot.x * u + off.x;
    const baseY = bot.y * u + off.y;
    // destaque de vez
    if (this.active) {
      const hx = baseX, hy = baseY - hPx * 0.55;
      const pulse = 0.18 + 0.06 * Math.sin(now * 4);
      const g = ctx.createRadialGradient(hx, hy, hPx * 0.05, hx, hy, hPx * 0.6);
      g.addColorStop(0, `rgba(255,200,90,${pulse})`);
      g.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(hx - hPx * 0.6, hy - hPx * 0.6, hPx * 1.2, hPx * 1.2);
    }
    ctx.save();
    ctx.translate(baseX + p.dx * u, baseY + p.dy * u);
    ctx.rotate(p.rot);
    ctx.scale(p.sx * (flip ? -1 : 1), p.sy);
    ctx.imageSmoothingEnabled = scale < 0.98;
    ctx.imageSmoothingQuality = 'high';
    const x0 = flip ? -((1 - bodyFrac) * wPx) : -bodyFrac * wPx;
    if (now < (this.blurUntil || 0)) {
      // supervelocidade: o corpo treme e deixa vultos dos dois lados
      const b = Math.min(1, (this.blurUntil - now) / (this.blurDur || 0.5));
      for (const d of [-2, 2, -1, 1]) {
        ctx.globalAlpha = 0.2 * b;
        ctx.drawImage(img, x0 + d * wPx * 0.07 * b + Math.sin(now * 70 + d) * wPx * 0.02, -hPx, wPx, hPx);
      }
      ctx.globalAlpha = 1;
    }
    if (p.tint > 0) {
      if (!this.tmp || this.tmp.width !== img.width) {
        this.tmp = document.createElement('canvas');
        this.tmp.width = img.width; this.tmp.height = img.height;
      }
      const tc = this.tmp.getContext('2d');
      tc.globalCompositeOperation = 'source-over';
      tc.clearRect(0, 0, img.width, img.height);
      tc.drawImage(img, 0, 0);
      tc.globalCompositeOperation = 'source-atop';
      tc.fillStyle = `rgba(220,30,20,${p.tint})`;
      tc.fillRect(0, 0, img.width, img.height);
      ctx.drawImage(this.tmp, x0, -hPx, wPx, hPx);
    } else {
      ctx.drawImage(img, x0, -hPx, wPx, hPx);
    }
    // piscada
    if (now < this.blinkUntil && this.ch.lids && !p.tint) {
      this.ch.eyes.forEach(([ex, ey, ew], i) => {
        const fx = flip ? 1 - ex : ex;
        const lx = x0 + (flip ? 1 - fx : fx) * wPx;
        const ly = -hPx + ey * hPx;
        const w = ew * wPx, h = Math.max(2, 0.018 * hPx);
        ctx.fillStyle = this.ch.lids[i];
        ctx.fillRect(lx - w / 2, ly - h / 2, w, h);
        ctx.fillStyle = 'rgba(40,20,15,0.8)';
        ctx.fillRect(lx - w / 2, ly + h / 2 - Math.max(1, h * 0.3), w, Math.max(1, h * 0.3));
      });
    }
    // olhos brilhando (Clarividência)
    if (this.glowEyes && this.ch.eyes && this.ch.eyes.length) {
      const pulse = (0.7 + 0.3 * Math.sin(now * 6)) * (this.glowSoft ? 0.55 : 1);
      for (const [ex, ey, ew] of this.ch.eyes) {
        const lx = x0 + ex * wPx, ly = -hPx + ey * hPx, r = ew * wPx * 1.6;
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
        g.addColorStop(0, `rgba(230,255,220,${pulse})`);
        g.addColorStop(0.3, this.glowEyes.replace('ALPHA', String(0.8 * pulse)));
        g.addColorStop(1, this.glowEyes.replace('ALPHA', '0'));
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.fillRect(lx - r, ly - r, r * 2, r * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
    const headFrac = flip ? 1 - this.ch.head[0] : this.ch.head[0];
    const headY = baseY + p.dy * u - hPx * (1 - this.ch.head[1]) * p.sy;
    this.lastBox = {
      headX: baseX + p.dx * u + (headFrac - bodyFrac) * wPx * p.sx,
      headY,
      headTop: headY - hPx * 0.13,
      headW: hPx * 0.2,
      topY: baseY + p.dy * u - hPx * p.sy,
      baseX, baseY, hPx, wPx,
      ox: baseX + p.dx * u, oy: baseY + p.dy * u, x0, kx: p.sx * (flip ? -1 : 1), ky: p.sy,
    };
    return p.impact ? { impact: true } : null;
  }

  /** Cartas na mão (verso), seguradas acima da mesa. */
  drawFan(ctx, cam, u, now, off, offsetByAnim = 0) {
    // carta que já saiu da mão no servidor, mas que a magia ainda não alcançou na tela
    // (e a carta roubada pelas Mãos Fantasmas só entra no leque quando as mãos voltam com ela)
    const held = this.cards + (now < (this.extraUntil || 0) ? 1 : 0) - (now < (this.hideExtraUntil || 0) && this.cards > 0 ? 1 : 0);
    if (held <= 0) return;
    if (now < this.hideFanUntil) return;
    const sw = seatWorld(cam, this.rel);
    const towards = this.rel === 'left' ? 1 : this.rel === 'right' ? -1 : 0;
    const fx = sw.x + towards * 0.14;
    const fz = isFar(this.rel) ? sw.z - 0.28 : sw.z - 0.14;
    const lift = this.fanLift * 0.05 + offsetByAnim;
    const c = cam.project(fx, WORLD.tableY + 0.13 + lift, fz);
    const backOf = (i) => (this.cardDecks && this.cardDecks[i]) || this.deck || 'normal';
    const img = cardCanvas(null, { size: 'sm', deck: backOf(0) });
    const ch = 0.1 * c.s * u, cw = ch * (img.width / img.height);
    ctx.save();
    ctx.translate(c.x * u + off.x, c.y * u + off.y);
    ctx.imageSmoothingEnabled = img.width > 44;
    const n = held;
    const faces = this.faces && this.faces.length === n ? this.faces : null;
    for (let i = 0; i < n; i++) {
      // com cartas extras (Mãos Fantasmas) o leque fecha um pouco para não abrir demais
      const step = Math.min(faces ? 0.3 : 0.22, (faces ? 1.25 : 0.95) / Math.max(1, n - 1));
      const a = (i - (n - 1) / 2) * step + towards * 0.15 + Math.sin(now * 1.3 + this.phase) * 0.02;
      ctx.save();
      ctx.rotate(a);
      if (faces) {
        // cartas reveladas pela Clarividência: contorno verde pulsando
        // (para o espectador, cartas abertas com um contorno escuro discreto)
        const fimg = cardCanvas(faces[i], { size: 'sm', deck: (this.faceDecks && this.faceDecks[i]) || this.deck || 'normal' });
        const open = this.facesStyle === 'open';
        const k = open ? 1.35 : 1.25;
        const pulse = 0.55 + 0.35 * Math.sin(now * 5 + i);
        ctx.fillStyle = open ? 'rgba(26,13,7,0.85)' : `rgba(124,255,138,${pulse})`;
        ctx.fillRect(-cw * k / 2 - u, -ch * k - u, cw * k + 2 * u, ch * k + 2 * u);
        ctx.drawImage(fimg, -cw * k / 2, -ch * k, cw * k, ch * k);
      } else ctx.drawImage(i === 0 ? img : cardCanvas(null, { size: 'sm', deck: backOf(i) }), -cw / 2, -ch, cw, ch);
      ctx.restore();
    }
    ctx.restore();
    this.fanPos = { x: c.x * u + off.x, y: c.y * u + off.y - ch * 0.5, w: cw };
  }

  drawEmote(ctx, u, now) {
    if (!this.emote || !this.lastBox) return;
    const e = EMOTES[this.emote.kind];
    if (!e) return;
    const k = now - this.emote.start;
    const s = Math.max(2, Math.round(u * 1.6));
    const tw = textWidth(e.text) * s;
    const bw = tw + s * 6, bh = s * 13;
    const toLeft = this.rel === 'right';
    const x = Math.round(toLeft ? this.lastBox.headX - this.lastBox.headW * 0.7 - bw : this.lastBox.headX + this.lastBox.headW * 0.7);
    const y = Math.round(this.lastBox.headTop - bh * 0.4 - Math.abs(Math.sin(k * 6)) * s * 2);
    ctx.fillStyle = '#2b170c';
    ctx.fillRect(x - s, y - s, bw + 2 * s, bh + 2 * s);
    ctx.fillStyle = '#fff4dc';
    ctx.fillRect(x, y, bw, bh);
    ctx.fillRect(x + s * 2, y + bh, s * 2, s * 2);
    ctx.fillStyle = '#2b170c';
    ctx.fillRect(x + s, y + bh + s * 2, s, s);
    drawText(ctx, e.text, x + bw / 2, y + s * 3, { scale: s, color: e.color, align: 'center' });
  }

  /** Indicadores persistentes das habilidades sobre a cabeça. */
  drawStatus(ctx, u, now) {
    const b = this.lastBox;
    if (!b) return;
    const s = Math.max(2, Math.round(u * 1.2));
    if (this.blinded) {
      // brilho ofuscante no rosto + estrelinhas girando
      const r = b.headW * 1.1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(b.headX, b.headY, 0, b.headX, b.headY, r);
      const a = 0.55 + 0.2 * Math.sin(now * 9);
      g.addColorStop(0, `rgba(255,255,240,${a})`);
      g.addColorStop(0.5, `rgba(255,240,180,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = g;
      ctx.fillRect(b.headX - r, b.headY - r, r * 2, r * 2);
      ctx.restore();
      for (let i = 0; i < 4; i++) {
        const ang = now * 3 + (i * Math.PI) / 2;
        const x = Math.round(b.headX + Math.cos(ang) * b.headW * 0.75);
        const y = Math.round(b.headTop + b.headW * 0.1 + Math.sin(ang) * b.headW * 0.22);
        ctx.fillStyle = i % 2 ? '#fff3a0' : '#ffffff';
        ctx.fillRect(x, y - s, s, s * 3); ctx.fillRect(x - s, y, s * 3, s);
      }
    }
    if (this.persuaded) {
      // notas douradas girando: a próxima carta mais forte sai virada
      const note = ['..kk', '..kg', '..kg', 'kkkg', 'kggg', '.kk.'];
      for (let i = 0; i < 2; i++) {
        const ang = now * 2.2 + i * Math.PI;
        const x = Math.round(b.headX + Math.cos(ang) * b.headW * 0.7);
        const y = Math.round(b.headTop - s * 4 + Math.sin(ang) * b.headW * 0.18);
        note.forEach((row, ry) => [...row].forEach((c, rx) => {
          if (c === '.') return;
          ctx.fillStyle = c === 'k' ? '#3a2406' : '#ffd27a';
          ctx.fillRect(x + rx * s, y + ry * s, s, s);
        }));
      }
    }
    if (this.watched) {
      // olho flutuando: alguém vê as cartas (verde) ou lê a mente (violeta) deste jogador
      const mind = this.watched === 'telepatia';
      const x = Math.round(b.headX), y = Math.round(b.headTop - s * 9 + Math.sin(now * 3) * s);
      const rows = ['..kkkkk..', '.kwwgwwk.', 'kwwgdgwwk', '.kwwgwwk.', '..kkkkk..'];
      const pal = mind ? { k: '#1c0830', w: '#f6eaff', g: '#b46cff', d: '#2a0a48' } : { k: '#0d2410', w: '#eafff0', g: '#3fd16b', d: '#06200e' };
      const rgb = mind ? '206,128,255' : '124,255,138';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y + s * 2, 0, x, y + s * 2, s * 9);
      g.addColorStop(0, `rgba(${rgb},${0.35 + 0.15 * Math.sin(now * 5)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - s * 9, y - s * 7, s * 18, s * 18);
      ctx.restore();
      rows.forEach((row, ry) => [...row].forEach((c, rx) => {
        if (!pal[c]) return;
        ctx.fillStyle = pal[c];
        ctx.fillRect(x - Math.round(4.5 * s) + rx * s, y + ry * s, s, s);
      }));
    }
  }

  drawTurnArrow(ctx, u, now) {
    if (!this.active || !this.lastBox) return;
    const s = Math.max(2, Math.round(u * 1.5));
    const x = Math.round(this.lastBox.headX - 3.5 * s);
    const y = Math.round(this.lastBox.topY - 12 * s + Math.sin(now * 5) * s * 2);
    const rows = ['#######', '.#####.', '..###..', '...#...'];
    ctx.fillStyle = '#2b170c';
    rows.forEach((r, i) => [...r].forEach((c, j) => { if (c === '#') ctx.fillRect(x + j * s - s, y + i * s - s, s * 3, s * 3); }));
    ctx.fillStyle = '#ffd24a';
    rows.forEach((r, i) => [...r].forEach((c, j) => { if (c === '#') ctx.fillRect(x + j * s, y + i * s, s, s); }));
  }
}
