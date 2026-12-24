// Animações das habilidades que no Pife mexem com o monte, o lixo ou uma troca de cartas.
// As outras são as mesmas do Truco (Scene.abilityFX).
import { pileBox, pileSpot } from './pife.js';

/** Anima a habilidade. Devolve false quando a animação do Truco serve do jeito que está. */
export function pifeAbility(scene, ev) {
  const play = FX[ev.ability];
  if (!play) return false;
  const { fx, u, canvas } = scene, now = performance.now() / 1000;
  const caster = scene.actors.get(ev.seat), me = scene.relOf(ev.seat) === 'me';
  const bottom = { x: canvas.width / 2, y: canvas.height * 0.86, w: canvas.width * 0.08 };
  play({
    scene, fx, u, now, ev, caster, me,
    monte: pileBox(scene, 'monte'), lixo: pileBox(scene, 'lixo'),
    hand: (seat) => (scene.relOf(seat) === 'me' ? bottom : scene.sourceOf(seat)),
    point: (part) => (me ? { x: bottom.x, y: canvas.height * 0.72 } : scene.actorPoint(ev.seat, caster && caster.ch[part], scene.sourceOf(ev.seat))),
    later: (ms, fn) => setTimeout(() => { if (scene.pife) fn(); }, ms),
    fly: (from, to, delay, extra = {}) => scene.flights.push({ quiet: true, from, to, start: now + delay, dur: 0.5, ...extra }),
    /** A animação do Truco, sem a parte em que alguém fica com uma carta a mais ou a menos. */
    common: () => {
      scene.abilityFX({ ...ev, common: true });
      for (const a of [caster, scene.actors.get(ev.target)]) if (a) a.extraUntil = a.hideExtraUntil = 0;
    },
    startle: () => { for (const a of scene.actors.values()) if (a !== caster) a.play('surprised'); },
  });
  return true;
}

const banner = (fx, text, color, outline, inner, scale = 0.6) => fx.banner(text, { color, outline, inner, scale, hold: 1.0, y: 0.28 });

const FX = {
  comer_vira({ scene, fx, u, now, ev, caster, me, lixo, point, later, startle }) {
    // a pilha inteira voa para a boca dela
    const mouth = point('mouth'), cards = ((scene.game && scene.game.hand) || {}).lixo || [];
    if (!me && caster && caster.lastBox) mouth.y += caster.lastBox.headW * 0.22;
    const top = cards.slice(-6);
    top.forEach((card, i) => scene.flights.push({ quiet: true, card, deck: scene.deckOf(scene.game.hand.lixoOrigins[cards.length - top.length + i]), from: lixo, to: { ...mouth, w: 14 * u }, start: now + 0.15 + i * 0.07, dur: 0.42, spin: 2 }));
    if (caster) caster.play('taunt');
    fx.ring(lixo.x, lixo.y, { color: '#ffc27a', radius: 34 * u, dur: 0.4, u });
    later(720, () => {
      banner(fx, 'NHAC!', '#ffc27a', '#3a1a04', '#fff0d0');
      fx.shake((6 * u) / 3);
      fx.burst(mouth.x, mouth.y, 44, 'crumb', u);
      if (caster) caster.play('laugh');
      startle();
      if (scene.hooks.onChomp) scene.hooks.onChomp();
    });
    later(1000, () => fx.burst(lixo.x, lixo.y, 16, 'crumb', u));
  },

  molhar_vira({ fx, u, caster, lixo, point, later, startle }) {
    const mug = point('mug');
    if (caster) caster.play('laugh');
    banner(fx, 'LIXO MOLHADO!', '#ffc850', '#3a2008', '#fff6e0');
    fx.burst(mug.x, mug.y, 24, 'beer', u);
    fx.beam(mug, lixo, { kind: 'motes', colors: ['#f0b840', '#ffd36b', '#fff6e0', '#c88a20'], dur: 0.55, delay: 0.1, width: 4, u, curve: -0.3, count: 60 });
    later(600, () => {
      fx.burst(lixo.x, lixo.y, 90, 'beer', u);
      fx.ring(lixo.x, lixo.y, { color: '#fff6e0', radius: 40 * u, dur: 0.5, u, squash: 0.5 });
      startle();
    });
  },

  fluxo_gelo({ fx, u, caster, lixo, point, later, startle }) {
    const orb = point('orb');
    if (caster) caster.play('taunt');
    banner(fx, 'FLUXO DE GELO!', '#bfeaff', '#08243a', '#ffffff');
    fx.flare(orb.x, orb.y, { color: '170,225,255', radius: 30 * u, dur: 1.2, rays: 6 });
    fx.beam(orb, lixo, { kind: 'gust', colors: ['#ffffff', '#dff6ff', '#bfeaff', '#7ad8ff', '#9fd8ff'], dur: 1.1, delay: 0.1, width: 11, u, count: 150 });
    for (const ms of [350, 600, 850]) later(ms, () => fx.burst(lixo.x, lixo.y, 12, 'frost', u));
    later(1150, () => {
      fx.burst(lixo.x, lixo.y, 40, 'ice', u);
      fx.ring(lixo.x, lixo.y, { color: '#dff6ff', radius: 44 * u, dur: 0.5, u, squash: 0.6 });
      startle();
    });
  },

  relampago({ scene, fx, u, ev, caster, hand, point, later, fly }) {
    // o raio bate, e as cartas mostradas saltam da mão, de frente
    const orb = point('orb'), to = hand(ev.target), toMe = scene.relOf(ev.target) === 'me', victim = scene.actors.get(ev.target);
    if (caster) caster.play('taunt');
    banner(fx, 'RELÂMPAGO!', '#b9a4ff', '#14083a', '#f4f0ff', 0.66);
    fx.flare(orb.x, orb.y, { color: '150,120,255', radius: 34 * u, dur: 0.6, rays: 7 });
    fx.burst(orb.x, orb.y, 20, 'volt', u);
    fx.strike(orb, to, { dur: 0.55, delay: 0.25, u, forks: 3 });
    ev.cards.forEach((card, i) => fly({ ...to, w: to.w * 0.6 }, { x: to.x + (i - 0.5) * to.w * 0.9, y: to.y - to.w * 1.1, w: Math.max(to.w, 40 * scene.dpr) }, 0.3 + i * 0.08, { card, deck: scene.deckOf(ev.target), dur: 1.5 }));
    later(260, () => {
      fx.doFlash('rgba(150,130,255,0.34)', 0.35);
      fx.shake(((toMe ? 7 : 4) * u) / 3);
      fx.burst(to.x, to.y, 50, 'volt', u);
      fx.ring(to.x, to.y, { color: '#8a6cff', radius: 36 * u, dur: 0.4, u });
      if (victim) victim.play('surprised');
    });
  },

  gota_fogo({ ev, monte, hand, common, fly }) {
    common();
    fly(monte, hand(ev.target), 1.7); // a que repõe
  },

  maos_fantasmas({ scene, ev, hand, common, fly }) {
    common();
    fly(hand(ev.seat), hand(ev.target), 0.75, { deck: scene.deckOf(ev.seat), glow: '#8ff0dc', spin: 2 }); // a que fica no lugar
  },

  pancada_rapida({ scene, fx, u, caster, point, lixo }) {
    const at = point(null);
    if (caster) { caster.play('glance'); caster.blur(0.7); }
    banner(fx, 'JOGADA DUPLA!', '#7ae8ff', '#04202a', '#f0feff');
    for (let i = 0; i < 2; i++) fx.beam(at, lixo, { kind: 'ray', colors: ['rgb(122,232,255)'], dur: 0.24, delay: i * 0.22, width: 3 * u, u });
    fx.burst(at.x, at.y, 40, 'wind', u);
    if (scene.hooks.onPancada) scene.hooks.onPancada(true, 0);
  },

  troca_rapida({ scene, fx, u, now, ev, caster, monte, lixo, point, later, fly }) {
    const at = point(null), spot = pileSpot(scene, 'lixo');
    if (caster) { caster.play('glance'); caster.blur(0.6); }
    banner(fx, 'TROCA RÁPIDA!', '#7ae8ff', '#04202a', '#f0feff', 0.62);
    fx.beam(at, lixo, { kind: 'ray', colors: ['rgb(122,232,255)'], dur: 0.22, width: 3 * u, u });
    fx.burst(at.x, at.y, 18, 'wind', u);
    fly(lixo, monte, 0.12, { card: ev.old, deck: scene.deckOf(ev.oldOrigin), dur: 0.35 });
    scene.flights.push({ quiet: true, key: `lixo:${ev.card}`, card: ev.card, deck: scene.deckOf(ev.origin), from: monte, target: spot, scale: spot.scale, start: now + 0.2, dur: 0.35 });
    later(560, () => { fx.burst(lixo.x, lixo.y, 30, 'wind', u); fx.ring(lixo.x, lixo.y, { color: '#7ae8ff', radius: 40 * u, dur: 0.4, u }); });
  },

  manga({ scene, fx, u, ev, caster, me, monte, hand, point, later, fly }) {
    const fan = hand(ev.seat), sleeve = me ? fan : point('sleeve');
    if (caster) caster.play('glance');
    banner(fx, 'CARTA NA MANGA!', '#e9b8ff', '#1e0a2a', '#ffffff');
    for (let i = 0; i < 3; i++) fly(monte, { ...sleeve, w: fan.w * 0.6 }, i * 0.12, { deck: 'normal', glow: '#d79bff' });
    later(650, () => { fx.burst(sleeve.x, sleeve.y, 34, 'arcane', u); fx.ring(sleeve.x, sleeve.y, { color: '#c77dff', radius: 24 * u, dur: 0.5, u }); });
    if (me) scene.fx.doFlash('rgba(190,110,255,0.14)', 0.6);
  },

  extracao({ scene, fx, u, ev, caster, lixo, hand, later, fly }) {
    const fan = hand(ev.seat);
    if (caster) caster.play('think');
    banner(fx, 'EXTRAÇÃO SOMBRIA', '#b4a8ff', '#07040e', '#f0ecff', 0.52);
    fx.doFlash('rgba(6,2,14,0.5)', 0.8);
    for (let i = 0; i < 5; i++) later(i * 90, () => fx.burst(lixo.x + (Math.random() - 0.5) * lixo.w, lixo.y + (Math.random() - 0.5) * lixo.h, 12, 'shadow', u));
    fx.beam(lixo, fan, { kind: 'motes', colors: ['#3a2a78', '#7a68c8', '#b4a8ff'], dur: 0.7, delay: 0.25, width: 3, u, curve: -0.2, count: 30 });
    for (let i = 0; i < 3; i++) fly(lixo, fan, 0.3 + i * 0.12, { deck: scene.deckOf(ev.seat), glow: '#7a68c8', spin: 2 });
    later(1050, () => fx.burst(fan.x, fan.y, 34, 'shadow', u));
  },

  espelho({ scene, fx, u, now, ev, caster, point }) {
    const at = point(null);
    scene.mirrorBorn[ev.seat] = now + 0.4;
    if (caster) caster.play('taunt');
    banner(fx, 'ESPELHO DO VÉU!', '#c8f0ff', '#0c1a2a', '#ffffff', 0.56);
    fx.doFlash('rgba(200,240,255,0.25)', 0.7);
    fx.flare(at.x, at.y, { color: '200,240,255', radius: 50 * u, dur: 1.1, rays: 8 });
    fx.burst(at.x, at.y, 30, 'frost', u);
  },
};

/** Pancada e Martelada: as cartas escolhidas andam todas ao mesmo tempo para o próximo. */
export function passedCards(scene, ev, now) {
  for (let seat = 0; seat < scene.n; seat++) {
    for (let i = 0; i < ev.count; i++) {
      scene.flights.push({ quiet: true, from: scene.sourceOf(seat), to: scene.sourceOf((seat + 1) % scene.n), start: now + i * 0.14, dur: 0.6, deck: scene.deckOf(seat), spin: 2.5, glow: '#ffb35a' });
    }
  }
}
