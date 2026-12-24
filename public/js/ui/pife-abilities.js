// Habilidades na mesa de Pife: botões, escolhas, plaquinhas e avisos. As jogadas e a mão ficam em pife.js.
// Os textos de cada habilidade vêm do servidor (catálogo), para nunca discordarem da regra.
import { h, clear, toast, button } from './dom.js';
import { portraitURL } from '../characters.js';
import { cardDataURL, cardName, deckForSeat, isSmoothDeck, SUIT_GLYPH } from '../cards-art.js';
import { abilityInfo, abilityIconURL } from '../abilities-art.js';
import { GameUI } from './game.js';
import { abilityLine, askLine, changeLine, effectChips, orderLabel, short, wetLine } from './pife-text.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
const SUITS = ['e', 'c', 'p', 'o'];
const RANK_TEXT = { T: '10' };
/** Habilidades em que a mão de quem usa também muda. */
const SWAPS = new Set(['maos_fantasmas', 'substituicao']);
const CHANGES_VICTIM = new Set([...SWAPS, 'gota_fogo']);
const FORGES = new Set(['moldar', 'falsificacao']);
/** O que aparece por cima da mão quando levam ou queimam uma carta minha. */
const GHOST = { gota_fogo: 'destroy-ghost.fogo', maos_fantasmas: 'steal-ghost' };

export class PifeAbilityUI extends GameUI {
  resetAbility() {
    this.abilityMode = null; // 'use' | 'order' | 'give' | 'forge-pick' | 'forge'
    this.activeAbility = null;
    this.aim = {}; // o que já foi escolhido: { target, cardId }
  }

  /** A habilidade está esperando uma carta da mão? ('give' | 'forge-pick') */
  get mode() { return this.abilityMode === 'give' || this.abilityMode === 'forge-pick' ? this.abilityMode : null; }

  ability(id) {
    const list = (this.app.catalog && this.app.catalog.pifeAbilities) || [];
    return list.find((a) => a.id === id) || { id, name: id, text: '' };
  }

  // ---------------------------------------------------------------- plaquinhas
  abilityChips(s) {
    const list = s.abilities || [];
    const passive = s.passive ? abilityInfo(this.app, s.passive) : null;
    if (!list.length && !passive) return null;
    const icon = (id, off) => h('img', { src: abilityIconURL(id, { gray: off, size: 16 }), alt: '' });
    return h('span.plate-abs',
      passive ? h('span.plate-ab.passive', { title: `${passive.name}: ${passive.short}` }, icon(s.passive, false)) : null,
      list.map(({ id, usesLeft, sealed }) => {
        const { name, text, per } = this.ability(id), off = sealed || !usesLeft;
        const state = sealed ? 'sem efeito: a Honestidade da Leni está na mesa' : usesLeft ? text : `já usada nesta ${per}`;
        return h('span.plate-ab' + (off ? '.cd' : '.ready') + (sealed ? '.sealed' : ''), { title: `${name}: ${state}` }, icon(id, off));
      }));
  }

  effects(view, seat, live) {
    if (!live || !view.game.hand.orders) return [];
    return effectChips(view.game.hand, seat, (i) => this.seatName(view, i))
      .map((c) => h(`span.plate-fx.${c.cls}`, { title: c.title }, h('b', c.text.split(' ')[0]), h('span', ` ${c.text.split(' ').slice(1).join(' ')}`)));
  }

  plateStatus(view, s, live) { return this.effects(view, s.index, live); }
  myPlateStatus() { return []; } // os meus ficam embaixo do aviso do topo, que aparece em qualquer tela

  renderMyEffects(view) {
    const g = view.game, live = !!(g && g.hand && view.status !== 'waiting' && g.phase !== 'matchOver');
    clear(this.myFxEl).append(...(Number.isInteger(view.you.viewSeat) ? this.effects(view, view.you.viewSeat, live) : []));
  }

  /** Cartas que o Relâmpago mostrou a todos (menos onde a mão inteira já está à vista). */
  plateExtras(view, s) {
    const h1 = view.game && view.game.hand;
    if (!h1 || view.game.phase !== 'playing' || (view.you.spectating && this.openHands(view)) || (h1.visions || []).some((v) => v.seat === s.index)) return null;
    const cards = (h1.shown || []).filter((x) => x.seat === s.index);
    return cards.length ? h('div.plate-vision.plate-shown', { title: 'Relâmpago: todos veem estas cartas da mão' }, cards.map((x) => this.cardImg(x.card, deckForSeat(view.seats[x.origin])))) : null;
  }

  cardImg(id, deck) {
    return h(isSmoothDeck(deck) ? 'img.smooth' : 'img', { src: cardDataURL(id, { size: 'lg', deck }), alt: cardName(id), title: cardName(id) });
  }

  // ---------------------------------------------------------------- botões
  /** Os botões são sempre os mesmos enquanto as habilidades forem as mesmas: refeitos, um clique se perderia. */
  renderAbilityButtons(view, box) {
    const g = view.game;
    const on = !view.you.spectating && view.you.canAct && g && g.hand && g.phase === 'playing' && view.status === 'playing';
    const list = on ? view.you.abilities || [] : [];
    const key = list.map((a) => a.id).join();
    if (key !== this.abKey) {
      this.abKey = key;
      this.abBtns = list.map(({ id }) => h('button.btn.ability.ab-' + id, { onclick: () => this.onAbilityClick(id) },
        h('img.ab-icon', { alt: '' }), h('span.ab-name', this.ability(id).name)));
      clear(box).append(...this.abBtns);
    }
    box.classList.toggle('hidden', !list.length);
    this.root.classList.toggle('has-abilities', !!(view.you.abilities || []).length);
    list.forEach((a, i) => {
      const el = this.abBtns[i], active = this.activeAbility === a.id;
      const src = abilityIconURL(a.id, { gray: !a.usable, size: 32 });
      if (el.firstChild.getAttribute('src') !== src) el.firstChild.src = src;
      for (const [cls, yes] of [['ready', a.usable && !active], ['on', active], ['used', !a.usesLeft], ['sealed', a.sealed], ['idle', !a.usable]]) el.classList.toggle(cls, !!yes);
      el.title = a.usable ? this.ability(a.id).text : a.reason;
      el.setAttribute('aria-label', `${this.ability(a.id).name}${a.usable ? '' : `, ${a.reason}`}`);
      el.setAttribute('aria-pressed', String(active));
    });
  }

  onAbilityClick(id) {
    const ab = (this.view.you.abilities || []).find((a) => a.id === id);
    const legal = this.view.game && this.view.game.legal;
    if (!ab || this.sending || (legal && legal.pick)) return; // com as 3 cartas abertas, primeiro a escolha
    this.app.sfx('click');
    const same = this.activeAbility === id;
    this.resetAbility();
    if (!same) {
      this.activeAbility = id;
      this.picked = null;
      const first = ab.ask[0];
      // sem poder usar agora, a janela só conta o que ela faz e por que não dá
      this.abilityMode = !ab.usable ? 'use' : first === 'give' ? 'give' : first === 'forge' ? 'forge-pick' : 'use';
    }
    this.refreshAbilityUI();
  }

  cancelAbility() {
    this.app.sfx('click');
    this.resetAbility();
    this.picked = null;
    this.refreshAbilityUI();
  }

  refreshAbilityUI() {
    const { view } = this;
    if (!view || !this.root) return;
    this.renderStatus(view);
    this.renderHand(view);
    this.renderActions(view);
    this.renderDecision(view);
  }

  /** A carta da mão que a habilidade pedia foi escolhida. */
  aimCard(cardId) {
    this.app.sfx('click');
    this.aim.cardId = cardId;
    this.picked = null;
    this.abilityMode = this.abilityMode === 'give' ? 'use' : 'forge';
    this.refreshAbilityUI();
  }

  aimTarget(target) {
    const ab = this.activeStatus(this.view);
    if (!ab) return;
    this.aim.target = target;
    if (!ab.ask.includes('order')) { this.useAbility({}); return; }
    this.app.sfx('click');
    this.abilityMode = 'order';
    this.refreshAbilityUI();
  }

  async useAbility(extra) {
    if (this.sending || !this.activeAbility) return;
    const before = { abilityMode: this.abilityMode, activeAbility: this.activeAbility, aim: this.aim };
    this.resetAbility();
    this.refreshAbilityUI();
    const r = await this.act({ t: 'ability', ability: before.activeAbility, ...before.aim, ...extra });
    // recusada (por exemplo, a carta moldada deixaria a batida pronta): volta para a mesma escolha
    if (!r.ok && this.root && !this.abilityMode) { Object.assign(this, before); this.syncAbility(this.view); this.refreshAbilityUI(); }
  }

  /** Mantém a escolha em andamento de acordo com o que o servidor diz que dá para fazer. */
  syncAbility(view) {
    this.tellChange(view);
    const ab = this.activeStatus(view), mine = (view.game && view.game.hand && view.game.hand.myCards) || [];
    if (!this.abilityMode) return;
    const lostCard = this.aim.cardId && !mine.includes(this.aim.cardId);
    const lostTarget = Number.isInteger(this.aim.target) && ab && !ab.targets.includes(this.aim.target);
    const choosing = this.abilityMode !== 'use' || this.aim.cardId;
    if (!ab || !view.you.canAct || view.status !== 'playing' || lostCard || lostTarget || (choosing && !ab.usable)) { this.resetAbility(); return; }
    // a janela estava só explicando e chegou a hora de usar: começa pela primeira escolha
    if (!choosing && ab.usable && ab.ask[0] === 'give') this.abilityMode = 'give';
    if (!choosing && ab.usable && ab.ask[0] === 'forge') this.abilityMode = 'forge-pick';
  }

  // ---------------------------------------------------------------- janelas
  renderDecision(view) {
    const g = view.game, h1 = g && g.hand, legal = (g && g.legal) || {};
    const ab = this.activeStatus(view);
    const picking = !!(h1 && view.status === 'playing' && view.you.canAct && legal.pick && h1.peek);
    const open = picking || (!!h1 && view.status === 'playing' && !!this.abilityMode && !!ab);
    // refazer a janela aberta engoliria um clique: só quando ela muda de verdade
    const key = !open ? '' : picking ? `pick:${h1.peek.cards}` : JSON.stringify([ab, this.abilityMode, this.aim]);
    if (key === this.panelKey) return;
    this.panelKey = key;
    clear(this.decisionEl);
    this.decisionEl.classList.toggle('show', open);
    this.decisionEl.classList.toggle('tall', open && !picking && this.abilityMode === 'forge');
    this.decisionEl.classList.toggle('hint', open && !picking && !!this.mode);
    if (!open) return;
    if (picking) this.pickPanel(view, h1.peek);
    else if (this.mode) this.panel(ab.id, null);
    else if (this.abilityMode === 'forge') this.forgePanel(ab);
    else if (this.abilityMode === 'order') this.orderPanel(view, ab);
    else this.usePanel(view, ab);
  }

  panel(id, ask, ...rest) {
    const { name, text } = this.ability(id);
    this.decisionEl.append(h('div.panel.decision-box.ability-choose.pf-choose.ab-' + id,
      h('div.dec-title', h('img.ab-icon', { src: abilityIconURL(id, { size: 32 }), alt: '' }), h('span', name)),
      h('div.dec-sub', text), ask ? h('div.pf-ask', ask) : null, rest));
  }

  cancelBtn(label = 'Cancelar') { return button(label, () => this.cancelAbility(), 'dark'); }

  usePanel(view, ab) {
    if (!ab.usable) { this.panel(ab.id, ab.reason, h('div.dec-btns', this.cancelBtn('Fechar'))); return; }
    const gives = this.aim.cardId ? `Você entrega ${short(this.aim.cardId)}. ` : '';
    if (!ab.ask.includes('target')) { this.panel(ab.id, null, h('div.dec-btns', button('Usar', () => this.useAbility({}), 'gold'), this.cancelBtn())); return; }
    const rivals = view.seats.filter((s) => s.kind !== 'empty' && s.index !== view.you.viewSeat);
    this.panel(ab.id, `${gives}Em quem?`,
      h('div.target-row', rivals.map((s) => {
        const free = ab.targets.includes(s.index);
        return h('button.target-btn', { disabled: !free, title: free ? s.name : `${s.name} já foi atacado nesta volta`, onclick: () => this.aimTarget(s.index) },
          h('img', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: '' }), h('span', s.name), free ? null : h('small', 'já atacado'));
      })),
      h('div.dec-btns', this.cancelBtn()));
  }

  orderPanel(view, ab) {
    const name = this.seatName(view, this.aim.target);
    const icon = { monte: '⬒', lixo: '⬓', devolver: '⮌' };
    this.panel(ab.id, `O que ${name} vai fazer na próxima vez?`,
      h('div.order-list', ab.orders.map((o) => h('button.order-btn', { onclick: () => this.useAbility({ order: o }) }, h('b', icon[o]), h('span', orderLabel(o))))),
      h('div.dec-btns', this.cancelBtn()));
  }

  /** As 52 cartas, um naipe por fileira (duas no celular). */
  forgePanel(ab) {
    const from = this.aim.cardId, now = from.slice(0, 2);
    const mine = new Set(this.view.game.hand.myCards.map((c) => c.slice(0, 2)));
    const cell = (k) => h('button.pf-kind.s-' + k[1] + (mine.has(k) ? '.owned' : ''), {
      disabled: k === now, 'aria-label': cardName(k), title: mine.has(k) ? `${cardName(k)} (você tem uma)` : cardName(k), onclick: () => this.useAbility({ toCard: k }),
    }, h('b', RANK_TEXT[k[0]] || k[0]), h('i', SUIT_GLYPH[k[1]]));
    this.panel(ab.id, `Em que carta ${short(from)} vai se transformar?`,
      h('div.pf-kinds', SUITS.map((s) => h('div.pf-suit', RANKS.map((r) => cell(r + s))))),
      h('div.dec-btns', button('Outra carta', () => { this.app.sfx('click'); this.aim = {}; this.abilityMode = 'forge-pick'; this.refreshAbilityUI(); }, 'dark'), this.cancelBtn()));
  }

  /** Carta na Manga e Extração Sombria: três cartas que só eu vejo. */
  pickPanel(view, peek) {
    const lixo = peek.from === 'lixo';
    const take = (cardId) => this.act({ t: 'pick', cardId });
    this.decisionEl.append(h('div.panel.decision-box.ability-choose.pf-choose.ab-' + (lixo ? 'extracao' : 'manga'),
      h('div.dec-title', h('img.ab-icon', { src: abilityIconURL(lixo ? 'extracao' : 'manga', { size: 32 }), alt: '' }), h('span', this.ability(lixo ? 'extracao' : 'manga').name)),
      h('div.dec-sub', `Fique com uma. ${lixo ? 'As outras continuam no lixo.' : 'As outras vão para o fundo do monte.'}`),
      h('div.pf-peek', peek.cards.map((id, i) => h('button.pf-peek-card', { 'aria-label': `Ficar com ${cardName(id)}`, onclick: () => take(id) }, this.cardImg(id, deckForSeat(view.seats[peek.origins[i]])))))));
  }

  // ---------------------------------------------------------------- avisos
  onAbilityEvent(view, ev) {
    const me = view.you.spectating ? null : view.you.viewSeat;
    const name = (i) => (i === me ? 'Você' : view.seats[i] ? view.seats[i].name : '?');
    const { name: ability } = this.ability(ev.ability);
    const line = abilityLine(ev, ability, name, me);
    const user = ev.reflected ? ev.reflected.by : ev.seat, victim = ev.reflected ? ev.seat : ev.target;
    const say = () => toast(line.text, line.kind, 3600 + line.text.length * 22);
    const changes = me !== null && ((CHANGES_VICTIM.has(ev.ability) && victim === me) || (SWAPS.has(ev.ability) && user === me) || (FORGES.has(ev.ability) && user === me));
    if (changes) this.watchHand(view, { kind: ev.ability, by: name(user), from: name(victim) }, ev.reflected ? null : say);
    const wet = ev.ability === 'cerveja' && me !== null && victim === me;
    if (wet) this.soaked = name(user);
    const picks = ev.seat === me && (ev.ability === 'manga' || ev.ability === 'extracao'); // a janela das 3 cartas já diz tudo
    if ((!changes && !wet && !picks) || ev.reflected) say();
  }

  /** Guarda a mão de agora: a mesa que chega logo depois mostra o que saiu e o que entrou. */
  watchHand(view, what, fallback) {
    const h1 = view.game && view.game.hand;
    this.change = h1 && h1.myCards ? { ...what, fallback, prev: h1.myCards.slice(), origins: h1.myOrigins.slice() } : null;
  }

  tellChange(view) {
    const c = this.change, h1 = view.game && view.game.hand;
    this.change = null;
    if (this.soaked && h1 && h1.myWet) toast(wetLine(this.soaked, h1.myWet), 'warn', 5200);
    this.soaked = null;
    if (!c || !h1 || !h1.myCards) return;
    const lost = c.prev.filter((x) => !h1.myCards.includes(x)), got = h1.myCards.filter((x) => !c.prev.includes(x));
    const text = changeLine(c, lost, got);
    if (!text) { if (c.fallback) c.fallback(); return; }
    toast(text, c.by === 'Você' ? 'success' : 'warn', 5600);
    this.order = this.order.map((id) => got[lost.indexOf(id)] || id); // a que chegou fica no lugar da que saiu
    if (GHOST[c.kind] && c.by !== 'Você' && lost[0]) this.ghost(GHOST[c.kind], lost[0], deckForSeat(view.seats[c.origins[c.prev.indexOf(lost[0])]]));
  }

  ghost(sel, card, deck) {
    const el = h('div.' + sel, this.cardImg(card, deck), sel === 'steal-ghost' ? h('img.sg-hand', { src: abilityIconURL('maos_fantasmas', { size: 64 }), alt: '' }) : null);
    this.root.append(el);
    setTimeout(() => el.remove(), 2050);
  }

  /** Sentinela Espectral: o grito quando a carta levantada daria a batida a alguém. */
  heedSentinel(view) {
    const h1 = view.game.hand;
    if (!this.picked || !h1.sentinel || !h1.sentinel.danger.includes(this.picked)) return;
    toast(`A Sentinela gritou! Se você descartar ${short(this.picked)}, alguém pode bater.`, 'error', 4200);
    this.app.sfx('ab_grito');
    this.app.scene.sentinelScream(view.you.viewSeat);
    this.root.classList.remove('sentinel-scream');
    void this.root.offsetWidth; // recomeça a animação
    this.root.classList.add('sentinel-scream');
    setTimeout(() => this.root && this.root.classList.remove('sentinel-scream'), 1500);
  }

  onEvents(events) {
    super.onEvents(events);
    const { view } = this;
    if (!view) return;
    const name = (i) => this.seatName(view, i);
    for (const ev of events) {
      if (ev.type === 'discard' && ev.swallowed) toast(`O descarte de ${name(ev.seat)} foi comido junto com o lixo.`);
      if (ev.type === 'passed' && !view.you.spectating && Number.isInteger(view.you.viewSeat)) this.watchHand(view, { kind: 'passou', by: 'Você', from: name((view.you.viewSeat - 1 + view.n) % view.n) }, null);
    }
  }
}
