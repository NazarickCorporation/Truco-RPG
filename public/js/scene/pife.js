// A mesa de Pife na cena: lugares de 2 a 6 jogadores, monte, lixo e as animações das jogadas.
import { cardCanvas } from '../cards-art.js';
import { passedCards } from './pife-fx.js';

// Fileira do fundo com três ou quatro: k é a fração do caminho entre o centro e quem senta do lado.
const back = (rel, k, max) => ({ rel, k, max });
const TRIO = [back('farR', 0.6, 0.4), { rel: 'far' }, back('farL', -0.6, 0.4)];
const QUARTET = [back('farR', 0.63, 0.5), back('farR', 0.21, 0.167), back('farL', -0.21, 0.167), back('farL', -0.63, 0.5)];
const R = { rel: 'right' }, L = { rel: 'left' }, PAIR = [{ rel: 'farR' }, { rel: 'farL' }];
const AROUND = { 1: [{ rel: 'far' }], 2: PAIR, 3: [R, { rel: 'far' }, L], 4: [R, ...PAIR, L], 5: [R, ...TRIO, L], 6: [R, ...QUARTET, L] };

/**
 * Lugares em volta da mesa, na ordem do jogo (a vez corre da direita para a esquerda).
 * Jogador: o primeiro lugar é o dele ('me'). Espectador da mesa inteira: todos aparecem.
 */
export function seatPlan(n, overview) {
  if (!overview) return [{ rel: 'me' }, ...AROUND[n - 1]];
  return n === 2 ? [L, R] : AROUND[n];
}

/** Posição no mundo dos lugares do trio e do quarteto do fundo (null = o lugar comum desse nome). */
export function placeOf(cam, spot) {
  if (!spot.k) return null;
  const side = cam.sideSeat.x / cam.sideSeat.z;
  const z = 1.66;
  return { x: Math.sign(spot.k) * Math.min(spot.max, Math.abs(spot.k) * side) * z, z, h: 0.78 };
}

// ------------------------------------------------------------------ monte e lixo
export const pileSpot = (scene, which) => {
  const P = scene.portrait;
  return { x: (which === 'monte' ? -1 : 1) * (P ? 0.115 : 0.11), z: P ? 0.93 : 0.96, scale: P ? 1.75 : 1.6 };
};
/** Cada carta do lixo cai com um giro próprio, sempre o mesmo. */
const tilt = (id) => (((id.charCodeAt(0) * 7 + id.charCodeAt(1) * 13 + id.charCodeAt(2) * 29) % 100) / 100 - 0.5) * 0.34;
export const pileBox = (scene, which) => { const p = pileSpot(scene, which); return scene.cardBox(p.x, p.z, p.scale); };

export function drawPiles(scene, now) {
  const g = scene.game, h = g && g.hand;
  if (!h || g.phase === 'idle' || scene.view.status === 'waiting') return;
  const legal = (scene.view.status === 'playing' && scene.view.you.canAct && g.legal) || {};
  const pulse = 0.5 + 0.35 * Math.sin(now * 4);
  const m = pileSpot(scene, 'monte');
  const layers = Math.min(7, Math.ceil(h.monteCount / 12));
  const back = cardCanvas(null, { size: 'md' });
  for (let i = 0; i < layers; i++) {
    const top = i === layers - 1;
    scene.drawCardFlat(back, m.x, m.z, { readable: true, scale: m.scale, lift: i * 0.0035, rot: (i % 2 ? 1 : -1) * 0.012, glow: top && legal.monte ? `rgba(255,210,74,${pulse})` : false });
  }
  const l = pileSpot(scene, 'lixo');
  const flying = new Set(scene.flights.map((f) => f.key));
  const from = Math.max(0, h.lixo.length - 5);
  h.lixo.slice(from).forEach((id, i, shown) => {
    if (flying.has(`lixo:${id}`)) return;
    const top = i === shown.length - 1;
    const img = cardCanvas(id, { size: 'md', deck: scene.deckOf(h.lixoOrigins[from + i]) });
    scene.drawCardFlat(img, l.x, l.z, {
      readable: true, scale: l.scale, lift: i * 0.0015, rot: top ? tilt(id) * 0.35 : tilt(id),
      glow: top && (legal.takeDiscard || legal.claim) ? `rgba(${legal.claim ? '255,120,60' : '255,210,74'},${pulse})` : false,
    });
  });
}

/** Onde estão o monte e o lixo na tela (px CSS), para os botões por cima deles. */
export function pileRects(scene) {
  if (!scene.pife || !scene.off) return null;
  const css = (which) => { const b = pileBox(scene, which), d = scene.dpr; return { x: b.x / d, y: b.y / d, w: b.w / d, h: b.h / d }; };
  return { monte: css('monte'), lixo: css('lixo') };
}

// ------------------------------------------------------------------ jogadas
/** Anima um evento do Pife. Devolve false nos eventos comuns aos dois jogos (falas, tempo esgotado...). */
export function pifeEvent(scene, ev, now) {
  const { fx, u, canvas } = scene;
  const actor = (seat) => scene.actors.get(seat);
  switch (ev.type) {
    case 'deal': {
      const from = pileBox(scene, 'monte');
      const total = 9 * scene.n, gap = 1.5 / total;
      for (let i = 0; i < total; i++) {
        const seat = (ev.first + i) % scene.n;
        scene.flights.push({ deal: true, from, to: scene.sourceOf(seat), start: now + i * gap, dur: 0.24, deck: scene.deckOf(seat) });
      }
      return true;
    }
    case 'draw': {
      if (ev.via === 'manga') return true; // já saiu do monte com as outras duas
      const lixo = ev.from === 'lixo';
      const a = actor(ev.seat);
      scene.flights.push({ quiet: true, card: lixo ? ev.card : null, deck: scene.deckOf(lixo ? ev.origin : ev.seat), from: pileBox(scene, ev.from), to: scene.sourceOf(ev.seat), start: now, dur: 0.42 });
      if (a) a.play(lixo ? 'taunt' : 'look');
      return true;
    }
    case 'discard': {
      const p = pileSpot(scene, 'lixo');
      if (ev.swallowed) { // Comer o Lixo: este descarte vai para a boca de quem descartou
        const from = scene.sourceOf(ev.seat), mouth = scene.actorPoint(ev.seat, null, from);
        scene.flights.push({ quiet: true, card: ev.card, deck: scene.deckOf(ev.origin), from, to: { ...mouth, w: from.w * 0.4 }, start: now, dur: 0.5 });
        setTimeout(() => fx.burst(mouth.x, mouth.y, 24, 'crumb', scene.u), 500);
        return true;
      }
      scene.flights.push({ key: `lixo:${ev.card}`, card: ev.card, deck: scene.deckOf(ev.origin), from: scene.sourceOf(ev.seat), target: p, scale: p.scale, start: now, dur: 0.38 });
      return true;
    }
    case 'passed': passedCards(scene, ev, now); return true;
    case 'reshuffle': {
      const from = pileBox(scene, 'lixo'), to = pileBox(scene, 'monte');
      for (let i = 0; i < 6; i++) scene.flights.push({ deal: true, from, to, start: now + i * 0.07, dur: 0.3, deck: 'normal' });
      return true;
    }
    case 'knock': {
      const mine = scene.isPlayerView() && ev.seat === scene.viewSeat;
      const good = mine || !scene.isPlayerView();
      fx.banner('BATEU!', { color: good ? '#ffd36b' : '#ff8a6a', outline: good ? '#5a1206' : '#2a0a04', inner: good ? '#fff3c0' : null, scale: 1.05, hold: 0.9, y: 0.36 });
      fx.shake((7 * u) / 3);
      const at = mine ? { x: canvas.width / 2, y: canvas.height * 0.8 } : scene.sourceOf(ev.seat);
      fx.burst(at.x, at.y, 40, mine ? 'coin' : 'spark', u);
      for (const [seat, a] of scene.actors) a.play(seat === ev.seat ? 'cheer' : ['angry', 'sad', 'surprised'][Math.floor(Math.random() * 3)]);
      return true;
    }
    case 'handEnd': return true;
    case 'matchEnd': {
      const player = scene.isPlayerView(), win = player && ev.winnerTeam === scene.viewSeat;
      // espera o "BATEU!" sair da tela
      setTimeout(() => {
        if (!scene.pife) return;
        fx.banner(player ? (win ? 'VITÓRIA!' : 'DERROTA...') : 'FIM DE JOGO', { color: win ? '#ffd36b' : '#c8c0b0', outline: '#2a1206', inner: win ? '#fff3c0' : null, scale: 1.1, hold: 1.6, y: 0.3 });
        if (win || !player) fx.burst(canvas.width / 2, canvas.height * 0.35, 160, 'confetti', scene.u);
      }, 1500);
      return true;
    }
    default: return false;
  }
}
