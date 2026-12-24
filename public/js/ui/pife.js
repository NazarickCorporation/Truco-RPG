// Interface da mesa de Pife: o que muda em relação à mesa de Truco (GameUI).
import { h, clear, add, toast, button } from './dom.js';
import { cardDataURL, cardName, deckForSeat, SUIT_GLOW, ELEMENT_CSS } from '../cards-art.js';
import { PifeAbilityUI } from './pife-abilities.js';
import { mergeOrder, moveCard, layoutHand, slotAt, isNewHand, keepPicked, toggleChosen } from '../pife-hand.js';
import { knockLine, statusLine, finishLine, resultName, actionList, askLine, cardNote, pileNote, short, BLOCKED } from './pife-text.js';
import { pileRects } from '../scene/pife.js';

const DRAG_START = 7; // px até um toque virar arrasto
const ROUND_WAIT = 950; // ms que o painel do fim da rodada espera o letreiro BATEU!

export class PifeUI extends PifeAbilityUI {
  constructor(app) {
    super(app);
    this.onResize = () => { if (this.root) { this.placeHand(); this.placePiles(); } };
    this.resetHand('');
  }

  resetHand(id) {
    this.handId = id;
    this.order = [];
    this.cardEls = new Map();
    this.picked = null; // carta levantada (o segundo toque descarta)
    this.chosen = []; // cartas escolhidas para passar (Pancada, Martelada)
    this.change = null; // mão de antes de uma habilidade mexer nela
    this.resetAbility();
    this.couldDiscard = false;
    this.drag = null;
  }

  mount() {
    super.mount();
    this.root.classList.add('pife');
    this.viraEl.remove();
    this.handEl.classList.add('pife-hand');
    const pile = (from, label) => h('button.pile', { 'data-pile': from, onclick: () => this.act({ t: 'draw', from }) }, h('span.pile-tag', label));
    this.pileEls = { monte: pile('monte', 'Monte'), lixo: pile('lixo', 'Lixo') };
    this.pilesEl = h('div.piles', this.pileEls.monte, this.pileEls.lixo);
    this.root.insertBefore(this.pilesEl, this.platesEl);
    const act = (cls, fn) => button('', fn, cls);
    // os botões ficam sempre os mesmos: se fossem refeitos a cada jogada alheia, um clique em BATER se perderia
    this.actBtns = {
      knock: act('truco knock', () => this.act({ t: 'knock' })),
      draw: act('gold', () => this.act({ t: 'draw', from: 'monte' })),
      take: act('', () => this.act({ t: 'draw', from: 'lixo' })),
      reserve: act('', () => this.act({ t: 'draw', from: 'reserva' })),
      discard: act('gold', () => this.discard(this.picked)),
      pass: act('gold', () => this.pass()),
      give: act('gold', () => this.aimCard(this.picked)),
      cancel: act('dark', () => this.cancelAbility()),
      organize: act('small organize', () => this.organize()),
    };
    this.abilitiesEl = h('div.pf-abilities.hidden');
    this.abKey = this.panelKey = ''; // os elementos são novos
    this.handAreaEl.insertBefore(this.abilitiesEl, this.actionsEl);
    this.myFxEl = h('div.pf-my-fx');
    this.statusEl.after(this.myFxEl);
    this.resetHand('');
    window.addEventListener('resize', this.onResize);
  }

  unmount() {
    window.removeEventListener('resize', this.onResize);
    super.unmount();
    this.resetHand('');
  }

  // ---------------------------------------------------------------- textos
  resultName(view, i) { return resultName(view, i, (k) => this.seatName(view, k)); }
  /** Lugares no placar: os ocupados e, no fim da partida, os de quem jogou. */
  scoreSeats(view) { return view.seats.filter((s) => s.kind !== 'empty' || view.names); }
  slotLabel(s) { return `Lugar ${s.index + 1}`; }
  waitingHint(view) { return `Cada um por si. Ganha quem bater ${view.target} vez${view.target > 1 ? 'es' : ''} primeiro.`; }
  lastResult(r) { return `Última partida: vitória de ${r.teams[r.winnerTeam].join('')}.`; }
  finalScore(view) { return h('div', this.scoreChips(view)); }
  turnTags() { return []; }
  quickMessages() { return (this.app.catalog && this.app.catalog.quickPife) || {}; }

  statusText(view) {
    const g = view.game;
    const name = (i) => this.resultName(view, i);
    if (view.status === 'finished') return finishLine(view, name);
    if (view.status !== 'playing') return super.statusText(view);
    if (!g || !g.hand) return 'Embaralhando...';
    if (g.hand.result) return knockLine(g.hand.result, name);
    if (this.mode) return askLine(this.ability(this.activeAbility).name, this.mode);
    return statusLine(view, name);
  }

  // ---------------------------------------------------------------- update
  update(view) {
    if (!this.root) return;
    this.view = view;
    const g = view.game, legal = (view.you.canAct && g && g.legal) || {};
    this.syncAbility(view);
    this.renderScore(view);
    this.renderHand(view);
    this.renderStatus(view);
    this.renderActions(view);
    this.renderDecision(view);
    this.renderMyEffects(view);
    this.renderPiles(view);
    this.renderCenter(view);
    this.renderPlates(view);
    this.renderMaster(view);
    const key = legal.pass ? `${g.handNo}:${g.hand.turnNo}:passar` : legal.play ? `${g.handNo}:${g.hand.turnNo}` : legal.claim ? `${g.handNo}:${g.hand.turnNo}:bater` : '';
    if (key && key !== this.lastTurnKey) this.app.sfx('turn');
    this.lastTurnKey = key;
    this.chatEl.classList.toggle('muted', !!view.you.muted);
  }

  tick() {
    super.tick();
    this.placePiles();
  }

  pips(won, target) {
    if (target > 5) return h('span.pips.num', `${won}/${target}`); // muitos quadradinhos não cabem no celular
    return h('span.pips', { 'aria-label': `${won} de ${target}` }, Array.from({ length: target }, (_, i) => h('i' + (i < won ? '.on' : ''))));
  }

  renderScore(view) {
    const g = view.game;
    const target = g ? g.target : view.target;
    // com muita gente o placar cobriria quem senta à esquerda; os pontos de cada um já estão nas plaquinhas
    this.scoreEl.classList.toggle('brief', view.n > 3);
    const mine = (s) => s.index === view.you.viewSeat && this.resultName(view, s.index) === this.seatName(view, s.index);
    const row = (s) => h('div.score-row.team' + s.team + (mine(s) ? '.mine' : ''),
      h('span.tname', this.resultName(view, s.index)), this.pips(g ? g.score[s.index] : 0, target));
    add(clear(this.scoreEl), this.scoreSeats(view).map(row),
      h('div.score-foot', h('span.value-badge', g && g.handNo ? `Rodada ${g.handNo}` : 'Pife'), h('span.lbl', `até ${target}`)));
  }

  plateScore(view, i) { return view.game && this.resultName(view, i) === this.seatName(view, i) ? this.pips(view.game.score[i], view.game.target) : null; }

  scoreChips(view) {
    return h('div.pf-scores', this.scoreSeats(view).map((s) => h('span.pf-chip.team' + s.team + (view.game.winnerTeam === s.index ? '.won' : ''), `${this.resultName(view, s.index)} ${view.game.score[s.index]}`)));
  }

  // ---------------------------------------------------------- monte e lixo
  renderPiles(view) {
    const g = view.game, h1 = g && g.hand;
    const on = !!h1 && g.phase === 'playing' && view.status !== 'waiting';
    this.pilesEl.classList.toggle('show', on);
    this.pilesEl.classList.toggle('watching', !!view.you.spectating);
    if (!on) return;
    const legal = (view.you.canAct && view.status === 'playing' && g.legal) || {};
    const top = h1.lixo[h1.lixo.length - 1];
    const note = pileNote(h1, view.you.spectating ? null : view.you.viewSeat, (i) => this.seatName(view, i));
    const set = (el, can, tag, label) => { el.disabled = !can; el.lastChild.textContent = tag; el.setAttribute('aria-label', label); };
    set(this.pileEls.monte, legal.monte, `Monte · ${h1.monteCount}`, `Monte, ${h1.monteCount} cartas${legal.monte ? '. Comprar' : ''}`);
    set(this.pileEls.lixo, legal.takeDiscard, [(!top || !note) && 'Lixo', top && short(top), note].filter(Boolean).join(' · '), `${top ? `Lixo: ${cardName(top)}` : 'Lixo vazio'}${note ? `, ${note}` : ''}${legal.takeDiscard ? '. Pegar' : ''}`);
    for (const [cls, on1] of [['ice', h1.ice], ['soaked', !h1.ice && h1.soaked], ['reserved', !h1.ice && !h1.soaked && note]]) this.pileEls.lixo.classList.toggle(cls, !!on1);
    this.placePiles();
  }

  placePiles() {
    if (!this.pilesEl || !this.pilesEl.classList.contains('show')) return;
    const r = pileRects(this.app.scene);
    if (!r) return;
    for (const k of ['monte', 'lixo']) {
      const { x, y, w, h: hgt } = r[k], el = this.pileEls[k];
      el.style.width = `${Math.round(w)}px`; el.style.height = `${Math.round(hgt)}px`;
      el.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - hgt / 2)}px)`;
    }
  }

  async act(msg) {
    if (this.sending) return { ok: false };
    this.sending = true;
    const r = await this.app.net.action(msg);
    this.sending = false;
    if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); }
    return r;
  }

  // ---------------------------------------------------------------- a mão
  renderHand(view) {
    const g = view.game, h1 = g && g.hand, vs = view.you.viewSeat;
    const show = !!h1 && Number.isInteger(vs) && g.phase !== 'matchOver' && view.status !== 'waiting';
    // mesa de cartas fechadas: quem assiste só vê os versos
    const ids = !show ? [] : h1.myCards || h1.skins[vs].map((_, i) => `?${i}`);
    const handId = show ? `${view.id}:${h1.no}:${vs}` : '';
    const fresh = handId !== this.handId || (show && !!h1.myCards && isNewHand(this.order, ids));
    if (fresh) { this.resetHand(handId); clear(this.handEl); }
    if (fresh && h1 && h1.groups) this.order = h1.groups.order.slice();
    this.order = mergeOrder(this.order, ids);
    const legal = (view.you.canAct && g && g.legal) || {};
    this.picked = legal.pass ? null : keepPicked(this.picked, ids, this.couldDiscard, !!legal.discard);
    this.couldDiscard = !!legal.discard;
    this.chosen = legal.pass ? this.chosen.filter((id) => ids.includes(id)) : [];
    const going = (h1 && h1.myPass) || this.chosen;
    this.canArrange = show && !view.you.spectating && !!h1.myCards;
    this.handAreaEl.classList.toggle('spectating', !!view.you.spectating);
    this.handEl.classList.toggle('can-discard', !!legal.discard);
    this.handEl.classList.toggle('waiting', !legal.play && !legal.pass);
    this.handEl.classList.toggle('asking', !!this.mode || !!legal.pass);
    this.handEl.classList.toggle('spec-hand', !!view.you.spectating);

    for (const [id, el] of this.cardEls) {
      if (ids.includes(id)) continue;
      this.cardEls.delete(id);
      if (this.drag && this.drag.id === id) this.drag = null;
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 260);
    }
    const inMeld = new Set(((h1 && h1.groups && h1.groups.melds) || []).flat());
    const deckAt = (id) => {
      const o = h1.myCards ? h1.myOrigins[h1.myCards.indexOf(id)] : h1.skins[vs][+id.slice(1)];
      return deckForSeat(view.seats[Number.isInteger(o) ? o : vs]);
    };
    this.order.forEach((id, i) => {
      let el = this.cardEls.get(id);
      if (!el) {
        el = this.makeCard(id, deckAt(id));
        if (fresh) { el.classList.add('deal-in'); el.style.animationDelay = `${0.2 + i * 0.12}s`; } else el.classList.add('draw-in');
        this.cardEls.set(id, el);
        this.handEl.append(el);
      }
      el.classList.toggle('in-meld', inMeld.has(id));
      const note = cardNote(h1, id, legal, this.picked);
      el.lastChild.className = `card-note${note ? ` ${note.cls}` : ''}`;
      el.lastChild.textContent = note ? note.text : '';
      el.classList.toggle('blocked', !!legal.discard && !!legal.blocked[id]);
      el.classList.toggle('wet', h1.myWet === id);
      el.classList.toggle('picked', this.picked === id || going.includes(id));
      el.disabled = !this.canArrange;
      const known = id[0] !== '?';
      el.setAttribute('aria-label', known ? cardName(id) + (note ? `, ${note.text}` : '') + (this.picked === id && legal.discard && !this.mode ? '. Toque de novo para descartar' : '') : `Carta oculta ${i + 1}`);
    });
    this.placeHand();
  }

  makeCard(id, deck) {
    const known = id[0] !== '?' ? id : null;
    const el = h('button.hand-card.deck-' + deck, {
      onclick: (e) => { if (this.dragged && e.detail) return; this.onCardTap(id); }, // o clique que vem depois do arrasto não conta
      onpointerdown: (e) => this.dragStart(e, id),
      onpointermove: (e) => this.dragMove(e),
      onpointerup: (e) => this.dragEnd(e, true),
      onpointercancel: (e) => this.dragEnd(e, false),
      ondragstart: (e) => e.preventDefault(), // senão o navegador arrasta a imagem e cancela o arrasto da carta
    }, h('img', { src: cardDataURL(known, { size: 'lg', deck }), alt: '' }), h('span.card-note'));
    if (deck === 'madeira') el.style.setProperty('--glow', known ? SUIT_GLOW[id[1]].css : SUIT_GLOW.p.css);
    if (deck === 'elemental') el.style.setProperty('--glow', known ? ELEMENT_CSS[id[1]] : ELEMENT_CSS.p);
    return el;
  }

  /** Põe cada carta no lugar dela (a que está sendo arrastada segue o dedo). */
  placeHand() {
    const l = layoutHand(this.order.length, window.innerWidth, window.innerHeight);
    this.layout = l;
    const st = this.handAreaEl.style;
    st.setProperty('--cw', `${l.cw}px`); st.setProperty('--ch', `${l.ch}px`);
    st.setProperty('--hand-w', `${this.order.length ? l.width : 0}px`); st.setProperty('--hand-h', `${this.order.length ? l.height : 0}px`);
    this.order.forEach((id, i) => {
      const el = this.cardEls.get(id), s = l.slots[i];
      if (!el) return;
      el.style.zIndex = String(i + 1);
      const up = el.classList.contains('picked') && !this.drag ? -l.ch * 0.16 : 0;
      if (!this.drag || this.drag.id !== id || !this.drag.moving) el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + up).toFixed(1)}px) rotate(${s.rot.toFixed(2)}deg)`;
    });
  }

  dragStart(e, id) {
    this.dragged = false;
    if (!this.canArrange || (e.pointerType === 'mouse' && e.button !== 0) || this.drag) return;
    const s = this.layout.slots[this.order.indexOf(id)];
    this.drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, from: s, moving: false, before: this.order.slice() };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  dragMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    const el = this.cardEls.get(d.id);
    if (!d.moving) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      d.moving = this.dragged = true;
      el.classList.add('dragging');
    }
    const x = d.from.x + dx, y = d.from.y + dy, l = this.layout;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(1.06)`;
    const to = slotAt(l, x + l.cw / 2, y + l.ch / 2);
    if (this.order.indexOf(d.id) !== to) { this.order = moveCard(this.order, d.id, to); this.placeHand(); }
  }

  dragEnd(e, drop) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    if (!d.moving) return;
    this.cardEls.get(d.id).classList.remove('dragging');
    // uma carta pode ter entrado ou saído enquanto o jogador arrastava
    if (!drop) this.order = mergeOrder(d.before, this.order);
    else this.app.sfx('slide');
    this.placeHand();
  }

  onCardTap(id) {
    if (!this.canArrange) return;
    const g = this.view.game, legal = (this.view.you.canAct && g.legal) || {};
    if (this.mode === 'forge-pick' || (this.mode === 'give' && this.picked === id)) { this.aimCard(id); return; }
    if (this.picked === id && legal.discard && !this.mode) { this.discard(id); return; }
    if (legal.pass) this.chosen = toggleChosen(this.chosen, id, legal.pass);
    else this.picked = this.picked === id ? null : id;
    this.app.sfx('click');
    this.renderHand(this.view);
    this.renderActions(this.view);
    if (!this.mode) this.heedSentinel(this.view);
  }

  pass() { return this.act({ t: 'pass', cards: this.chosen }); }

  async discard(id) {
    const why = ((this.view.game.legal || {}).blocked || {})[id];
    if (why) { toast(BLOCKED[why].text, 'warn'); this.app.sfx('error'); return; }
    const r = await this.act({ t: 'discard', cardId: id });
    if (r.ok) this.picked = null;
  }

  organize() {
    const { groups } = this.view.game.hand;
    if (!groups) return;
    this.order = mergeOrder(groups.order, this.order);
    this.app.sfx('slide');
    this.placeHand();
  }

  // ---------------------------------------------------------------- botões
  renderActions(view) {
    this.renderAbilityButtons(view, this.abilitiesEl);
    if (view.you.spectating) { super.renderActions(view); return; } // barra e cartas de quem assiste
    this.handAreaEl.classList.remove('spec-overview');
    this.root.classList.remove('spectating', 'spec-overview');
    const g = view.game, legal = (view.you.canAct && view.status === 'playing' && g && g.legal) || {};
    const on = g && g.hand && view.status !== 'waiting' && view.status !== 'finished' ? actionList(g, legal, this) : [];
    if (!this.actBtns.knock.isConnected) clear(this.actionsEl).append(...Object.values(this.actBtns));
    for (const [id, el] of Object.entries(this.actBtns)) {
      const a = on.find((x) => x.id === id);
      el.classList.toggle('hidden', !a);
      if (!a) continue;
      if (el.textContent !== a.label) el.textContent = a.label;
      el.disabled = !!a.disabled;
    }
  }

  // ---------------------------------------------------------- fim da rodada
  renderCenter(view) {
    super.renderCenter(view);
    this.centerEl.classList.remove('round');
    const g = view.game, r = g && g.hand && g.hand.result;
    if (!r) return;
    if (view.status === 'finished') { // o resultado vem antes dos lugares
      if (Number.isInteger(g.winnerTeam)) this.centerEl.querySelector('.big-result').textContent = `🏆 ${this.statusText(view).replace('Fim de jogo: ', '').replace(/^./, (c) => c.toUpperCase())}`;
      this.centerEl.querySelector('.slots').before(this.centerEl.querySelector('.center-info'), this.meldsRow(view, r));
      return;
    }
    if (g.phase !== 'handOver' || view.status !== 'playing') return;
    this.centerEl.classList.add('show', 'round');
    // a mesa pode mudar durante a pausa (alguém entra para assistir): o painel refeito continua de onde a animação estava
    const round = `${view.id}:${g.handNo}`;
    if (this.roundKey !== round) { this.roundKey = round; this.roundAt = performance.now(); }
    this.centerEl.append(h('div.panel.round-box', { style: { animationDelay: `${Math.round(ROUND_WAIT - (performance.now() - this.roundAt))}ms` } },
      h('div.big-result', knockLine(r, (i) => this.resultName(view, i))),
      this.meldsRow(view, r), this.scoreChips(view)));
  }

  /** Os três jogos de quem bateu e a carta que sobrou. */
  meldsRow(view, r) {
    const img = (id) => h('img', { src: cardDataURL(id, { size: 'lg', deck: deckForSeat(view.seats[r.origins[id]]) }), alt: cardName(id), title: cardName(id) });
    return h('div.melds', r.melds.map((m) => h('div.meld', m.map(img))), r.discard ? h('div.meld.left-over', { title: 'Carta que sobrou' }, img(r.discard)) : null);
  }

  onEvents(events) {
    super.onEvents(events);
    if (events.some((e) => e.type === 'reshuffle')) toast('O monte acabou. O lixo foi embaralhado e virou o novo monte.');
  }
}

/** Sons das jogadas do Pife. */
export function pifeSounds(app, events) {
  const { you } = app.table;
  const me = you.spectating ? null : you.viewSeat;
  for (const ev of events) {
    switch (ev.type) {
      case 'deal': app.sfx('deal', { n: 18 }); break;
      case 'reshuffle': app.sfx('deal', { n: 6 }); break;
      case 'draw': case 'discard': app.sfx('slide'); break;
      case 'knock': app.sfx('slam', { intensity: 1.2 }); setTimeout(() => app.sfx('cheer'), 250); break;
      case 'handEnd': if (ev.winnerTeam === me) app.sfx('coin', { n: 4 }); break;
      case 'matchEnd': setTimeout(() => app.sfx(me === null || ev.winnerTeam === me ? 'win' : 'lose'), 1300); break;
      case 'timeout': app.sfx('error'); break;
      default: break;
    }
  }
}
