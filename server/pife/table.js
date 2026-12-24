'use strict';
/**
 * Mesa de Pife: herda da mesa comum os assentos, o chat, os espectadores, o cronômetro, o painel e o
 * salvamento; troca o motor, a IA, as falas, as habilidades e o ritmo. De 2 a 6 lugares, cada um por si.
 */
const { Table } = require('../tables');
const P = require('./engine');
const A = require('./abilities');
const BOT = require('./bot');
const { decideAbility } = require('./bot-abilities');
const { PIFE_PHRASES } = require('./phrases');
const { cardLabel } = require('./cards');

const DEFAULT_SEATS = 4;
const DRAW_PACE = 1.5, DISCARD_PACE = 0.6; // múltiplos de botDelayMs
const CLAIM_PACE = 1.1;
const CLAIM_GRACE = 3; // um bot não leva do lixo nem usa habilidade antes de os outros terem tempo de bater com a carta
const ABILITY_HOLD = 1.7; // a animação termina antes da próxima ação dos bots
const ABILITY_HOLD_MAX = 1900;
const HAND_PAUSE = 2.2; // ver os três jogos de quem bateu leva mais tempo que o fim de uma mão de Truco
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

class PifeTable extends Table {
  constructor(opts, hooks, config) {
    super(opts, hooks, config);
    this.target = Number.isInteger(opts.target) ? clamp(opts.target, 1, P.MAX_TARGET) : P.DEFAULT_TARGET;
    this.abilitiesOn = opts.abilities !== false; // o Mestre pode desligar; vale a partir da próxima partida
    this.timers.claim = null;
    if (this.match) P.ensure(this.match); // partidas salvas pela 1.24
  }

  get gameType() { return 'pife'; }
  get engine() { return P; }
  layout(opts) {
    const n = Number.isInteger(opts.seatCount) ? opts.seatCount : Array.isArray(opts.seats) ? opts.seats.length : DEFAULT_SEATS;
    return { mode: 'pife', n: clamp(n, P.MIN_SEATS, P.MAX_SEATS) };
  }
  teamOf(i) { return i; }
  rulesName() { return `Pife clássico · ${plural(this.target, 'vitória', 'vitórias')}${this.abilitiesOn ? '' : ' · sem habilidades'}`; }
  createMatch(firstDealer) { return { ...P.createMatch({ n: this.n, target: this.target, firstDealer }), abilities: this.abilitiesOn }; }

  // ----------------------------------------------------------- habilidades
  /** Valem as da partida em andamento; fora dela, as que a próxima vai ter. */
  get abilitiesLive() { return this.match && this.match.phase !== 'matchOver' ? !!this.match.abilities : this.abilitiesOn; }
  abilitiesOf(i) { return this.abilitiesLive && this.ownerId(i) ? A.forAvatar(this.ownerId(i)) : []; }
  passiveOf(i) { return this.abilitiesLive ? super.passiveOf(i) : null; }

  /** Honestidade: quem está na mesa pode mudar no meio da partida. */
  syncPassives() {
    if (!this.match) return;
    const i = this.seats.findIndex((_, s) => this.passiveOf(s));
    A.setHonesty(this.match, i >= 0 ? this.displayName(i) : null);
  }

  useAbility(seat, params = {}, { byAI = false } = {}) {
    if (this.match && !this.abilitiesLive) return fail(this.abilitiesOn ? 'As habilidades valem a partir da próxima partida.' : 'Esta mesa joga sem habilidades.');
    const guard = this.abilityGuard(seat, params, byAI);
    if (!guard.ok) return guard;
    const { id, name } = guard.ability;
    const r = A.useAbility(this.match, seat, id, params);
    if (!r.ok) return r;
    const ev = r.events.find((e) => e.type === 'ability');
    const spoken = this.spokenLine(id, ev);
    if (spoken && this.hooks.onChatLine) this.hooks.onChatLine(this, seat, spoken);
    this.addLog(`${this.displayName(seat)} usou ${name}${ev.target != null ? ` em ${this.displayName(ev.target)}` : ''}${this.abilityNote(ev)}.`);
    this.afterEvents(r.events, seat, { type: 'ability' });
    this.abilityHoldUntil = Date.now() + Math.min(ABILITY_HOLD_MAX, this.cfg.botDelayMs * ABILITY_HOLD);
    this.emit(r.events);
    this.changed();
    this.schedule();
    return ok({ data: r.data });
  }

  spokenLine(id, ev) {
    return id === 'espelho' ? 'Espelho do véu, negue e devolva!' : super.spokenLine(id, ev);
  }

  /** O detalhe do registro; só o que a mesa inteira viu. */
  abilityNote(ev) {
    const order = ev.order ? A.ORDER_NAMES[ev.order] : null;
    if (ev.reflected) return ` (o espelho de ${this.displayName(ev.reflected.by)} devolveu${order ? `: ${order}` : ''})`;
    if (order) return ` (${order})`;
    if (ev.ability === 'relampago') return ` (${ev.cards.map(cardLabel).join(' e ')})`;
    if (ev.ability === 'martelada') return ` (a mesa já tem ${plural(ev.damage, 'rachadura', 'rachaduras')})`;
    if (ev.ability === 'comer_vira') return ` (${plural(ev.count, 'carta', 'cartas')})`;
    if (ev.ability === 'troca_rapida') return ` (saiu ${cardLabel(ev.old)}, entrou ${cardLabel(ev.card)})`;
    return '';
  }

  orderLine(ev) {
    const t = this.displayName(ev.target);
    return `Ordem do General: ${{ monte: `${t}, compre do monte!`, lixo: `${t}, pegue a carta do lixo!`, devolver: `${t}, devolva a carta que comprar!` }[ev.order]}`;
  }

  persuasionLine(ev) {
    const t = this.displayName(ev.target);
    return {
      monte: `${t}, deixe esse lixo para lá... compre do monte.`,
      lixo: `${t}, essa carta do lixo foi feita para você. Pegue.`,
      devolver: `${t}, a próxima carta que você comprar não presta. Devolva.`,
    }[ev.order];
  }

  abilityChips(i) {
    const live = this.match && this.match.phase !== 'matchOver';
    return this.abilitiesOf(i).map(({ id }) => ({ id, readyIn: 0, usesLeft: live ? A.usesLeft(this.match, i, id) : 1, sealed: !!(live && this.match.honesty) }));
  }

  abilityStatusesFor(seat) {
    if (!(seat >= 0)) return [];
    return this.abilitiesOf(seat).map(({ id, name, per, ask }) => {
      if (!this.match || !this.match.hand || this.match.phase === 'matchOver') return { id, name, per, ask, uses: 1, usesLeft: 1, readyIn: 0, usable: false, sealed: false, reason: 'Aguardando a partida.', targets: [], orders: null };
      const st = A.status(this.match, seat, id);
      if (this.status !== 'playing') return { ...st, usable: false, reason: 'A partida não está em andamento.' };
      if (!this.humanControlled(seat)) return { ...st, usable: false, reason: 'Piloto automático ligado.' };
      return st;
    });
  }

  update(o) {
    if (Number.isInteger(o.target)) this.target = clamp(o.target, 1, P.MAX_TARGET); // vale a partir da próxima partida
    if (o.abilities !== undefined) this.abilitiesOn = !!o.abilities; // idem
    return super.update(o);
  }

  // ---------------------------------------------------------------- jogadas
  /** action: { type: 'draw', from } | { type: 'discard' | 'pick', cardId } | { type: 'pass', cards } | { type: 'knock' } */
  runAction(seat, action) {
    const m = this.match;
    switch (action && action.type) {
      case 'draw': return P.draw(m, seat, action.from);
      case 'discard': return P.discard(m, seat, action.cardId);
      case 'pick': return P.pick(m, seat, action.cardId);
      case 'pass': return P.pass(m, seat, action.cards);
      case 'knock': return P.knock(m, seat);
      default: return fail('Essa jogada não existe no Pife.');
    }
  }

  afterEvents(events, actorSeat, action) {
    for (const ev of events) {
      if (ev.type === 'discard') this.discardedAt = Date.now();
      if (ev.type === 'knock') this.addLog(`${this.displayName(ev.seat)} bateu${ev.how === 'vez' ? '' : ` com ${cardLabel(ev.card)}, descarte de ${this.displayName(ev.from)}`}.`);
      if (ev.type === 'handEnd') this.addLog(`Placar: ${this.scoreLine(ev.score)}.`);
      if (ev.type === 'matchEnd') {
        this.status = 'finished';
        this.recordResult(ev, this.seats.map((_, i) => [this.displayName(i)]));
        this.addLog(`Fim de jogo! Vitória de ${this.displayName(ev.winnerTeam)} (${this.scoreLine(ev.score)}).`);
      }
    }
    this.botReactions(events, actorSeat, action);
    this.finishIfOver();
  }

  scoreLine(score) { return score.map((p, i) => `${this.displayName(i)} ${p}`).join(', '); }

  // ------------------------------------------------------- bots e cronômetro
  aiConfigFor(i) {
    const s = this.seats[i];
    return { difficulty: (s.kind === 'bot' ? s.difficulty : s.autopilotDifficulty) || 'normal' };
  }

  /** O que a IA faz neste assento agora, ou null. */
  aiPlay(i) {
    const d = BOT.decide(P.getView(this.match, i), this.aiConfigFor(i));
    return d && this.act(i, d, { byAI: true }).ok ? d : null;
  }

  aiAct(i, reason) {
    const { hand } = this.match;
    if (hand.step === 'pass') return this.aiPass(reason);
    if (reason === 'timeout') {
      // tempo esgotado: a mesa faz a vez inteira (compra, escolhe, descarta), sem abrir outro relógio
      this.emit([{ type: 'timeout', seat: i }]);
      const { turnNo } = hand;
      while (this.status === 'playing' && this.match.phase === 'playing' && hand.turnNo === turnNo && this.aiPlay(i));
      return;
    }
    const view = P.getView(this.match, i);
    const usable = this.seats[i].kind === 'bot' ? this.abilitiesOf(i).map((a) => A.status(this.match, i, a.id)).filter((st) => st.usable) : [];
    const want = usable.length ? decideAbility(view, usable, this.aiConfigFor(i)) : null;
    const d = BOT.decide(view, this.aiConfigFor(i));
    if ((want || (d && d.from === 'lixo')) && this.waitForClaims(i)) return;
    if (want && this.useAbility(i, want, { byAI: true }).ok) return; // joga depois da animação
    if (d) this.act(i, d, { byAI: true });
  }

  /** Quem pode bater com o último descarte tem de ter tido tempo de ver: adia a decisão do bot. */
  waitForClaims(i) {
    const wait = (this.discardedAt || 0) + this.cfg.botDelayMs * CLAIM_GRACE - Date.now();
    if (wait <= 0 || !this.seats.some((_, s) => s !== i && this.humanControlled(s))) return false;
    const key = this.decisionKey();
    this.timers.ai = setTimeout(() => {
      this.timers.ai = null;
      if (this.status === 'playing' && this.decisionKey() === key && !this.humanControlled(i)) this.aiAct(i, 'ai');
    }, wait);
    return true;
  }

  /** Pancada e Martelada: a IA escolhe pelos seus; com o tempo esgotado, por todos os que faltam. */
  aiPass(reason) {
    const late = P.pendingActors(this.match).seats.filter((s) => reason === 'timeout' || !this.humanControlled(s));
    if (reason === 'timeout') this.emit(late.filter((s) => this.humanControlled(s)).map((seat) => ({ type: 'timeout', seat })));
    for (const s of late) this.aiPlay(s);
  }

  decisionKey() {
    const h = this.match && this.match.hand;
    return h ? `${this.match.handNo}:${this.match.phase}:${h.turnNo}:${h.step}:${h.fx.again ? 2 : 1}` : '';
  }

  handPause() { return this.cfg.handPauseMs * HAND_PAUSE; }

  botDelay(act) {
    const pace = act.step === 'draw' ? DRAW_PACE : DISCARD_PACE;
    return this.cfg.botDelayMs * (pace + Math.random() * 0.4);
  }

  /** Além da vez, os bots reparam na carta recém-descartada. O humano que pode bater não é anunciado. */
  schedule() {
    if (this.timers.claim) { clearTimeout(this.timers.claim); this.timers.claim = null; }
    super.schedule();
    if (this.closed || this.status !== 'playing' || !this.match || this.match.phase !== 'playing') return;
    const { turn, step } = this.match.hand;
    const hold = Math.max(0, (this.abilityHoldUntil || 0) - Date.now());
    if (step === 'pass') {
      // todos escolhem ao mesmo tempo: os bots não esperam os humanos
      const waiting = P.pendingActors(this.match).seats;
      if (!this.timers.ai && waiting.some((s) => !this.humanControlled(s))) {
        const key = this.decisionKey();
        this.timers.ai = setTimeout(() => {
          this.timers.ai = null;
          if (this.status === 'playing' && this.decisionKey() === key) this.aiPass('ai');
        }, hold + this.botDelay({ step }));
      }
      return;
    }
    for (let k = 0; k < this.n; k++) {
      const i = (turn + k) % this.n;
      if (this.humanControlled(i) || !BOT.decideClaim(P.getView(this.match, i), this.aiConfigFor(i))) continue;
      const key = this.decisionKey();
      this.timers.claim = setTimeout(() => {
        this.timers.claim = null;
        if (this.status === 'playing' && this.decisionKey() === key && !this.humanControlled(i)) this.act(i, { type: 'knock' }, { byAI: true });
      }, hold + this.cfg.botDelayMs * (CLAIM_PACE + Math.random() * 0.3));
      return;
    }
  }

  // ---------------------------------------------------------------- falas
  phrasesOf(botId) { return PIFE_PHRASES[botId]; }
  reactionKey(id) { return { relampago: 'abShown', fluxo_gelo: 'abIce' }[id] || super.reactionKey(id); }

  botReactions(events) {
    const isBot = (i) => this.seats[i] && this.seats[i].kind === 'bot';
    const losersOf = (w) => this.seats.map((_, i) => i).filter((i) => i !== w && isBot(i));
    const over = events.some((e) => e.type === 'matchEnd');
    for (const ev of events) {
      if (ev.type === 'draw' && ev.from === 'lixo') {
        const giver = (ev.seat + this.n - 1) % this.n; // a carta de cima é de quem jogou antes
        if (!ev.via && !ev.reserved && Math.random() < 0.35) this.say(giver, 'took', null, 0.8);
      } else if (ev.type === 'ability') {
        this.abilityReaction(ev);
      } else if (ev.type === 'knock' && !over) {
        if (isBot(ev.seat)) this.say(ev.seat, ev.how === 'vez' ? 'winHand' : 'winOut', 'cheer', 1.4);
        else if (losersOf(ev.seat).length) this.say(pick(losersOf(ev.seat)), 'loseHand', 'angry', 0.8);
      } else if (ev.type === 'matchEnd') {
        if (isBot(ev.winnerTeam)) this.say(ev.winnerTeam, 'winMatch', 'cheer', 1);
        else if (losersOf(ev.winnerTeam).length) this.say(pick(losersOf(ev.winnerTeam)), 'loseMatch', 'angry', 1);
      }
    }
  }

  // ---------------------------------------------------------------- visões
  openHands() { return P.openHands(this.match); }
  gameInfo() { return { ...super.gameInfo(), target: this.target, abilities: this.abilitiesOn, abilitiesLive: this.abilitiesLive, names: this.finalNames() }; }
  /** Depois do fim da partida: quem jogou em cada lugar (o vencedor pode já ter saído da mesa). */
  finalNames() {
    if (this.status !== 'finished' || !this.match || this.match.phase !== 'matchOver') return null;
    const last = this.results[this.results.length - 1];
    return last ? last.teams.map((t) => t.join('')) : null;
  }
  toJSON() { return { ...super.toJSON(), target: this.target, abilities: this.abilitiesOn }; }
}

module.exports = { PifeTable };
