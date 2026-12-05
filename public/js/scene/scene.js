// Cena principal: compõe taverna, personagens, mesa, cartas e efeitos em 2.5D,
// do ponto de vista dos olhos do jogador sentado.
import { Camera, WORLD } from './camera.js';
import { renderRoom, RoomAnimator } from './room.js';
import { renderTable, CANDLE } from './table.js';
import { Actor, seatWorld } from './actors.js';
import { FX } from './fx.js';
import { cardCanvas, deckForSeat } from '../cards-art.js';

const CARD_W = 0.1, CARD_H = 0.14;

export class Scene {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.hooks = hooks;
    this.cam = new Camera();
    this.anim = new RoomAnimator();
    this.fx = new FX();
    this.actors = new Map(); // seat -> Actor
    this.mode = 'title';
    this.game = null;
    this.view = null;
    this.flights = [];
    this.highlights = [];
    this.look = { tx: 0, ty: 0, dragging: false };
    this.quality = 1;
    this.reducedMotion = false;
    this.last = performance.now() / 1000;
    this.fxCanvas = document.getElementById('fx');
    this.fxCtx = this.fxCanvas ? this.fxCanvas.getContext('2d') : null;
    this.bgFrame = document.createElement('canvas');
    this.bgCtx = this.bgFrame.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => { clearTimeout(this._rt); this._rt = setTimeout(() => this.resize(), 120); });
    this.bindPointer();
    this.setTitleCast();
    requestAnimationFrame(() => this.frame());
  }

  // --------------------------------------------------------------- layout
  resize() {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, this.quality > 0 ? 2 : 1.25);
    if (cssW * dpr > 2400) dpr = 2400 / cssW;
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    if (this.fxCanvas) { this.fxCanvas.width = this.canvas.width; this.fxCanvas.height = this.canvas.height; this.fxCanvas.style.width = cssW + 'px'; this.fxCanvas.style.height = cssH + 'px'; }
    const portrait = cssH > cssW * 1.05;
    this.portrait = portrait;
    if (portrait) {
      this.u = this.canvas.width / 260;
    } else {
      this.u = this.canvas.height / 270;
    }
    const W = this.canvas.width / this.u, H = this.canvas.height / this.u;
    this.cam.resize(W, H, portrait);
    this.W = W; this.H = H;
    this.room = renderRoom(this.cam);
    this.table = renderTable(this.cam, this.cam.sideSeat.z);
    this.bgFrame.width = this.room.canvas.width;
    this.bgFrame.height = this.room.canvas.height;
  }

  bindPointer() {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.look.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        this.look.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      } else if (this.look.dragging) {
        const dx = e.clientX - this.look.sx, dy = e.clientY - this.look.sy;
        this.look.tx = Math.max(-1, Math.min(1, dx / (window.innerWidth * 0.35)));
        this.look.ty = Math.max(-1, Math.min(1, dy / (window.innerHeight * 0.35)));
      }
    }, { passive: true });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.look.dragging = true; this.look.sx = e.clientX; this.look.sy = e.clientY;
    });
    const end = () => { this.look.dragging = false; this.look.tx = 0; this.look.ty = 0; };
    window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') end(); });
    window.addEventListener('pointercancel', end);
    document.addEventListener('mouseleave', () => { this.look.tx = 0; this.look.ty = 0; });
  }

  setQuality(q) {
    this.quality = q;
    this.fx.quality = q;
    this.resize();
  }

  // ---------------------------------------------------------------- elenco
  relOf(seat) {
    const n = this.n || 2;
    const r = (seat - (this.viewSeat ?? 0) + n) % n;
    if (r === 0) return 'me';
    if (n === 2) return 'far';
    return r === 1 ? 'right' : r === 2 ? 'far' : 'left';
  }

  setTitleCast() {
    this.mode = 'title';
    this.n = 4; this.viewSeat = 0;
    this.actors.clear();
    this.seatDecks = {};
    const cast = { 1: 'oren', 2: 'leni', 3: 'brena' };
    for (const [seat, id] of Object.entries(cast)) this.actors.set(+seat, new Actor(id, this.relOf(+seat), +seat));
    this.game = null;
    this.view = null;
  }

  /** Atualiza com a visão da mesa vinda do servidor. */
  setTable(view) {
    this.mode = 'table';
    const n = view.n;
    const viewSeat = view.you.viewSeat ?? 0;
    const changedLayout = n !== this.n || viewSeat !== this.viewSeat;
    this.n = n; this.viewSeat = viewSeat;
    if (changedLayout) this.actors.clear();
    this.seatDecks = {};
    for (const s of view.seats) this.seatDecks[s.index] = deckForSeat(s);
    for (const s of view.seats) {
      const rel = this.relOf(s.index);
      const charId = s.kind === 'bot' ? s.botId : s.kind === 'human' ? s.avatar : null;
      const cur = this.actors.get(s.index);
      if (rel === 'me' || !charId) { this.actors.delete(s.index); continue; }
      if (!cur || cur.charId !== charId || cur.rel !== rel) this.actors.set(s.index, new Actor(charId, rel, s.index));
      this.actors.get(s.index).deck = this.seatDecks[s.index];
    }
    this.view = view;
    this.game = view.game;
    const h = this.game && this.game.hand;
    const acting = view.actors && view.status === 'playing' ? view.actors.seats : [];
    for (const [seat, a] of this.actors) {
      a.cards = h && view.game.phase !== 'matchOver' ? h.counts[seat] : 0;
      a.active = acting.includes(seat) && view.actors.kind === 'play';
    }
  }

  /** Baralho do assento (cada avatar humano tem o seu; bots usam o clássico). */
  deckOf(seat) {
    return (this.seatDecks && this.seatDecks[seat]) || 'normal';
  }

  // -------------------------------------------------------------- eventos
  spot(rel, k) {
    const lat = (k - 1) * 0.125;
    const P = this.portrait;
    const px = this.cam.sideCardX;
    const sz = P ? 0.98 - k * 0.15 : 1.08 - k * 0.11;
    switch (rel) {
      case 'me': return { x: lat, z: P ? 0.66 : 0.84 };
      case 'far': return { x: lat, z: P ? 1.1 : 1.14 };
      case 'left': return { x: -px - k * 0.035, z: sz };
      case 'right': return { x: px + k * 0.035, z: sz };
      default: return { x: 0, z: 0.9 };
    }
  }

  screenOf(X, Y, Z) {
    const p = this.cam.project(X, Y, Z);
    return { x: p.x * this.u + this.off.x, y: p.y * this.u + this.off.y, s: p.s };
  }

  /** Posição (px do dispositivo) de onde sai a carta jogada por um assento. */
  sourceOf(seat) {
    const rel = this.relOf(seat);
    if (rel === 'me') return { x: this.canvas.width / 2, y: this.canvas.height * 0.98, w: this.canvas.width * 0.12 };
    const a = this.actors.get(seat);
    if (a && a.fanPos) return a.fanPos;
    const sw = seatWorld(this.cam, rel);
    const p = this.screenOf(sw.x, -0.2, sw.z - 0.2);
    return { x: p.x, y: p.y, w: 40 };
  }

  onEvents(events) {
    const now = performance.now() / 1000;
    for (const ev of events) {
      if (ev.type === 'play') {
        const k = ev.trickNo;
        const key = `${ev.handNo}:${k}:${ev.seat}`;
        const rel = this.relOf(ev.seat);
        const target = this.spot(rel, k);
        const from = this.sourceOf(ev.seat);
        this.flights.push({ key, card: ev.covered ? null : ev.card, from, target, start: now, dur: 0.36, rel, deck: this.deckOf(ev.seat) });
        const a = this.actors.get(ev.seat);
        if (a && Math.random() < 0.25) a.play('glance');
      } else if (ev.type === 'deal') {
        this.highlights = [];
        for (let r = 0; r < 3; r++) {
          for (let i = 0; i < this.n; i++) {
            const seat = (ev.mao + i) % this.n;
            const from = this.screenOf(-0.1, WORLD.tableY, 1.285);
            const to = this.sourceOf(seat);
            this.flights.push({ deal: true, from: { ...from, w: 30 }, to, start: now + (r * this.n + i) * 0.07, dur: 0.28, deck: this.deckOf(seat) });
          }
        }
        if (ev.special === 'eleven') this.fx.banner('MÃO DE ONZE', { color: '#ffb347', outline: '#3a1004', inner: '#fff0c0', scale: 0.75, hold: 1.4 });
        if (ev.special === 'iron') {
          this.fx.banner('MÃO DE FERRO', { color: '#d8dce8', outline: '#1a1c24', inner: '#ffffff', scale: 0.8, hold: 1.6 });
          this.fx.shake(8 * this.u / 3);
          this.fx.doFlash('rgba(200,210,255,0.35)', 0.6);
        }
      } else if (ev.type === 'trick') {
        if (ev.winnerTeam === 'tie') {
          this.fx.banner('EMPATE!', { color: '#e8dcc0', outline: '#2a1206', scale: 0.5, hold: 0.7, y: 0.5, small: true });
        } else {
          this.highlights.push({ key: `${ev.handNo}:${ev.trickNo}:${ev.winnerSeat}`, start: now });
          const a = this.actors.get(ev.winnerSeat);
          if (a && Math.random() < 0.6) a.play(Math.random() < 0.5 ? 'cheer' : 'taunt');
        }
      } else if (ev.type === 'bet') {
        const rel = this.relOf(ev.seat);
        const a = this.actors.get(ev.seat);
        this.pendingBet = { value: ev.value, seat: ev.seat };
        if (a && rel !== 'me') {
          a.play('slam', ev.value >= 9 ? 1.4 : 1);
          a.pendingBetValue = ev.value;
        } else {
          this.betImpact(ev.value, { x: this.canvas.width / 2, y: this.canvas.height * 0.85 });
        }
      } else if (ev.type === 'respond') {
        if (ev.answer === 'accept') this.fx.banner('QUERO!', { color: '#9be07a', outline: '#0e2a06', scale: 0.6, hold: 0.8, y: 0.3, small: true });
        if (ev.answer === 'run') {
          this.fx.banner('CORREU!', { color: '#e8dcc0', outline: '#2a1206', scale: 0.65, hold: 0.9, y: 0.3, small: true });
          const a = this.actors.get(ev.seat);
          if (a) a.play('sad');
          for (const [seat, b] of this.actors) if ((seat % 2) !== (ev.seat % 2)) b.play('laugh');
        }
      } else if (ev.type === 'eleven') {
        this.fx.banner(ev.choice === 'play' ? 'VAMOS JOGAR!' : 'CORRERAM!', { color: '#ffd36b', outline: '#2a1206', scale: 0.55, hold: 0.9, y: 0.3, small: true });
      } else if (ev.type === 'handEnd') {
        const myTeam = (this.viewSeat ?? 0) % 2;
        if (ev.winnerTeam === 'none') this.fx.banner('NINGUÉM PONTUA', { color: '#e8dcc0', scale: 0.5, hold: 1, y: 0.33, small: true });
        else {
          const mine = ev.winnerTeam === myTeam && this.isPlayerView();
          const label = this.isPlayerView() ? `+${ev.points} ${mine ? 'NÓS' : 'ELES'}` : `+${ev.points} EQUIPE ${ev.winnerTeam === 0 ? 'A' : 'B'}`;
          this.fx.banner(label, { color: mine ? '#9be07a' : '#ff8a6a', outline: '#1a0a04', scale: 0.6, hold: 1.1, y: 0.33, small: true });
          if (mine) this.fx.burst(this.canvas.width / 2, this.canvas.height * 0.33, 25, 'coin', this.u);
          for (const [seat, a] of this.actors) {
            if (Math.random() < 0.7) a.play((seat % 2) === ev.winnerTeam ? 'cheer' : (Math.random() < 0.5 ? 'angry' : 'sad'));
          }
        }
      } else if (ev.type === 'matchEnd') {
        const myTeam = (this.viewSeat ?? 0) % 2;
        const player = this.isPlayerView();
        const win = player && ev.winnerTeam === myTeam;
        this.fx.banner(player ? (win ? 'VITÓRIA!' : 'DERROTA...') : 'FIM DE JOGO', { color: win ? '#ffd36b' : '#c8c0b0', outline: '#2a1206', inner: win ? '#fff3c0' : null, scale: 1.2, hold: 2.6, y: 0.38 });
        if (win || !player) this.fx.burst(this.canvas.width / 2, this.canvas.height * 0.4, 160, 'confetti', this.u);
        for (const [seat, a] of this.actors) a.play((seat % 2) === ev.winnerTeam ? 'cheer' : 'angry');
      } else if (ev.type === 'say') {
        const a = this.actors.get(ev.seat);
        const map = { taunt: 'taunt', laugh: 'laugh', happy: 'toast', angry: 'angry', sad: 'sad', confident: 'glance', surprised: 'surprised', cheer: 'cheer' };
        if (a && map[ev.mood] && (!a.anim || a.anim.type !== 'slam')) a.play(map[ev.mood]);
      } else if (ev.type === 'timeout') {
        const a = this.actors.get(ev.seat);
        if (a) a.play('surprised');
      }
    }
  }

  isPlayerView() {
    return !!(this.view && this.view.you && this.view.you.viewSeat !== null && this.view.you.viewSeat !== undefined);
  }

  betImpact(value, at) {
    this.fx.betBanner(value, at.x, at.y, this.u);
    this.fx.burst(at.x, at.y, 26, 'dust', this.u);
    if (this.hooks.onImpact) this.hooks.onImpact(value);
  }

  /** Âncoras (px CSS) para balões e plaquinhas na interface. */
  anchors() {
    const out = {};
    for (const [seat, a] of this.actors) {
      if (!a.lastBox) continue;
      const b = a.lastBox;
      out[seat] = {
        headX: b.headX / this.dpr, headY: b.headY / this.dpr, headTop: b.headTop / this.dpr,
        headW: b.headW / this.dpr, rel: a.rel,
      };
    }
    return out;
  }

  // ----------------------------------------------------------------- quadro
  frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - this.last);
    this.last = now;
    try { this.render(now, dt); } catch (e) { console.error(e); }
    requestAnimationFrame(() => this.frame());
  }

  render(now, dt) {
    const ctx = this.ctx;
    const u = this.u;
    const cam = this.cam;
    // câmera: olhar com mouse/dedo + leve respiração
    const rm = this.reducedMotion ? 0.25 : 1;
    const idle = this.mode === 'title' ? 0.7 : 0.25;
    const tx = this.look.tx * 0.05 * rm + Math.sin(now * 0.31) * 0.006 * idle * rm;
    const ty = this.look.ty * 0.025 * rm + Math.sin(now * 0.47) * 0.003 * idle * rm;
    cam.dx += (tx - cam.dx) * Math.min(1, dt * 4);
    cam.dy += (ty - cam.dy) * Math.min(1, dt * 4);
    const sh = this.reducedMotion ? { x: 0, y: 0 } : this.fx.shakeOffset;
    this.off = { x: sh.x, y: sh.y };

    // 1) fundo (baixa resolução) + animações do fundo
    const bg = this.bgCtx;
    bg.imageSmoothingEnabled = false;
    bg.drawImage(this.room.canvas, 0, 0);
    bg.save();
    bg.translate(this.room.ox, this.room.oy);
    const camOff = { dx: cam.dx, dy: cam.dy };
    cam.dx = 0; cam.dy = 0; // o fundo é deslocado como um todo
    this.anim.draw(bg, cam, now, dt, this.quality);
    cam.dx = camOff.dx; cam.dy = camOff.dy;
    bg.restore();
    const sBg = cam.shiftFor(4.5);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.bgFrame, Math.round((-this.room.ox + sBg.x) * u + sh.x), Math.round((-this.room.oy + sBg.y) * u + sh.y), this.bgFrame.width * u, this.bgFrame.height * u);

    // 2) personagem do fundo, 3) tampo (trás), 4) laterais, 5) tampo (frente)
    const far = [...this.actors.values()].filter((a) => a.rel === 'far');
    const sides = [...this.actors.values()].filter((a) => a.rel !== 'far');
    for (const a of this.actors.values()) a.update(now);
    for (const a of far) this.drawActor(a, now);
    const sT = cam.shiftFor(1.1);
    const tx0 = Math.round((-this.table.ox + sT.x) * u + sh.x), ty0 = Math.round((-this.table.oy + sT.y) * u + sh.y);
    ctx.drawImage(this.table.far, tx0, ty0, this.table.far.width * u, this.table.far.height * u);
    for (const a of sides) this.drawActor(a, now);
    ctx.drawImage(this.table.near, tx0, ty0, this.table.near.width * u, this.table.near.height * u);

    // chama da vela da mesa
    this.drawCandleFlame(now);
    // mão dos adversários
    for (const a of this.actors.values()) a.drawFan(ctx, cam, u, now, this.off, a.anim && a.anim.type === 'slam' ? 0.03 : 0);
    // cartas na mesa
    this.drawTableCards(now);
    this.drawFlights(now);
    for (const a of this.actors.values()) a.drawEmote(ctx, u, now);
    this.drawGrade(now);

    // efeitos (TRUCO!, partículas, clarões) numa camada acima da interface
    const fc = this.fxCtx || ctx;
    if (this.fxCtx) {
      if (this.fxCanvas.width !== this.canvas.width || this.fxCanvas.height !== this.canvas.height) {
        this.fxCanvas.width = this.canvas.width; this.fxCanvas.height = this.canvas.height;
      } else fc.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
    }
    this.fx.draw(fc, this.canvas.width, this.canvas.height, u, now, dt, this.portrait);
  }

  drawActor(a, now) {
    const res = a.draw(this.ctx, this.cam, this.u, now, this.off);
    if (res && res.impact) {
      const sw = seatWorld(this.cam, a.rel);
      const p = this.screenOf(a.rel === 'far' ? 0 : Math.sign(sw.x) * (this.cam.tableHalfW - 0.08), WORLD.tableY, a.rel === 'far' ? WORLD.tableFar - 0.05 : sw.z - 0.1);
      const value = a.pendingBetValue || 3;
      a.pendingBetValue = null;
      this.betImpact(value, p);
    }
  }

  drawCandleFlame(now) {
    const ctx = this.ctx, u = this.u;
    const p = this.screenOf(CANDLE.x, WORLD.tableY + CANDLE.h, CANDLE.z);
    const fl = Math.sin(now * 12) * 0.5 + Math.sin(now * 7.7) * 0.5;
    const px = Math.max(1, Math.round(u));
    const h = Math.round((3 + fl) * px * (p.s / 180));
    const x = Math.round(p.x), y = Math.round(p.y);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y - h, 1, x, y - h, 60 * u * (p.s / 220));
    g.addColorStop(0, `rgba(255,170,70,${0.22 + fl * 0.03})`);
    g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 60 * u, y - h - 60 * u, 120 * u, 120 * u);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ff9a2e';
    ctx.fillRect(x - px, y - h * 2, px * 2, h * 2);
    ctx.fillStyle = '#ffe9a0';
    ctx.fillRect(x - (fl > 0 ? px : 0), y - h * 2 + px, px, Math.max(px, h * 2 - px * 2));
  }

  /** Desenha uma carta deitada sobre o tampo, em perspectiva. */
  drawCardFlat(img, X, Z, { rot = 0, alpha = 1, glow = false, scale = 1 } = {}) {
    const ctx = this.ctx, u = this.u;
    const hw = (CARD_W / 2) * scale, hd = (CARD_H / 2) * scale;
    const c = Math.cos(rot), s = Math.sin(rot);
    const pt = (lx, lz) => this.screenOf(X + lx * c - lz * s, WORLD.tableY + 0.002, Z + lx * s + lz * c);
    const p0 = pt(-hw, hd), p1 = pt(hw, hd), p2 = pt(-hw, -hd);
    ctx.save();
    ctx.globalAlpha = alpha;
    // sombra
    ctx.setTransform((p1.x - p0.x) / img.width, (p1.y - p0.y) / img.width, (p2.x - p0.x) / img.height, (p2.y - p0.y) / img.height, p0.x + u * 0.8, p0.y + u * 0.8);
    ctx.fillStyle = 'rgba(20,8,2,0.45)';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.setTransform((p1.x - p0.x) / img.width, (p1.y - p0.y) / img.width, (p2.x - p0.x) / img.height, (p2.y - p0.y) / img.height, p0.x, p0.y);
    if (glow) {
      ctx.fillStyle = 'rgba(255,210,74,0.9)';
      ctx.fillRect(-2, -2, img.width + 4, img.height + 4);
    }
    ctx.imageSmoothingEnabled = img.width > 44; // baralhos em alta resolução (sangue)
    ctx.drawImage(img, 0, 0);
    if (alpha < 1) { ctx.fillStyle = 'rgba(30,15,8,0.25)'; ctx.fillRect(0, 0, img.width, img.height); }
    ctx.restore();
  }

  drawTableCards(now) {
    const g = this.game;
    const h = g && g.hand;
    // monte e vira
    if (h && g.phase !== 'idle') {
      const back = cardCanvas(null, { size: 'sm' });
      for (let i = 0; i < 4; i++) this.drawCardFlat(back, -0.1 + i * 0.002, 1.285 - i * 0.002, { rot: 1.45, scale: 0.9 });
      this.drawCardFlat(cardCanvas(h.vira, { size: 'sm' }), 0.04, 1.285, { rot: 0.08, scale: 0.9 });
    }
    if (!h) return;
    const flying = new Set(this.flights.filter((f) => f.key).map((f) => f.key));
    const curTrick = h.tricks.length - 1;
    h.tricks.forEach((t, k) => {
      for (const p of t.plays) {
        const key = `${h.no}:${k}:${p.seat}`;
        if (flying.has(key)) continue;
        const rel = this.relOf(p.seat);
        const sp = this.spot(rel, k);
        const img = cardCanvas(p.covered && !p.card ? null : p.card, { size: 'sm', deck: this.deckOf(p.seat) });
        const old = k < curTrick || g.phase === 'handOver' || g.phase === 'matchOver';
        const win = t.winnerSeat === p.seat && t.winnerTeam !== 'tie' && t.winnerTeam !== null;
        const hl = this.highlights.find((x) => x.key === key);
        const pulse = hl && now - hl.start < 0.6;
        this.drawCardFlat(img, sp.x, sp.z, { rot: (hashRot(key) - 0.5) * 0.25, alpha: old && !win ? 0.78 : 1, glow: win && (pulse || Math.sin(now * 3) > -0.2) && k <= curTrick });
      }
    });
  }

  drawFlights(now) {
    const ctx = this.ctx, u = this.u;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const k = (now - f.start) / f.dur;
      if (k < 0) continue;
      if (k >= 1) {
        this.flights.splice(i, 1);
        if (!f.deal && this.hooks.onCardLand) this.hooks.onCardLand();
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      const img = cardCanvas(f.card || null, { size: 'sm', deck: f.deck || 'normal' });
      let to;
      if (f.deal) to = f.to;
      else {
        const p = this.screenOf(f.target.x, WORLD.tableY, f.target.z);
        to = { x: p.x, y: p.y, w: CARD_W * p.s * u };
      }
      const x = f.from.x + (to.x - f.from.x) * e;
      const y = f.from.y + (to.y - f.from.y) * e - Math.sin(k * Math.PI) * 30 * u * (f.deal ? 0.2 : 1);
      const w = (f.from.w + (to.w - f.from.w) * e) || 20;
      const hgt = w * (img.height / img.width) * (f.deal ? 1 : 1 - 0.35 * e);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((1 - e) * (f.deal ? 3 : 0.6) * (f.rel === 'left' ? -1 : 1));
      ctx.imageSmoothingEnabled = img.width > 44;
      ctx.fillStyle = 'rgba(20,8,2,0.35)';
      ctx.fillRect(-w / 2 + u * 2, -hgt / 2 + u * 3, w, hgt);
      ctx.drawImage(img, -w / 2, -hgt / 2, w, hgt);
      ctx.restore();
    }
  }

  drawGrade(now) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const g = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(8,3,1,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const fl = 0.05 + 0.02 * Math.sin(now * 9.1) * Math.sin(now * 3.3);
    ctx.fillStyle = `rgba(255,140,50,${fl})`;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }
}

function hashRot(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
