// Cena principal: compõe taverna, personagens, mesa, cartas e efeitos em 2.5D,
// do ponto de vista dos olhos do jogador sentado.
import { Camera, WORLD } from './camera.js';
import { renderRoom, RoomAnimator } from './room.js';
import { renderTable, CANDLE } from './table.js';
import { Actor, seatWorld, isFar } from './actors.js';
import { FX } from './fx.js';
import { cardCanvas, deckForSeat } from '../cards-art.js';

const CARD_W = 0.1, CARD_H = 0.14;

// Sentinela Espectral: espírito encapuzado em pixel art (corpo claro, capuz azul-escuro, olhos azulados).
// O quadro "gritando" abre a boca; a barra do corpo ondula em dois quadros.
const SPIRIT_ROWS = [
  '....hhhhhh....',
  '...hhhhhhhh...',
  '..hhHHHHHHhh..',
  '..hHddddddHh..',
  '.hhHeeddeeHhh.',
  '.hhHeeddeeHhh.',
  '.hhHddMMddHhh.',
  '.hhhHdMMdHhhh.',
  '..hhhHHHHhhh..',
  '..bbbbbbbbbb..',
  '..bbbBbbbbbb..',
  '.bbbbbbbbBbbb.',
  '.bbbbbbbbbbbb.',
  '.bbBbbbbbbbbb.',
];
const SPIRIT_TAILS = [['.bbb.bbbb.bbb.', '..b...bb...b..', '.......b......'], ['.bb.bbbb.bbbb.', '.b...bb...b...', '......b.......']];
const SPIRIT_PAL = { h: '#1d3a6e', H: '#122448', d: '#060c1c', e: '#bff4ff', b: '#bfe2f4', B: '#eaf8ff' };
const spiritCache = {};
function spiritSprite(screaming, frame) {
  const key = `${screaming ? 1 : 0}${frame}`;
  if (spiritCache[key]) return spiritCache[key];
  const rows = [...SPIRIT_ROWS, ...SPIRIT_TAILS[frame % 2]];
  const c = document.createElement('canvas');
  c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((row, r) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      // a boca só aparece no grito
      x.fillStyle = ch === 'M' ? (screaming ? '#dff8ff' : SPIRIT_PAL.d) : SPIRIT_PAL[ch];
      x.fillRect(i, r, 1, 1);
    }
  });
  return (spiritCache[key] = c);
}

// Mãos Fantasmas: mão espectral aberta (a outra é a mesma, espelhada)
const GHOST_HAND_ROWS = ['.g.g.g...', '.g.g.g.g.', '.g.g.g.g.', '.gGgGgGg.', 'gggggggg.', 'ggGggggg.', '.ggggggg.', '.gggggg..', '..gggg...', '..gggg...'];
let ghostHandCanvas = null;
function ghostHandSprite() {
  if (ghostHandCanvas) return ghostHandCanvas;
  const c = document.createElement('canvas');
  c.width = GHOST_HAND_ROWS[0].length; c.height = GHOST_HAND_ROWS.length;
  const x = c.getContext('2d');
  GHOST_HAND_ROWS.forEach((row, r) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') { x.fillStyle = row[i] === 'G' ? '#f0fffb' : '#8ff0dc'; x.fillRect(i, r, 1, 1); } });
  return (ghostHandCanvas = c);
}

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
    this.swirls = [];
    this.dying = [];
    this.viraSwap = null;
    this.viraEat = null;      // Comer Vira: a carta voando até a boca de quem comeu
    this.sentinels = new Map(); // Sentinela Espectral: assento → { born, phase, screamAt }
    this.ghostHands = [];     // Mãos Fantasmas: as mãos indo buscar a carta e voltando com ela
    this.highlights = [];
    this.tableJump = 0;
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
    if (this.overview) {
      // espectador vendo a mesa inteira: ninguém é "eu"; todos aparecem em volta da mesa.
      // Em dupla, a ordem de jogo corre da direita para a esquerda, e parceiros ficam alternados.
      if (n === 2) return seat === 0 ? 'left' : 'right';
      return ['right', 'farR', 'farL', 'left'][seat] || 'far';
    }
    const r = (seat - (this.viewSeat ?? 0) + n) % n;
    if (r === 0) return 'me';
    if (n === 2) return 'far';
    return r === 1 ? 'right' : r === 2 ? 'far' : 'left';
  }

  setTitleCast() {
    this.mode = 'title';
    this.n = 4; this.viewSeat = 0; this.overview = false;
    this.actors.clear();
    this.seatDecks = {};
    const pool = ['brena', 'tovin', 'oren', 'leni', 'dalia', 'dara'].sort(() => Math.random() - 0.5);
    const cast = { 1: pool[0], 2: pool[1], 3: pool[2] };
    for (const [seat, id] of Object.entries(cast)) this.actors.set(+seat, new Actor(id, this.relOf(+seat), +seat));
    this.game = null;
    this.view = null;
  }

  /** Atualiza com a visão da mesa vinda do servidor. */
  setTable(view) {
    this.mode = 'table';
    const n = view.n;
    // espectador sem perspectiva escolhida: visão da mesa inteira, com todos os jogadores
    const overview = !!view.you.spectating && (view.you.viewSeat === null || view.you.viewSeat === undefined);
    const viewSeat = view.you.viewSeat ?? 0;
    const changedLayout = n !== this.n || viewSeat !== this.viewSeat || overview !== !!this.overview;
    this.n = n; this.viewSeat = viewSeat; this.overview = overview;
    if (changedLayout) { this.actors.clear(); this.flights = []; this.swirls = []; this.dying = []; this.viraSwap = null; this.viraEat = null; this.sentinels.clear(); this.ghostHands = []; }
    // cartas abertas para o espectador (só chegam do servidor quando a mesa permite)
    const open = view.spectate && view.spectate.open && view.spectate.hands ? view.spectate : null;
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
    // Sentinela Espectral: o espírito flutua ao redor de quem invocou (todos veem) até o fim da mão
    const sens = h && view.status !== 'waiting' && view.game.phase !== 'matchOver' ? (h.sentinels || []) : [];
    for (const seat of [...this.sentinels.keys()]) if (!sens.includes(seat)) this.sentinels.delete(seat);
    for (const seat of sens) if (!this.sentinels.has(seat)) this.sentinels.set(seat, { born: performance.now() / 1000, phase: Math.random() * 6, screamAt: -9 });
    // efeitos persistentes das habilidades
    const blinded = (h && h.blinded) || [];
    const watching = (h && h.watching) || [];
    // mãos que eu vejo: a minha visão e, em dupla, a Clarividência que o parceiro compartilha
    const visions = h ? h.visions || (h.vision ? [h.vision] : []) : [];
    for (const [seat, a] of this.actors) {
      const vision = visions.find((x) => x.seat === seat) || null;
      a.cards = h && view.game.phase !== 'matchOver' ? h.counts[seat] : 0;
      a.active = acting.includes(seat) && view.actors.kind === 'play';
      a.blinded = view.status === 'playing' && blinded.includes(seat);
      const seen = watching.find((w) => w.target === seat);
      a.watched = seen ? (seen.kind || 'clarividencia') : false;
      // os olhos de quem usou brilham; os do parceiro que também vê (Clarividência em dupla), mais fraco
      const seer = watching.find((w) => w.by === seat) || watching.find((w) => w.ally === seat);
      a.glowEyes = seer ? (seer.kind === 'telepatia' ? 'rgba(206,128,255,ALPHA)' : 'rgba(124,255,138,ALPHA)') : null;
      a.glowSoft = !!seer && seer.by !== seat;
      a.persuaded = view.status === 'playing' && !!(h && h.persuaded && h.persuaded.includes(seat));
      a.faces = vision ? vision.cards : null;
      a.facesStyle = null;
      // versos de cada carta: depois de uma Pancada ou Substituição, a mão mistura baralhos
      const skins = h && h.skins && h.skins[seat];
      a.cardDecks = skins ? skins.map((o) => this.deckOf(o)) : null;
      a.faceDecks = vision && vision.origins ? vision.origins.map((o) => this.deckOf(o)) : null;
      // mesa inteira com cartas abertas: o leque de cada jogador aparece de frente
      if (overview && open && open.hands[seat] && a.cards > 0) {
        a.faces = open.hands[seat];
        a.facesStyle = 'open';
        a.faceDecks = open.origins && open.origins[seat] ? open.origins[seat].map((o) => this.deckOf(o)) : null;
      }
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
    // na visão do espectador, as cartas das cabeceiras ficam um pouco mais perto da câmera,
    // para sobrar espaço à frente da dupla do fundo
    const sz = this.overview && this.n === 4 ? (P ? 0.9 - k * 0.13 : 0.98 - k * 0.11) : P ? 0.98 - k * 0.15 : 1.08 - k * 0.11;
    switch (rel) {
      case 'me': return { x: lat, z: P ? 0.66 : 0.84 };
      case 'far': return { x: lat, z: P ? 1.1 : 1.14 };
      // dupla do fundo (espectador): cada um joga à sua frente, sem invadir o lado do outro
      case 'farL': return { x: (P ? -0.12 : -0.2) + (k - 1) * (P ? 0.07 : 0.1), z: P ? 1.12 : 1.1 };
      case 'farR': return { x: (P ? 0.12 : 0.2) + (k - 1) * (P ? 0.07 : 0.1), z: P ? 1.12 : 1.1 };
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
        const a = this.actors.get(ev.seat);
        if (ev.empty) { if (a) a.play('sad'); continue; }
        this.flights.push({ key, card: ev.covered ? null : ev.card, from, target, start: now, dur: 0.36, rel, deck: this.deckOf(Number.isInteger(ev.origin) ? ev.origin : ev.seat) });
        if (ev.persuaded) {
          // a carta mais forte sai virada, puxada pela Persuasão
          this.fx.burst(from.x, from.y, 26, 'gold', this.u);
          this.fx.ring(from.x, from.y, { color: '#ffd27a', radius: 22 * this.u, dur: 0.6, u: this.u, squash: 0.7 });
          if (a) a.play('surprised');
        } else if (a && Math.random() < 0.25) a.play('glance');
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
      } else if (ev.type === 'ability') {
        this.abilityFX(ev);
      }
    }
  }

  // ------------------------------------------------------------ habilidades
  /** Ponto do personagem (fração do sprite) ou um ponto de reserva. */
  actorPoint(seat, frac, fallback) {
    const a = this.actors.get(seat);
    if (a && frac) { const p = a.pointAt(frac[0], frac[1]); if (p) return p; }
    if (a) { const p = a.headPoint(); if (p) return p; }
    return fallback;
  }

  abilityFX(ev) {
    const u = this.u;
    const W = this.canvas.width, H = this.canvas.height;
    const me = this.relOf(ev.seat) === 'me';
    const caster = this.actors.get(ev.seat);
    const bottom = { x: W / 2, y: H * 0.9 };
    const later = (ms, fn) => setTimeout(() => { try { fn(); } catch { /* cena trocada */ } }, ms);
    switch (ev.ability) {
      case 'clarividencia': {
        const eye = caster && caster.ch.eyes && caster.ch.eyes[0];
        const from = me ? { x: W / 2, y: H * 0.62 } : this.actorPoint(ev.seat, eye, this.sourceOf(ev.seat));
        const to = this.sourceOf(ev.target);
        if (caster) caster.play('think');
        this.fx.banner('CLARIVIDÊNCIA', { color: '#9dff9a', outline: '#06200e', inner: '#eaffea', scale: 0.62, hold: 1.2, y: 0.28 });
        this.fx.flare(from.x, from.y, { color: '124,255,138', radius: 34 * u, dur: 1.0, rays: 6 });
        this.fx.burst(from.x, from.y, 45, 'nature', u);
        this.fx.beam(from, to, { kind: 'motes', colors: ['#7cff8a', '#c8ff9a', '#ffe680', '#3fd16b'], dur: 1.0, delay: 0.15, width: 3, u, curve: 0.18, count: 44 });
        if (me) this.fx.doFlash('rgba(80,255,120,0.22)', 0.9);
        later(950, () => {
          this.fx.burst(to.x, to.y, 34, 'nature', u);
          this.fx.ring(to.x, to.y, { color: '#7cff8a', radius: 26 * u, dur: 0.6, u });
          const t = this.actors.get(ev.target);
          if (t) t.play('surprised');
        });
        // em dupla, a visão passa também para o parceiro: um fio de luz liga os olhos dos dois
        if (Number.isInteger(ev.ally)) {
          const allyMe = this.relOf(ev.ally) === 'me';
          const ally = this.actors.get(ev.ally);
          const aeye = ally && ally.ch.eyes && ally.ch.eyes[0];
          const at = allyMe ? { x: W / 2, y: H * 0.7 } : this.actorPoint(ev.ally, aeye, this.sourceOf(ev.ally));
          this.fx.beam(from, at, { kind: 'motes', colors: ['#c8ff9a', '#7cff8a', '#ffffff'], dur: 0.8, delay: 0.45, width: 2, u, curve: -0.14, count: 26 });
          later(1150, () => {
            this.fx.flare(at.x, at.y, { color: '124,255,138', radius: (allyMe ? 60 : 24) * u, dur: 0.8, rays: 6 });
            this.fx.burst(at.x, at.y, 20, 'nature', u);
            if (allyMe) this.fx.doFlash('rgba(80,255,120,0.2)', 0.9);
            else if (ally) ally.play('think');
          });
        }
        break;
      }
      case 'reflexao': {
        const shield = caster && caster.ch.shield;
        const from = me ? { x: W * 0.3, y: H * 0.88 } : this.actorPoint(ev.seat, shield, this.sourceOf(ev.seat));
        const toMe = this.relOf(ev.target) === 'me';
        const to = toMe ? { x: W / 2, y: H * 0.55 } : this.actorPoint(ev.target, null, this.sourceOf(ev.target));
        if (caster) caster.play('taunt');
        this.fx.banner('REFLEXÃO!', { color: '#fff3a0', outline: '#3a2a06', inner: '#ffffff', scale: 0.72, hold: 1.0, y: 0.28 });
        this.fx.flare(from.x, from.y, { color: '255,250,220', radius: 50 * u, dur: 1.1, rays: 10 });
        this.fx.burst(from.x, from.y, 36, 'light', u);
        this.fx.beam(from, to, { kind: 'ray', colors: ['rgb(255,246,208)'], dur: 0.9, delay: 0.22, width: 7 * u, u });
        later(380, () => {
          this.fx.flare(to.x, to.y, { color: '255,255,240', radius: (toMe ? 260 : 70) * u, dur: toMe ? 1.8 : 1.1, rays: 12 });
          this.fx.burst(to.x, to.y, 30, 'star', u);
          if (toMe) {
            this.fx.doFlash('rgba(255,255,245,0.97)', 1.5);
            this.fx.shake(5 * u / 3);
            if (this.hooks.onBlinded) this.hooks.onBlinded();
          }
          const t = this.actors.get(ev.target);
          if (t) t.play('surprised');
        });
        break;
      }
      case 'pancada': {
        if (caster && !this.reducedMotion) {
          caster.pendingImpact = { kind: 'pancada', ev };
          caster.play('slam', 1.6);
        } else this.pancadaImpact(me ? bottom : this.sourceOf(ev.seat), ev);
        break;
      }
      case 'extracao': {
        // as sombras das cartas jogadas se soltam da mesa, juntam-se numa carta e vão para a mão dele.
        // Saem de todas as cartas ao mesmo tempo: só ele sabe de qual veio a cópia.
        const now = performance.now() / 1000;
        const fan = me ? { x: W / 2, y: H * 0.86, w: W * 0.08 } : this.sourceOf(ev.seat);
        const mid = this.screenOf(0, WORLD.tableY + 0.05, 1.05);
        this.fx.banner('EXTRAÇÃO SOMBRIA', { color: '#b4a8ff', outline: '#07040e', inner: '#f0ecff', scale: 0.52, hold: 1.1, y: 0.28 });
        this.fx.doFlash('rgba(6,2,14,0.5)', 0.8);
        if (caster) { caster.play('think'); caster.hideExtraUntil = now + 0.95; }
        for (let i = 0; i < 5; i++) later(i * 90, () => this.fx.burst(mid.x + (Math.random() - 0.5) * 90 * u, mid.y + (Math.random() - 0.5) * 22 * u, 12, 'shadow', u));
        this.fx.ring(mid.x, mid.y, { color: '#7a68c8', radius: 46 * u, dur: 0.7, u, squash: 0.45 });
        this.fx.beam(mid, fan, { kind: 'motes', colors: ['#3a2a78', '#7a68c8', '#b4a8ff'], dur: 0.7, delay: 0.25, width: 3, u, curve: me ? 0.1 : -0.2, count: 30 });
        this.flights.push({ quiet: true, from: { x: mid.x, y: mid.y, w: 14 * u }, to: { ...fan, w: fan.w || 22 * u }, start: now + 0.3, dur: 0.65, deck: this.deckOf(ev.seat), spin: 3, glow: '#7a68c8' });
        later(950, () => {
          this.fx.burst(fan.x, fan.y, 34, 'shadow', u);
          this.fx.flare(fan.x, fan.y, { color: '168,152,255', radius: 24 * u, dur: 0.6, rays: 6 });
        });
        break;
      }
      case 'sentinela': {
        // o espírito surge de um redemoinho frio ao lado de quem invocou e passa a flutuar ao redor dele
        const now = performance.now() / 1000;
        const st = this.sentinels.get(ev.seat) || { phase: Math.random() * 6, screamAt: -9 };
        st.born = now + 0.75;
        this.sentinels.set(ev.seat, st);
        const c = this.sentinelAnchor(ev.seat) || { x: W / 2, y: H * 0.4, r: 30 * u };
        this.fx.banner('SENTINELA ESPECTRAL!', { color: '#8ad8ff', outline: '#08183a', inner: '#eafaff', scale: 0.5, hold: 1.1, y: 0.28 });
        if (caster) caster.play('think');
        this.fx.flare(c.x, c.y, { color: '138,216,255', radius: 44 * u, dur: 1.3, rays: 8 });
        for (let i = 0; i < 6; i++) later(i * 110, () => this.fx.burst(c.x + Math.cos(i * 1.05) * c.r, c.y + Math.sin(i * 1.05) * c.r * 0.4, 9, 'spectral', u));
        later(750, () => {
          this.fx.ring(c.x, c.y, { color: '#8ad8ff', radius: 40 * u, dur: 0.6, u });
          this.fx.burst(c.x, c.y, 30, 'spectral', u);
        });
        break;
      }
      case 'maos_fantasmas': {
        // duas mãos espectrais vão até a mão do alvo e voltam com uma carta (de verso: só os dois sabem qual é)
        const toMe = this.relOf(ev.target) === 'me';
        const from = me ? { x: W / 2, y: H * 0.8, w: W * 0.08 } : this.sourceOf(ev.seat);
        const to = toMe ? { x: W / 2, y: H * 0.86, w: W * 0.08 } : this.sourceOf(ev.target);
        const victim = this.actors.get(ev.target);
        this.fx.banner('MÃOS FANTASMAS!', { color: '#8ff0dc', outline: '#04201e', inner: '#f0fffb', scale: 0.56, hold: 1.1, y: 0.28 });
        if (caster) caster.play('taunt');
        this.fx.burst(from.x, from.y, 22, 'spectral', u);
        // a carta continua no leque do alvo até as mãos chegarem (para quem rouba, ela aparece na mão pela interface)
        if (victim) victim.extraUntil = performance.now() / 1000 + 0.62;
        this.ghostHands.push({ from, to, start: performance.now() / 1000 + 0.1, go: 0.5, hold: 0.16, back: 0.6, card: ev.kept !== false, deck: this.deckOf(Number.isInteger(ev.skin) ? ev.skin : ev.target) });
        later(620, () => {
          this.fx.burst(to.x, to.y, 26, 'spectral', u);
          this.fx.ring(to.x, to.y, { color: '#8ff0dc', radius: 26 * u, dur: 0.45, u });
          if (victim) victim.play('surprised');
          if (toMe) this.fx.doFlash('rgba(143,240,220,0.22)', 0.6);
        });
        later(1400, () => {
          this.fx.burst(from.x, from.y, 20, 'spectral', u);
          if (ev.kept === false) this.fx.burst(from.x, from.y, 20, 'shadow', u);
          const mine = this.actors.get(ev.seat);
          if (mine) mine.extraUntil = 0;
        });
        // o leque de quem rouba só ganha a carta quando as mãos voltam
        if (caster) { caster.hideExtraUntil = performance.now() / 1000 + 1.35; }
        break;
      }
      case 'comer_vira': {
        // a Luci abocanha a vira: a carta voa da mesa até a boca dela e sobram as migalhas
        const now = performance.now() / 1000;
        const mouth = me ? { x: W / 2, y: H * 0.92 } : this.actorPoint(ev.seat, null, this.sourceOf(ev.seat));
        const to = me ? mouth : { x: mouth.x, y: mouth.y + (caster && caster.lastBox ? caster.lastBox.headW * 0.22 : 0) };
        const vp = this.screenOf(0.04, WORLD.tableY + 0.03, 1.285);
        this.viraEat = { card: ev.eaten, start: now + 0.25, dur: 0.5, to };
        if (caster) caster.play('taunt');
        this.fx.ring(vp.x, vp.y, { color: '#ffc27a', radius: 30 * u, dur: 0.4, u });
        later(760, () => {
          this.fx.banner('NHAC!', { color: '#ffc27a', outline: '#3a1a04', inner: '#fff0d0', scale: 0.55, hold: 0.8, y: 0.28 });
          this.fx.shake(6 * u / 3);
          this.fx.burst(to.x, to.y, 44, 'crumb', u);
          this.fx.ring(to.x, to.y, { color: '#f7f0dc', radius: 34 * u, dur: 0.4, u });
          if (caster) caster.play('laugh');
          for (const a of this.actors.values()) if (a !== caster) a.play('surprised');
          if (this.hooks.onChomp) this.hooks.onChomp();
        });
        later(1050, () => this.fx.burst(to.x, to.y, 16, 'crumb', u));
        later(900, () => this.fx.burst(vp.x, vp.y, 14, 'crumb', u));
        break;
      }
      case 'pancada_rapida': {
        // a mesma pancada, em supervelocidade: o golpe cai antes de dar tempo de ver
        if (caster && !this.reducedMotion) {
          caster.pendingImpact = { kind: 'pancada', ev, fast: true };
          caster.play('slam', 1.9);
          caster.anim.dur = 0.34;
          caster.blur(0.75);
          const hp = caster.headPoint() || this.sourceOf(ev.seat);
          this.fx.burst(hp.x, hp.y, 26, 'wind', u);
        } else this.pancadaImpact(me ? bottom : this.sourceOf(ev.seat), ev, true);
        break;
      }
      case 'troca_rapida': {
        const now = performance.now() / 1000;
        const vp = this.screenOf(0.04, WORLD.tableY + 0.03, 1.285);
        const from = me ? bottom : this.actorPoint(ev.seat, null, this.sourceOf(ev.seat));
        this.fx.banner('TROCA RÁPIDA!', { color: '#7ae8ff', outline: '#04202a', inner: '#f0feff', scale: 0.62, hold: 0.9, y: 0.28 });
        if (caster) { caster.play('glance'); caster.blur(0.6); }
        // um vulto vai até a vira e volta
        this.fx.beam(from, vp, { kind: 'ray', colors: ['rgb(122,232,255)'], dur: 0.22, width: 3 * u, u });
        this.fx.beam(vp, from, { kind: 'ray', colors: ['rgb(200,244,255)'], dur: 0.22, delay: 0.2, width: 2 * u, u });
        this.fx.burst(from.x, from.y, 18, 'wind', u);
        this.viraSwap = { old: ev.oldVira, start: now + 0.1, dur: 0.5 };
        later(130, () => {
          this.fx.burst(vp.x, vp.y, 34, 'wind', u);
          this.fx.ring(vp.x, vp.y, { color: '#7ae8ff', radius: 34 * u, dur: 0.4, u });
        });
        later(380, () => {
          this.fx.burst(vp.x, vp.y, 22, 'star', u);
          this.fx.ring(vp.x, vp.y, { color: ev.changed ? '#ffd24a' : '#c8f4ff', radius: 46 * u, dur: 0.5, u });
        });
        break;
      }
      case 'gota_fogo':
      case 'relampago':
      case 'fluxo_gelo': {
        const toMe = this.relOf(ev.target) === 'me';
        const orb = me ? { x: W * 0.22, y: H * 0.66 } : this.actorPoint(ev.seat, caster && caster.ch.orb, this.sourceOf(ev.seat));
        const src = this.sourceOf(ev.target);
        const to = toMe ? { x: W / 2, y: H * 0.86, w: W * 0.1 } : src;
        const victim = this.actors.get(ev.target);
        // a carta destruída aparece de verso (ninguém além do dono sabe qual era); a de quem joga aqui é mostrada pela interface
        const die = (element, delay, dur) => { if (victim) victim.extraUntil = performance.now() / 1000 + delay; if (!toMe) this.dying.push({ at: to, deck: this.deckOf(Number.isInteger(ev.skin) ? ev.skin : ev.target), element, start: performance.now() / 1000 + delay, dur, seed: Math.random() * 9 }); };
        if (caster) caster.play('taunt');
        if (ev.ability === 'gota_fogo') {
          this.fx.banner('GOTA DE FOGO!', { color: '#ff8a3a', outline: '#3a0a04', inner: '#fff0c0', scale: 0.62, hold: 1.0, y: 0.28 });
          this.fx.flare(orb.x, orb.y, { color: '255,150,70', radius: 30 * u, dur: 0.7, rays: 6 });
          this.fx.burst(orb.x, orb.y, 22, 'fire', u);
          this.fx.beam(orb, to, { kind: 'fireball', dur: 0.55, delay: 0.12, width: 5, u, curve: me ? 0.12 : -0.22 });
          die('fogo', 0.62, 1.15);
          later(670, () => {
            this.fx.burst(to.x, to.y, 46, 'fire', u);
            this.fx.burst(to.x, to.y, 16, 'ember', u);
            this.fx.ring(to.x, to.y, { color: '#ff7a2a', radius: 30 * u, dur: 0.45, u });
            if (toMe) { this.fx.doFlash('rgba(255,120,40,0.3)', 0.7); this.fx.shake(4 * u / 3); }
            if (victim) victim.play('surprised');
          });
          later(1500, () => this.fx.burst(to.x, to.y, 26, 'ash', u));
        } else if (ev.ability === 'relampago') {
          this.fx.banner('RELÂMPAGO!', { color: '#b9a4ff', outline: '#14083a', inner: '#f4f0ff', scale: 0.66, hold: 1.0, y: 0.28 });
          this.fx.flare(orb.x, orb.y, { color: '150,120,255', radius: 34 * u, dur: 0.6, rays: 7 });
          this.fx.burst(orb.x, orb.y, 20, 'volt', u);
          this.fx.strike(orb, to, { dur: 0.55, delay: 0.25, u, forks: 3 });
          die('raio', 0.27, 1.0);
          later(260, () => {
            this.fx.doFlash('rgba(150,130,255,0.34)', 0.35);
            this.fx.shake((toMe ? 7 : 4) * u / 3);
            this.fx.burst(to.x, to.y, 50, 'volt', u);
            this.fx.ring(to.x, to.y, { color: '#8a6cff', radius: 36 * u, dur: 0.4, u });
            this.fx.ring(to.x, to.y, { color: '#7ad8ff', radius: 56 * u, dur: 0.55, u, delay: 0.06 });
            if (victim) victim.play('surprised');
          });
          later(520, () => this.fx.burst(to.x, to.y, 24, 'volt', u));
        } else {
          this.fx.banner('FLUXO DE GELO!', { color: '#bfeaff', outline: '#08243a', inner: '#ffffff', scale: 0.62, hold: 1.1, y: 0.28 });
          this.fx.flare(orb.x, orb.y, { color: '170,225,255', radius: 30 * u, dur: 1.2, rays: 6 });
          this.fx.burst(orb.x, orb.y, 18, 'frost', u);
          this.fx.beam(orb, to, { kind: 'gust', colors: ['#ffffff', '#dff6ff', '#bfeaff', '#7ad8ff', '#9fd8ff'], dur: 1.25, delay: 0.1, width: 11, u, count: 170 });
          die('gelo', 0.4, 1.35);
          for (const ms of [400, 650, 900, 1150]) later(ms, () => this.fx.burst(to.x, to.y, 10, 'frost', u));
          later(450, () => { if (victim) victim.play('surprised'); if (toMe) this.fx.doFlash('rgba(170,225,255,0.26)', 1.0); });
          later(1420, () => {
            this.fx.burst(to.x, to.y, 46, 'ice', u);
            this.fx.ring(to.x, to.y, { color: '#dff6ff', radius: 34 * u, dur: 0.45, u });
            if (toMe) this.fx.shake(4 * u / 3);
          });
        }
        break;
      }
      case 'moldar': {
        const fan = me ? { x: W / 2, y: H * 0.86 } : this.sourceOf(ev.seat);
        this.fx.banner('MOLDAR SOMBRAS', { color: '#b4a8ff', outline: '#07040e', inner: '#f0ecff', scale: 0.6, hold: 1.1, y: 0.28 });
        this.fx.doFlash('rgba(6,2,14,0.55)', 0.9);
        this.fx.burst(fan.x, fan.y, 60, 'shadow', u);
        this.fx.ring(fan.x, fan.y, { color: '#7a68c8', radius: 34 * u, dur: 0.7, u, squash: 0.7 });
        if (caster) {
          caster.play('think');
          caster.hideFanUntil = performance.now() / 1000 + 0.75;
          later(700, () => {
            this.fx.burst(fan.x, fan.y, 30, 'shadow', u);
            this.fx.flare(fan.x, fan.y, { color: '168,152,255', radius: 26 * u, dur: 0.7, rays: 6 });
          });
        }
        break;
      }
      case 'substituicao': {
        const now = performance.now() / 1000;
        const toMe = this.relOf(ev.target) === 'me';
        const hand = caster && caster.ch.hand;
        const from = me ? { x: W / 2, y: H * 0.86, w: 40 * u } : this.sourceOf(ev.seat);
        const to = toMe ? { x: W / 2, y: H * 0.86, w: 40 * u } : this.sourceOf(ev.target);
        const glow = me ? { x: W / 2, y: H * 0.7 } : this.actorPoint(ev.seat, hand, from);
        if (caster) caster.play('taunt');
        this.fx.banner('SUBSTITUIÇÃO!', { color: '#d79bff', outline: '#24082e', inner: '#ffe6ff', scale: 0.62, hold: 1.1, y: 0.28 });
        this.fx.flare(glow.x, glow.y, { color: '199,125,255', radius: 40 * u, dur: 1.0, rays: 8 });
        this.fx.burst(glow.x, glow.y, 46, 'petal', u);
        if (ev.swapped) {
          // as duas cartas cruzam a mesa em arcos opostos, deixando rastro violeta
          const wa = from.w || 30 * u, wb = to.w || 30 * u;
          // cada carta atravessa a mesa com o verso de quem era a dona original
          const sk = ev.skins || {};
          this.flights.push({ quiet: true, from: { ...from, w: wa }, to: { ...to, w: wb }, start: now + 0.25, dur: 0.75, deck: this.deckOf(Number.isInteger(sk.gave) ? sk.gave : ev.seat), spin: 4, glow: '#c77dff' });
          this.flights.push({ quiet: true, from: { ...to, w: wb }, to: { ...from, w: wa }, start: now + 0.25, dur: 0.75, deck: this.deckOf(Number.isInteger(sk.got) ? sk.got : ev.target), spin: -4, glow: '#ff7ae0' });
          this.fx.beam(from, to, { kind: 'motes', colors: ['#c77dff', '#e9c8ff', '#8a3fd0'], dur: 0.9, delay: 0.2, width: 2, u, curve: 0.22, count: 34 });
          this.fx.beam(to, from, { kind: 'motes', colors: ['#ff7ae0', '#ffd0f4', '#b45cff'], dur: 0.9, delay: 0.2, width: 2, u, curve: 0.22, count: 34 });
          later(1000, () => {
            for (const p of [from, to]) {
              this.fx.burst(p.x, p.y, 28, 'petal', u);
              this.fx.ring(p.x, p.y, { color: '#c77dff', radius: 24 * u, dur: 0.55, u, squash: 0.6 });
            }
            const t = this.actors.get(ev.target);
            if (t) t.play('angry');
            if (toMe) this.fx.doFlash('rgba(170,80,255,0.25)', 0.6);
          });
        } else {
          // nada melhor para levar: o feitiço vai e volta e se desfaz
          this.fx.beam(from, to, { kind: 'motes', colors: ['#c77dff', '#e9c8ff'], dur: 0.7, delay: 0.2, width: 2, u, curve: 0.2, count: 26 });
          this.fx.beam(to, from, { kind: 'motes', colors: ['#8a6a9a', '#6a5a70'], dur: 0.7, delay: 0.9, width: 2, u, curve: 0.2, count: 20 });
          later(1650, () => {
            this.fx.burst(from.x, from.y, 22, 'dust', u);
            if (caster) caster.play('sad');
          });
        }
        break;
      }
      case 'telepatia': {
        const eye = caster && caster.ch.eyes && caster.ch.eyes[0];
        const from = me ? { x: W / 2, y: H * 0.62 } : this.actorPoint(ev.seat, eye, this.sourceOf(ev.seat));
        const toMe = this.relOf(ev.target) === 'me';
        const head = toMe ? { x: W / 2, y: H * 0.55 } : this.actorPoint(ev.target, null, this.sourceOf(ev.target));
        if (caster) caster.play('think');
        this.fx.banner('TELEPATIA', { color: '#e0a0ff', outline: '#1c0830', inner: '#fbefff', scale: 0.62, hold: 1.2, y: 0.28 });
        this.fx.flare(from.x, from.y, { color: '206,128,255', radius: 36 * u, dur: 1.0, rays: 8 });
        this.fx.burst(from.x, from.y, 40, 'arcane', u);
        // ondas mentais: anéis que saem da Dália e chegam à cabeça do alvo
        for (let i = 0; i < 4; i++) {
          later(140 * i, () => this.fx.ring(from.x, from.y, { color: i % 2 ? '#ff7ae0' : '#c77dff', radius: (18 + i * 8) * u, dur: 0.7, u, squash: 0.8 }));
          later(700 + 140 * i, () => this.fx.ring(head.x, head.y, { color: i % 2 ? '#ff7ae0' : '#c77dff', radius: (30 - i * 6) * u, dur: 0.6, u, squash: 0.8 }));
        }
        this.fx.beam(from, head, { kind: 'motes', colors: ['#c77dff', '#f0d0ff', '#ff7ae0', '#8a5cff'], dur: 1.0, delay: 0.2, width: 3, u, curve: -0.2, count: 50 });
        if (toMe) later(800, () => this.fx.doFlash('rgba(170,80,255,0.28)', 1.0));
        else if (me) this.fx.doFlash('rgba(170,80,255,0.2)', 0.9);
        later(1000, () => {
          this.fx.burst(head.x, head.y, 30, 'arcane', u);
          const t = this.actors.get(ev.target);
          if (t) t.play('surprised');
        });
        break;
      }
      case 'substituicao_total': {
        const now = performance.now() / 1000;
        const toMe = this.relOf(ev.target) === 'me';
        const from = me ? { x: W / 2, y: H * 0.86, w: 40 * u } : this.sourceOf(ev.seat);
        const to = toMe ? { x: W / 2, y: H * 0.86, w: 40 * u } : this.sourceOf(ev.target);
        const glow = me ? { x: W / 2, y: H * 0.7 } : this.actorPoint(ev.seat, caster && caster.ch.hand, from);
        if (caster) caster.play('laugh');
        this.fx.banner('SUBSTITUIÇÃO TOTAL!', { color: '#ff9ae8', outline: '#2a0624', inner: '#fff0fb', scale: 0.62, hold: 1.3, y: 0.28 });
        this.fx.doFlash('rgba(120,30,160,0.3)', 0.8);
        this.fx.flare(glow.x, glow.y, { color: '255,122,224', radius: 52 * u, dur: 1.2, rays: 12 });
        this.fx.burst(glow.x, glow.y, 70, 'petal', u);
        // um redemoinho: todas as cartas cruzam a mesa, em leque
        const n = Math.max(1, ev.count || 3);
        const wa = from.w || 30 * u, wb = to.w || 30 * u;
        const sk = ev.skins || {};
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * 14 * u;
          const gd = sk.gave && Number.isInteger(sk.gave[i]) ? sk.gave[i] : ev.seat;
          const td = sk.got && Number.isInteger(sk.got[i]) ? sk.got[i] : ev.target;
          this.flights.push({ quiet: true, from: { ...from, x: from.x + off, w: wa }, to: { ...to, x: to.x - off, w: wb }, start: now + 0.2 + i * 0.12, dur: 0.8, deck: this.deckOf(gd), spin: 5, glow: '#c77dff' });
          this.flights.push({ quiet: true, from: { ...to, x: to.x + off, w: wb }, to: { ...from, x: from.x - off, w: wa }, start: now + 0.2 + i * 0.12, dur: 0.8, deck: this.deckOf(td), spin: -5, glow: '#ff7ae0' });
        }
        this.fx.beam(from, to, { kind: 'motes', colors: ['#c77dff', '#e9c8ff', '#8a3fd0'], dur: 1.0, delay: 0.2, width: 3, u, curve: 0.3, count: 50 });
        this.fx.beam(to, from, { kind: 'motes', colors: ['#ff7ae0', '#ffd0f4', '#b45cff'], dur: 1.0, delay: 0.2, width: 3, u, curve: 0.3, count: 50 });
        if (caster) caster.hideFanUntil = now + 0.2 + n * 0.12 + 0.8;
        const t = this.actors.get(ev.target);
        if (t) t.hideFanUntil = now + 0.2 + n * 0.12 + 0.8;
        later(1300, () => {
          for (const p of [from, to]) {
            this.fx.burst(p.x, p.y, 40, 'petal', u);
            this.fx.ring(p.x, p.y, { color: '#ff7ae0', radius: 30 * u, dur: 0.6, u, squash: 0.6 });
          }
          if (t) t.play('angry');
          if (toMe) this.fx.shake(3 * u / 3);
        });
        break;
      }
      case 'persuasao': {
        const toMe = this.relOf(ev.target) === 'me';
        const from = me ? { x: W / 2, y: H * 0.7 } : this.actorPoint(ev.seat, null, this.sourceOf(ev.seat));
        const to = toMe ? { x: W / 2, y: H * 0.55 } : this.actorPoint(ev.target, null, this.sourceOf(ev.target));
        if (caster) caster.play('glance');
        this.fx.banner('PERSUASÃO', { color: '#ffd27a', outline: '#2a1808', inner: '#fff8e0', scale: 0.62, hold: 1.2, y: 0.28 });
        this.fx.flare(from.x, from.y, { color: '255,210,122', radius: 34 * u, dur: 0.9, rays: 6 });
        this.fx.burst(from.x, from.y, 30, 'gold', u);
        // a voz mansa: espiral dourada que envolve o alvo
        this.fx.beam(from, to, { kind: 'motes', colors: ['#ffd27a', '#fff3c0', '#e0a83a'], dur: 1.0, delay: 0.15, width: 2, u, curve: 0.35, count: 40 });
        for (let i = 0; i < 5; i++) later(800 + i * 130, () => this.fx.ring(to.x, to.y, { color: i % 2 ? '#fff3c0' : '#ffd27a', radius: (34 - i * 6) * u, dur: 0.55, u, squash: 0.85 }));
        later(1000, () => {
          this.fx.burst(to.x, to.y, 24, 'gold', u);
          if (toMe) this.fx.doFlash('rgba(255,200,90,0.25)', 0.9);
          const t = this.actors.get(ev.target);
          if (t) t.play('think');
        });
        break;
      }
      case 'falsificacao': {
        const fan = me ? { x: W / 2, y: H * 0.86 } : this.sourceOf(ev.seat);
        const quill = me ? fan : this.actorPoint(ev.seat, caster && caster.ch.hand, fan);
        this.fx.banner('FALSIFICAÇÃO', { color: '#f0cf6a', outline: '#2a1206', inner: '#fff8e0', scale: 0.6, hold: 1.1, y: 0.28 });
        this.fx.burst(quill.x, quill.y, 30, 'gold', u);
        this.fx.beam(quill, fan, { kind: 'motes', colors: ['#f0cf6a', '#fff3c0'], dur: 0.5, delay: 0.1, width: 2, u, curve: 0.2, count: 20 });
        if (caster) { caster.play('think'); caster.hideFanUntil = performance.now() / 1000 + 0.65; }
        later(600, () => {
          // o carimbo cai: anel de lacre e brilho de ouro
          this.fx.ring(fan.x, fan.y, { color: '#c8263a', radius: 22 * u, dur: 0.5, u, squash: 0.7 });
          this.fx.ring(fan.x, fan.y, { color: '#ffd24a', radius: 34 * u, dur: 0.7, u, squash: 0.7 });
          this.fx.flare(fan.x, fan.y, { color: '255,210,90', radius: 28 * u, dur: 0.7, rays: 8 });
          this.fx.burst(fan.x, fan.y, 36, 'gold', u);
        });
        break;
      }
      case 'cerveja': {
        const toMe = this.relOf(ev.target) === 'me';
        const mug = me ? { x: W * 0.5, y: H * 0.72 } : this.actorPoint(ev.seat, caster && caster.ch.mug, this.sourceOf(ev.seat));
        const to = toMe ? { x: W / 2, y: H * 0.86 } : this.sourceOf(ev.target);
        if (caster) caster.play('laugh');
        this.fx.banner('CERVEJA!', { color: '#ffc850', outline: '#3a2008', inner: '#fff6e0', scale: 0.7, hold: 1.0, y: 0.28 });
        this.fx.burst(mug.x, mug.y, 30, 'beer', u);
        this.fx.beam(mug, to, { kind: 'motes', colors: ['#f0b840', '#ffd36b', '#fff6e0', '#c88a20'], dur: 0.6, delay: 0.1, width: 4, u, curve: -0.35, count: 60 });
        later(650, () => {
          this.fx.burst(to.x, to.y, 80, 'beer', u);
          this.fx.ring(to.x, to.y, { color: '#fff6e0', radius: 30 * u, dur: 0.5, u, squash: 0.5 });
          if (toMe) { this.fx.doFlash('rgba(240,184,64,0.3)', 0.8); this.fx.shake(3 * u / 3); }
          const t = this.actors.get(ev.target);
          if (t) t.play('angry');
        });
        break;
      }
      case 'manga': {
        const now = performance.now() / 1000;
        this.fx.banner('CARTA NA MANGA!', { color: '#e9b8ff', outline: '#1e0a2a', inner: '#ffffff', scale: 0.6, hold: 1.0, y: 0.28 });
        if (caster) {
          caster.play('glance');
          const fan = this.sourceOf(ev.seat);
          const sleeve = this.actorPoint(ev.seat, caster.ch.sleeve, fan);
          const deck = this.deckOf(ev.seat);
          this.flights.push({ quiet: true, from: { ...fan }, to: { ...sleeve, w: fan.w * 0.5 }, start: now, dur: 0.32, deck, spin: 1.5 });
          this.flights.push({ quiet: true, from: { ...sleeve, w: fan.w * 0.5 }, to: { ...fan }, start: now + 0.5, dur: 0.42, deck, spin: -2.5, glow: '#d79bff' });
          later(320, () => { this.fx.burst(sleeve.x, sleeve.y, 30, 'arcane', u); this.fx.ring(sleeve.x, sleeve.y, { color: '#c77dff', radius: 20 * u, dur: 0.5, u, squash: 1 }); });
          later(920, () => this.fx.burst(fan.x, fan.y, 26, 'arcane', u));
        } else if (me) {
          // a troca na própria mão é animada pela interface; aqui só o brilho
          this.fx.burst(W * 0.5, H * 0.86, 40, 'arcane', u);
          this.fx.doFlash('rgba(190,110,255,0.18)', 0.6);
        }
        break;
      }
      default: break;
    }
  }

  pancadaImpact(at, ev, fast = false) {
    const u = this.u;
    const now = performance.now() / 1000;
    // Pancada Rápida: o mesmo golpe, com tudo acontecendo em menos da metade do tempo
    const T = fast ? 0.4 : 1;
    this.fx.shake(18 * u / 3);
    this.fx.doFlash(fast ? 'rgba(122,232,255,0.3)' : 'rgba(255,150,90,0.32)', fast ? 0.3 : 0.5);
    this.fx.burst(at.x, at.y, 44, 'dust', u);
    this.fx.burst(at.x, at.y, 34, 'splinter', u);
    if (fast) this.fx.burst(at.x, at.y, 50, 'wind', u);
    this.fx.ring(at.x, at.y, { color: fast ? '#7ae8ff' : '#ffd24a', radius: 80 * u, dur: 0.55 * (fast ? 0.6 : 1), u });
    this.fx.ring(at.x, at.y, { color: fast ? '#f0feff' : '#ff9a5a', radius: 130 * u, dur: 0.8 * (fast ? 0.6 : 1), u, delay: fast ? 0.04 : 0.08 });
    if (fast) this.fx.banner('PANCADA RÁPIDA!', { color: '#7ae8ff', outline: '#04202a', inner: '#f0feff', scale: 0.56, hold: 0.7 });
    else this.fx.banner('PANCADA!', { color: '#ff8a5a', outline: '#3a0a04', inner: '#ffe0c0', scale: 1.0, hold: 1.0 });
    this.tableJump = now;
    for (const a of this.actors.values()) if (!a.pendingImpact) a.play('surprised');
    if (this.hooks.onPancada) this.hooks.onPancada(fast);
    // todas as cartas das mãos voam para o centro, se misturam e voltam para mãos diferentes,
    // cada uma com o verso de quem era a dona (os versos são públicos: o evento traz antes e depois)
    const center = this.screenOf(0, WORLD.tableY + 0.22, 1.02);
    const counts = (ev && ev.counts) || [];
    const before = ev && ev.skins && ev.skins.before;
    const after = ev && ev.skins && ev.skins.after;
    const total = counts.reduce((x, y) => x + y, 0) || 1;
    // para onde vai cada verso: sorteia, entre as mãos que receberam aquele verso
    const dest = {};
    for (let seat = 0; seat < this.n; seat++) {
      const list = after && after[seat] ? after[seat] : Array.from({ length: counts[seat] || 0 }, () => seat);
      for (const skin of list) (dest[skin] = dest[skin] || []).push(seat);
    }
    for (const k of Object.keys(dest)) dest[k].sort(() => Math.random() - 0.5);
    let j = 0;
    for (let seat = 0; seat < this.n; seat++) {
      const n = counts[seat] || 0;
      if (!n) continue;
      const src = this.sourceOf(seat);
      const a = this.actors.get(seat);
      if (a) a.hideFanUntil = now + 1.55 * T + (fast ? 0.05 : 0);
      for (let i = 0; i < n; i++, j++) {
        const skin = before && before[seat] && Number.isInteger(before[seat][i]) ? before[seat][i] : seat;
        const toSeat = dest[skin] && dest[skin].length ? dest[skin].pop() : seat;
        this.swirls.push({
          from: src, to: this.sourceOf(toSeat), center, start: now + (0.04 + j * 0.025) * T, dur: 1.45 * T,
          ang: (j / total) * Math.PI * 2, spd: (6 + Math.random() * 7) * (fast ? 1.9 : 1), wob: 0.55 + Math.random() * 0.6, fast,
          r: 40 * u * (this.portrait ? 0.8 : 1), deck: this.deckOf(skin),
        });
      }
    }
  }

  /** Cartas destruídas pelas magias da Elsa: aparecem de verso sobre a mão do alvo e queimam, estouram ou congelam. */
  drawDying(now) {
    const ctx = this.ctx, u = this.u;
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      const k = (now - d.start) / d.dur;
      if (k < 0) continue;
      if (k >= 1) { this.dying.splice(i, 1); continue; }
      const img = cardCanvas(null, { size: 'sm', deck: d.deck });
      const w = Math.max(18, d.at.w * 0.5);
      const hgt = w * (img.height / img.width);
      const rise = Math.min(1, k / 0.15);
      let x = d.at.x, y = d.at.y - rise * hgt * 0.55;
      ctx.save();
      ctx.imageSmoothingEnabled = img.width > 44;
      if (d.element === 'fogo') {
        // queima de baixo para cima: a parte de baixo vira brasa e some
        const burn = Math.max(0, (k - 0.1) / 0.9);
        const keep = Math.max(0, 1 - burn);
        ctx.translate(x, y);
        ctx.rotate(Math.sin(d.seed) * 0.15);
        if (keep > 0.02) {
          ctx.drawImage(img, 0, 0, img.width, img.height * keep, -w / 2, -hgt / 2, w, hgt * keep);
          ctx.fillStyle = `rgba(20,8,4,${Math.min(0.85, burn * 1.3)})`;
          ctx.fillRect(-w / 2, -hgt / 2, w, hgt * keep);
          const edge = -hgt / 2 + hgt * keep;
          ctx.fillStyle = '#ffb347'; ctx.fillRect(-w / 2, edge - u, w, u);
          ctx.fillStyle = '#ff4a1a'; ctx.fillRect(-w / 2, edge, w, Math.max(1, u * 0.7));
          if (Math.random() < 0.7) this.fx.burst(x + (Math.random() - 0.5) * w, y + edge, 1, 'fire', u);
        }
      } else if (d.element === 'raio') {
        // treme, pisca e se parte em duas metades chamuscadas
        const split = Math.max(0, (k - 0.3) / 0.7);
        const jit = (1 - split) * u * 2;
        x += (Math.random() - 0.5) * jit; y += (Math.random() - 0.5) * jit;
        ctx.globalAlpha = 1 - split * split;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(x + side * split * w * 0.9, y + split * split * hgt * 0.7);
          ctx.rotate(side * split * 0.9);
          const sx = side < 0 ? 0 : img.width / 2;
          ctx.drawImage(img, sx, 0, img.width / 2, img.height, side < 0 ? -w / 2 : 0, -hgt / 2, w / 2, hgt);
          ctx.fillStyle = Math.sin(now * 55) > 0 && k < 0.45 ? 'rgba(244,240,255,0.75)' : `rgba(30,16,70,${Math.min(0.7, 0.25 + split)})`;
          ctx.fillRect(side < 0 ? -w / 2 : 0, -hgt / 2, w / 2, hgt);
          ctx.restore();
        }
      } else {
        // congela aos poucos, fica branca de gelo e estilhaça no fim
        const frozen = Math.min(1, k / 0.6);
        const crack = k > 0.8 ? (k - 0.8) / 0.2 : 0;
        ctx.translate(x + (k > 0.6 ? (Math.random() - 0.5) * u * (1 + crack * 3) : 0), y);
        ctx.rotate(Math.sin(d.seed) * 0.12);
        ctx.globalAlpha = 1 - crack;
        ctx.drawImage(img, -w / 2, -hgt / 2, w, hgt);
        ctx.fillStyle = `rgba(190,234,255,${0.75 * frozen})`;
        ctx.fillRect(-w / 2, -hgt / 2, w, hgt * frozen);
        ctx.fillStyle = `rgba(255,255,255,${0.9 * frozen})`;
        ctx.fillRect(-w / 2 - u, -hgt / 2 - u, w + u * 2, u);
        ctx.fillRect(-w / 2 - u, -hgt / 2, u, hgt * frozen);
        ctx.fillRect(w / 2, -hgt / 2, u, hgt * frozen);
        if (frozen >= 1) { ctx.fillRect(-w * 0.2, -hgt / 2, Math.max(1, u * 0.7), hgt * 0.5); ctx.fillRect(-w * 0.2, 0, w * 0.45, Math.max(1, u * 0.7)); }
      }
      ctx.restore();
    }
  }

  drawSwirls(now) {
    const ctx = this.ctx, u = this.u;
    for (let i = this.swirls.length - 1; i >= 0; i--) {
      const sw = this.swirls[i];
      const k = (now - sw.start) / sw.dur;
      if (k < 0) continue;
      if (k >= 1) { this.swirls.splice(i, 1); continue; }
      // cada carta gira numa velocidade e num raio diferentes: elas se cruzam e se misturam no ar
      const spd = sw.spd || 9;
      const orbit = (t) => {
        const rr = sw.r * (1 + (sw.wob ? Math.sin(t * 11 + sw.ang * 3) * (sw.wob - 0.55) : 0));
        return { x: sw.center.x + Math.cos(sw.ang + t * spd) * rr, y: sw.center.y + Math.sin(sw.ang + t * spd) * rr * 0.5 };
      };
      const to = sw.to || sw.from;
      const o = orbit(k);
      const cw = CARD_W * sw.center.s * u * 0.85;
      let x, y, w;
      if (k < 0.28) {
        const e = 1 - Math.pow(1 - k / 0.28, 3);
        x = sw.from.x + (o.x - sw.from.x) * e; y = sw.from.y + (o.y - sw.from.y) * e - Math.sin(e * Math.PI) * 20 * u; w = sw.from.w + (cw - sw.from.w) * e;
      } else if (k < 0.72) {
        x = o.x; y = o.y - Math.sin((k - 0.28) / 0.44 * Math.PI) * 10 * u; w = cw;
      } else {
        const e = Math.pow((k - 0.72) / 0.28, 2);
        x = o.x + (to.x - o.x) * e; y = o.y + (to.y - o.y) * e - Math.sin(e * Math.PI) * 14 * u; w = cw + (to.w - cw) * e;
      }
      const img = cardCanvas(null, { size: 'sm', deck: sw.deck });
      const hgt = w * (img.height / img.width);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sw.ang + k * 14);
      ctx.imageSmoothingEnabled = img.width > 44;
      ctx.fillStyle = 'rgba(20,8,2,0.3)';
      ctx.fillRect(-w / 2 + u * 2, -hgt / 2 + u * 3, w, hgt);
      ctx.drawImage(img, -w / 2, -hgt / 2, w, hgt);
      ctx.restore();
    }
  }

  /** Quem vê está jogando (ou é o Mestre no lugar de um bot)? Espectador não tem "nós" e "eles". */
  isPlayerView() {
    const you = this.view && this.view.you;
    return !!(you && !you.spectating && you.viewSeat !== null && you.viewSeat !== undefined);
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
    const far = [...this.actors.values()].filter((a) => isFar(a.rel));
    const sides = [...this.actors.values()].filter((a) => !isFar(a.rel));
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
    this.drawSwirls(now);
    this.drawDying(now);
    for (const a of this.actors.values()) a.drawStatus(ctx, u, now);
    for (const a of this.actors.values()) a.drawEmote(ctx, u, now);
    this.drawGrade(now);

    // efeitos (TRUCO!, partículas, clarões) numa camada acima da interface
    const fc = this.fxCtx || ctx;
    if (this.fxCtx) {
      if (this.fxCanvas.width !== this.canvas.width || this.fxCanvas.height !== this.canvas.height) {
        this.fxCanvas.width = this.canvas.width; this.fxCanvas.height = this.canvas.height;
      } else fc.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
    }
    this.drawGhostHands(fc, now);
    this.drawSentinels(fc, now);
    this.fx.draw(fc, this.canvas.width, this.canvas.height, u, now, dt, this.portrait);
  }

  /** Onde a Sentinela de um assento flutua: ao redor da cabeça dele, ou ao lado da minha mão. */
  sentinelAnchor(seat) {
    const W = this.canvas.width, H = this.canvas.height;
    // a minha: dá voltas na frente de mim, sobre a mesa, logo acima da minha mão
    if (this.relOf(seat) === 'me') return this.portrait ? { x: W * 0.5, y: H * 0.56, r: W * 0.3, big: 1.5 } : { x: W * 0.5, y: H * 0.69, r: W * 0.17, big: 1.5 };
    const a = this.actors.get(seat);
    const b = a && a.lastBox;
    if (!b) return null;
    return { x: b.headX, y: b.headTop + b.headW * 0.25, r: b.headW * 0.95 };
  }

  /** Posição atual do espírito (para os efeitos saírem dele). */
  sentinelPos(seat, now) {
    const st = this.sentinels.get(seat);
    const c = this.sentinelAnchor(seat);
    if (!st || !c) return null;
    const t = now * 0.9 + st.phase;
    return { x: c.x + Math.cos(t) * c.r, y: c.y + Math.sin(t) * c.r * (c.big ? 0.16 : 0.28) + Math.sin(now * 2.3 + st.phase) * this.u * 2.5, depth: Math.sin(t), big: c.big || 1 };
  }

  drawSentinels(ctx, now) {
    if (!this.sentinels.size) return;
    const u = this.u;
    const px = Math.max(2, Math.round(u * 1.5));
    for (const [seat, st] of this.sentinels) {
      const p = this.sentinelPos(seat, now);
      if (!p) continue;
      const k = Math.max(0, Math.min(1, (now - st.born) / 0.7));
      if (k <= 0) continue;
      const sk = (now - st.screamAt) / 1.4;
      const screaming = sk >= 0 && sk < 1;
      // um pouco menor quando passa por trás, maior quando grita
      const scale = p.big * (0.86 + 0.14 * (p.depth * 0.5 + 0.5)) * (0.5 + 0.5 * k) * (screaming ? 1.55 + 0.25 * Math.sin(now * 38) : 1);
      const img = spiritSprite(screaming, Math.floor(now * 4) % 2);
      const w = img.width * px * scale, hgt = img.height * px * scale;
      const jx = screaming ? (Math.random() - 0.5) * u * 3 : 0;
      const x = Math.round(p.x - w / 2 + jx), y = Math.round(p.y - hgt / 2);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      // brilho frio em volta do corpo translúcido
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, hgt * 0.85);
      halo.addColorStop(0, `rgba(122,216,255,${(screaming ? 0.5 : 0.26) * k})`);
      halo.addColorStop(1, 'rgba(122,216,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(Math.round(p.x - hgt), Math.round(p.y - hgt), Math.round(hgt * 2), Math.round(hgt * 2));
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = (screaming ? 0.9 : 0.66) * k;
      ctx.drawImage(img, x, y, Math.round(w), Math.round(hgt));
      // os olhos azulados brilham por cima
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (0.55 + 0.35 * Math.sin(now * 4 + st.phase)) * k;
      ctx.fillStyle = '#7ae8ff';
      for (const ex of [4, 8]) ctx.fillRect(Math.round(x + ex * px * scale - px * 0.5), Math.round(y + 4 * px * scale - px * 0.5), Math.round(2 * px * scale + px), Math.round(2 * px * scale + px));
      ctx.restore();
      if (!this.reducedMotion && Math.random() < (screaming ? 0.9 : 0.12)) this.fx.burst(p.x + (Math.random() - 0.5) * w * 0.6, p.y + hgt * 0.4, 1, 'spectral', u);
    }
  }

  /** O grito da Sentinela: só é chamado no navegador de quem invocou e do parceiro. */
  sentinelScream(seat) {
    const now = performance.now() / 1000;
    const st = this.sentinels.get(seat);
    const u = this.u;
    if (st) st.screamAt = now;
    const p = this.sentinelPos(seat, now) || { x: this.canvas.width / 2, y: this.canvas.height * 0.4 };
    this.fx.banner('GRITO ESPECTRAL!', { color: '#bfeaff', outline: '#08183a', inner: '#ffffff', scale: 0.6, hold: 1.2, y: 0.3 });
    this.fx.doFlash('rgba(150,215,255,0.34)', 0.6);
    this.fx.shake(9 * u / 3);
    this.fx.burst(p.x, p.y, 46, 'spectral', u);
    for (let i = 0; i < 4; i++) this.fx.ring(p.x, p.y, { color: i % 2 ? '#ffffff' : '#7ad8ff', radius: (70 + i * 55) * u, dur: 0.7 + i * 0.12, u, delay: i * 0.16 });
    const owner = this.actors.get(seat);
    if (owner) owner.play('surprised');
  }

  drawGhostHands(ctx, now) {
    if (!this.ghostHands.length) return;
    const u = this.u;
    const px = Math.max(2, Math.round(u * 0.95));
    const hand = ghostHandSprite();
    for (let i = this.ghostHands.length - 1; i >= 0; i--) {
      const g = this.ghostHands[i];
      const t = now - g.start;
      if (t < 0) continue;
      if (t > g.go + g.hold + g.back + 0.25) { this.ghostHands.splice(i, 1); continue; }
      // vai até a mão do alvo, segura a carta e volta com ela
      const going = t < g.go;
      const k = going ? t / g.go : t < g.go + g.hold ? 1 : Math.max(0, 1 - (t - g.go - g.hold) / g.back);
      const e = k * k * (3 - 2 * k);
      const mx = (g.from.x + g.to.x) / 2, my = Math.min(g.from.y, g.to.y) - Math.abs(g.to.x - g.from.x) * 0.12 - 30 * u;
      const q = (a, c, b) => (1 - e) * (1 - e) * a + 2 * (1 - e) * e * c + e * e * b;
      const x = q(g.from.x, mx, g.to.x), y = q(g.from.y, my, g.to.y);
      const fade = t > g.go + g.hold + g.back ? Math.max(0, 1 - (t - g.go - g.hold - g.back) / 0.25) : Math.min(1, t / 0.15);
      const carrying = !going && g.card;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (carrying) {
        const img = cardCanvas(null, { size: 'sm', deck: g.deck });
        const cw = Math.max(16, (g.to.w || 22 * u) * 0.55), ch = cw * (img.height / img.width);
        ctx.globalAlpha = fade;
        ctx.translate(x, y);
        ctx.rotate(Math.sin(now * 9) * 0.12);
        ctx.imageSmoothingEnabled = img.width > 44;
        ctx.drawImage(img, -cw / 2, -ch / 2, cw, ch);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = false;
      }
      const w = hand.width * px, hgt = hand.height * px;
      const gap = (carrying ? 0.5 : 0.9 - 0.4 * e) * w + Math.sin(now * 7) * u;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(Math.round(x + side * gap), Math.round(y + Math.sin(now * 6 + side) * u * 1.5));
        ctx.scale(side, 1);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.22 * fade;
        ctx.fillStyle = '#8ff0dc';
        ctx.fillRect(-w / 2 - px, -hgt / 2 - px, w + px * 2, hgt + px * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.72 * fade;
        ctx.drawImage(hand, -w / 2, -hgt / 2, w, hgt);
        ctx.restore();
      }
      ctx.restore();
      if (!this.reducedMotion && Math.random() < 0.5) this.fx.burst(x, y, 1, 'spectral', u);
    }
  }

  drawActor(a, now) {
    const res = a.draw(this.ctx, this.cam, this.u, now, this.off);
    if (res && res.impact) {
      const sw = seatWorld(this.cam, a.rel);
      const p = this.screenOf(a.rel === 'far' ? 0 : isFar(a.rel) ? sw.x * 0.7 : Math.sign(sw.x) * (this.cam.tableHalfW - 0.08), WORLD.tableY, isFar(a.rel) ? WORLD.tableFar - 0.05 : sw.z - 0.1);
      if (a.pendingImpact && a.pendingImpact.kind === 'pancada') {
        const { ev, fast } = a.pendingImpact;
        a.pendingImpact = null;
        this.pancadaImpact(p, ev, !!fast);
        return;
      }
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
  drawCardFlat(img, X, Z, { rot = 0, alpha = 1, glow = false, scale = 1, lift = 0, shadow = false, flipX = 1 } = {}) {
    const ctx = this.ctx, u = this.u;
    const hw = (CARD_W / 2) * scale * flipX, hd = (CARD_H / 2) * scale;
    const c = Math.cos(rot), s = Math.sin(rot);
    const pt = (lx, lz) => this.screenOf(X + lx * c - lz * s, WORLD.tableY + 0.002 + lift, Z + lx * s + lz * c);
    const p0 = pt(-hw, hd), p1 = pt(hw, hd), p2 = pt(-hw, -hd);
    ctx.save();
    ctx.globalAlpha = alpha;
    // sombra
    ctx.setTransform((p1.x - p0.x) / img.width, (p1.y - p0.y) / img.width, (p2.x - p0.x) / img.height, (p2.y - p0.y) / img.height, p0.x + u * 0.8, p0.y + u * 0.8);
    ctx.fillStyle = 'rgba(20,8,2,0.45)';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.setTransform((p1.x - p0.x) / img.width, (p1.y - p0.y) / img.width, (p2.x - p0.x) / img.height, (p2.y - p0.y) / img.height, p0.x, p0.y);
    if (shadow) {
      // carta moldada nas sombras (aura escura) ou falsificada (selo dourado)
      const k = 0.55 + 0.25 * Math.sin(performance.now() / 260);
      const gold = shadow === 'falsa';
      ctx.fillStyle = gold ? `rgba(90,50,10,${k})` : `rgba(40,24,80,${k})`;
      ctx.fillRect(-4, -4, img.width + 8, img.height + 8);
      ctx.fillStyle = gold ? `rgba(255,206,90,${k * 0.85})` : `rgba(120,96,220,${k * 0.8})`;
      ctx.fillRect(-2, -2, img.width + 4, img.height + 4);
    }
    if (glow) {
      ctx.fillStyle = typeof glow === 'string' ? glow : 'rgba(255,210,74,0.9)';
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
    // Pancada: tudo sobre a mesa pula
    const jk = this.tableJump ? (now - this.tableJump) / 0.55 : 1;
    const jump = jk < 1 ? Math.abs(Math.sin(jk * Math.PI * 2)) * (1 - jk) * 0.05 : 0;
    const jrot = (key) => (jk < 1 ? (hashRot(key + 'j') - 0.5) * 0.6 * (1 - jk) : 0);
    // monte e vira
    if (h && g.phase !== 'idle') {
      const back = cardCanvas(null, { size: 'sm' });
      for (let i = 0; i < 4; i++) this.drawCardFlat(back, -0.1 + i * 0.002, 1.285 - i * 0.002, { rot: 1.45 + jrot('m' + i), scale: 0.9, lift: jump });
      // Troca Rápida: a vira antiga gira de lado e a nova aparece no lugar
      const vs = this.viraSwap;
      const vk = vs ? (now - vs.start) / vs.dur : 1;
      if (vs && vk >= 1) this.viraSwap = null;
      if (vs && vk < 1) {
        const k = Math.max(0, vk);
        const flipX = Math.max(0.04, Math.abs(Math.cos(k * Math.PI * 3)));
        const hop = Math.sin(k * Math.PI) * 0.07;
        this.drawCardFlat(cardCanvas(k < 0.5 ? vs.old : h.vira, { size: 'sm' }), 0.04, 1.285, { rot: 0.08, scale: 0.9 + 0.25 * Math.sin(k * Math.PI), lift: jump + hop, flipX, glow: 'rgba(122,232,255,0.9)' });
      } else if (h.vira) this.drawCardFlat(cardCanvas(h.vira, { size: 'sm' }), 0.04, 1.285, { rot: 0.08 + jrot('v'), scale: 0.9, lift: jump });
      else this.drawEatenVira(now, jump);
    }
    if (!h) return;
    const flying = new Set(this.flights.filter((f) => f.key).map((f) => f.key));
    const curTrick = h.tricks.length - 1;
    h.tricks.forEach((t, k) => {
      for (const p of t.plays) {
        const key = `${h.no}:${k}:${p.seat}`;
        if (flying.has(key) || p.empty) continue;
        const rel = this.relOf(p.seat);
        const sp = this.spot(rel, k);
        // carta virada fica virada na mesa para todos, inclusive para quem jogou (que recebe a carta só para saber qual foi)
        const img = cardCanvas(p.covered ? null : p.card, { size: 'sm', deck: this.deckOf(Number.isInteger(p.origin) ? p.origin : p.seat) });
        const old = k < curTrick || g.phase === 'handOver' || g.phase === 'matchOver';
        const win = t.winnerSeat === p.seat && t.winnerTeam !== 'tie' && t.winnerTeam !== null;
        const hl = this.highlights.find((x) => x.key === key);
        const pulse = hl && now - hl.start < 0.6;
        this.drawCardFlat(img, sp.x, sp.z, { shadow: p.forged || false, lift: jump, rot: (hashRot(key) - 0.5) * 0.25 + jrot(key), alpha: old && !win ? 0.78 : 1, glow: win && (pulse || Math.sin(now * 3) > -0.2) && k <= curTrick });
      }
    });
  }

  /** Comer Vira: a carta sai da mesa em direção à boca de quem comeu; depois ficam só as migalhas. */
  drawEatenVira(now, jump) {
    const ctx = this.ctx, u = this.u;
    const at = this.screenOf(0.04, WORLD.tableY + 0.01 + jump, 1.285);
    const ve = this.viraEat;
    const k = ve ? (now - ve.start) / ve.dur : 1;
    if (ve && k >= 1) this.viraEat = null;
    if (ve && k < 1) {
      if (k < 0) { this.drawCardFlat(cardCanvas(ve.card, { size: 'sm' }), 0.04, 1.285, { rot: 0.08, scale: 0.9, lift: jump }); return; }
      const img = cardCanvas(ve.card, { size: 'sm' });
      const e = k * k;
      const x = at.x + (ve.to.x - at.x) * e, y = at.y + (ve.to.y - at.y) * e - Math.sin(k * Math.PI) * 26 * u;
      const w = Math.max(10, 20 * u * (1 - 0.55 * k)), hgt = w * (img.height / img.width);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(k * 5);
      ctx.imageSmoothingEnabled = img.width > 44;
      ctx.drawImage(img, -w / 2, -hgt / 2, w, hgt);
      ctx.restore();
      return;
    }
    // migalhas onde a vira estava
    const s = Math.max(2, Math.round(u * 0.8));
    for (const [dx, dy, c] of [[-5, 0, '#f1e3bc'], [3, -2, '#d8c690'], [7, 1, '#f7f0dc'], [-1, 2, '#c0392b'], [-9, -1, '#e8d8a8'], [11, -2, '#f1e3bc']]) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(Math.round(at.x + dx * u) + 1, Math.round(at.y + dy * u) + 1, s, s);
      ctx.fillStyle = c; ctx.fillRect(Math.round(at.x + dx * u), Math.round(at.y + dy * u), s, s);
    }
  }

  drawFlights(now) {
    const ctx = this.ctx, u = this.u;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const k = (now - f.start) / f.dur;
      if (k < 0) continue;
      if (k >= 1) {
        this.flights.splice(i, 1);
        if (!f.deal && !f.quiet && this.hooks.onCardLand) this.hooks.onCardLand();
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      const img = cardCanvas(f.card || null, { size: 'sm', deck: f.deck || 'normal' });
      let to;
      if (f.to) to = f.to;
      else {
        const p = this.screenOf(f.target.x, WORLD.tableY, f.target.z);
        to = { x: p.x, y: p.y, w: CARD_W * p.s * u };
      }
      const x = f.from.x + (to.x - f.from.x) * e;
      const y = f.from.y + (to.y - f.from.y) * e - Math.sin(k * Math.PI) * 30 * u * (f.deal ? 0.2 : f.quiet ? 0.5 : 1);
      const w = (f.from.w + (to.w - f.from.w) * e) || 20;
      const hgt = w * (img.height / img.width) * (f.to ? 1 : 1 - 0.35 * e);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(f.spin ? (1 - e) * f.spin : (1 - e) * (f.deal ? 3 : 0.6) * (f.rel === 'left' ? -1 : 1));
      if (f.glow) { ctx.fillStyle = f.glow; ctx.globalAlpha = 0.7; ctx.fillRect(-w / 2 - u * 2, -hgt / 2 - u * 2, w + u * 4, hgt + u * 4); ctx.globalAlpha = 1; }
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
