'use strict';
/**
 * Mesas da taverna: assentos, espectadores, fluxo da partida, bots, cronômetro,
 * chat e histórico. Toda regra de jogo passa pelo motor (truco/engine.js) e
 * toda decisão de bot pela IA (ai/bot.js) — sempre no servidor.
 */
const crypto = require('crypto');
const E = require('./truco/engine');
const AB = require('./truco/abilities');
const CARDS = require('./truco/cards');
const AI = require('./ai/bot');
const SENT = require('./ai/sentinel');
const { BOTS, DIFFICULTIES, PHRASES } = require('./ai/personalities');
const { getRules } = require('./truco/rules');
const { hashPassword, verifyPassword } = require('./auth');
const { makeMessage } = require('./chat');

const AVATARS = ['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk'];
const BOT_IDS = Object.keys(BOTS);
const MAX_CHAT = 80;
const ok = (data = {}) => ({ ok: true, ...data });
const fail = (error) => ({ ok: false, error });
const emptySeat = () => ({ kind: 'empty' });
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

class Table {
  /**
   * @param {object} opts configuração
   * @param {object} hooks { onChange(table), onEvents(table, events), isOnline(playerId), getPlayer(id), log }
   */
  constructor(opts, hooks, config) {
    this.hooks = hooks;
    this.cfg = config;
    this.id = opts.id || crypto.randomBytes(5).toString('hex');
    this.name = String(opts.name || 'Mesa').slice(0, 32);
    Object.assign(this, this.layout(opts)); // mode e n (número de lugares)
    this.isPrivate = !!opts.isPrivate;
    this.passwordHash = opts.passwordHash || null;
    this.maxHumans = Math.max(0, Math.min(this.n, Number.isInteger(opts.maxHumans) ? opts.maxHumans : this.n));
    this.turnTime = Math.max(0, Math.min(300, Number.isInteger(opts.turnTime) ? opts.turnTime : 30));
    this.rulesId = getRules(opts.rulesId).id;
    this.autoStart = opts.autoStart !== false;
    this.locked = !!opts.locked;
    // espectadores veem as cartas de todos? (o Mestre pode desligar por mesa; ele próprio sempre vê)
    this.openCards = opts.openCards !== false;
    // perspectiva escolhida por cada espectador: id do jogador → assento (ausente = mesa inteira)
    this.pov = new Map();
    this.seats = opts.seats || Array.from({ length: this.n }, emptySeat);
    this.spectators = new Set(opts.spectators || []);
    this.banned = new Set(opts.banned || []);
    this.muted = new Set(opts.muted || []);
    this.status = opts.status || 'waiting'; // waiting | playing | paused | finished
    this.pauseReason = opts.pauseReason || null;
    this.match = opts.match || null;
    this.chat = opts.chat || [];
    this.log = opts.log || [];
    this.results = opts.results || [];
    this.botMemory = opts.botMemory || { opp: {} };
    this.handAskers = opts.handAskers || [];
    this.createdAt = opts.createdAt || Date.now();
    this.version = 0;
    this.deadline = null;
    this.timers = { ai: null, turn: null, next: null, start: null, idle: null };
    this.lastSpeech = { any: 0 };
    if (opts.password) this.passwordHash = hashPassword(opts.password);
  }

  // ------------------------------------------ o que muda de um jogo para outro
  // A mesa comum é a de Truco; a de Pife (pife/table.js) troca estes pontos.
  get gameType() { return 'truco'; }
  get engine() { return E; }
  layout(opts) { return opts.mode === '2v2' ? { mode: '2v2', n: 4 } : { mode: '1v1', n: 2 }; }
  teamOf(i) { return i % 2; }
  rulesName() { return getRules(this.rulesId).name; }
  createMatch(firstDealer) { return E.createMatch({ mode: this.mode, rulesId: this.rulesId, firstDealer }); }
  handPause() { return this.cfg.handPauseMs; }
  phrasesOf(botId) { return PHRASES[botId]; }
  gameInfo() { return { gameType: this.gameType, mode: this.mode, n: this.n, rulesName: this.rulesName() }; }

  // ------------------------------------------------------------------ util
  seatOf(playerId) { return this.seats.findIndex((s) => s.kind === 'human' && s.playerId === playerId); }
  humans() { return this.seats.filter((s) => s.kind === 'human').length; }
  isFull() { return this.seats.every((s) => s.kind !== 'empty'); }
  isOnline(playerId) { return this.hooks.isOnline ? this.hooks.isOnline(playerId) : true; }

  addLog(text) {
    this.log.push({ ts: Date.now(), text });
    if (this.log.length > 150) this.log.shift();
  }

  /** O assento é controlado por um humano agora? */
  humanControlled(i) {
    const s = this.seats[i];
    if (!s) return false;
    if (s.kind === 'human') return !s.autopilot;
    if (s.kind === 'bot') return s.controller === 'master';
    return false;
  }

  /** Esse jogador (humano ou Mestre) pode agir pelo assento i? */
  canActFor(i, player, isMaster) {
    const s = this.seats[i];
    if (!s || !player) return false;
    if (s.kind === 'human') return s.playerId === player.id && !s.autopilot;
    if (s.kind === 'bot') return !!isMaster && s.controller === 'master' && s.controllerId === player.id;
    return false;
  }

  controlledSeatOf(playerId) {
    return this.seats.findIndex((s) => s.kind === 'bot' && s.controller === 'master' && s.controllerId === playerId);
  }

  /**
   * Por qual assento o jogador age agora. O Mestre que controla um bot age por ele,
   * mesmo que tenha um lugar próprio na mesa (a IA cuida desse lugar enquanto isso).
   */
  actingSeatOf(playerId, isMaster) {
    const ctrl = isMaster ? this.controlledSeatOf(playerId) : -1;
    return ctrl >= 0 ? ctrl : this.seatOf(playerId);
  }

  displayName(i) {
    const s = this.seats[i];
    if (!s || s.kind === 'empty') return 'Vazio';
    if (s.kind === 'human') return s.name;
    return s.displayName || BOTS[s.botId].name;
  }

  changed() {
    this.syncPassives();
    this.version += 1;
    if (this.hooks.onChange) this.hooks.onChange(this);
  }

  emit(events) {
    if (events && events.length && this.hooks.onEvents) this.hooks.onEvents(this, events);
  }

  clearTimers() {
    for (const k of Object.keys(this.timers)) {
      if (this.timers[k]) clearTimeout(this.timers[k]);
      this.timers[k] = null;
    }
    this.deadline = null;
  }

  // ---------------------------------------------------------- entrada/saída
  checkPassword(password) {
    if (!this.isPrivate || !this.passwordHash) return true;
    return verifyPassword(String(password || ''), this.passwordHash);
  }

  join(player, { seat = null, password = '' } = {}, isMaster = false) {
    if (!player.name || !AVATARS.includes(player.avatar)) return fail('Escolha nome e personagem antes de entrar.');
    if (this.banned.has(player.id)) return fail('Você foi expulso desta mesa.');
    const existing = this.seatOf(player.id);
    if (existing >= 0) {
      const s = this.seats[existing];
      s.left = false;
      s.name = player.name;
      // voltou: retoma o controle (a não ser que o Mestre o tenha substituído, ou que ele mesmo esteja controlando outro bot)
      if (s.autopilot && s.autopilotReason !== 'master' && !(s.autopilotReason === 'master-control' && this.controlledSeatOf(player.id) >= 0)) s.autopilot = false;
      this.spectators.delete(player.id);
      this.changed();
      this.schedule();
      return ok({ seat: existing, spectator: false });
    }
    if (this.locked && !isMaster) return fail('A entrada nesta mesa está bloqueada pelo Mestre.');
    if (!isMaster && !this.checkPassword(password)) return fail('Senha da mesa incorreta.');
    if (this.status === 'playing' || this.status === 'paused') {
      this.spectators.add(player.id);
      this.changed();
      return ok({ seat: null, spectator: true, message: 'Partida em andamento: você entrou como espectador.' });
    }
    if (this.humans() >= this.maxHumans) return fail('Não há vagas para jogadores humanos nesta mesa.');
    let idx = Number.isInteger(seat) ? seat : this.seats.findIndex((s) => s.kind === 'empty');
    if (idx < 0 || idx >= this.n) return fail('A mesa está cheia.');
    if (this.seats[idx].kind !== 'empty') return fail('Esse assento já está ocupado.');
    this.seats[idx] = { kind: 'human', playerId: player.id, name: player.name, avatar: player.avatar, autopilot: false };
    this.spectators.delete(player.id);
    this.addLog(`${player.name} sentou-se no assento ${idx + 1}.`);
    this.changed();
    this.maybeAutoStart();
    return ok({ seat: idx, spectator: false });
  }

  watch(player, password = '', isMaster = false) {
    if (this.banned.has(player.id) && !isMaster) return fail('Você foi expulso desta mesa.');
    if (this.locked && !isMaster) return fail('A entrada nesta mesa está bloqueada pelo Mestre.');
    if (!isMaster && !this.checkPassword(password)) return fail('Senha da mesa incorreta.');
    if (this.seatOf(player.id) < 0) this.spectators.add(player.id);
    this.changed();
    return ok({ spectator: true });
  }

  sit(player, idx) {
    const cur = this.seatOf(player.id);
    if (this.status === 'playing' || this.status === 'paused') return fail('Não é possível trocar de lugar durante a partida.');
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.n) return fail('Assento inválido.');
    if (this.seats[idx].kind !== 'empty') return fail('Esse assento já está ocupado.');
    if (cur < 0) return this.join(player, { seat: idx, password: null }, true);
    this.seats[idx] = this.seats[cur];
    this.seats[cur] = emptySeat();
    this.changed();
    return ok({ seat: idx });
  }

  /**
   * Espectador escolhe de onde assiste: um assento (perspectiva daquele jogador)
   * ou null (mesa inteira). Quem está jogando não troca de perspectiva.
   */
  setPov(player, seat, isMaster = false) {
    if (this.seatOf(player.id) >= 0) return fail('Você está jogando nesta mesa.');
    if (isMaster && this.controlledSeatOf(player.id) >= 0) return fail('Devolva o bot à IA para trocar de perspectiva.');
    if (seat === null || seat === undefined) { this.pov.delete(player.id); return ok({ pov: null }); }
    if (!Number.isInteger(seat) || seat < 0 || seat >= this.n) return fail('Assento inválido.');
    if (this.seats[seat].kind === 'empty') return fail('Não há ninguém nesse assento.');
    this.pov.set(player.id, seat);
    return ok({ pov: seat });
  }

  leave(player) {
    this.spectators.delete(player.id);
    this.pov.delete(player.id);
    const i = this.seatOf(player.id);
    if (i >= 0) {
      if (this.status === 'playing' || this.status === 'paused') {
        // preserva o lugar: a IA joga enquanto o jogador estiver fora
        const s = this.seats[i];
        s.left = true;
        s.autopilot = true;
        s.autopilotReason = 'left';
        this.addLog(`${s.name} saiu da mesa; a IA segura o lugar até a volta.`);
        this.schedule();
      } else {
        this.addLog(`${this.seats[i].name} levantou-se.`);
        this.seats[i] = emptySeat();
      }
    }
    const ctrl = this.controlledSeatOf(player.id);
    if (ctrl >= 0) this.releaseControl(ctrl);
    this.changed();
    return ok();
  }

  /** Jogador caiu/voltou: apenas atualiza visões e cronômetros. */
  presenceChanged(playerId) {
    if (this.seatOf(playerId) >= 0 || this.spectators.has(playerId)) {
      this.changed();
      this.schedule();
    }
  }

  // ------------------------------------------------------- ações do Mestre
  update(o) {
    if (o.name !== undefined) this.name = String(o.name).slice(0, 32) || this.name;
    if (o.isPrivate !== undefined) this.isPrivate = !!o.isPrivate;
    if (o.password) this.passwordHash = hashPassword(String(o.password).slice(0, 64));
    if (o.isPrivate === false) this.passwordHash = null;
    if (Number.isInteger(o.maxHumans)) this.maxHumans = Math.max(0, Math.min(this.n, o.maxHumans));
    if (Number.isInteger(o.turnTime)) this.turnTime = Math.max(0, Math.min(300, o.turnTime));
    if (o.locked !== undefined) this.locked = !!o.locked;
    if (o.autoStart !== undefined) this.autoStart = !!o.autoStart;
    if (o.openCards !== undefined) this.openCards = !!o.openCards;
    if (o.rulesId) this.rulesId = getRules(o.rulesId).id; // vale a partir da próxima partida
    this.changed();
    this.schedule();
    return ok();
  }

  addBot(botId, difficulty = 'normal', seat = null) {
    if (!BOT_IDS.includes(botId)) return fail('Bot desconhecido.');
    if (!DIFFICULTIES[difficulty]) return fail('Dificuldade inválida.');
    const idx = Number.isInteger(seat) ? seat : this.seats.findIndex((s) => s.kind === 'empty');
    if (idx < 0 || idx >= this.n) return fail('Não há assento livre.');
    const cur = this.seats[idx];
    if (cur.kind === 'human' && (this.status === 'playing' || this.status === 'paused')) {
      return fail('Use "substituir" para trocar um jogador durante a partida.');
    }
    if (cur.kind === 'human') this.spectators.add(cur.playerId); // jogador vira espectador
    const same = this.seats.filter((s, i) => i !== idx && s.kind === 'bot' && s.botId === botId).length;
    this.seats[idx] = {
      kind: 'bot', botId, difficulty, controller: 'ai', controllerId: null,
      displayName: same ? `${BOTS[botId].name} ${['II', 'III', 'IV', 'V', 'VI'][same - 1]}` : BOTS[botId].name,
    };
    this.addLog(`${this.seats[idx].displayName} (${DIFFICULTIES[difficulty].label}) sentou-se no assento ${idx + 1}.`);
    this.changed();
    this.maybeAutoStart();
    this.schedule();
    return ok({ seat: idx });
  }

  removeBot(idx) {
    const s = this.seats[idx];
    if (!s || s.kind !== 'bot') return fail('Não há bot nesse assento.');
    if (this.status === 'playing' || this.status === 'paused') return fail('Pause/encerre a partida ou substitua o bot por outro.');
    this.addLog(`${s.displayName} deixou a mesa.`);
    this.seats[idx] = emptySeat();
    this.changed();
    return ok();
  }

  setDifficulty(idx, difficulty) {
    const s = this.seats[idx];
    if (!DIFFICULTIES[difficulty]) return fail('Dificuldade inválida.');
    if (s && s.kind === 'bot') s.difficulty = difficulty;
    else if (s && s.kind === 'human') s.autopilotDifficulty = difficulty;
    else return fail('Assento sem bot.');
    this.changed();
    return ok();
  }

  takeControl(idx, masterPlayerId) {
    const s = this.seats[idx];
    if (!s || s.kind !== 'bot') return fail('Somente bots podem ser controlados pelo Mestre.');
    const prev = this.controlledSeatOf(masterPlayerId);
    if (prev >= 0 && prev !== idx) this.releaseControl(prev, true, true);
    // o Mestre sentado num lugar próprio: a IA joga por esse lugar enquanto ele controla o bot
    const own = this.seatOf(masterPlayerId);
    if (own >= 0 && !this.seats[own].autopilot) {
      const o = this.seats[own];
      o.autopilot = true;
      o.autopilotReason = 'master-control';
      o.autopilotDifficulty = o.autopilotDifficulty || 'normal';
      this.addLog(`A IA joga por ${o.name} enquanto ele controla ${s.displayName}.`);
    }
    s.controller = 'master';
    s.controllerId = masterPlayerId;
    this.addLog(`O Mestre assumiu ${s.displayName}.`);
    this.version += 1; // invalida jogadas de IA já agendadas
    this.emit([{ type: 'control', seat: idx, controller: 'master' }]);
    this.changed();
    this.schedule();
    return ok({ seat: idx });
  }

  releaseControl(idx, silent = false, switching = false) {
    const s = this.seats[idx];
    if (!s || s.kind !== 'bot') return fail('Assento sem bot.');
    const who = s.controllerId;
    s.controller = 'ai';
    s.controllerId = null;
    // se o lugar próprio do Mestre ficou com a IA só por causa do controle, ele volta para lá
    // (a não ser que esteja só trocando de um bot para outro)
    const own = who ? this.seatOf(who) : -1;
    if (!switching && own >= 0 && this.seats[own].autopilot && this.seats[own].autopilotReason === 'master-control') {
      this.seats[own].autopilot = false;
      this.seats[own].autopilotReason = null;
      if (!silent) this.addLog(`${this.seats[own].name} voltou ao próprio lugar.`);
    }
    if (!silent) {
      this.addLog(`${s.displayName} voltou a jogar sozinho.`);
      this.emit([{ type: 'control', seat: idx, controller: 'ai' }]);
    }
    this.version += 1;
    this.changed();
    this.schedule();
    return ok();
  }

  setAutopilot(idx, on, difficulty = 'normal') {
    const s = this.seats[idx];
    if (!s || s.kind !== 'human') return fail('Esse assento não tem jogador humano.');
    s.autopilot = !!on;
    s.autopilotReason = on ? 'master' : null;
    s.autopilotDifficulty = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.addLog(on ? `Um bot substitui ${s.name} temporariamente.` : `${s.name} retomou o próprio lugar.`);
    this.version += 1;
    this.changed();
    this.schedule();
    return ok();
  }

  swapSeats(a, b) {
    if (this.status === 'playing' || this.status === 'paused') return fail('Troque os assentos antes de iniciar (ou após encerrar) a partida.');
    if (![a, b].every((x) => Number.isInteger(x) && x >= 0 && x < this.n) || a === b) return fail('Assentos inválidos.');
    [this.seats[a], this.seats[b]] = [this.seats[b], this.seats[a]];
    this.addLog(`O Mestre trocou os assentos ${a + 1} e ${b + 1}.`);
    this.changed();
    return ok();
  }

  /** Coloca um espectador num assento (substituição autorizada pelo Mestre). */
  assignSeat(idx, player) {
    if (!player || !AVATARS.includes(player.avatar)) return fail('Jogador inválido.');
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.n) return fail('Assento inválido.');
    const cur = this.seats[idx];
    const old = this.seatOf(player.id);
    if (old >= 0) return fail('Esse jogador já está sentado nesta mesa.');
    if (cur.kind === 'human') this.spectators.add(cur.playerId);
    this.seats[idx] = { kind: 'human', playerId: player.id, name: player.name, avatar: player.avatar, autopilot: false };
    this.spectators.delete(player.id);
    this.addLog(`O Mestre colocou ${player.name} no assento ${idx + 1}.`);
    this.version += 1;
    this.changed();
    this.maybeAutoStart();
    this.schedule();
    return ok();
  }

  kick(playerId) {
    const i = this.seatOf(playerId);
    let name = null;
    if (i >= 0) {
      name = this.seats[i].name;
      if (this.status === 'playing' || this.status === 'paused') {
        this.seats[i] = emptySeat();
        this.pause('Assento vago: o Mestre precisa colocar um bot ou jogador.');
      } else {
        this.seats[i] = emptySeat();
      }
    }
    this.spectators.delete(playerId);
    this.pov.delete(playerId);
    this.banned.add(playerId);
    this.muted.delete(playerId);
    this.addLog(`${name || 'Um espectador'} foi expulso pelo Mestre.`);
    this.changed();
    return ok({ name });
  }

  setMuted(playerId, muted) {
    if (muted) this.muted.add(playerId); else this.muted.delete(playerId);
    this.changed();
    return ok();
  }

  // ------------------------------------------------------- ciclo da partida
  maybeAutoStart() {
    if (!this.autoStart || !this.isFull()) return;
    if (this.status !== 'waiting' && this.status !== 'finished') return;
    if (this.timers.start) return;
    const delay = this.status === 'finished' ? 12000 : 2500;
    this.emit([{ type: 'countdown', ms: delay }]);
    this.timers.start = setTimeout(() => {
      this.timers.start = null;
      if (this.isFull() && (this.status === 'waiting' || this.status === 'finished')) this.start();
    }, delay);
    if (this.timers.start.unref) this.timers.start.unref();
  }

  start() {
    if (this.status === 'playing') return fail('A partida já está em andamento.');
    if (!this.isFull()) return fail('Preencha todos os assentos com jogadores ou bots antes de iniciar.');
    if (this.status === 'paused' && this.match) return this.resume();
    this.clearTimers();
    this.match = this.createMatch(crypto.randomInt(this.n));
    this.syncPassives();
    this.status = 'playing';
    this.pauseReason = null;
    this.handAskers = [];
    this.addLog('A partida começou!');
    this.emit([{ type: 'matchStart' }]);
    this.speakRandom('greet', 0.9);
    this.nextHand();
    return ok();
  }

  pause(reason = 'Partida pausada pelo Mestre.') {
    if (this.status !== 'playing') return fail('A partida não está em andamento.');
    this.status = 'paused';
    this.pauseReason = reason;
    this.clearTimers();
    this.version += 1;
    this.addLog(reason);
    this.emit([{ type: 'paused', reason }]);
    this.changed();
    return ok();
  }

  resume() {
    if (this.status !== 'paused' || !this.match) return fail('A partida não está pausada.');
    if (!this.isFull()) return fail('Há assentos vagos. Adicione um bot ou jogador antes de retomar.');
    this.status = 'playing';
    this.pauseReason = null;
    this.addLog('A partida foi retomada.');
    this.emit([{ type: 'resumed' }]);
    this.changed();
    this.schedule();
    return ok();
  }

  restart() {
    this.clearTimers();
    this.status = 'waiting';
    this.match = null;
    this.addLog('A partida foi reiniciada pelo Mestre.');
    if (!this.isFull()) { this.changed(); return ok({ waiting: true }); }
    return this.start();
  }

  end(reason = 'Partida encerrada pelo Mestre.') {
    this.clearTimers();
    if (this.match && this.match.phase !== 'matchOver') this.engine.abortMatch(this.match);
    this.status = 'finished';
    this.addLog(reason);
    this.emit([{ type: 'ended', reason }]);
    this.changed();
    return ok();
  }

  nextHand() {
    if (this.status !== 'playing' || !this.match) return;
    if (this.match.phase !== 'idle' && this.match.phase !== 'handOver') return;
    this.handAskers = [];
    const r = this.engine.startHand(this.match);
    if (!r.ok) return;
    this.logOrders(r.events);
    this.afterEvents(r.events.filter((e) => e.ordered), null, { type: 'deal' });
    this.emit(r.events);
    const h = this.match.hand;
    if (h.special === 'eleven') this.speakTeam(h.elevenTeam, null, 0.4);
    if (h.special === 'iron') this.speakRandom('iron', 0.8);
    this.changed();
    this.schedule();
  }

  /**
   * Executa uma ação de jogo em nome de um assento.
   * action: { type: 'play'|'bet'|'respond'|'eleven', cardId?, index?, covered?, answer?, choice? }
   */
  act(seat, action, { byAI = false } = {}) {
    if (this.status !== 'playing' || !this.match) {
      return fail(this.status === 'paused' ? 'A partida está pausada.' : 'Nenhuma partida em andamento.');
    }
    const r = this.runAction(seat, action);
    if (!r.ok) return r;
    for (const ev of r.events) {
      if (ev.type === 'bet' && !ev.ordered) this.handAskers.push(ev.seat); // pedido por ordem não é blefe dele
      if (ev.type === 'play' && byAI) ev.byAI = true;
    }
    this.logOrders(r.events);
    this.afterEvents(r.events, seat, action);
    this.refreshSentinels();
    this.emit(r.events);
    this.changed();
    this.schedule();
    return ok();
  }

  /** A jogada no motor do Truco. */
  runAction(seat, action) {
    const m = this.match;
    switch (action && action.type) {
      case 'play':
        return E.playCard(m, seat, { cardId: action.cardId ?? null, index: action.index ?? null, covered: !!action.covered });
      case 'bet':
        return E.askBet(m, seat);
      case 'respond': {
        const r = E.respondBet(m, seat, action.answer);
        if (r && r.ok) AI.observeResponse(this.botMemory, seat, action.answer); // público: todos viram a resposta
        return r;
      }
      case 'eleven':
        return E.decideEleven(m, seat, action.choice);
      default:
        return fail('Ação desconhecida.');
    }
  }

  /** Habilidades do personagem que ocupa o assento (avatar humano ou bot). */
  abilitiesOf(i) {
    const s = this.seats[i];
    if (!s) return [];
    if (s.kind === 'human') return AB.abilitiesForAvatar(s.avatar);
    if (s.kind === 'bot') return AB.abilitiesForBot(s.botId);
    return [];
  }

  /** Passiva do personagem (a Honestidade da Leni) ou null. */
  passiveOf(i) {
    const s = this.seats[i];
    if (!s) return null;
    if (s.kind === 'bot') return AB.passiveForBot(s.botId);
    if (s.kind === 'human') return AB.passiveForAvatar(s.avatar);
    return null;
  }

  /** Informa à partida quem está protegido pela Honestidade (os assentos podem mudar no meio da partida). */
  syncPassives() {
    if (!this.match) return;
    const map = {};
    this.seats.forEach((s, i) => {
      const p = this.passiveOf(i);
      if (p && p.id === 'honestidade') map[i] = { passive: p.id, name: this.displayName(i) };
    });
    AB.applyImmunity(this.match, map);
    // quem ocupa cada assento: alguns personagens têm um número próprio de usos (a Pancada da Luci)
    AB.applyOwners(this.match, Object.fromEntries(this.seats.map((s, i) => [i, this.ownerId(i)]).filter(([, v]) => v)));
  }

  /** Id do personagem no assento (avatar do jogador ou bot), ou null. */
  ownerId(i) {
    const s = this.seats[i];
    if (!s) return null;
    return s.kind === 'human' ? s.avatar : s.kind === 'bot' ? s.botId : null;
  }

  /** Total de usos por partida da habilidade para quem está no assento. */
  maxUses(i, abilityId) {
    return AB.totalUses({ owners: { [i]: this.ownerId(i) } }, i, abilityId);
  }

  /**
   * Reavalia as Sentinelas Espectrais ativas depois de cada jogada ou habilidade.
   * O resultado (grita ou fica quieta) vai só na visão de quem invocou e do parceiro.
   */
  refreshSentinels() {
    const m = this.match;
    if (!m || !m.hand || !m.hand.sentinel || !Object.keys(m.hand.sentinel).length) return;
    SENT.refresh(m, (seat) => this.threatsAgainst(seat));
  }

  /** A habilidade pedida (params.ability) ou a primeira do personagem. */
  abilityOf(i, id = null) {
    const all = this.abilitiesOf(i);
    if (!id) return all[0] || null;
    return all.find((a) => a.id === id) || null;
  }

  /** Este assento pode usar esta habilidade? Devolve `{ ability }` ou `{ error }`. */
  abilityGuard(seat, params, byAI) {
    if (this.status !== 'playing' || !this.match) {
      return fail(this.status === 'paused' ? 'A partida está pausada.' : 'Nenhuma partida em andamento.');
    }
    const a = this.abilityOf(seat, typeof params.ability === 'string' ? params.ability : null);
    if (!a) return fail(params.ability ? 'Este personagem não tem essa habilidade.' : 'Este personagem não tem habilidade especial.');
    const s = this.seats[seat];
    if (byAI) {
      if (s.kind !== 'bot' || this.humanControlled(seat)) return fail('Só a IA do próprio bot decide isso.');
    } else if (!this.humanControlled(seat)) return fail('O piloto automático não usa habilidades.');
    return ok({ ability: a });
  }

  /** O que se diz no chat da mesa ao usar (humano ou bot), ou null. */
  spokenLine(id, ev) {
    if (id === 'ordem') return this.orderLine(ev);
    if (id === 'persuasao') return this.persuasionLine(ev);
    return {
      sentinela: 'Sentinela Espectral, vigie!', marca: 'Alma, reverbere!', espelho: 'Espelhos do véu, neguem e devolvam!',
      extracao: 'A morte não encerra teu propósito. Erga-se.',
    }[id] || null;
  }

  /**
   * Usa a habilidade especial do assento. Validação completa no servidor:
   * o jogador humano (sem piloto automático), o Mestre que controla o bot
   * ou a própria IA do bot (byAI), sempre na vez do assento.
   */
  useAbility(seat, params = {}, { byAI = false } = {}) {
    const guard = this.abilityGuard(seat, params, byAI);
    if (!guard.ok) return guard;
    const a = guard.ability;
    const r = AB.useAbility(this.match, seat, a.id, {
      target: Number.isInteger(params.target) ? params.target : null,
      cardId: typeof params.cardId === 'string' ? params.cardId : null,
      index: Number.isInteger(params.index) ? params.index : null,
      toCard: typeof params.toCard === 'string' ? params.toCard : null,
      ward: params.ward === 'table' ? 'table' : Number.isInteger(params.ward) ? params.ward : null,
      order: typeof params.order === 'string' ? params.order : null,
      favor: Number.isInteger(params.favor) ? params.favor : null,
    });
    if (!r.ok) return r;
    const ev = r.events[0];
    const who = this.displayName(seat);
    const spoken = this.spokenLine(a.id, ev);
    if (spoken && this.hooks.onChatLine) this.hooks.onChatLine(this, seat, spoken);
    const target = ev.target != null ? ` em ${this.displayName(ev.target)}` : '';
    const ward = ev.ability === 'espelho' ? (ev.ward === 'table' ? ' (protegendo a mesa)' : ev.ward !== seat ? ` (protegendo ${this.displayName(ev.ward)})` : ' (protegendo a si mesmo)') : '';
    const note = ev.reflected && ev.reflected.table ? (ev.negated ? ` (os espelhos de ${this.displayName(ev.reflected.by)} protegeram a mesa)` : ` (os espelhos de ${this.displayName(ev.reflected.by)} protegeram a mesa e o golpe voltou: uma carta de ${who} ficou mais fraca)`)
      : ev.reflected ? (ev.negated ? ` (o espelho de ${this.displayName(ev.reflected.by)} negou)` : ` (o espelho de ${this.displayName(ev.reflected.by)} devolveu em ${who})`)
      : AB.ORDER_ABILITIES[ev.ability] && ev.order ? ` (${AB.ORDER_NAMES[ev.order] || ev.order}${ev.order === 'ajudar' ? ` de ${this.displayName(ev.favor ?? seat)}` : ''})`
      : ev.swapped === false ? ' (nada melhor para trocar)'
      : (ev.ability === 'cerveja' || AB.DESTROY[ev.ability] || ev.ability === 'maos_fantasmas') && ev.left === 0 ? ' (ficou sem cartas)'
        : ev.ability === 'comer_vira' || ev.ability === 'molhar_vira' ? ' (a mão segue sem manilha)'
        : ev.ability === 'martelada' ? ` (a mesa já tem ${ev.damage} rachadura${ev.damage > 1 ? 's' : ''})`
        : ev.ability === 'troca_rapida' ? ` (a manilha ${ev.changed ? 'agora é' : 'continua sendo'} ${CARDS.RANK_NAMES[ev.manilhaRank] || ev.manilhaRank})` : '';
    this.addLog(`${who} usou ${a.name}${target}${ward}${note}.`);
    const echo = r.events.find((e) => e.echo);
    if (echo) this.addLog(`A Marca da Reverberação de ${this.displayName(echo.echo.by)} reagiu: ${a.name} atingiu ${this.displayName(echo.victim)} duas vezes.`);
    this.logOrders(r.events);
    this.afterEvents(r.events, seat, { type: 'ability' });
    this.refreshSentinels();
    // dá tempo de a animação terminar antes da próxima ação dos bots (inclusive outra habilidade)
    this.abilityHoldUntil = Date.now() + Math.min(1900, this.cfg.botDelayMs * 1.7);
    this.emit(r.events);
    this.changed();
    this.schedule();
    return ok({ data: r.data });
  }

  /** O que Seirios grita no chat ao dar a ordem. */
  orderLine(ev) {
    const t = this.displayName(ev.target);
    const line = {
      virar: `${t}, jogue virada a sua carta mais forte!`,
      aceitar: `${t}, aceite o próximo truco!`,
      correr: `${t}, corra do próximo truco!`,
      pedir: `${t}, peça truco!`,
      atacar: `${t}, ataque o seu parceiro!`,
      ajudar: ev.favor != null && ev.favor !== ev.seat ? `${t}, use a sua habilidade a favor de ${this.displayName(ev.favor)}!` : `${t}, use a sua habilidade a meu favor!`,
      calar: `${t}, guarde as suas habilidades!`,
    }[ev.order];
    return line ? `Ordem do General: ${line}` : 'Ordem do General!';
  }

  /** O que Oren diz, com a voz mansa, ao persuadir (as mesmas ordens da Ordem do General). */
  persuasionLine(ev) {
    const t = this.displayName(ev.target);
    return {
      virar: `${t}, escute com calma... essa sua carta mais forte fica melhor virada.`,
      aceitar: `${t}, confie em mim: aceite o próximo truco.`,
      correr: `${t}, para que arriscar? Corra do próximo truco.`,
      pedir: `${t}, você está com cara de quem pede truco... peça!`,
      atacar: `${t}, seu parceiro anda folgado demais, não acha?`,
      ajudar: ev.favor != null && ev.favor !== ev.seat ? `${t}, seja gentil e use a sua habilidade a favor de ${this.displayName(ev.favor)}.` : `${t}, seja gentil e use a sua habilidade a meu favor.`,
      calar: `${t}, guarde essas habilidades para outra hora, sim?`,
    }[ev.order] || null;
  }

  /** "Por ordem de X" (Ordem do General) ou "Persuadido por X" (Persuasão). */
  orderedPrefix(ordered) {
    const boss = this.displayName(ordered.by);
    return ordered.via === 'persuasao' ? `Persuadido por ${boss}` : `Por ordem de ${boss}`;
  }

  /** Registra no histórico o que foi feito por ordem (truco pedido, aceito ou corrido; habilidade forçada). */
  logOrders(events) {
    for (const e of events || []) {
      if (!e.ordered) continue;
      const by = this.orderedPrefix(e.ordered);
      const who = this.displayName(e.seat);
      if (e.type === 'bet') this.addLog(`${by}, ${who} pediu ${e.name || 'truco'}.`);
      else if (e.type === 'respond') this.addLog(`${by}, ${who} ${e.answer === 'run' ? 'correu' : 'aceitou'}.`);
      else if (e.type === 'ability') {
        const name = (AB.ABILITIES[e.ability] || {}).name || e.ability;
        this.addLog(e.favor ? `${by}, ${who} usou ${name} a favor de ${this.displayName(e.target)}.` : `${by}, ${who} usou ${name} no próprio parceiro, ${this.displayName(e.target)}.`);
      }
    }
  }

  afterEvents(events, actorSeat, action) {
    for (const ev of events) {
      if (ev.type === 'handEnd') {
        const pubView = E.getView(this.match, null);
        AI.observeHand(this.botMemory, pubView, this.handAskers);
        const team = ev.winnerTeam;
        if (team !== 'none') {
          const names = this.seats.map((_, i) => i).filter((i) => this.teamOf(i) === team).map((i) => this.displayName(i));
          const why = ev.reason === 'run' ? ' (adversário correu)' : ev.reason === 'elevenRun' ? ' (correram da Mão de Onze)' : '';
          this.addLog(`${names.join(' & ')} +${ev.points} ponto(s)${why}. Placar ${ev.score[0]} × ${ev.score[1]}.`);
        } else {
          this.addLog('Mão empatada: ninguém pontua.');
        }
      }
      if (ev.type === 'matchEnd') {
        this.status = 'finished';
        const teams = [0, 1].map((t) => this.seats.map((_, i) => i).filter((i) => this.teamOf(i) === t).map((i) => this.displayName(i)));
        this.recordResult(ev, teams);
        this.addLog(`Fim de jogo! Vitória de ${teams[ev.winnerTeam].join(' & ')} (${ev.score[0]} × ${ev.score[1]}).`);
      }
    }
    this.botReactions(events, actorSeat, action);
    this.finishIfOver();
  }

  recordResult(ev, teams) {
    this.results.push({ ts: Date.now(), winnerTeam: ev.winnerTeam, score: ev.score, teams, mode: this.mode });
    if (this.results.length > 50) this.results.shift();
  }

  finishIfOver() {
    if (this.status !== 'finished') return;
    this.clearTimers();
    this.maybeAutoStart();
  }

  // ------------------------------------------------------- bots e cronômetro
  aiConfigFor(i) {
    const s = this.seats[i];
    const threats = this.threatsAgainst(i);
    if (s.kind === 'bot') return { botId: s.botId, difficulty: s.difficulty, memory: this.botMemory, threats };
    return { botId: 'oren', difficulty: s.autopilotDifficulty || 'normal', memory: this.botMemory, threats };
  }

  /**
   * Habilidades que os adversários ainda podem usar nesta mão (informação
   * pública: plaquinhas e anúncios da mesa). A IA usa isso para não apostar
   * tudo numa mão que ainda pode mudar, como a do Makoto com o Moldar Sombras pronto.
   */
  threatsAgainst(i) {
    const m = this.match;
    if (!m || !m.hand) return [];
    const out = [];
    const team = this.teamOf(i);
    // espelhos da nossa equipe: os que protegem este assento (ou a equipe toda, nos antigos) devolvem os
    // ataques com alvo; os que protegem a mesa devolvem as habilidades de mesa
    let mirrors = 0;
    let tableMirrors = 0;
    for (const k of Object.keys(m.mirrors || {})) {
      const mi = m.mirrors[k];
      if (!mi || this.teamOf(Number(k)) !== team) continue;
      if (mi.ward === 'table') tableMirrors += mi.left || 0;
      else if (mi.ward === i || !(Number.isInteger(mi.ward))) mirrors += mi.left || 0;
    }
    // alguém da nossa equipe marcado por eles: os ataques deles nele acontecem duas vezes
    const marked = Object.keys(m.marks || {}).some((k) => this.teamOf(Number(k)) === team && m.marks[k] && this.teamOf(m.marks[k].by) !== team);
    for (let o = 0; o < this.n; o++) {
      if (this.teamOf(o) === team) continue;
      for (const a of this.abilitiesOf(o)) {
        if (!AB.couldUseThisHand(m, o, a.id)) continue;
        if (AB.TARGETED[a.id] && mirrors > 0) continue;
        if (AB.TABLE[a.id] && tableMirrors > 0) continue;
        // as de usos por partida podem ser repetidas na mesma mão (até acabarem)
        out.push({ seat: o, ability: a.id, uses: a.uses ? AB.usesLeft(m, o, a.id) : 1, rate: a.uses ? AB.limitedUseRate(m, o) : undefined, ...(marked && AB.TARGETED[a.id] ? { double: true } : {}) });
      }
    }
    return out;
  }

  aiAct(i, reason) {
    const view = E.getView(this.match, i);
    // bots com habilidades decidem antes de jogar a carta (no máximo uma por vaza)
    if (reason === 'ai' && this.seats[i].kind === 'bot') {
      const statuses = this.abilitiesOf(i).map((a) => AB.status(this.match, i, a.id)).filter((st) => st && st.usable);
      if (statuses.length) {
        const want = AI.decideAbility(view, this.aiConfigFor(i), statuses);
        if (want && this.useAbility(i, want, { byAI: true }).ok) return; // joga depois da animação
      }
    }
    const d = AI.decide(view, this.aiConfigFor(i));
    if (!d) return;
    if (reason === 'timeout') this.emit([{ type: 'timeout', seat: i }]);
    const r = this.act(i, d, { byAI: true });
    if (!r.ok && d.type === 'bet') {
      this.act(i, { type: 'play', index: 0 }, { byAI: true });
    }
  }

  /** Identifica a decisão pendente (mão, fase, vaza, jogadas e pedido). Muda a cada ação de jogo. */
  decisionKey() {
    const m = this.match;
    const h = m && m.hand;
    if (!h) return m ? `${m.handNo}:${m.phase}` : '';
    return `${m.handNo}:${m.phase}:${h.tricks.length}:${h.tricks[h.tricks.length - 1].plays.length}:${h.pending ? h.pending.proposed : 0}`;
  }

  /** Quanto o bot "pensa" antes de agir. */
  botDelay(act, i) {
    const s = this.seats[i];
    const persona = s.kind === 'bot' ? BOTS[s.botId] : BOTS.oren;
    const base = this.cfg.botDelayMs;
    return act.kind === 'play'
      ? base * (0.7 + Math.random() * 0.8) * (persona.id === 'oren' || persona.id === 'leni' ? 1.2 : 1)
      : base * (1 + Math.random());
  }

  schedule() {
    if (this.timers.ai) { clearTimeout(this.timers.ai); this.timers.ai = null; }
    if (this.timers.turn) { clearTimeout(this.timers.turn); this.timers.turn = null; }
    if (this.timers.next) { clearTimeout(this.timers.next); this.timers.next = null; }
    if (this.timers.idle) { clearTimeout(this.timers.idle); this.timers.idle = null; }
    this.deadline = null;
    if (this.closed) return; // servidor encerrando
    if (this.status !== 'playing' || !this.match) return;
    const m = this.match;
    const version = this.version;
    if (m.phase === 'handOver' || m.phase === 'idle') {
      this.timers.next = setTimeout(() => { this.timers.next = null; this.nextHand(); }, this.handPause());
      return;
    }
    const act = this.engine.pendingActors(m);
    if (!act) return;
    const humanSeats = act.seats.filter((i) => this.humanControlled(i));
    const aiSeats = act.seats.filter((i) => !this.humanControlled(i));
    if (humanSeats.length === 0 && aiSeats.length) {
      const i = aiSeats[0];
      const hold = Math.max(0, (this.abilityHoldUntil || 0) - Date.now());
      const delay = hold + this.botDelay(act, i);
      this.timers.ai = setTimeout(() => {
        this.timers.ai = null;
        if (this.status !== 'playing' || !this.match) return;
        // Algo mudou na mesa sem mexer no jogo (alguém entrou para assistir, saiu, foi silenciado...):
        // reavalia de quem é a vez em vez de abandonar a jogada, senão a mesa ficaria parada.
        if (this.version !== version) { this.schedule(); return; }
        this.aiAct(i, 'ai');
      }, delay);
      return;
    }
    // humano demorando: um bot puxa conversa
    this.timers.idle = setTimeout(() => {
      this.timers.idle = null;
      if (this.version === version && this.status === 'playing') this.speakRandom('idle', 0.8);
    }, 9000 + Math.random() * 6000);
    if (this.timers.idle.unref) this.timers.idle.unref();
    // humano decide: cronômetro (se configurado)
    if (this.turnTime > 0) {
      const anyOnline = humanSeats.some((i) => {
        const s = this.seats[i];
        return s.kind === 'bot' ? true : this.isOnline(s.playerId);
      });
      const key = this.decisionKey();
      let ms = (anyOnline ? this.turnTime : Math.min(this.turnTime, 20)) * 1000;
      const now = Date.now();
      // reconexões não reiniciam o relógio da mesma decisão
      if (this.deadlineKey === key && this.deadlineAt > now) ms = Math.min(ms, this.deadlineAt - now);
      this.deadlineKey = key;
      this.deadlineAt = now + ms;
      this.deadline = now + ms;
      this.timers.turn = setTimeout(() => {
        this.timers.turn = null;
        if (this.status !== 'playing' || !this.match) return;
        // vale enquanto a MESMA decisão estiver pendente; mudanças que não mexem no jogo
        // (plateia entrando ou saindo) não cancelam o tempo esgotado
        if (this.decisionKey() !== key) return;
        const who = act.kind === 'play' ? act.seats[0] : (aiSeats[0] ?? humanSeats[0]);
        this.aiAct(who, 'timeout');
      }, ms);
    }
  }

  // ---------------------------------------------------------------- falas
  say(i, key, mood = null, chance = 1) {
    const s = this.seats[i];
    if (!s || s.kind !== 'bot') return false;
    const persona = BOTS[s.botId];
    const now = Date.now();
    const last = this.lastSpeech[i] || 0;
    const important = ['truco', 'six', 'nine', 'twelve', 'winMatch', 'loseMatch'].includes(key);
    if (!important && (now - last < 3500 || now - this.lastSpeech.any < 1200)) return false;
    if (Math.random() > chance * (important ? 1 : persona.chattiness)) return false;
    const lines = (this.phrasesOf(s.botId) || {})[key];
    if (!lines || !lines.length) return false;
    const recent = (s._recent = s._recent || []);
    const options = lines.filter((l) => !recent.includes(l));
    const text = pick(options.length ? options : lines);
    recent.push(text);
    if (recent.length > 4) recent.shift();
    this.lastSpeech[i] = now;
    this.lastSpeech.any = now;
    this.emit([{ type: 'say', seat: i, text, mood: mood || moodFor(key) }]);
    return true;
  }

  speakRandom(key, chance) {
    const bots = this.seats.map((s, i) => (s.kind === 'bot' ? i : -1)).filter((i) => i >= 0);
    if (bots.length) this.say(pick(bots), key, null, chance);
  }

  speakTeam(team, key, chance) {
    const bots = this.seats.map((s, i) => (s.kind === 'bot' && this.teamOf(i) === team ? i : -1)).filter((i) => i >= 0);
    if (bots.length && key) this.say(pick(bots), key, null, chance);
  }

  botReactions(events, actorSeat) {
    const betKey = { 3: 'truco', 6: 'six', 9: 'nine', 12: 'twelve' };
    for (const ev of events) {
      if (ev.type === 'bet') this.say(ev.seat, betKey[ev.value], 'taunt', 1);
      else if (ev.type === 'respond') {
        if (ev.answer === 'accept') this.say(ev.seat, 'accept', 'confident', 0.8);
        else if (ev.answer === 'raise') this.say(ev.seat, 'raise', 'taunt', 1);
        else if (ev.answer === 'run') {
          this.say(ev.seat, 'run', 'sad', 0.8);
          const opp = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) !== this.teamOf(ev.seat) && this.seats[i].kind === 'bot');
          if (opp.length) this.say(pick(opp), 'opponentRuns', 'laugh', 0.9);
        }
      } else if (ev.type === 'play' && ev.card && this.match && this.match.hand && ev.card[0] === this.match.hand.manilhaRank && ev.card[1] === 'p') {
        this.say(ev.seat, 'manilha', 'taunt', 0.7);
      } else if (ev.type === 'trick' && ev.winnerSeat != null && Math.random() < 0.45) {
        this.say(ev.winnerSeat, 'winTrick', 'happy', 0.6);
      } else if (ev.type === 'eleven') {
        const bots = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) === ev.team && this.seats[i].kind === 'bot');
        if (bots.length) this.say(pick(bots), ev.choice === 'play' ? 'elevenPlay' : 'elevenRun', null, 0.9);
      } else if (ev.type === 'handEnd' && ev.winnerTeam !== 'none' && ev.reason !== 'run') {
        const winners = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) === ev.winnerTeam && this.seats[i].kind === 'bot');
        const losers = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) !== ev.winnerTeam && this.seats[i].kind === 'bot');
        if (this.status !== 'finished' && this.match.phase !== 'matchOver') {
          if (winners.length && Math.random() < 0.6) this.say(pick(winners), 'winHand', 'happy', 0.8);
          else if (losers.length) this.say(pick(losers), 'loseHand', 'angry', 0.6);
        }
      } else if (ev.type === 'ability') {
        this.abilityReaction(ev);
      } else if (ev.type === 'matchEnd') {
        const winners = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) === ev.winnerTeam && this.seats[i].kind === 'bot');
        const losers = this.seats.map((s, i) => i).filter((i) => this.teamOf(i) !== ev.winnerTeam && this.seats[i].kind === 'bot');
        if (winners.length) this.say(pick(winners), 'winMatch', 'cheer', 1);
        else if (losers.length) this.say(pick(losers), 'loseMatch', 'angry', 1);
      }
    }
    void actorSeat;
  }

  /** A fala de quem é atingido (ou vê) uma habilidade. */
  reactionKey(id) {
    return {
      reflexao: 'abBlind', pancada: 'abPancada', manga: 'abManga', substituicao: 'abSubst', moldar: 'abSombra',
      telepatia: 'abTelepatia', substituicao_total: 'abSubstTotal', persuasao: 'abPersuasao', falsificacao: 'abFalsif', cerveja: 'abCerveja',
      gota_fogo: 'abDestroy', relampago: 'abDestroy', fluxo_gelo: 'abDestroy', pancada_rapida: 'abPancada', troca_rapida: 'abVira',
      sentinela: 'abSentinel', maos_fantasmas: 'abSteal', comer_vira: 'abEat', extracao: 'abSombra',
      marca: 'abMark', espelho: 'abMirror', molhar_vira: 'abWetVira', martelada: 'abHammer', ordem: 'abOrder',
    }[id];
  }

  abilityReaction(ev) {
    const bots = (pred) => this.seats.map((s, i) => i).filter((i) => this.seats[i].kind === 'bot' && pred(i));
    const key = this.reactionKey(ev.ability);
    // obrigado pela Ordem do General (ou convencido pela Persuasão): quem usou pede desculpas (ou
    // resmunga) e o parceiro atingido reclama
    if (ev.ordered) {
      const sorry = ev.ordered.via === 'persuasao' ? 'abPersuaded' : 'abOrdered';
      if (this.seats[ev.seat] && this.seats[ev.seat].kind === 'bot') setTimeout(() => this.say(ev.seat, sorry, 'sad', 1.4), 1900).unref?.();
      if (!ev.favor && key && this.seats[ev.target] && this.seats[ev.target].kind === 'bot') setTimeout(() => this.say(ev.target, key, 'angry', 1.2), 3200).unref?.();
      return;
    }
    // ataque devolvido por um espelho: quem lançou reclama
    if (ev.reflected) {
      if (this.seats[ev.seat] && this.seats[ev.seat].kind === 'bot') setTimeout(() => this.say(ev.seat, 'abReflected', 'angry', 1.4), 1500).unref?.();
      return;
    }
    if (!key) return;
    const caster = this.seats[ev.seat];
    if (caster && caster.kind === 'bot' && caster.controller === 'ai') {
      // o bot que usou comenta a própria habilidade
      const own = ev.ability === 'substituicao' ? (ev.swapped ? 'substUse' : 'substFail') : `use_${ev.ability}`;
      this.say(ev.seat, own, null, 1.4);
      const t = this.seats[ev.target];
      if (ev.swapped !== false && t && t.kind === 'bot') setTimeout(() => this.say(ev.target, key, null, 1.2), 1600).unref?.();
      return;
    }
    // o alvo reclama; sem alvo, algum adversário de quem usou comenta
    let who = ev.target != null && this.seats[ev.target] && this.seats[ev.target].kind === 'bot' ? [ev.target] : [];
    // carta destruída de outra pessoa: quem comenta não fala como se a carta fosse dele
    const say = who.length || (key !== 'abDestroy' && key !== 'abSteal') ? key : (key === 'abSteal' ? 'abStealSeen' : 'abDestroySeen');
    if (!who.length) who = bots((i) => this.teamOf(i) !== this.teamOf(ev.seat));
    if (!who.length) who = bots(() => true);
    if (who.length) setTimeout(() => this.say(pick(who), say, null, 0.95), 1300).unref?.();
  }

  // ---------------------------------------------------------------- visões
  seatInfo(i, forMaster) {
    const s = this.seats[i];
    const base = { index: i, team: this.teamOf(i), kind: s.kind };
    if (s.kind === 'human') {
      Object.assign(base, {
        name: s.name, avatar: s.avatar, online: this.isOnline(s.playerId), autopilot: !!s.autopilot, left: !!s.left,
        muted: this.muted.has(s.playerId),
      });
      base.abilities = this.abilityChips(i);
      if (forMaster) Object.assign(base, { playerId: s.playerId, autopilotDifficulty: s.autopilotDifficulty || 'normal' });
    } else if (s.kind === 'bot') {
      Object.assign(base, {
        name: s.displayName, botId: s.botId, title: BOTS[s.botId].title, character: !!BOTS[s.botId].character, controller: s.controller,
        difficulty: s.difficulty, online: true,
      });
      base.abilities = this.abilityChips(i);
      const passive = this.passiveOf(i);
      if (passive) base.passive = passive.id;
      if (forMaster) base.controllerId = s.controllerId;
    }
    return base;
  }

  lobbySummary() {
    const free = this.seats.filter((s) => s.kind === 'empty').length;
    return {
      id: this.id, name: this.name, ...this.gameInfo(), isPrivate: this.isPrivate, locked: this.locked,
      status: this.status, humans: this.humans(), maxHumans: this.maxHumans, free,
      spectators: this.spectators.size,
      seats: this.seats.map((_, i) => this.seatInfo(i, false)),
      score: this.match ? this.match.score.slice() : Array(this.gameType === 'truco' ? 2 : this.n).fill(0),
      canJoin: !this.locked && (this.status === 'waiting' || this.status === 'finished') && free > 0 && this.humans() < this.maxHumans,
      canWatch: !this.locked,
      openCards: this.openCards,
    };
  }

  /** Visão personalizada da mesa para um jogador. */
  viewFor(player, isMaster) {
    const mySeat = this.seatOf(player.id);
    const ctrl = isMaster ? this.controlledSeatOf(player.id) : -1;
    const seated = mySeat >= 0 || ctrl >= 0;
    // Espectador: escolhe a perspectiva (mesa inteira ou um jogador). As cartas só
    // vão para ele se a mesa permitir (ou se for o Mestre). Quem está sentado nunca
    // entra aqui: a decisão é do servidor, pelo assento, não por nada que o cliente diga.
    let spectate = null;
    let pov = null;
    if (!seated) {
      const want = this.pov.get(player.id);
      if (Number.isInteger(want) && want >= 0 && want < this.n && this.seats[want].kind !== 'empty') pov = want;
      spectate = { open: !!isMaster || this.openCards, pov };
    }
    // o bot controlado pelo Mestre tem prioridade sobre o lugar próprio dele (que a IA segura)
    const viewSeat = ctrl >= 0 ? ctrl : mySeat >= 0 ? mySeat : pov;
    const canAct = seated && this.canActFor(viewSeat, player, isMaster);
    const game = this.match ? this.engine.getView(this.match, seated || spectate.open ? viewSeat : null) : null;
    if (game && !canAct) game.legal = null;
    if (spectate && spectate.open && this.match && this.match.hand && this.match.phase !== 'matchOver') {
      Object.assign(spectate, this.openHands());
    }
    const act = this.match && this.status === 'playing' ? this.engine.pendingActors(this.match) : null;
    return {
      id: this.id,
      name: this.name,
      ...this.gameInfo(),
      status: this.status,
      pauseReason: this.pauseReason,
      locked: this.locked,
      isPrivate: this.isPrivate,
      turnTime: this.turnTime,
      autoStart: this.autoStart,
      rulesId: this.rulesId,
      maxHumans: this.maxHumans,
      version: this.version,
      seats: this.seats.map((_, i) => this.seatInfo(i, isMaster)),
      you: {
        playerId: player.id,
        seat: mySeat >= 0 ? mySeat : null,
        controlledSeat: ctrl >= 0 ? ctrl : null,
        viewSeat,
        canAct,
        role: ctrl >= 0 ? 'master-bot' : mySeat >= 0 ? 'player' : isMaster ? 'master' : 'spectator',
        spectating: !seated,
        muted: this.muted.has(player.id),
        autopilot: mySeat >= 0 && ctrl < 0 ? !!this.seats[mySeat].autopilot : false,
        abilities: canAct ? this.abilityStatusesFor(viewSeat) : [],
      },
      game,
      spectate,
      openCards: this.openCards,
      actors: act ? { kind: act.kind, seats: act.seats } : null,
      deadline: this.deadline,
      serverNow: Date.now(),
      spectators: this.spectators.size,
      results: this.results.slice(-5),
    };
  }

  /** Mãos abertas (só para quem assiste, quando a mesa permite). */
  openHands() {
    const h = this.match.hand;
    return {
      hands: h.cards.map((cs) => cs.slice()),
      origins: h.cards.map((cs, s) => cs.map((c) => E.originOf(h, s, c))),
      forged: (h.forged || []).filter((f) => h.cards[f.seat] && h.cards[f.seat].includes(f.card)).map((f) => ({ seat: f.seat, card: f.card, kind: f.kind })),
    };
  }

  /** Habilidades públicas do assento para as plaquinhas: id e recarga. */
  abilityChips(i) {
    return this.abilitiesOf(i).map((a) => ({
      id: a.id,
      readyIn: this.match ? AB.readyIn(this.match, i, a.id) : 0,
      usesLeft: a.uses ? (this.match ? AB.usesLeft(this.match, i, a.id) : this.maxUses(i, a.id)) : null,
      sealed: !!(this.match && AB.honestyAtTable(this.match)),
    }));
  }

  abilityStatusesFor(seat) {
    if (!(seat >= 0)) return [];
    return this.abilitiesOf(seat).map((a) => {
      if (!this.match) return { id: a.id, name: a.name, cooldown: a.cooldown, readyIn: 0, uses: a.uses ? this.maxUses(seat, a.id) : null, usesLeft: a.uses ? this.maxUses(seat, a.id) : null, usable: false, reason: 'Aguardando a partida.', targets: [] };
      const st = AB.status(this.match, seat, a.id);
      if (this.status !== 'playing') { st.usable = false; st.reason = 'A partida não está em andamento.'; }
      else if (!this.humanControlled(seat)) { st.usable = false; st.reason = 'Piloto automático ligado.'; }
      return st;
    });
  }

  adminSummary(getPlayer) {
    return {
      ...this.lobbySummary(),
      turnTime: this.turnTime,
      autoStart: this.autoStart,
      rulesId: this.rulesId,
      pauseReason: this.pauseReason,
      seats: this.seats.map((_, i) => this.seatInfo(i, true)),
      spectatorList: [...this.spectators].map((id) => {
        const p = getPlayer(id);
        return { playerId: id, name: p ? p.name : '?', online: this.isOnline(id), muted: this.muted.has(id) };
      }),
      handNo: this.match ? this.match.handNo : 0,
      value: this.match && this.match.hand ? this.match.hand.value : 1,
      history: this.match && this.match.history ? this.match.history.slice(-30) : [],
      abilityLog: this.match && this.match.abilityLog ? this.match.abilityLog.slice(-20).map((e) => ({ ...e, name: this.displayName(e.seat), targetName: e.target != null ? this.displayName(e.target) : null })) : [],
      results: this.results.slice(-20),
      log: this.log.slice(-40),
      createdAt: this.createdAt,
    };
  }

  // ---------------------------------------------------------- persistência
  toJSON() {
    return {
      id: this.id, name: this.name, gameType: this.gameType, mode: this.mode, isPrivate: this.isPrivate, passwordHash: this.passwordHash,
      maxHumans: this.maxHumans, turnTime: this.turnTime, rulesId: this.rulesId, autoStart: this.autoStart,
      locked: this.locked, openCards: this.openCards, seats: this.seats.map((s) => {
        const c = { ...s };
        delete c._recent;
        return c;
      }),
      spectators: [...this.spectators], banned: [...this.banned], muted: [...this.muted],
      status: this.status, pauseReason: this.pauseReason, match: this.match, chat: this.chat.slice(-MAX_CHAT),
      log: this.log, results: this.results, botMemory: this.botMemory, handAskers: this.handAskers,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(data, hooks, config) {
    const t = new this(data, hooks, config);
    // após reinício do servidor: controle manual volta para a IA e partidas ficam pausadas
    for (const s of t.seats) if (s.kind === 'bot') { s.controller = 'ai'; s.controllerId = null; }
    if (t.status === 'playing') {
      t.status = 'paused';
      t.pauseReason = 'Servidor reiniciado. A partida continua quando os jogadores voltarem.';
      t.resumeWhenReady = true;
    }
    t.spectators.clear();
    t.syncPassives();
    return t;
  }

  /** Retoma partidas pausadas por reinício quando todos os humanos voltarem. */
  tryAutoResume() {
    if (!this.resumeWhenReady || this.status !== 'paused') return;
    const allBack = this.seats.every((s) => s.kind !== 'human' || s.autopilot || this.isOnline(s.playerId));
    if (allBack && this.isFull()) {
      this.resumeWhenReady = false;
      this.resume();
    }
  }

  // ----------------------------------------------------------------- chat
  pushChat(msg) {
    this.chat.push(msg);
    if (this.chat.length > MAX_CHAT) this.chat.shift();
  }

  deleteChat(id) {
    const i = this.chat.findIndex((m) => m.id === id);
    if (i < 0) return fail('Mensagem não encontrada.');
    this.chat.splice(i, 1);
    return ok();
  }
}

function moodFor(key) {
  return {
    truco: 'taunt', six: 'taunt', nine: 'taunt', twelve: 'taunt', accept: 'confident', raise: 'taunt', run: 'sad',
    opponentRuns: 'laugh', winTrick: 'happy', loseTrick: 'angry', winHand: 'happy', loseHand: 'angry',
    winMatch: 'cheer', loseMatch: 'angry', manilha: 'taunt', greet: 'happy', idle: 'idle', iron: 'surprised',
    abVision: 'angry', abShown: 'angry', abIce: 'surprised', abBlind: 'surprised', abPancada: 'surprised', abManga: 'angry',
    abSubst: 'angry', substUse: 'taunt', substFail: 'sad', abSombra: 'surprised',
    abTelepatia: 'surprised', abSubstTotal: 'angry', abPersuasao: 'surprised', abFalsif: 'angry', abCerveja: 'angry',
    use_pancada: 'cheer', use_manga: 'taunt', use_telepatia: 'taunt', use_substituicao_total: 'taunt',
    use_persuasao: 'happy', use_falsificacao: 'taunt', use_cerveja: 'laugh',
  }[key] || 'happy';
}

module.exports = { Table, AVATARS, BOT_IDS };
