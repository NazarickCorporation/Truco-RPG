// Interface da mesa (HUD) sobre a cena em primeira pessoa.
import { h, clear, add, modal, toast, button } from './dom.js';
import { CHARACTERS, portraitURL } from '../characters.js';
import { cardDataURL, cardName, nextRank, SUIT_GLYPH, SUIT_GLOW, ELEMENT_CSS, deckForSeat, isSmoothDeck, RANKS } from '../cards-art.js';
import { openRules, openSettings } from './screens.js';
import { abilityInfo, abilityIconURL } from '../abilities-art.js';

const BET_LABEL = { 3: 'TRUCO!', 6: 'SEIS!', 9: 'NOVE!', 12: 'DOZE!' };
/** Mãos adversárias que este jogador vê: a própria visão e, em dupla, a Clarividência do parceiro. */
const visionsOf = (h1) => (h1 ? h1.visions || (h1.vision ? [h1.vision] : []) : []);
// magias que destroem uma carta: como cada elemento é narrado
const DESTROY_TEXT = {
  fogo: { me: 'queimou', you: 'queimou', other: 'queimou com Gota de Fogo' },
  raio: { me: 'fulminou', you: 'fulminou', other: 'fulminou com Relâmpago' },
  gelo: { me: 'congelou e estilhaçou', you: 'congelou e estilhaçou', other: 'congelou com Fluxo de Gelo' },
};
const RANK_LABEL = { 4: '4', 5: '5', 6: '6', 7: '7', Q: 'Q (Dama)', J: 'J (Valete)', K: 'K (Rei)', A: 'Ás', 2: '2', 3: '3' };

export class GameUI {
  constructor(app) {
    this.app = app;
    this.root = null;
    this.covered = false;
    this.selected = null;
    this.handKey = '';
    this.unread = 0;
    this.chatOpen = false;
    this.bubbles = [];
    this.countdownUntil = 0;
    this.lastTick = 0;
    this.lastTurnKey = '';
    this.abilityMode = null; // null | 'target' | 'manga' | 'forge-pick' | 'forge'
    this.activeAbility = null;
    this.prevReady = null;
    this.mangaSwap = null;
    this.shuffleUntil = 0;
    this.prevReady = null;
    this.activeAbility = null;
  }

  mount() {
    const app = this.app;
    this.root = h('div#hud');
    this.scoreEl = h('div.panel.scoreboard');
    this.viraEl = h('div.vira-box');
    this.statusEl = h('div.status-banner');
    this.timerEl = h('div.timer-bar', h('div.timer-fill'));
    this.watchersEl = h('div.watchers-chip');
    this.platesEl = h('div.plates');
    this.bubblesEl = h('div.bubbles');
    this.handEl = h('div.hand');
    this.actionsEl = h('div.actions');
    this.centerEl = h('div.center-panel');
    this.decisionEl = h('div.decision');
    this.masterEl = h('div.master-bar');
    this.chatBadge = h('span.badge-count');
    this.chatBtn = h('button.icon-btn.chat-btn', { title: 'Conversa', 'aria-label': 'Abrir conversa', onclick: () => this.toggleChat() }, '💬', this.chatBadge);
    this.chatEl = this.buildChat();
    this.glareEl = h('div.blind-glare', h('div.bg-flare'), h('div.bg-label', 'OFUSCADO!'), h('div.bg-sub', 'Sua próxima carta sai às cegas'));
    add(this.root,
      h('div.hud-top',
        h('div.hud-left', this.scoreEl, this.viraEl),
        h('div.hud-center', this.statusEl, this.timerEl, this.watchersEl),
        h('div.hud-right',
          this.chatBtn,
          h('button.icon-btn', { title: 'Regras', 'aria-label': 'Regras', onclick: () => openRules(app) }, '?'),
          h('button.icon-btn', { title: 'Configurações', 'aria-label': 'Configurações', onclick: () => openSettings(app) }, '⚙'),
          h('button.icon-btn.leave', { title: 'Sair da mesa', 'aria-label': 'Sair da mesa', onclick: () => this.leave() }, '⏏'))),
      this.platesEl, this.bubblesEl, this.glareEl, this.centerEl, this.decisionEl,
      (this.handAreaEl = h('div.hand-area', this.actionsEl, this.handEl)),
      this.masterEl, this.chatEl);
    app.hudEl.append(this.root);
    this.raf = requestAnimationFrame(() => this.tick());
  }

  unmount() {
    cancelAnimationFrame(this.raf);
    if (this.root) this.root.remove();
    this.root = null;
    this.handKey = '';
    this.bubbles = [];
    this.abilityMode = null;
    this.prevReady = null;
    this.activeAbility = null;
  }

  // ----------------------------------------------------------------- utilidades
  seatName(view, i) {
    const s = view.seats[i];
    if (!s || s.kind === 'empty') return 'Lugar vago';
    if (view.you.viewSeat === i && view.you.seat === i) return 'Você';
    return s.name;
  }

  teamLabel(view, team) {
    const vs = view.you.viewSeat;
    if (vs !== null && vs !== undefined && view.you.role !== 'spectator' && view.you.role !== 'master') return team === vs % 2 ? 'NÓS' : 'ELES';
    return team === 0 ? 'EQUIPE A' : 'EQUIPE B';
  }

  teamNames(view, team) {
    return view.seats.filter((s) => s.team === team).map((s) => (s.kind === 'empty' ? 'vago' : this.seatName(view, s.index))).join(' & ');
  }

  // --------------------------------------------------------------------- update
  update(view) {
    if (!this.root) return;
    this.view = view;
    const g = view.game;
    this.syncAbility(view);
    this.syncSentinel(view);
    this.renderScore(view);
    this.renderVira(view);
    this.renderStatus(view);
    this.renderHand(view);
    this.renderActions(view);
    this.renderDecision(view);
    this.renderCenter(view);
    this.renderPlates(view);
    this.renderMaster(view);
    this.renderVision(view);
    this.renderBlind(view);
    // som de "sua vez"
    const myTurn = view.you.canAct && g && g.legal && (g.legal.play || g.legal.respond || g.legal.eleven);
    const key = myTurn ? `${g.handNo}:${g.hand && g.hand.trickNo}:${g.hand && g.hand.tricks[g.hand.trickNo].plays.length}:${g.legal.respond ? 'r' : ''}${g.legal.eleven ? 'e' : ''}` : '';
    if (myTurn && key !== this.lastTurnKey) this.app.sfx('turn');
    this.lastTurnKey = key;
    this.chatEl.classList.toggle('muted', !!view.you.muted);
  }

  renderScore(view) {
    const g = view.game;
    const score = g ? g.score : [0, 0];
    const vs = view.you.viewSeat ?? 0;
    const order = view.you.viewSeat !== null && view.you.viewSeat !== undefined ? [vs % 2, 1 - (vs % 2)] : [0, 1];
    const h1 = g && g.hand;
    const pips = (n) => h('div.pips', Array.from({ length: 12 }, (_, i) => h('i' + (i < n ? '.on' : ''))));
    const results = h1 ? h1.results : [];
    const myTeam = order[0];
    const tricks = h('div.tricks', h('span.lbl', 'Vazas'), [0, 1, 2].map((i) => {
      const r = results[i];
      const cls = r === undefined ? '' : r === 'tie' ? '.tie' : r === myTeam ? '.win' : '.lose';
      return h('i' + cls, r === 'tie' ? '=' : '');
    }));
    const value = h1 ? h1.value : 1;
    const special = h1 && h1.special === 'eleven' ? 'MÃO DE ONZE' : h1 && h1.special === 'iron' ? 'MÃO DE FERRO' : null;
    add(clear(this.scoreEl),
      order.map((team) => h('div.score-row' + (team === myTeam ? '.mine' : ''),
        h('div.score-team', h('span.tname', this.teamLabel(view, team)), h('span.tmembers', this.teamNames(view, team))),
        h('div.score-num', String(score[team])), pips(score[team]))),
      h('div.score-foot', h('span.value-badge.v' + value, special || `VALE ${value}`), tricks));
  }

  renderVira(view) {
    const h1 = view.game && view.game.hand;
    if (!h1 || view.status === 'waiting') { clear(this.viraEl); this.viraEl.classList.add('hidden'); return; }
    this.viraEl.classList.remove('hidden');
    // Sentinela Espectral: quem invocou (e o parceiro) vê o estado dela preso ao quadro da vira
    const sen = h1.sentinel && view.game.phase !== 'matchOver' ? h1.sentinel : null;
    // (o aviso de "sem saída" só aparece quando o grito acontece na tela, depois da invocação)
    const alert = !!sen && sen.alert && Date.now() >= (this.sentinelHold || 0);
    const key = `${h1.vira}|${h1.manilhaRank}|${h1.eaten ? h1.eaten.card : ''}|${sen ? `${sen.by}${alert}` : ''}`;
    if (this.viraEl.dataset.key === key) return;
    this.viraEl.dataset.key = key;
    this.viraEl.classList.toggle('no-vira', !h1.vira);
    const chip = sen ? h('div.sentinel-chip' + (alert ? '.alert' : ''), {
      title: alert ? 'A Sentinela Espectral gritou: não há como ganhar esta mão.' : 'A Sentinela Espectral está quieta: ainda há como ganhar esta mão.',
    }, h('img', { src: abilityIconURL('sentinela', { size: 16 }), alt: '' }), h('span', alert ? 'SEM SAÍDA!' : 'quieta')) : null;
    if (!h1.vira) {
      // Comer Vira: a Luci comeu a carta. Sem vira não há manilha nesta mão.
      const eater = h1.eaten && view.seats[h1.eaten.by] ? view.seats[h1.eaten.by].name : 'Luci';
      const what = h1.eaten ? `${eater} comeu a vira (${cardName(h1.eaten.card)})` : 'A vira foi comida';
      clear(this.viraEl).append(...[chip].filter(Boolean),
        h('div.vira-card.eaten', { title: what, 'aria-label': what }, h('i'), h('i'), h('i'), h('i'), h('i')),
        h('div.vira-info', h('div.vira-lbl', 'SEM VIRA'), h('div.manilha-lbl', 'Manilha'), h('div.manilha-val', 'nenhuma'),
          h('div.manilha-suits', { title: 'As cartas valem pela ordem comum; cartas iguais empatam' }, '3 › 2 › A … 4')));
      return;
    }
    clear(this.viraEl).append(...[chip].filter(Boolean),
      h('img.vira-card', { src: cardDataURL(h1.vira, { size: 'lg' }), alt: 'Vira: ' + cardName(h1.vira), title: 'Vira: ' + cardName(h1.vira) }),
      h('div.vira-info', h('div.vira-lbl', 'VIRA'), h('div.manilha-lbl', 'Manilha'), h('div.manilha-val', RANK_LABEL[h1.manilhaRank] || h1.manilhaRank),
        h('div.manilha-suits', '♣ ♥ ♠ ♦')));
  }

  /**
   * Sentinela Espectral: o servidor só manda (para quem invocou e para o parceiro) se ela está
   * em alerta e quantas vezes já gritou nesta mão. Cada grito novo dispara o aviso, o som e a cena.
   */
  syncSentinel(view) {
    const g = view.game;
    const h1 = g && g.hand;
    const s = h1 && h1.sentinel && view.status !== 'waiting' && g.phase !== 'matchOver' ? h1.sentinel : null;
    const key = s ? `${h1.no}:${s.by}` : '';
    const seen = this.sentinelSeen && this.sentinelSeen.key === key ? this.sentinelSeen.screams : 0;
    this.sentinelSeen = { key, screams: s ? s.screams : 0 };
    if (!s || !(s.screams > seen) || !s.alert) return;
    // se ela acabou de ser invocada, o grito espera a invocação terminar
    const wait = Math.max(0, (this.sentinelSummonAt || 0) + 1900 - Date.now());
    const vs = view.you.viewSeat;
    const owner = view.seats[s.by] ? view.seats[s.by].name : 'Meia Noite';
    clearTimeout(this.sentinelTimer);
    this.sentinelHold = Date.now() + wait;
    this.sentinelTimer = setTimeout(() => {
      if (!this.root) return;
      this.sentinelHold = 0;
      if (this.view) this.renderVira(this.view);
      toast(s.by === vs && !view.you.spectating ? 'A Sentinela gritou! Não há como ganhar esta mão.' : `A Sentinela de ${owner} gritou! Não há como ganhar esta mão.`, 'error', 6500);
      this.app.sfx('ab_grito');
      if (this.app.scene && this.app.scene.sentinelScream) this.app.scene.sentinelScream(s.by);
      this.root.classList.remove('sentinel-scream');
      void this.root.offsetWidth;
      this.root.classList.add('sentinel-scream');
      setTimeout(() => this.root && this.root.classList.remove('sentinel-scream'), 1500);
    }, wait);
  }

  statusText(view) {
    const g = view.game;
    if (view.status === 'waiting') {
      if (this.countdownUntil > Date.now()) return `A partida começa em ${Math.ceil((this.countdownUntil - Date.now()) / 1000)}...`;
      const free = view.seats.filter((s) => s.kind === 'empty').length;
      return free ? `Aguardando jogadores (${view.seats.length - free}/${view.seats.length})` : 'Aguardando o Mestre iniciar';
    }
    if (view.status === 'paused') return `⏸ ${view.pauseReason || 'Partida pausada.'}`;
    if (view.status === 'finished') {
      if (g && g.winnerTeam !== null && g.winnerTeam !== undefined) return `Fim de jogo — vitória de ${this.teamLabel(view, g.winnerTeam) === 'NÓS' ? 'vocês!' : this.teamNames(view, g.winnerTeam)}`;
      return 'Partida encerrada';
    }
    if (!g || !g.hand) return 'Embaralhando...';
    const h1 = g.hand;
    if (g.phase === 'handOver') return h1.result && h1.result.winnerTeam !== 'none' ? `${this.teamLabel(view, h1.result.winnerTeam)} +${h1.result.points}` : 'Mão empatada';
    if (g.phase === 'eleven') return `Mão de Onze: ${this.teamLabel(view, h1.elevenTeam)} decide${g.legal && g.legal.eleven ? ' — é com vocês!' : ''}`;
    if (h1.pending) {
      const asker = this.seatName(view, h1.pending.bySeat);
      if (g.legal && g.legal.respond) return `${asker} pediu ${BET_LABEL[h1.pending.proposed]} Responda!`;
      return `${asker} pediu ${BET_LABEL[h1.pending.proposed]} Aguardando resposta...`;
    }
    if (view.you.canAct && g.legal && g.legal.play) {
      if (this.abilityMode === 'manga') return 'Carta na Manga: escolha a carta que vai trocar';
      if (this.abilityMode === 'forge-pick') return this.activeAbility === 'falsificacao' ? 'Falsificação: escolha a carta que vai falsificar' : 'Moldar Sombras: escolha a carta que vai mudar de forma';
      if (this.abilityMode === 'forge') return this.activeAbility === 'falsificacao' ? 'Falsificação: escolha a carta falsa' : 'Moldar Sombras: escolha a nova forma';
      if (h1.forcedCard) return 'Persuadido! Sua carta mais forte sai virada';
      if (h1.blind) return 'Ofuscado! Escolha uma carta às cegas';
      return h1.special === 'iron' ? 'Sua vez! Escolha uma carta às cegas' : 'Sua vez!';
    }
    return `Vez de ${this.seatName(view, h1.turn)}`;
  }

  renderStatus(view) {
    this.statusEl.textContent = this.statusText(view);
    const mine = view.you.canAct && view.game && view.game.legal && (view.game.legal.play || view.game.legal.respond || view.game.legal.eleven);
    this.statusEl.classList.toggle('mine', !!mine);
    this.statusEl.classList.toggle('alert', !!(view.game && view.game.hand && view.game.hand.pending));
    // quem está jogando fica sabendo que há gente assistindo (e se ela vê as cartas)
    const n = view.spectators || 0;
    const showW = n > 0 && !view.you.spectating && (view.status === 'playing' || view.status === 'paused');
    this.watchersEl.classList.toggle('show', showW);
    this.watchersEl.textContent = showW ? `👁 ${n} assistindo${view.openCards ? ' (veem as cartas)' : ''}` : '';
    this.watchersEl.title = showW && view.openCards ? 'Nesta mesa, quem assiste vê as cartas de todos. O Mestre pode desligar isso no painel.' : '';
  }

  // ---------------------------------------------------------------- espectador
  /** Cartas abertas que o servidor mandou para o espectador (null se a mesa não permite). */
  openHands(view) {
    const sp = view.you.spectating ? view.spectate : null;
    return sp && sp.open && sp.hands ? sp : null;
  }

  async setPov(seat) {
    this.app.sfx('click');
    const r = await this.app.net.request({ t: 'pov', seat });
    if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); }
  }

  /** Barra do espectador: mesa inteira ou a perspectiva de um dos jogadores. */
  spectatorBar(view) {
    const pov = view.you.viewSeat;
    const whole = pov === null || pov === undefined;
    const open = !!(view.spectate && view.spectate.open);
    const seats = view.seats.filter((s) => s.kind !== 'empty');
    return h('div.spec-bar', { role: 'group', 'aria-label': 'Perspectiva do espectador' },
      h('span.spec-lbl', '👁 Assistindo'),
      h('button.spec-btn.whole' + (whole ? '.on' : ''), { 'aria-pressed': whole ? 'true' : 'false', title: open ? 'Ver todos os jogadores e as cartas de cada um' : 'Ver todos os jogadores', onclick: () => this.setPov(null) },
        h('span.spec-ico', { 'aria-hidden': 'true' }, '▦'), h('span.spec-name', 'Mesa inteira')),
      seats.map((s) => h('button.spec-btn.team' + s.team + (pov === s.index ? '.on' : ''), {
        'aria-pressed': pov === s.index ? 'true' : 'false', 'aria-label': `Perspectiva de ${s.name}`,
        title: open ? `Ver o jogo pelos olhos de ${s.name}, com as cartas na mão` : `Ver o jogo do lugar de ${s.name}`,
        onclick: () => this.setPov(s.index),
      }, h('img', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: '' }), h('span.spec-name', s.name))),
      open ? null : h('span.spec-note', { title: 'O Mestre desligou as cartas abertas para espectadores nesta mesa.' }, 'cartas fechadas'));
  }

  /** Telas estreitas: as mãos de todos num painel sobre a barra (as plaquinhas não cabem com as cartas). */
  spectatorHands(view, sp) {
    const acting = (view.actors && view.status === 'playing' && view.actors.seats) || [];
    return h('div.spec-hands', view.seats.filter((s) => s.kind !== 'empty').map((s) => h('div.sh-cell.team' + s.team + (acting.includes(s.index) ? '.acting' : ''),
      h('div.sh-name', s.name), this.openCardsRow(view, s.index, sp))));
  }

  /** Cartas de um jogador na plaquinha dele (visão da mesa inteira). */
  openCardsRow(view, seat, sp) {
    const h1 = view.game.hand;
    const mr = h1.manilhaRank;
    const cards = sp.hands[seat] || [];
    const deckOf = (i) => deckForSeat(view.seats[sp.origins && sp.origins[seat] && Number.isInteger(sp.origins[seat][i]) ? sp.origins[seat][i] : seat]);
    const forged = (id) => (sp.forged || []).find((f) => f.seat === seat && f.card === id);
    return h('div.plate-vision.plate-open',
      cards.length
        ? cards.map((id, i) => {
          const f = forged(id);
          const name = cardName(id, mr) + (f ? (f.kind === 'sombra' ? ' (moldada nas sombras)' : ' (falsificada)') : '');
          return h('span.po-card' + (id[0] === mr ? '.manilha' : '') + (f ? '.forged-' + f.kind : ''), { title: name },
            h(isSmoothDeck(deckOf(i)) ? 'img.smooth' : 'img', { src: cardDataURL(id, { size: 'lg', manilha: id[0] === mr, deck: deckOf(i) }), alt: name }));
        })
        : h('span.vp-empty', 'sem cartas'));
  }

  renderHand(view) {
    const g = view.game;
    const h1 = g && g.hand;
    const vs = view.you.viewSeat;
    const show = h1 && vs !== null && vs !== undefined && view.you.canAct !== undefined && g.phase !== 'matchOver' && view.status !== 'waiting';
    const legal = (g && g.legal) || {};
    let cards = [];
    let blind = false;
    if (show && view.you.canAct) {
      if (h1.myCards) cards = h1.myCards;
      else { blind = true; cards = Array.from({ length: h1.counts[vs] }, () => null); }
    } else if (show && h1.myCards) cards = h1.myCards; // Mestre assistindo bot que controla; espectador na perspectiva de um jogador
    // espectador na perspectiva de quem está ofuscado ou na Mão de Ferro: o jogador não vê as cartas, mas quem assiste vê
    const sp = this.openHands(view);
    let specHidden = false;
    if (show && view.you.spectating && !h1.myCards) {
      if (sp && sp.hands[vs]) { cards = sp.hands[vs]; specHidden = true; }
      else cards = Array.from({ length: h1.counts[vs] }, () => null); // mesa de cartas fechadas: só os versos
    }
    // cartas de sombra ou falsificadas: quem assiste com as cartas abertas vê todas; o jogador vê as que ele mesmo criou
    const myForged = (h1 && h1.myForged) || [];
    const specForged = (id) => (sp && sp.forged ? sp.forged.find((f) => f.seat === vs && f.card === id) : null) || myForged.find((f) => f.card === id) || null;
    const playable = !!(view.you.canAct && legal.play);
    const deck = vs !== null && vs !== undefined ? deckForSeat(view.seats[vs]) : 'normal';
    // cada carta com o verso de quem a recebeu na distribuição (muda depois de Pancada e Substituições)
    const origins = (h1 && h1.myOrigins && h1.myCards && h1.myOrigins.length === cards.length) ? h1.myOrigins
      : (specHidden && sp.origins && sp.origins[vs] && sp.origins[vs].length === cards.length ? sp.origins[vs] : null);
    const deckAt = (i) => (origins && Number.isInteger(origins[i]) ? deckForSeat(view.seats[origins[i]]) : deck);
    if (origins) this.lastOrigins = Object.fromEntries(cards.map((c, i) => [c, origins[i]]));
    const now = Date.now();
    const swap = this.mangaSwap && now < this.mangaSwap.until ? this.mangaSwap : null;
    const shuffling = now < this.shuffleUntil;
    const watchedBy = h1 && h1.watching ? h1.watching.find((w) => w.target === vs) : null;
    const watched = !!watchedBy;
    const picking = (this.abilityMode === 'manga' || this.abilityMode === 'forge-pick') && playable && !blind;
    const forced = h1 && h1.forcedCard;
    const morph = this.moldarSwap && now < this.moldarSwap.until ? this.moldarSwap : null;
    const subst = this.substSwap && now < this.substSwap.until ? (this.substSwap.cards || []).join('+') : '';
    // Mãos Fantasmas: cartas roubadas que continuam com o jogador até serem jogadas
    const ghosts = (h1 && h1.myGhosts) || [];
    const ghostIn = this.ghostIn && now < this.ghostIn.until ? this.ghostIn.card : null;
    // Extração Sombria: a carta de sombra que acabou de chegar
    const shadowIn = this.shadowIn && now < this.shadowIn.until ? this.shadowIn.card : null;
    const key = `${h1 ? h1.no : 0}|${cards.join(',')}|${ghosts.join('')}${ghostIn || ''}|${myForged.map((f) => f.card).join('')}${shadowIn || ''}|${blind}|${playable}|${this.covered}|${h1 && h1.manilhaRank}|${this.selected}|${deck}|${origins ? origins.join('') : ''}|${picking}|${swap ? swap.newCard : ''}|${shuffling}|${watched}|${!!(h1 && h1.blind)}|${subst}|${this.abilityMode}|${this.activeAbility}|${morph ? morph.newCard : ''}|${forced || ''}|${view.you.spectating ? `S${specHidden ? 1 : 0}${sp && sp.forged ? sp.forged.map((f) => f.seat + f.card).join('') : ''}` : ''}`;
    this.handAreaEl.classList.toggle('spectating', !!view.you.spectating);
    if (key === this.handKey) return;
    const isNewHand = !this.handKey.startsWith(`${h1 ? h1.no : 0}|`) && cards.length === 3 + ghosts.length && !ghostIn && !shadowIn;
    this.handKey = key;
    clear(this.handEl);
    // com cartas extras a mão passa de três: as cartas se sobrepõem para caber
    this.handEl.dataset.n = String(Math.min(9, cards.length));
    this.handEl.classList.toggle('playable', playable);
    this.handEl.classList.toggle('covered-mode', this.covered && legal.cover);
    this.handEl.classList.toggle('manga-pick', picking && this.abilityMode === 'manga');
    this.handEl.classList.toggle('moldar-pick', picking && this.abilityMode === 'forge-pick' && this.activeAbility === 'moldar');
    this.handEl.classList.toggle('forge-pick', picking && this.abilityMode === 'forge-pick' && this.activeAbility === 'falsificacao');
    this.handEl.classList.toggle('persuaded', !!forced);
    this.handEl.classList.toggle('shuffling', shuffling);
    this.handEl.classList.toggle('watched', watched && watchedBy.kind !== 'telepatia');
    this.handEl.classList.toggle('mind-read', watched && watchedBy.kind === 'telepatia');
    this.handEl.classList.toggle('blinded', !!(h1 && h1.blind) && !view.you.spectating);
    this.handEl.classList.toggle('spec-hand', !!view.you.spectating);
    cards.forEach((id, i) => {
      const manilha = id && h1 && id[0] === h1.manilhaRank;
      const label = id ? cardName(id, h1.manilhaRank) : `Carta oculta ${i + 1}`;
      const style = {};
      if (isNewHand) style.animationDelay = `${i * 0.12 + 0.2}s`;
      if (shuffling) style.animationDelay = `${i * 0.06}s`;
      const swapped = swap && id === swap.newCard && i === swap.index;
      const substIn = !!(this.substSwap && now < this.substSwap.until && (this.substSwap.cards || []).includes(id));
      const morphed = !!(morph && id === morph.newCard && i === morph.index);
      const cdeck = deckAt(i);
      if (cards.length >= 4) {
        const off = i - (cards.length - 1) / 2;
        style['--rot'] = `${(off * (cards.length >= 8 ? 2.6 : cards.length >= 6 ? 3.5 : 5)).toFixed(1)}deg`;
        style['--dy'] = `${Math.round(off * off * (cards.length >= 8 ? 1.5 : cards.length >= 6 ? 2.2 : 3.5))}px`;
      }
      if (cdeck === 'madeira') style['--glow'] = id ? SUIT_GLOW[id[1]].css : SUIT_GLOW.p.css;
      if (cdeck === 'elemental') style['--glow'] = id ? ELEMENT_CSS[id[1]] : ELEMENT_CSS.p;
      const el = h('button.hand-card.deck-' + cdeck + (cdeck !== deck ? '.foreign' : '') + (manilha ? '.manilha' : '') + (this.selected === i ? '.selected' : '') + (isNewHand && !shuffling ? '.deal-in' : '') + (swapped ? '.manga-in' : '') + (substIn ? '.subst-in' : '') + (morphed ? (morph.kind === 'falsificacao' ? '.forge-morph' : '.shadow-morph') : '') + (forced && id === forced ? '.forced' : '') + (id && ghosts.includes(id) ? '.ghost-card' : '') + (id && id === ghostIn ? '.ghost-in' : '') + (id && id === shadowIn ? '.shadow-in' : ''),
        { 'aria-label': label, title: label, disabled: !playable, onclick: () => this.onCardClick(i, id) },
        h('img', { src: cardDataURL(id, { size: 'lg', manilha, deck: cdeck }), alt: label, draggable: false }),
        manilha ? h('span.manilha-tag', id[1] === 'p' ? 'ZAP' : 'MANILHA') : null,
        id && ghosts.includes(id) ? h('span.ghost-tag', 'EXTRA') : null,
        id && specForged(id) ? h('span.forge-tag.' + specForged(id).kind, specForged(id).kind === 'sombra' ? 'SOMBRA' : 'FALSA') : null,
        blind ? h('span.blind-tag', '?') : null);
      for (const [k, v] of Object.entries(style)) el.style.setProperty(k.startsWith('--') ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v);
      this.handEl.append(el);
    });
    if (specHidden && cards.length) {
      this.handEl.append(h('div.spec-hidden-note', h1.special === 'iron' ? 'Mão de Ferro: o jogador não vê estas cartas' : 'Ofuscado: o jogador não vê estas cartas'));
    }
  }

  async onCardClick(i, id) {
    const view = this.view;
    const legal = (view.game && view.game.legal) || {};
    if (!legal.play) return;
    if (this.abilityMode === 'manga' && id) { this.useAbility({ cardId: id }); return; }
    if (this.abilityMode === 'forge-pick' && id) { this.forgeFrom = id; this.abilityMode = 'forge'; this.app.sfx('click'); this.refreshAbilityUI(); return; }
    if (this.app.settings.get().confirmPlay && this.selected !== i) {
      this.selected = i;
      this.app.sfx('click');
      this.renderHand(view);
      return;
    }
    this.selected = null;
    const covered = this.covered && legal.cover;
    const msg = id ? { t: 'play', cardId: id, covered } : { t: 'play', index: i, covered: false };
    const el = this.handEl.children[i];
    if (el) el.classList.add('playing');
    const r = await this.app.net.action(msg);
    this.covered = false;
    if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); this.handKey = ''; this.renderHand(this.view); }
  }

  renderActions(view) {
    const g = view.game;
    const legal = (view.you.canAct && g && g.legal) || {};
    clear(this.actionsEl);
    const overview = !!view.you.spectating && (view.you.viewSeat === null || view.you.viewSeat === undefined);
    this.handAreaEl.classList.toggle('spec-overview', overview);
    this.root.classList.toggle('spectating', !!view.you.spectating);
    this.root.classList.toggle('spec-overview', overview && (view.status === 'playing' || view.status === 'paused'));
    if (view.you.spectating && (view.status === 'playing' || view.status === 'paused')) {
      const sp = this.openHands(view);
      if (sp && overview && g && g.hand && g.phase !== 'matchOver') this.actionsEl.append(this.spectatorHands(view, sp));
      this.actionsEl.append(this.spectatorBar(view));
      return;
    }
    for (const b of this.abilityButtons(view)) this.actionsEl.append(b);
    if (legal.bet && view.status === 'playing' && !this.abilityMode) {
      this.actionsEl.append(h('button.btn.truco.lvl' + legal.bet, {
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          const r = await this.app.net.action({ t: 'bet' });
          if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); }
        },
      }, BET_LABEL[legal.bet]));
    }
    if (legal.cover && legal.play && !this.abilityMode) {
      this.actionsEl.append(h('button.btn.cover-toggle' + (this.covered ? '.on' : ''), {
        'aria-pressed': this.covered ? 'true' : 'false',
        onclick: () => { this.covered = !this.covered; this.app.sfx('click'); this.renderActions(view); this.handKey = ''; this.renderHand(view); },
      }, this.covered ? '🂠 Coberta: SIM' : '🂠 Jogar coberta'));
    } else if (this.covered && !legal.play) this.covered = false;
  }

  renderDecision(view) {
    const g = view.game;
    const legal = (view.you.canAct && g && g.legal) || {};
    const h1 = g && g.hand;
    clear(this.decisionEl);
    this.decisionEl.classList.remove('show');
    if (view.status !== 'playing' || !h1) return;
    if (this.abilityMode === 'target') { this.renderTargetChooser(view); return; }
    if (this.abilityMode === 'forge') { this.renderForge(view); return; }
    if (legal.respond && this.decisionHoldUntil && Date.now() < this.decisionHoldUntil) return;
    const act = async (msg, btn) => {
      for (const b of this.decisionEl.querySelectorAll('button')) b.disabled = true;
      const r = await this.app.net.action(msg);
      if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); for (const b of this.decisionEl.querySelectorAll('button')) b.disabled = false; }
      void btn;
    };
    if (legal.respond) {
      const p = h1.pending;
      const asker = this.seatName(view, p.bySeat);
      this.decisionEl.classList.add('show');
      this.decisionEl.append(h('div.panel.decision-box.lvl' + p.proposed,
        h('div.dec-title', `${asker} pediu ${BET_LABEL[p.proposed]}`),
        h('div.dec-sub', `Aceitando, a mão passa a valer ${p.proposed}. Correndo, ${this.teamLabel(view, p.byTeam) === 'ELES' ? 'eles levam' : 'a outra equipe leva'} ${p.prev} ponto${p.prev > 1 ? 's' : ''}.`),
        h('div.dec-btns',
          button('QUERO!', (e) => act({ t: 'respond', answer: 'accept' }, e.target), 'gold'),
          button('CORRER', (e) => act({ t: 'respond', answer: 'run' }, e.target), 'dark'),
          legal.respond.raiseTo ? button(BET_LABEL[legal.respond.raiseTo], (e) => act({ t: 'respond', answer: 'raise' }, e.target), 'truco lvl' + legal.respond.raiseTo) : null)));
    } else if (legal.eleven) {
      this.decisionEl.classList.add('show');
      const partner = h1.partnerCards && h1.partnerCards.length
        ? h('div.partner-cards', h('div.pc-lbl', 'Cartas do seu parceiro:'), h('div.pc-row', h1.partnerCards.map((id, i) => {
          const o = h1.partnerOrigins && Number.isInteger(h1.partnerOrigins[i]) ? h1.partnerOrigins[i] : (view.you.viewSeat + 2) % 4;
          const pd = deckForSeat(view.seats[o]);
          return h(isSmoothDeck(pd) ? 'img.smooth' : 'img', { src: cardDataURL(id, { size: 'lg', manilha: id[0] === h1.manilhaRank, deck: pd }), alt: cardName(id, h1.manilhaRank), title: cardName(id, h1.manilhaRank) });
        })))
        : null;
      this.decisionEl.append(h('div.panel.decision-box.eleven',
        h('div.dec-title', 'MÃO DE ONZE'),
        h('div.dec-sub', 'Sua equipe tem 11 pontos. Jogar: a mão vale 3 (sem truco). Correr: os adversários ganham 1 ponto.'),
        partner,
        h('div.dec-btns',
          button('JOGAR (vale 3)', (e) => act({ t: 'eleven', choice: 'play' }, e.target), 'gold'),
          button('CORRER (+1 pra eles)', (e) => act({ t: 'eleven', choice: 'run' }, e.target), 'dark'))));
    }
  }

  renderCenter(view) {
    clear(this.centerEl);
    this.centerEl.classList.remove('show');
    const app = this.app;
    const g = view.game;
    if (view.status === 'waiting' || view.status === 'finished') {
      this.centerEl.classList.add('show');
      const canSit = view.status !== 'playing' && !view.locked;
      const seatBox = (s) => h('div.seat-slot.team' + s.team + (view.you.seat === s.index ? '.me' : ''),
        h('div.slot-team', s.team === 0 ? 'Equipe A' : 'Equipe B'),
        s.kind === 'empty' ? h('div.slot-empty', '🪑') : h('img.slot-portrait', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: '' }),
        h('div.slot-name', s.kind === 'empty' ? 'Lugar vago' : this.seatName(view, s.index)),
        s.kind === 'bot' ? h('div.slot-tag', `Bot • ${difficultyLabel(s.difficulty)}`) : null,
        s.kind === 'empty' && canSit && view.you.role !== 'master' ? button('Sentar aqui', async () => {
          const r = view.you.seat === null || view.you.seat === undefined
            ? await app.net.request({ t: 'join', tableId: view.id, seat: s.index })
            : await app.net.request({ t: 'sit', seat: s.index });
          if (!r.ok) { toast(r.error, 'error'); app.sfx('error'); }
        }, 'small gold') : null);
      const last = view.results && view.results.length ? view.results[view.results.length - 1] : null;
      let info;
      if (view.status === 'finished') {
        const winners = g && g.winnerTeam !== null && g.winnerTeam !== undefined ? this.teamNames(view, g.winnerTeam) : null;
        info = h('div.center-info',
          winners ? h('div.big-result', `🏆 Vitória de ${winners}`) : h('div.big-result', 'Partida encerrada'),
          g ? h('div', `Placar final: ${g.score[0]} × ${g.score[1]}`) : null,
          h('div.small', view.autoStart ? 'Uma nova partida começa em instantes se todos continuarem sentados.' : 'Aguardando o Mestre iniciar uma nova partida.'));
      } else {
        info = h('div.center-info',
          h('div', this.countdownUntil > Date.now() ? 'Embaralhando as cartas...' : view.seats.some((s) => s.kind === 'empty') ? 'Esperando aventureiros ocuparem os lugares.' : view.autoStart ? 'Todos sentados! A partida vai começar.' : 'Todos sentados. O Mestre iniciará a partida.'),
          h('div.small', view.mode === '2v2' ? 'Parceiros sentam frente a frente (assentos alternados).' : 'Duelo de um contra um.'),
          last ? h('div.small', `Última partida: ${last.teams[last.winnerTeam].join(' & ')} venceram (${last.score[0]} × ${last.score[1]}).`) : null);
      }
      this.centerEl.append(h('div.panel.waiting-box',
        h('div.panel-title', view.name, h('span.badge.mode', view.mode)),
        h('div.slots.m' + view.n, view.seats.map(seatBox)),
        info,
        h('div.small.rules-name', view.rulesName),
        h('div.row-end', button('◀ Voltar ao lobby', () => this.leave(true), 'small'))));
    } else if (view.status === 'paused') {
      this.centerEl.classList.add('show', 'paused');
      this.centerEl.append(h('div.panel.paused-box', h('div.big-result', '⏸ Partida pausada'), h('div', view.pauseReason || '')));
    }
  }

  renderPlates(view) {
    clear(this.platesEl);
    this.plates = {};
    const g = view.game;
    const h1 = g && g.hand;
    // espectador vendo a mesa inteira: as cartas de cada um aparecem na plaquinha
    const sp = this.openHands(view);
    const overview = !!view.you.spectating && (view.you.viewSeat === null || view.you.viewSeat === undefined);
    const showOpen = !!(sp && overview && h1 && view.status !== 'waiting' && g.phase !== 'matchOver');
    for (const s of view.seats) {
      if (s.index === view.you.viewSeat || s.kind === 'empty') continue;
      const tags = [];
      if (s.kind === 'bot') tags.push(s.controller === 'master' ? 'Mestre' : `Bot ${difficultyLabel(s.difficulty)}`);
      if (s.kind === 'human' && !s.online) tags.push('desconectado');
      if (s.kind === 'human' && s.autopilot) tags.push('IA no lugar');
      if (h1 && view.status !== 'waiting' && h1.dealer === s.index) tags.push('pé');
      if (h1 && view.status !== 'waiting' && h1.mao === s.index) tags.push('mão');
      const blindedSeat = !!(h1 && h1.blinded && h1.blinded.includes(s.index) && view.status === 'playing');
      const watch = h1 && h1.watching ? h1.watching.find((w) => w.target === s.index) : null;
      const persuadedSeat = !!(h1 && h1.persuaded && h1.persuaded.includes(s.index) && view.status === 'playing');
      const status = [
        blindedSeat ? h('span.plate-fx.blind', { title: 'Ofuscado: a próxima carta sai às cegas' }, '✸ ofuscado') : null,
        watch ? (watch.kind === 'telepatia'
          ? h('span.plate-fx.mind', { title: 'A mente deste jogador está sendo lida' }, '◉ mente lida')
          : h('span.plate-fx.seen', { title: Number.isInteger(watch.ally) ? 'A dupla adversária está vendo as cartas deste jogador' : 'Alguém está vendo as cartas deste jogador' }, '◉ visto')) : null,
        persuadedSeat ? h('span.plate-fx.persuaded', { title: 'Persuadido: a próxima carta mais forte sai virada' }, '♪ persuadido') : null,
      ].filter(Boolean);
      const vision = (g && g.phase !== 'matchOver' && visionsOf(h1).find((x) => x.seat === s.index)) || null;
      const el = h('div.plate.team' + s.team + (s.kind === 'human' && !s.online ? '.offline' : '') + (blindedSeat ? '.is-blind' : '') + (vision ? (vision.kind === 'telepatia' ? '.has-vision.vision-mind' : '.has-vision') : ''),
        h('div.plate-name', this.abilityChips(s), s.name),
        tags.length ? h('div.plate-tags', tags.join(' • ')) : null,
        status.length ? h('div.plate-status', status) : null,
        vision ? this.visionCards(view, vision) : null,
        showOpen ? this.openCardsRow(view, s.index, sp) : null,
        h('div.plate-timer', h('i')));
      this.platesEl.append(el);
      this.plates[s.index] = el;
    }
    // minha plaquinha (canto inferior)
    if (view.you.viewSeat !== null && view.you.viewSeat !== undefined) {
      const s = view.seats[view.you.viewSeat];
      const tags = [];
      if (h1 && view.status !== 'waiting' && h1.dealer === s.index) tags.push('pé');
      if (h1 && view.status !== 'waiting' && h1.mao === s.index) tags.push('mão');
      if (view.you.autopilot) tags.push('IA jogando por você');
      if (h1 && h1.blind && view.status === 'playing') tags.push('ofuscado');
      if (view.you.spectating) {
        if (s.kind === 'bot') tags.unshift(s.controller === 'master' ? 'Mestre' : `Bot ${difficultyLabel(s.difficulty)}`);
        if (h1 && h1.persuaded && h1.persuaded.includes(s.index) && view.status === 'playing') tags.push('persuadido');
      }
      const label = view.you.spectating ? [this.abilityChips(s), `👁 ${s.name}`] : view.you.role === 'master-bot' ? `Mestre como ${s.name}` : 'Você';
      this.platesEl.append(h('div.plate.me.team' + s.team + (view.you.spectating ? '.pov' : ''), h('div.plate-name', label), tags.length ? h('div.plate-tags', tags.join(' • ')) : null));
    }
  }

  renderMaster(view) {
    clear(this.masterEl);
    const app = this.app;
    if (!app.isMaster) { this.masterEl.classList.add('hidden'); return; }
    this.masterEl.classList.remove('hidden');
    const adm = (op, extra = {}) => async () => {
      const r = await app.net.request({ t: 'admin', op, tableId: view.id, ...extra });
      if (!r.ok) { toast(r.error, 'error'); app.sfx('error'); }
    };
    const ctrl = view.you.controlledSeat;
    const bots = view.seats.filter((s) => s.kind === 'bot');
    const sel = h('select.select', { 'aria-label': 'Assumir bot' }, h('option', { value: '' }, 'Assumir bot...'), bots.map((b) => h('option', { value: b.index }, `${b.name} (assento ${b.index + 1})`)));
    sel.onchange = () => { if (sel.value !== '') adm('takeControl', { seat: +sel.value })(); };
    add(this.masterEl,
      h('span.mb-title', '⚜ Mestre'),
      ctrl !== null && ctrl !== undefined
        ? [h('span.mb-info', `Controlando ${view.seats[ctrl].name}`), button('Devolver à IA', adm('releaseControl', { seat: ctrl }), 'small gold'), button('Só assistir', adm('watch'), 'small')]
        : bots.length ? sel : null,
      view.status === 'playing' ? button('Pausar', adm('pause'), 'small') : null,
      view.status === 'paused' ? button('Retomar', adm('resume'), 'small gold') : null,
      view.status === 'waiting' || view.status === 'finished' ? button('Iniciar', adm('start'), 'small gold') : null,
      button('Painel', () => app.openAdmin(), 'small'));
  }

  // ----------------------------------------------------------------- eventos
  onEvents(events) {
    const view = this.view;
    for (const ev of events) {
      if (ev.type === 'say') this.bubble(ev.seat, ev.text, 'bot');
      else if (ev.type === 'countdown') { this.countdownUntil = Date.now() + ev.ms; }
      else if (ev.type === 'timeout' && view) toast(`O tempo acabou para ${this.seatName(view, ev.seat)} — a taverna jogou no lugar.`, 'warn');
      else if (ev.type === 'control' && view) toast(ev.controller === 'master' ? `O Mestre assumiu ${this.seatName(view, ev.seat)}.` : `${this.seatName(view, ev.seat)} voltou a jogar sozinho.`);
      else if (ev.type === 'paused') toast('Partida pausada pelo Mestre.', 'warn');
      else if (ev.type === 'resumed') toast('A partida foi retomada!', 'success');
      else if (ev.type === 'deal') { this.covered = false; this.selected = null; this.abilityMode = null; this.activeAbility = null; this.mangaSwap = null; this.substSwap = null; this.substPending = null; this.moldarSwap = null; }
      else if (ev.type === 'play' && ev.empty && view) toast(`${view.seats[ev.seat] ? view.seats[ev.seat].name : '?'} está sem cartas e passou a vez.`);
      else if (ev.type === 'ability' && view) this.onAbilityEvent(view, ev);
      else if (ev.type === 'bet') {
        // deixa o "TRUCO!" aparecer antes de abrir a resposta
        this.decisionHoldUntil = Date.now() + 1100;
        clearTimeout(this.decisionTimer);
        this.decisionTimer = setTimeout(() => { if (this.view) this.renderDecision(this.view); }, 1150);
      }
    }
  }

  // -------------------------------------------------------------- habilidades
  /** Ícones das habilidades de um assento, com a recarga. */
  abilityChips(s) {
    const list = s.abilities || [];
    const passive = s.passive ? abilityInfo(this.app, s.passive) : null;
    if (!list.length && !passive) return null;
    return h('span.plate-abs', passive ? h('span.plate-ab.passive', { title: `${passive.name} (passiva): ${passive.short.replace(/^Passiva: /, '')}` },
      h('img', { src: abilityIconURL(s.passive, { size: 16 }), alt: '' })) : null, list.map((a) => {
      const info = abilityInfo(this.app, a.id) || { name: a.id };
      const limited = a.usesLeft !== null && a.usesLeft !== undefined;
      const off = a.sealed || (limited ? a.usesLeft <= 0 : a.readyIn > 0);
      const title = a.sealed ? `${info.name} — sem efeito: a Honestidade da Leni está na mesa` : limited
        ? `${info.name} — ${a.usesLeft > 0 ? `${a.usesLeft} uso(s) restante(s) nesta partida` : 'usos esgotados nesta partida'}`
        : `${info.name}${off ? ` — recarrega em ${a.readyIn} mão(s)` : ' — pronta'}`;
      return h('span.plate-ab' + (off ? '.cd' : '.ready') + (limited ? '.limited' : '') + (a.sealed ? '.sealed' : ''), { title },
        h('img', { src: abilityIconURL(a.id, { gray: off, size: 16 }), alt: '' }),
        a.sealed ? null : limited ? h('b.uses', `×${a.usesLeft}`) : off ? h('b', String(a.readyIn)) : null);
    }));
  }

  /** Habilidade em andamento (a que o jogador acabou de escolher) ou a primeira. */
  activeStatus(view) {
    const list = (view && view.you.abilities) || [];
    return list.find((a) => a.id === this.activeAbility) || null;
  }

  /** Mantém o modo de habilidade coerente com o estado do servidor. */
  syncAbility(view) {
    const sp = this.substPending;
    const mine = view.game && view.game.hand && view.game.hand.myCards;
    if (sp && sp.prev && mine) {
      const lost = sp.prev.filter((c) => !mine.includes(c));
      const got = mine.filter((c) => !sp.prev.includes(c));
      if (sp.kind === 'cerveja' && lost.length) {
        this.substPending = null;
        this.soak(lost[0], sp);
      } else if (DESTROY_TEXT[sp.kind] && lost.length) {
        this.substPending = null;
        this.destroyed(lost[0], sp);
      } else if (sp.kind === 'roubo' && lost.length) {
        this.substPending = null;
        this.stolen(lost[0], sp);
      } else if (lost.length && got.length) {
        this.substPending = null;
        this.substSwap = { cards: got, until: Date.now() + 1800 };
        this.handKey = '';
        if (sp.kind === 'total') toast(`${sp.by} trocou todas as suas cartas pelas dela!`, 'warn', 4800);
        else toast(`${sp.by} levou seu ${cardName(lost[0], sp.mr)} e deixou ${cardName(got[0], sp.mr)}!`, 'warn', 4800);
      }
    }
    const act = this.activeStatus(view);
    if (this.abilityMode && !(act && act.usable && view.you.canAct)) { this.abilityMode = null; this.activeAbility = null; }
    if (this.abilityMode === 'forge' && !(mine && mine.includes(this.forgeFrom))) this.abilityMode = 'forge-pick';
    const prev = this.prevReady || {};
    const next = {};
    for (const a of view.you.abilities || []) {
      next[a.id] = a.readyIn;
      if (prev[a.id] > 0 && a.readyIn === 0 && view.status === 'playing') {
        toast(`${(abilityInfo(this.app, a.id) || a).name} está pronta!`, 'success');
        this.app.sfx('ab_ready');
      }
    }
    this.prevReady = next;
  }

  abilityButtons(view) {
    const list = view.you.abilities || [];
    if (!list.length || !view.you.canAct || (view.status !== 'playing' && view.status !== 'paused')) return [];
    const g = view.game;
    if (!g || !g.hand || g.phase === 'matchOver') return [];
    return list
      .filter((ab) => !this.abilityMode || ab.id === this.activeAbility)
      .map((ab) => {
        const info = abilityInfo(this.app, ab.id) || { name: ab.name, short: '', cooldown: ab.cooldown };
        const cd = ab.readyIn > 0;
        const on = !!this.abilityMode;
        const limited = !!ab.uses;
        const total = limited ? ab.uses : info.cooldown || ab.cooldown || 3;
        // recarga: os tracinhos enchem até ficar pronta; usos: um tracinho aceso por uso que resta
        const lit = limited ? ab.usesLeft : total - ab.readyIn;
        return h('button.btn.ability.ab-' + ab.id + (ab.usable ? '.ready' : '') + (cd ? '.cooling' : '') + (on ? '.on' : '') + (ab.sealed ? '.sealed' : ''), {
          title: on ? 'Cancelar' : ab.usable ? `${info.name}: ${info.short}` : `${info.name} — ${ab.reason || 'indisponível'}`,
          'aria-label': on ? `Cancelar ${info.name}` : `Usar ${info.name}`,
          disabled: !ab.usable && !on,
          onclick: () => this.onAbilityClick(ab.id),
        },
        h('img.ab-icon', { src: abilityIconURL(ab.id, { gray: !ab.usable && !on, size: 32 }), alt: '' }),
        ab.sealed ? h('img.ab-seal', { src: abilityIconURL('honestidade', { size: 16 }), alt: '', title: 'Honestidade: com a Leni na mesa, nenhuma habilidade funciona' }) : null,
        h('span.ab-text',
          h('span.ab-name', on ? 'Cancelar' : info.name),
          h('span.ab-pips' + (limited ? '.uses' : '') + (total > 6 ? '.many' : ''), { 'aria-hidden': 'true', title: limited ? `${ab.usesLeft} de ${ab.uses} usos nesta partida` : null },
            Array.from({ length: total }, (_, i) => h('i' + (i < lit ? '.on' : ''))))),
        limited ? h('span.ab-cd.uses', { title: `${ab.usesLeft} de ${ab.uses} usos nesta partida` }, `×${ab.usesLeft}`)
          : cd ? h('span.ab-cd', { title: `Recarrega em ${ab.readyIn} mão(s)` }, String(ab.readyIn)) : null);
      });
  }

  refreshAbilityUI() {
    if (!this.view) return;
    this.handKey = '';
    this.renderStatus(this.view);
    this.renderActions(this.view);
    this.renderHand(this.view);
    this.renderDecision(this.view);
  }

  cancelAbility() {
    this.abilityMode = null;
    this.activeAbility = null;
    this.refreshAbilityUI();
  }

  onAbilityClick(id) {
    const view = this.view;
    const ab = view && (view.you.abilities || []).find((a) => a.id === id);
    if (!ab) return;
    if (this.abilityMode) { this.app.sfx('click'); this.cancelAbility(); return; }
    if (!ab.usable) { toast(ab.reason || 'Habilidade indisponível.', 'warn'); this.app.sfx('error'); return; }
    this.app.sfx('click');
    this.activeAbility = id;
    if (id === 'manga') { this.abilityMode = 'manga'; this.selected = null; this.covered = false; this.refreshAbilityUI(); return; }
    if (id === 'moldar' || id === 'falsificacao') { this.abilityMode = 'forge-pick'; this.selected = null; this.covered = false; this.refreshAbilityUI(); return; }
    if (ab.targets && ab.targets.length > 1) { this.abilityMode = 'target'; this.refreshAbilityUI(); return; }
    this.useAbility({});
  }

  /** Moldar Sombras / Falsificação: todas as 40 cartas, da mais forte (manilhas) à mais fraca. */
  renderForge(view) {
    const h1 = view.game.hand;
    const mr = h1.manilhaRank;
    const mine = h1.myCards || [];
    const from = this.forgeFrom;
    const id = this.activeAbility;
    const vs = view.you.viewSeat;
    const deck = vs !== null && vs !== undefined ? deckForSeat(view.seats[vs]) : 'normal';
    const order = [...(mr ? [mr] : []), ...RANKS.slice().reverse().filter((r) => r !== mr)]; // sem vira não há coluna de manilhas
    const suits = ['p', 'c', 'e', 'o']; // Zap, Copas, Espadilha, Pica-fumo
    const cols = order.map((r) => h('div.forge-col' + (r === mr ? '.manilha' : ''), suits.map((su) => {
      const cid = r + su;
      const owned = mine.includes(cid);
      return h('button.forge-card', {
        disabled: owned,
        title: owned ? `${cardName(cid, mr)} (já está na sua mão)` : cardName(cid, mr),
        'aria-label': cardName(cid, mr),
        onclick: () => this.useAbility({ cardId: from, toCard: cid }),
      }, h(isSmoothDeck(deck) ? 'img.smooth' : 'img', { src: cardDataURL(cid, { size: 'lg', manilha: r === mr, deck }), alt: '' }));
    })));
    const info = abilityInfo(this.app, id);
    this.decisionEl.classList.add('show');
    this.decisionEl.append(h('div.panel.decision-box.forge-box.forge-' + id,
      h('div.dec-title', h('img.ab-icon', { src: abilityIconURL(id, { size: 32 }), alt: '' }), ' ', info.name),
      h('div.dec-sub', id === 'falsificacao' ? `Como o ${cardName(from, mr)} vai ser falsificado?` : `Em que carta o ${cardName(from, mr)} vai se transformar?`),
      h('div.forge-hint', h('span', '◀ mais fortes'), h('span', 'mais fracas ▶')),
      h('div.forge-grid', cols),
      h('div.dec-btns',
        button('Outra carta', () => { this.abilityMode = 'forge-pick'; this.refreshAbilityUI(); }, 'dark'),
        button('Cancelar', () => this.cancelAbility(), 'dark'))));
  }

  renderTargetChooser(view) {
    const ab = this.activeStatus(view);
    if (!ab) return;
    const info = abilityInfo(this.app, ab.id);
    const targets = (ab.targets || []).map((i) => view.seats[i]).filter(Boolean);
    const ask = {
      clarividencia: 'De qual adversário você quer ver as cartas?',
      telepatia: 'De qual adversário você quer ler a mente?',
      reflexao: 'Qual adversário será ofuscado?',
      substituicao: 'De qual adversário você quer a melhor carta?',
      substituicao_total: 'Com qual adversário você quer trocar todas as cartas?',
      persuasao: 'Qual adversário você quer persuadir?',
      cerveja: 'Em qual adversário você vai derramar a cerveja?',
      maos_fantasmas: 'De qual adversário as Mãos Fantasmas vão roubar?',
      gota_fogo: 'Em qual adversário cai a Gota de Fogo?',
      relampago: 'Em qual adversário cai o Relâmpago?',
      fluxo_gelo: 'Em qual adversário vai o Fluxo de Gelo?',
    }[ab.id] || 'Escolha o alvo.';
    this.decisionEl.classList.add('show');
    this.decisionEl.append(h('div.panel.decision-box.ability-choose.ab-' + ab.id,
      h('div.dec-title', h('img.ab-icon', { src: abilityIconURL(ab.id, { size: 32 }), alt: '' }), ' ', info.name),
      h('div.dec-sub', ask),
      h('div.target-row', targets.map((s) => h('button.target-btn', { onclick: () => this.useAbility({ target: s.index }) },
        h('img', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: '' }),
        h('span', s.name)))),
      h('div.dec-btns', button('Cancelar', () => this.cancelAbility(), 'dark'))));
  }

  /** Efeito na carta da própria mão (posição do elemento na tela). */
  burstOnHandCard(index, kind, ringColor) {
    requestAnimationFrame(() => {
      const el = this.handEl.children[index];
      const sc = this.app.scene;
      if (!el || !sc) return;
      const rc = el.getBoundingClientRect();
      const x = (rc.left + rc.width / 2) * sc.dpr, y = (rc.top + rc.height / 2) * sc.dpr;
      sc.fx.burst(x, y, 55, kind, sc.u);
      sc.fx.ring(x, y, { color: ringColor, radius: rc.width * sc.dpr * 0.8, dur: 0.65, u: sc.u, squash: 1 });
    });
  }

  async useAbility(params) {
    const view = this.view;
    const id = this.activeAbility || (params && params.ability) || ((view && view.you.abilities && view.you.abilities[0]) || {}).id;
    if (!view || !id) return;
    this.abilityMode = null;
    this.activeAbility = null;
    this.refreshAbilityUI();
    const r = await this.app.net.action({ t: 'ability', ability: id, ...params });
    if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); this.refreshAbilityUI(); return; }
    const d = r.data || {};
    const mr = view.game && view.game.hand ? view.game.hand.manilhaRank : null;
    const who = d.target !== undefined && view.seats[d.target] ? view.seats[d.target].name : 'o adversário';
    if (id === 'substituicao') {
      if (d.swapped) {
        this.substSwap = { cards: [d.got], until: Date.now() + 1800 };
        this.handKey = '';
        toast(`Substituição: ${cardName(d.gave, mr)} foi para ${who} e ${cardName(d.got, mr)} veio para a mão.`, 'success', 4500);
      } else toast(`${who} não tinha nenhuma carta melhor. Nada foi trocado.`, 'warn', 4200);
    }
    if (id === 'substituicao_total' && d.got) {
      this.substSwap = { cards: d.got, until: Date.now() + 1800 };
      this.handKey = '';
      toast(`Substituição Total: agora as cartas de ${who} são suas.`, 'success', 4500);
    }
    if ((id === 'moldar' || id === 'falsificacao') && d.newCard) {
      this.moldarSwap = { ...d, kind: id, until: Date.now() + 1500 };
      toast(id === 'moldar'
        ? `O ${cardName(d.oldCard, mr)} se desfez em sombra e virou ${cardName(d.newCard, mr)}.`
        : `Falsificado: o ${cardName(d.oldCard, mr)} agora passa por ${cardName(d.newCard, mr)}.`, 'success', 4500);
      this.handKey = '';
      if (this.view) this.renderHand(this.view);
      if (id === 'moldar') this.burstOnHandCard(d.index, 'shadow', '#a898ff');
      else this.burstOnHandCard(d.index, 'spark', '#ffd24a');
    }
    if (id === 'extracao' && d.card) {
      const tier = { fraca: 'fraca', media: 'média', forte: 'forte' }[d.tier] || d.tier;
      this.shadowIn = { card: d.card, until: Date.now() + 1500 };
      toast(`Extração Sombria: a sombra do ${cardName(d.card, mr)} (carta ${tier}) agora é uma carta extra na sua mão.`, 'success', 5200);
      this.handKey = '';
      if (this.view) this.renderHand(this.view);
      setTimeout(() => this.burstOnHandCard(d.index, 'shadow', '#a898ff'), 650);
      setTimeout(() => { this.handKey = ''; if (this.view) this.renderHand(this.view); }, 1550);
    }
    if (id === 'maos_fantasmas') {
      if (d.card) {
        this.ghostIn = { card: d.card, until: Date.now() + 1900 };
        toast(`Você roubou o ${cardName(d.card, mr)} de ${who}. Carta extra: fica com você até ser jogada.`, 'success', 5200);
        this.handKey = '';
        if (this.view) this.renderHand(this.view);
        setTimeout(() => this.burstOnHandCard(d.index, 'spectral', '#8ff0dc'), 900);
        setTimeout(() => { this.handKey = ''; if (this.view) this.renderHand(this.view); }, 1950);
      } else toast(`As Mãos Fantasmas pegaram uma cópia de carta que você já tem: ela se desfez no caminho.`, 'warn', 5000);
    }
    if (id === 'manga' && d.newCard) {
      this.mangaSwap = { ...d, until: Date.now() + 1600 };
      toast(`Carta na Manga: ${cardName(d.oldCard, mr)} → ${cardName(d.newCard, mr)}`, 'success', 4200);
      this.handKey = '';
      if (this.view) this.renderHand(this.view);
      this.burstOnHandCard(d.index, 'arcane', '#d79bff');
    }
  }

  /** Cerveja derramada na minha carta: a carta encharcada cai e some. */
  soak(card, sp) {
    toast(`${sp.by} derramou cerveja no seu ${cardName(card, sp.mr)}! Você ficou com uma carta a menos.`, 'warn', 5000);
    const vs = this.view && this.view.you.viewSeat;
    const o = this.lastOrigins && Number.isInteger(this.lastOrigins[card]) ? this.lastOrigins[card] : vs;
    const deck = o !== null && o !== undefined ? deckForSeat(this.view.seats[o]) : 'normal';
    const ghost = h('img.soaked-ghost', { src: cardDataURL(card, { size: 'lg', deck }), alt: '' });
    this.root.append(ghost);
    setTimeout(() => ghost.remove(), 2200);
  }

  /** Magias da Elsa na minha carta: ela queima, é fulminada ou congela e some. */
  destroyed(card, sp) {
    const t = DESTROY_TEXT[sp.kind];
    toast(`${sp.by} ${t.me} o seu ${cardName(card, sp.mr)}! Você ficou com uma carta a menos.`, 'warn', 5000);
    const vs = this.view && this.view.you.viewSeat;
    const o = this.lastOrigins && Number.isInteger(this.lastOrigins[card]) ? this.lastOrigins[card] : vs;
    const deck = o !== null && o !== undefined ? deckForSeat(this.view.seats[o]) : 'normal';
    const ghost = h('div.destroy-ghost.' + sp.kind, h('img', { src: cardDataURL(card, { size: 'lg', deck }), alt: '' }));
    this.root.append(ghost);
    setTimeout(() => ghost.remove(), 2000);
  }

  /** Mãos Fantasmas na minha carta: duas mãos espectrais a levam embora. */
  stolen(card, sp) {
    toast(`${sp.by} roubou o seu ${cardName(card, sp.mr)} com as Mãos Fantasmas! Você ficou com uma carta a menos.`, 'warn', 5200);
    const vs = this.view && this.view.you.viewSeat;
    const o = this.lastOrigins && Number.isInteger(this.lastOrigins[card]) ? this.lastOrigins[card] : vs;
    const deck = o !== null && o !== undefined ? deckForSeat(this.view.seats[o]) : 'normal';
    const ghost = h('div.steal-ghost', h('img', { src: cardDataURL(card, { size: 'lg', deck }), alt: '' }), h('img.sg-hand', { src: abilityIconURL('maos_fantasmas', { size: 64 }), alt: '' }));
    this.root.append(ghost);
    setTimeout(() => ghost.remove(), 2100);
  }

  onAbilityEvent(view, ev) {
    const vs = view.you.spectating ? null : view.you.viewSeat; // para quem assiste, tudo é narrado em terceira pessoa
    const mine = vs !== null && vs !== undefined && ev.seat === vs;
    const who = view.seats[ev.seat] ? view.seats[ev.seat].name : '?';
    const target = ev.target !== undefined && ev.target !== null && view.seats[ev.target] ? view.seats[ev.target].name : '';
    const targetMe = vs !== null && vs !== undefined && ev.target === vs;
    const h1 = view.game && view.game.hand;
    const pending = (kind) => {
      this.substPending = { kind, by: who, prev: h1 && h1.myCards ? h1.myCards.slice() : null, mr: h1 ? h1.manilhaRank : null };
      return !!this.substPending.prev;
    };
    switch (ev.ability) {
      case 'clarividencia':
      case 'telepatia': {
        const tele = ev.ability === 'telepatia';
        // em dupla, a Clarividência mostra as cartas do alvo também ao parceiro de quem usou
        const ally = !tele && Number.isInteger(ev.ally) && view.seats[ev.ally] ? view.seats[ev.ally] : null;
        const allyMe = !!ally && vs !== null && vs !== undefined && ev.ally === vs;
        if (targetMe) toast(tele ? `${who} está lendo a sua mente: ela vê as suas cartas!` : ally ? `${who} está vendo as suas cartas, e ${ally.name} também!` : `${who} está vendo as suas cartas!`, 'warn', 4600);
        else if (mine) toast(tele ? `Você lê a mente de ${target}.` : ally ? `Seus olhos brilham: você e ${ally.name} veem as cartas de ${target}.` : `Seus olhos brilham: você vê as cartas de ${target}.`, 'success', ally ? 4600 : undefined);
        else if (allyMe) toast(`${who} usou Clarividência em ${target}: você também vê as cartas!`, 'success', 4800);
        else toast(tele ? `${who} leu a mente de ${target}.` : ally ? `${who} usou Clarividência em ${target}. ${ally.name} também vê as cartas.` : `${who} usou Clarividência em ${target}.`);
        break;
      }
      case 'sentinela': {
        const partner = view.n === 4 && vs !== null && vs !== undefined && ev.seat === (vs + 2) % 4;
        this.sentinelSummonAt = Date.now();
        if (mine) toast('A Sentinela Espectral está vigiando. Se ela gritar, não há como ganhar esta mão; se ficar quieta, há chance.', 'success', 6000);
        else if (partner) toast(`${who} invocou a Sentinela Espectral. Você também ouve o grito dela.`, 'success', 5200);
        else toast(`${who} invocou a Sentinela Espectral.`);
        break;
      }
      case 'maos_fantasmas': {
        const none = ev.left === 0 ? ' Não sobrou nenhuma carta!' : '';
        if (targetMe) { if (!pending('roubo')) toast(`${who} roubou uma carta sua com as Mãos Fantasmas!${none}`, 'warn', 4800); }
        else if (!mine) toast(`${who} roubou uma carta de ${target} com as Mãos Fantasmas.${none}`, 'info', 4400);
        break;
      }
      case 'comer_vira': {
        toast(`${mine ? 'Você comeu a vira' : `${who} comeu a vira`} (${cardName(ev.eaten)}). Até o fim desta mão não há manilha: as cartas valem do 3 ao 4.`, 'warn', 5800);
        this.viraEl.classList.remove('chomped');
        void this.viraEl.offsetWidth;
        this.viraEl.classList.add('chomped');
        setTimeout(() => this.viraEl.classList.remove('chomped'), 1400);
        break;
      }
      case 'reflexao':
        if (targetMe) toast('Você foi ofuscado! Sua próxima carta será jogada às cegas.', 'warn', 4800);
        else toast(`${mine ? 'Você ofuscou' : `${who} ofuscou`} ${target}!`, mine ? 'success' : 'info');
        break;
      case 'pancada':
        this.shuffleUntil = Date.now() + 1500;
        this.handKey = '';
        setTimeout(() => { this.handKey = ''; if (this.view) this.renderHand(this.view); }, 1550);
        toast(mine ? 'PANCADA! Todas as cartas foram embaralhadas.' : `${who} bateu na mesa! As cartas de todos foram embaralhadas.`, 'warn', 4200);
        break;
      case 'pancada_rapida':
        // supervelocidade: a mão já volta embaralhada em menos de um segundo
        this.shuffleUntil = Date.now() + 650;
        this.handKey = '';
        this.handEl.classList.add('fast');
        setTimeout(() => { this.handKey = ''; this.handEl.classList.remove('fast'); if (this.view) this.renderHand(this.view); }, 700);
        toast(mine ? 'PANCADA RÁPIDA! As cartas já foram embaralhadas.' : `${who} bateu na mesa num piscar de olhos! As cartas de todos foram embaralhadas.`, 'warn', 4200);
        break;
      case 'troca_rapida': {
        const rank = RANK_LABEL[ev.manilhaRank] || ev.manilhaRank;
        const what = ev.changed ? `A manilha agora é ${rank}.` : `A manilha continua sendo ${rank}.`;
        toast(`${mine ? 'Troca Rápida: você trocou a vira' : `${who} trocou a vira`} por ${cardName(ev.vira)}. ${what}`, ev.changed ? 'warn' : 'info', 5200);
        this.viraEl.classList.remove('swapped');
        void this.viraEl.offsetWidth; // reinicia a animação
        this.viraEl.classList.add('swapped');
        setTimeout(() => this.viraEl.classList.remove('swapped'), 1300);
        break;
      }
      case 'gota_fogo':
      case 'relampago':
      case 'fluxo_gelo': {
        const t = DESTROY_TEXT[ev.element] || DESTROY_TEXT.fogo;
        const name = (abilityInfo(this.app, ev.ability) || { name: ev.ability }).name;
        const none = ev.left === 0 ? ' Não sobrou nenhuma carta!' : '';
        if (targetMe) { if (!pending(ev.element)) toast(`${who} ${t.me} uma carta sua com ${name}!${none}`, 'warn', 4800); }
        else toast(`${mine ? `${name}: você ${t.you}` : `${who} ${t.other}`} uma carta de ${target}.${none}`, mine ? 'success' : 'info', 4400);
        break;
      }
      case 'manga':
        if (!mine) toast(`${who} puxou uma carta da manga!`);
        break;
      case 'moldar':
        if (!mine) toast(`${who} moldou uma de suas cartas nas sombras!`, 'warn', 4000);
        break;
      case 'extracao':
        if (!mine) toast(`${who} extraiu a sombra de uma carta da mesa e ficou com uma carta a mais.`, 'warn', 4400);
        break;
      case 'falsificacao':
        if (!mine) toast(`${who} falsificou uma das cartas dele!`, 'warn', 4000);
        break;
      case 'persuasao':
        if (targetMe) toast(`${who} te convenceu: na sua próxima jogada, sua carta mais forte sai virada!`, 'warn', 5200);
        else toast(`${mine ? 'Você persuadiu' : `${who} persuadiu`} ${target}: na próxima jogada, a carta mais forte sai virada.`, mine ? 'success' : 'info', 4200);
        break;
      case 'cerveja':
        if (targetMe) { if (!pending('cerveja')) toast(`${who} derramou cerveja numa carta sua!`, 'warn', 4500); }
        else toast(`${mine ? 'Você derramou' : `${who} derramou`} cerveja na melhor carta de ${target}!`, mine ? 'success' : 'info', 4200);
        break;
      case 'substituicao':
        if (mine) break; // quem usou (o Mestre controlando a Dália) recebe o resultado na resposta
        if (targetMe) {
          if (ev.swapped) { if (!pending('one')) toast(`${who} trocou uma carta com você!`, 'warn', 4200); }
          else toast(`${who} tentou roubar sua melhor carta, mas a dela já era melhor!`, 'info', 4200);
        } else toast(ev.swapped ? `${who} trocou a pior carta dela pela melhor de ${target}!` : `${who} tentou a Substituição em ${target}, sem sucesso.`);
        break;
      case 'substituicao_total':
        if (mine) break;
        if (targetMe) { if (!pending('total')) toast(`${who} trocou todas as suas cartas pelas dela!`, 'warn', 4500); }
        else toast(`${who} trocou a mão inteira com ${target}!`, 'info', 4200);
        break;
      default: break;
    }
  }

  /** Clarividência: o vinco verde e as cartas reveladas aparecem na plaquinha do alvo. */
  renderVision(view) {
    const g = view.game;
    // vale tanto para a visão própria quanto para a que o parceiro compartilha pela Clarividência
    const list = g && g.hand && view.status !== 'waiting' && g.phase !== 'matchOver' ? visionsOf(g.hand) : [];
    this.root.classList.toggle('vision-on', list.some((v) => v.kind !== 'telepatia'));
    this.root.classList.toggle('mind-on', list.some((v) => v.kind === 'telepatia') && !list.some((v) => v.kind !== 'telepatia'));
  }

  visionCards(view, v) {
    const s = view.seats[v.seat];
    const mr = view.game.hand.manilhaRank;
    const deckOf = (i) => deckForSeat(view.seats[v.origins && Number.isInteger(v.origins[i]) ? v.origins[i] : v.seat]);
    const from = v.shared && view.seats[v.by] ? view.seats[v.by].name : null;
    return h('div.plate-vision' + (from ? '.shared' : ''), { title: `${v.kind === 'telepatia' ? 'Telepatia' : 'Clarividência'}${from ? ` de ${from}` : ''}: cartas de ${s ? s.name : '?'}` },
      from ? h('span.vp-from', `◉ ${from} mostra`) : null,
      v.cards.length
        ? v.cards.map((id, i) => h(isSmoothDeck(deckOf(i)) ? 'img.smooth' : 'img', { src: cardDataURL(id, { size: 'lg', manilha: id[0] === mr, deck: deckOf(i) }), alt: cardName(id, mr), title: cardName(id, mr) }))
        : h('span.vp-empty', 'sem cartas'));
  }

  renderBlind(view) {
    const g = view.game;
    const on = !!(g && g.hand && g.hand.blind && view.status === 'playing' && view.you.canAct);
    this.glareEl.classList.toggle('show', on);
    this.root.classList.toggle('is-blinded', on);
  }

  bubble(seat, text, kind = 'chat') {
    const el = h('div.bubble.' + kind, text);
    this.bubblesEl.append(el);
    const b = { seat, el, until: Date.now() + Math.min(6000, 2600 + text.length * 45) };
    // um balão por assento
    for (const o of this.bubbles.filter((x) => x.seat === seat)) o.el.remove();
    this.bubbles = this.bubbles.filter((x) => x.seat !== seat);
    this.bubbles.push(b);
    if (kind === 'bot') this.app.sfx('say');
  }

  tick() {
    this.raf = requestAnimationFrame(() => this.tick());
    if (!this.root || !this.view) return;
    const anchors = this.app.scene.anchors();
    const now = Date.now();
    const vw = window.innerWidth, vh = window.innerHeight;
    const toR = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    const fixed = [this.scoreEl, this.root.querySelector('.hud-right'), this.statusEl]
      .filter((el) => el && el.offsetParent !== null && el.textContent !== '' || el === this.scoreEl)
      .map((el) => toR(el.getBoundingClientRect()));
    const placed = [];
    const hit = (r) => [...fixed, ...placed].find((o) => r.top < o.bottom && r.bottom > o.top && r.left < o.right && r.right > o.left);
    const entries = Object.entries(this.plates || {}).map(([seat, el]) => ({ seat, el, a: anchors[seat] }))
      .sort((p, q) => (p.a ? p.a.headX : 0) - (q.a ? q.a.headX : 0));
    for (const { el, a } of entries) {
      if (!a) { el.style.display = 'none'; continue; }
      el.style.display = '';
      const w = el.offsetWidth || 100, ph = el.offsetHeight || 40;
      let r = { left: Math.max(4, Math.min(vw - w - 4, a.headX - w / 2)), top: Math.max(4, a.headTop - 8 - ph) };
      r.right = r.left + w; r.bottom = r.top + ph;
      for (let k = 0; k < 6; k++) {
        const o = hit(r);
        if (!o) break;
        const cands = [o.right + 6, o.left - w - 6].filter((x) => x >= 4 && x + w <= vw - 4)
          .map((x) => ({ left: x, right: x + w, top: r.top, bottom: r.bottom }))
          .filter((c) => !hit(c) && Math.abs(c.left + w / 2 - a.headX) < w * 1.2);
        if (cands.length) { r = cands[0]; break; }
        r = { left: r.left, right: r.right, top: o.bottom + 4, bottom: o.bottom + 4 + ph };
        if (r.bottom > vh * 0.6) break;
      }
      placed.push(r);
      el.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px)`;
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (now > b.until) { b.el.classList.add('out'); setTimeout(() => b.el.remove(), 300); this.bubbles.splice(i, 1); continue; }
      const a = anchors[b.seat];
      if (!a) {
        if (b.seat === this.view.you.viewSeat) { b.el.className = b.el.className.replace(/ ?side-\w+/g, '') + ' side-up'; b.el.style.transform = `translate(${Math.round(vw / 2 - b.el.offsetWidth / 2)}px, ${Math.round(window.innerHeight * 0.6)}px) translate(0, -100%)`; }
        else b.el.style.display = 'none';
        continue;
      }
      b.el.style.display = '';
      const bw = b.el.offsetWidth || 200, bh = b.el.offsetHeight || 40;
      const leftSide = a.rel === 'right';
      let x = leftSide ? a.headX - a.headW * 0.75 - bw : a.headX + a.headW * 0.75;
      let side = leftSide ? 'side-right' : 'side-left';
      if (x < 4) { x = 4; }
      if (x + bw > vw - 4) { x = vw - 4 - bw; }
      const y = Math.max(8, Math.min(window.innerHeight - bh - 8, a.headY - bh * 0.75));
      if (!b.el.classList.contains(side)) { b.el.classList.remove('side-left', 'side-right', 'side-up'); b.el.classList.add(side); }
      b.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    // cronômetro
    const v = this.view;
    const fill = this.timerEl.firstChild;
    if (v.deadline && v.status === 'playing') {
      const left = v.deadline - this.app.net.serverNow();
      const total = v.turnTime * 1000;
      const k = Math.max(0, Math.min(1, left / total));
      this.timerEl.classList.add('show');
      fill.style.width = (k * 100).toFixed(1) + '%';
      fill.classList.toggle('low', left < 6000);
      const mine = v.you.canAct && v.game && v.game.legal && (v.game.legal.play || v.game.legal.respond || v.game.legal.eleven);
      if (mine && left < 5500 && left > 0 && now - this.lastTick > 1000) { this.lastTick = now; this.app.sfx('tick'); }
      for (const seat of (v.actors && v.actors.seats) || []) {
        const p = this.plates && this.plates[seat];
        if (p) { p.classList.add('acting'); p.querySelector('.plate-timer i').style.width = (k * 100).toFixed(1) + '%'; }
      }
    } else this.timerEl.classList.remove('show');
    if (v.status === 'waiting' && this.countdownUntil > now) this.statusEl.textContent = this.statusText(v);
  }

  // -------------------------------------------------------------------- chat
  buildChat() {
    const app = this.app;
    this.chatList = h('div.chat-list', { role: 'log', 'aria-live': 'polite' });
    const input = h('input.input.chat-input', { maxLength: 180, placeholder: 'Diga algo à mesa...', 'aria-label': 'Mensagem' });
    const send = async () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      const r = await app.net.request({ t: 'chat', text });
      if (!r.ok) { toast(r.error, 'error'); app.sfx('error'); input.value = text; }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); e.stopPropagation(); });
    const quick = Object.entries((app.catalog && app.catalog.quick) || {}).map(([k, label]) =>
      h('button.quick', { onclick: async () => { const r = await app.net.request({ t: 'quick', key: k }); if (!r.ok) toast(r.error, 'error'); } }, label));
    return h('div.panel.chat-panel',
      h('div.chat-head', h('span', 'Conversa da mesa'), h('button.icon-btn.close', { 'aria-label': 'Fechar conversa', onclick: () => this.toggleChat(false) }, '✕')),
      this.chatList,
      h('div.quick-row', quick),
      h('div.chat-form', input, button('Enviar', send, 'small gold')),
      h('div.muted-note', 'O Mestre silenciou você nesta mesa.'));
  }

  toggleChat(force) {
    this.chatOpen = force !== undefined ? force : !this.chatOpen;
    this.chatEl.classList.toggle('open', this.chatOpen);
    if (this.chatOpen) { this.unread = 0; this.chatBadge.textContent = ''; this.chatList.scrollTop = this.chatList.scrollHeight; }
  }

  chatLine(m) {
    const app = this.app;
    const mod = app.isMaster && m.kind !== 'system' ? h('span.mod',
      h('button.mini', { title: 'Apagar mensagem', onclick: () => app.net.request({ t: 'admin', op: 'deleteMessage', tableId: this.view.id, messageId: m.id }) }, '🗑'),
      m.from && m.from !== app.playerId ? h('button.mini', { title: 'Silenciar jogador', onclick: async () => { const r = await app.net.request({ t: 'admin', op: 'mute', tableId: this.view.id, playerId: m.from, muted: true }); toast(r.ok ? `${m.name} foi silenciado.` : r.error); } }, '🔇') : null) : null;
    return h('div.chat-line.' + m.kind, { 'data-id': m.id }, h('span.who', m.name + ':'), ' ', h('span.txt', m.text), mod);
  }

  onChat(m) {
    if (!this.root) return;
    this.chatList.append(this.chatLine(m));
    while (this.chatList.children.length > 80) this.chatList.firstChild.remove();
    this.chatList.scrollTop = this.chatList.scrollHeight;
    if (m.seat !== null && m.seat !== undefined) this.bubble(m.seat, m.text, m.kind === 'quick' ? 'quick' : 'chat');
    if (!this.chatOpen && m.from !== this.app.playerId) {
      this.unread += 1;
      this.chatBadge.textContent = String(Math.min(99, this.unread));
      this.app.sfx('pop');
    }
  }

  onChatHistory(list) {
    if (!this.root) return;
    clear(this.chatList);
    for (const m of list) this.chatList.append(this.chatLine(m));
    this.chatList.scrollTop = this.chatList.scrollHeight;
  }

  onChatDelete(id) {
    const el = this.chatList && this.chatList.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el) el.remove();
  }

  leave(skipConfirm = false) {
    const app = this.app;
    const v = this.view;
    const doLeave = async () => {
      await app.net.request({ t: 'leave' });
      app.go('lobby');
    };
    if (!skipConfirm && v && v.you.seat !== null && v.you.seat !== undefined && (v.status === 'playing' || v.status === 'paused')) {
      const m = modal({
        title: 'Sair da mesa?',
        body: h('p', 'Seu lugar fica guardado e a IA joga por você até você voltar.'),
        actions: [button('Ficar', () => m.close()), button('Sair', () => { m.close(); doLeave(); }, 'gold')],
      });
      return;
    }
    doLeave();
  }
}

export function difficultyLabel(d) {
  return { easy: 'Fácil', normal: 'Normal', hard: 'Difícil', pro: 'Profissional' }[d] || d || '';
}

export { SUIT_GLYPH, nextRank, CHARACTERS };
