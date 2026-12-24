// Personagens sentados à mesa: posição em perspectiva, respiração, piscadas,
// olhares, cartas na mão, caneca e reações (truco, comemoração, raiva...).
import { WORLD } from './camera.js';
import { CHARACTERS, charImages } from '../characters.js';
import { cardCanvas } from '../cards-art.js';
import { upscalePixelArt } from '../pixel-hd.js';

// pequenos símbolos de pixel art (notas, olho, runa, bandeira) ampliados com Scale2x e suavizados
const bmpCache = new Map();
function bitmapHD(rows, pal) {
  const key = rows.join('/') + '|' + Object.entries(pal).join(',');
  let c = bmpCache.get(key);
  if (!c) {
    const b = document.createElement('canvas');
    b.width = rows[0].length; b.height = rows.length;
    const x = b.getContext('2d');
    rows.forEach((row, ry) => [...row].forEach((ch, rx) => { if (pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(rx, ry, 1, 1); } }));
    c = upscalePixelArt(b, 3);
    bmpCache.set(key, c);
  }
  return c;
}
function drawBitmapHD(ctx, rows, pal, x, y, s) {
  const c = bitmapHD(rows, pal);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, x, y, rows[0].length * s, rows.length * s);
  ctx.restore();
}
function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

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

// Sprite "iluminado" pela taverna, feito uma vez por personagem/lugar (custo zero por quadro):
// tom quente do ambiente, o lado longe da vela um pouco mais escuro, contorno aceso pela vela
// do centro da mesa e, nas laterais, a parte de baixo esfumada (sombra sob a mesa, para o
// corte na cintura não aparecer). Também guarda a cor das pálpebras já com essa luz.
const litCache = new Map();
export function lightSide(rel) {
  if (rel === 'left' || rel === 'farL') return 1; // a vela fica à direita de quem senta à esquerda
  if (rel === 'right' || rel === 'farR') return -1;
  return 0;
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function litSprite(id, img, rel, flip) {
  const key = `${id}|${rel}|${flip ? 1 : 0}|${img.width}`;
  const hit = litCache.get(key);
  if (hit) return hit;
  const W = img.width, H = img.height;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  // direção da vela no espaço do sprite (o sprite pode estar espelhado na tela)
  const side = lightSide(rel) * (flip ? -1 : 1);
  const far = isFar(rel);
  // tudo em 'source-atop' (mistura dentro da figura): a borda semitransparente não ganha franja
  ctx.globalCompositeOperation = 'source-atop';
  // 1) luz quente e baixa da taverna
  ctx.fillStyle = far ? 'rgba(70,36,12,0.13)' : 'rgba(70,36,12,0.1)';
  ctx.fillRect(0, 0, W, H);
  // 2) volume: o lado longe da vela fica na penumbra; o de perto recebe um calor suave
  if (side !== 0) {
    const g = ctx.createLinearGradient(side > 0 ? W : 0, 0, side > 0 ? 0 : W, 0);
    g.addColorStop(0, 'rgba(20,10,6,0)');
    g.addColorStop(0.45, 'rgba(20,10,6,0.05)');
    g.addColorStop(1, 'rgba(20,10,6,0.3)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const w2 = ctx.createLinearGradient(side > 0 ? W : 0, 0, W / 2, 0);
    w2.addColorStop(0, 'rgba(255,150,60,0.12)');
    w2.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = w2;
    ctx.fillRect(0, 0, W, H);
  } else {
    // de frente para a vela: brilho quente vindo de baixo, no peito e no rosto
    const g = ctx.createRadialGradient(W / 2, H * 1.05, H * 0.05, W / 2, H * 1.05, H * 0.85);
    g.addColorStop(0, 'rgba(255,160,70,0.16)');
    g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // 3) contorno aceso: borda da silhueta voltada para a vela, suavizada e presa dentro da figura
  const dx = side !== 0 ? side : 0, dy = side !== 0 ? 0.35 : 1; // de frente: a luz vem de baixo
  const d = Math.max(2, Math.round(W * 0.012));
  const rim = makeCanvas(W, H);
  const rc = rim.getContext('2d');
  rc.drawImage(img, 0, 0);
  rc.globalCompositeOperation = 'source-in';
  rc.fillStyle = 'rgb(255,196,120)';
  rc.fillRect(0, 0, W, H);
  rc.globalCompositeOperation = 'destination-out';
  rc.drawImage(img, -dx * d, -dy * d);
  // desfoque barato (reduz e amplia de volta, funciona em qualquer navegador)
  const sm = makeCanvas(Math.max(1, Math.round(W / 4)), Math.max(1, Math.round(H / 4)));
  const sc = sm.getContext('2d');
  sc.imageSmoothingEnabled = true;
  sc.drawImage(rim, 0, 0, sm.width, sm.height);
  rc.globalCompositeOperation = 'copy';
  rc.imageSmoothingEnabled = true;
  rc.drawImage(sm, 0, 0, W, H);
  rc.globalCompositeOperation = 'destination-in';
  rc.drawImage(img, 0, 0);
  // mais forte da altura da vela para cima até o rosto; some embaixo da mesa
  const vg = rc.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(0,0,0,0.45)');
  vg.addColorStop(0.5, 'rgba(0,0,0,1)');
  vg.addColorStop(0.85, 'rgba(0,0,0,0.7)');
  vg.addColorStop(1, 'rgba(0,0,0,0)');
  rc.fillStyle = vg;
  rc.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = side !== 0 ? 0.55 : 0.3;
  ctx.drawImage(rim, 0, 0);
  ctx.globalAlpha = 1;
  // 4) laterais: parte de baixo esfumada (sombra sob a mesa)
  if (!far) {
    ctx.globalCompositeOperation = 'source-atop';
    let g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(18,8,4,0)');
    g.addColorStop(1, 'rgba(18,8,4,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'destination-in';
    g = ctx.createLinearGradient(0, H * 0.7, 0, H * 0.97);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalCompositeOperation = 'source-over';
  // pálpebras (para piscar) com a mesma luz do sprite
  let lids = null;
  const ch = CHARACTERS[id];
  if (ch && ch.eyes && ch.eyes.length) {
    try {
      // pele logo abaixo do olho (a de cima costuma ser sobrancelha ou franja): mediana de um
      // retalho, que ignora sardas, tatuagens e cílios
      lids = ch.eyes.map(([x, y, ew]) => {
        const w = Math.max(3, Math.round(ew * W)), h = Math.max(3, Math.round(0.022 * H));
        const d = ctx.getImageData(Math.round(x * W - w / 2), Math.round((y + 0.026) * H), w, h).data;
        const ch3 = [[], [], []];
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) for (let k = 0; k < 3; k++) ch3[k].push(d[i + k]);
        if (!ch3[0].length) return 'rgb(120,80,60)';
        const med = ch3.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
        return `rgb(${med[0]},${med[1]},${med[2]})`;
      });
    } catch { lids = null; }
  }
  const out = { canvas: c, lids };
  litCache.set(key, out);
  return out;
}

export class Actor {
  constructor(charId, rel, seat, place = null) {
    this.charId = charId;
    this.ch = CHARACTERS[charId] || CHARACTERS.tovin;
    this.rel = rel;
    this.place = place; // lugar próprio (Pife com muita gente no fundo): recebe a câmera, devolve { x, z, h }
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
    this.glowEyes = null;    // cor dos olhos brilhando (Sentinela ou Telepatia ativa)
    this.blinded = false;    // ofuscado pela Reflexão
    this.watched = false;    // alguém vê as cartas dele ('sentinela' | 'telepatia')
    this.marked = false;     // Marca da Reverberação sobre ele
    this.ordered = null;     // Ordem do General à espera ('virar', 'aceitar', 'correr', 'pedir')
    this.silenced = false;   // Ordem do General: proibido de usar habilidades
    this.orderVia = null;    // 'persuasao' quando a ordem veio da Persuasão do Oren
    this.facesKind = null;   // de onde vêm as cartas reveladas no leque ('sentinela' | 'telepatia')
    this.persuaded = false;  // Persuasão: a próxima carta mais forte sai virada
    this.faces = null;       // cartas reveladas (só para quem tem a visão)
    this.facesStyle = null;  // 'open' = espectador vendo as cartas (sem o contorno da Sentinela)
    this.hideFanUntil = 0;   // cartas no ar (Pancada)
  }

  world(cam) { return (this.place && this.place(cam)) || seatWorld(cam, this.rel); }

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
    const sw = this.world(cam);
    const top = cam.project(sw.x, BOTTOM_Y + sw.h * this.ch.scale, sw.z);
    const bot = cam.project(sw.x, BOTTOM_Y, sw.z);
    const hPx = (bot.y - top.y) * u;
    const scale = hPx / raw.height;
    const wPx = raw.width * scale;
    // sprites "largos" (bandeja, espada, mão estendida) viram para o lado de fora da mesa
    // (na dupla do fundo, a parte larga também fica para fora, para um não cobrir o outro)
    const onLeft = this.rel === 'left' || this.rel === 'farL';
    const onRight = this.rel === 'right' || this.rel === 'farR';
    const flip = this.ch.wide === 'right' ? onLeft
      : this.ch.wide === 'left' ? onRight
        : (this.rel === 'left' && this.ch.facing < 0) || (this.rel === 'right' && this.ch.facing > 0);
    const bodyFrac = flip ? 1 - this.ch.body : this.ch.body;
    const lit = litSprite(this.charId, raw, this.rel, flip);
    const img = lit.canvas;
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
    ctx.imageSmoothingEnabled = true; // sprites HD (pintura lisa): nunca ampliar com pixels duros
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
    const lids = lit.lids;
    if (now < this.blinkUntil && lids && !p.tint) {
      // pálpebra fechada: oval da cor da pele (já com a luz da taverna) e a linha dos cílios
      this.ch.eyes.forEach(([ex, ey, ew], i) => {
        const lx = x0 + ex * wPx;
        const ly = -hPx + ey * hPx;
        const w = ew * wPx, h = Math.max(2, 0.018 * hPx);
        ctx.fillStyle = lids[i];
        ctx.beginPath();
        ctx.ellipse(lx, ly, w * 0.56, h * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,20,15,0.85)';
        ctx.lineWidth = Math.max(1, h * 0.26);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(lx, ly - h * 0.1, w * 0.5, h * 0.4, 0, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
      });
    }
    // olhos brilhando (Sentinela ou Telepatia)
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
    const sw = this.world(cam);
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
        // cartas reveladas: contorno azul (Sentinela) ou violeta (Telepatia) pulsando
        // (para o espectador, cartas abertas com um contorno escuro discreto)
        const fimg = cardCanvas(faces[i], { size: 'sm', deck: (this.faceDecks && this.faceDecks[i]) || this.deck || 'normal' });
        const open = this.facesStyle === 'open';
        const k = open ? 1.35 : 1.25;
        const pulse = 0.55 + 0.35 * Math.sin(now * 5 + i);
        const rgb = this.facesKind === 'telepatia' ? '206,128,255' : this.facesKind === 'sentinela' ? '122,216,255' : '124,255,138';
        ctx.fillStyle = open ? 'rgba(26,13,7,0.85)' : `rgba(${rgb},${pulse})`;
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
    const s = Math.max(2, u * 1.6);
    const symbol = /[♪♥★]/.test(e.text);
    ctx.save();
    ctx.font = symbol ? `${Math.round(s * 9)}px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", sans-serif` : `900 ${Math.round(s * 8.4)}px Cinzel, Georgia, serif`;
    const tw = ctx.measureText(e.text).width;
    const bw = tw + s * 7, bh = s * 12;
    const toLeft = this.rel === 'right';
    const x = toLeft ? this.lastBox.headX - this.lastBox.headW * 0.7 - bw : this.lastBox.headX + this.lastBox.headW * 0.7;
    const y = this.lastBox.headTop - bh * 0.4 - Math.abs(Math.sin(k * 6)) * s * 2;
    // balão com rabicho
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, s * 3.5);
    const tx = toLeft ? x + bw - s * 3.5 : x + s * 3.5;
    ctx.moveTo(tx - s * 1.6, y + bh - 0.5);
    ctx.lineTo(tx + (toLeft ? s * 2.4 : -s * 2.4), y + bh + s * 3.2);
    ctx.lineTo(tx + s * 1.6, y + bh - 0.5);
    ctx.fillStyle = '#fff4dc';
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = s * 2; ctx.shadowOffsetY = s * 0.8;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = s * 0.9; ctx.strokeStyle = '#2b170c';
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, s * 3.5); ctx.stroke();
    ctx.fillStyle = e.color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e.text, x + bw / 2, y + bh / 2 + s * 0.6);
    ctx.restore();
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
        sparkle(ctx, x, y, s * 2.2);
      }
    }
    if (this.persuaded) {
      // notas douradas girando: a próxima carta mais forte sai virada
      const note = ['..kk', '..kg', '..kg', 'kkkg', 'kggg', '.kk.'];
      for (let i = 0; i < 2; i++) {
        const ang = now * 2.2 + i * Math.PI;
        const x = Math.round(b.headX + Math.cos(ang) * b.headW * 0.7);
        const y = Math.round(b.headTop - s * 4 + Math.sin(ang) * b.headW * 0.18);
        drawBitmapHD(ctx, note, { k: '#3a2406', g: '#ffd27a' }, x, y, s);
      }
    }
    if (this.watched) {
      // olho flutuando: a Sentinela revela as cartas (azul) ou alguém lê a mente (violeta) deste jogador
      const mind = this.watched === 'telepatia';
      const x = Math.round(b.headX), y = Math.round(b.headTop - s * 9 + Math.sin(now * 3) * s);
      const rows = ['..kkkkk..', '.kwwgwwk.', 'kwwgdgwwk', '.kwwgwwk.', '..kkkkk..'];
      const pal = mind ? { k: '#1c0830', w: '#f6eaff', g: '#b46cff', d: '#2a0a48' } : { k: '#08183a', w: '#eafaff', g: '#5ab8e8', d: '#0c1428' };
      const rgb = mind ? '206,128,255' : '122,216,255';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y + s * 2, 0, x, y + s * 2, s * 9);
      g.addColorStop(0, `rgba(${rgb},${0.35 + 0.15 * Math.sin(now * 5)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - s * 9, y - s * 7, s * 18, s * 18);
      ctx.restore();
      drawBitmapHD(ctx, rows, pal, x - 4.5 * s, y, s);
    }
    if (this.marked) {
      // Marca da Reverberação: runa dourada girando devagar sobre a testa
      const x = Math.round(b.headX + (this.watched ? s * 7 : 0)), y = Math.round(b.headTop - s * 7 + Math.sin(now * 2.4 + 1) * s);
      const rows = ['...o...', '.o.y.o.', '..yyy..', 'oyywyyo', '..yyy..', '.o.y.o.', '...o...'];
      const pal = { o: '#c89a2a', y: '#ffe27a', w: '#ffffff' };
      const pulse = 0.4 + 0.25 * Math.sin(now * 4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y + s * 3, 0, x, y + s * 3, s * 8);
      g.addColorStop(0, `rgba(255,226,122,${pulse})`);
      g.addColorStop(1, 'rgba(255,226,122,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - s * 8, y - s * 5, s * 16, s * 16);
      ctx.restore();
      drawBitmapHD(ctx, rows, pal, x - 3.5 * s, y, s);
    }
    this.drawOrderBadge(ctx, b, s, now);
  }

  /**
   * Bandeirinha do general sobre quem tem uma ordem à espera (cinza riscada: sem habilidades).
   * Dada pela Persuasão, a bandeira é dourada com uma nota musical (a voz mansa do Oren).
   */
  drawOrderBadge(ctx, b, s, now) {
    if (!this.ordered && !this.silenced) return;
    const x = Math.round(b.headX - s * (this.marked || this.watched ? 11 : 4)), y = Math.round(b.headTop - s * 9 + Math.sin(now * 2.2 + 2) * s);
    const persuaded = this.orderVia === 'persuasao';
    const rows = this.ordered
      ? (persuaded
        ? ['k......', 'kYYYYY.', 'kYYnnY.', 'kYYnYY.', 'kYnnYY.', 'kYnnYY.', 'k......', 'k......']
        : ['k......', 'kRRRRR.', 'kRRyRR.', 'kRyyyR.', 'kRRyRR.', 'kRRRRR.', 'k......', 'k......'])
      : ['k......', 'kGGGGG.', 'kGxGxG.', 'kGGxGG.', 'kGxGxG.', 'kGGGGG.', 'k......', 'k......'];
    const pal = { k: '#5a3a1e', R: '#c0303a', y: '#ffd76a', G: persuaded ? '#8a7a54' : '#7a8494', x: '#1a1208', Y: '#ffd27a', n: '#3a2406' };
    drawBitmapHD(ctx, rows, pal, x, y, s);
  }

  drawTurnArrow(ctx, u, now) {
    if (!this.active || !this.lastBox) return;
    const s = Math.max(2, Math.round(u * 1.5));
    const x = Math.round(this.lastBox.headX - 3.5 * s);
    const y = Math.round(this.lastBox.topY - 12 * s + Math.sin(now * 5) * s * 2);
    // seta dourada de vez (triângulo arredondado com contorno)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - 0.5 * s, y); ctx.lineTo(x + 7.5 * s, y); ctx.lineTo(x + 3.5 * s, y + 4.5 * s); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = s * 1.6; ctx.strokeStyle = '#2b170c'; ctx.stroke();
    const ag = ctx.createLinearGradient(0, y, 0, y + 4.5 * s);
    ag.addColorStop(0, '#fff0a8'); ag.addColorStop(0.5, '#ffd24a'); ag.addColorStop(1, '#c8901c');
    ctx.fillStyle = ag; ctx.fill();
    ctx.restore();
  }
}
