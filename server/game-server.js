'use strict';
/**
 * Servidor do jogo: sessões de jogadores, protocolo de mensagens, permissões,
 * sincronização das mesas e painel do Mestre.
 *
 * Mensagens (JSON) do cliente: { t: <tipo>, rid?: <id da requisição>, ... }
 * Respostas: { t: 'ack', rid, ok, error?, data? }
 */
const crypto = require('crypto');
const { version: VERSION } = require('../package.json');
const { AVATARS, BOT_IDS } = require('./tables');
const { createTable, tableFromJSON } = require('./table-factory');
const { MasterAuth, randomToken, sha256 } = require('./auth');
const { SpamGuard, QUICK_MESSAGES, QUICK_MESSAGES_PIFE, sanitizeText, sanitizeName, makeMessage } = require('./chat');
const { BOTS, DIFFICULTIES } = require('./ai/personalities');
const { listVariants } = require('./truco/rules');
const AB = require('./truco/abilities');
const PIFE = require('./pife/abilities');
const { Store } = require('./persistence');

const PLAYER_TTL_MS = 14 * 24 * 60 * 60 * 1000;

class GameServer {
  constructor(config, { store } = {}) {
    this.cfg = config;
    this.store = store || new Store(config.dataDir, config.persist);
    this.players = new Map();     // id -> player
    this.tokenIndex = new Map();  // sha256(token) -> id
    this.tables = new Map();
    this.conns = new Set();
    this.spam = new SpamGuard();
    this.dirtyTables = new Set();
    this.flushScheduled = false;
    this.lobbyDirty = false;
    this.adminDirty = false;

    this.masterHash = this.store.loadMasterHash() || config.masterPasswordHash || null;
    if (!this.masterHash && config.masterPasswordPlain) {
      this.masterHash = require('./auth').hashPassword(config.masterPasswordPlain);
    }
    if (!this.masterHash) {
      this.masterHash = config.defaultMasterHash;
      this.usingDefaultPassword = true;
    }
    this.auth = new MasterAuth({
      getHash: () => this.masterHash,
      setHash: (h) => { this.masterHash = h; this.usingDefaultPassword = false; this.store.saveMasterHash(h); },
    });
    this.restore();
  }

  // ------------------------------------------------------------ persistência
  hooks() {
    return {
      onChange: (t) => this.tableChanged(t),
      onEvents: (t, evs) => this.tableEvents(t, evs),
      onChatLine: (t, seat, text) => this.sayInChat(t, seat, text),
      isOnline: (pid) => this.isOnline(pid),
    };
  }

  restore() {
    const data = this.store.load();
    if (!data) return;
    const now = Date.now();
    for (const p of data.players || []) {
      if (now - (p.lastSeen || 0) > PLAYER_TTL_MS && !p.tableId) continue;
      const player = { id: p.id, tokenHash: p.tokenHash, name: p.name || null, avatar: p.avatar || null, tableId: p.tableId || null, conns: new Set(), lastSeen: p.lastSeen || now, aids: [] };
      this.players.set(player.id, player);
      this.tokenIndex.set(player.tokenHash, player.id);
    }
    for (const td of data.tables || []) {
      try {
        const t = tableFromJSON(td, this.hooks(), this.cfg);
        this.tables.set(t.id, t);
      } catch (e) {
        console.warn('[restauração] mesa ignorada:', e.message);
      }
    }
    for (const p of this.players.values()) if (p.tableId && !this.tables.has(p.tableId)) p.tableId = null;
    this.auth.importSessions(data.masterSessions);
    console.log(`[restauração] ${this.tables.size} mesa(s) e ${this.players.size} jogador(es) recuperados.`);
  }

  snapshot() {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      tables: [...this.tables.values()].map((t) => t.toJSON()),
      players: [...this.players.values()].map((p) => ({ id: p.id, tokenHash: p.tokenHash, name: p.name, avatar: p.avatar, tableId: p.tableId, lastSeen: p.lastSeen })),
      masterSessions: this.auth.exportSessions(),
    };
  }

  persist() {
    this.store.scheduleSave(() => this.snapshot());
  }

  // ---------------------------------------------------------------- jogadores
  createPlayer() {
    const token = randomToken();
    const player = { id: crypto.randomBytes(8).toString('hex'), tokenHash: sha256(token), name: null, avatar: null, tableId: null, conns: new Set(), lastSeen: Date.now(), aids: [] };
    this.players.set(player.id, player);
    this.tokenIndex.set(player.tokenHash, player.id);
    return { player, token };
  }

  isOnline(playerId) {
    const p = this.players.get(playerId);
    return !!(p && p.conns.size > 0);
  }

  getPlayer(id) {
    return this.players.get(id) || null;
  }

  // ----------------------------------------------------------------- conexão
  handleConnection(conn, ip = 'unknown') {
    conn.ip = ip;
    conn.player = null;
    conn.isMaster = false;
    conn.masterToken = null;
    conn.rate = { windowStart: Date.now(), count: 0, strikes: 0 };
    this.conns.add(conn);
    conn.on('message', (raw) => this.onRaw(conn, raw));
    conn.on('close', () => this.onClose(conn));
  }

  onClose(conn) {
    this.conns.delete(conn);
    const p = conn.player;
    if (!p) return;
    p.conns.delete(conn);
    p.lastSeen = Date.now();
    if (p.conns.size === 0 && p.tableId) {
      const t = this.tables.get(p.tableId);
      if (t) t.presenceChanged(p.id);
    }
    this.lobbyDirty = true;
    this.adminDirty = true;
    this.scheduleFlush();
  }

  send(conn, msg) {
    try { conn.send(msg); } catch { /* conexão fechando */ }
  }

  reply(conn, rid, res) {
    if (rid === undefined || rid === null) {
      if (res && !res.ok && res.error) this.send(conn, { t: 'error', error: res.error });
      return;
    }
    this.send(conn, { t: 'ack', rid, ok: !!(res && res.ok), error: res && res.error, data: res && res.data });
  }

  onRaw(conn, raw) {
    const now = Date.now();
    const r = conn.rate;
    if (now - r.windowStart > 5000) { r.windowStart = now; r.count = 0; }
    r.count += 1;
    if (r.count > 60) {
      r.strikes += 1;
      if (r.strikes > 3) conn.close(1008, 'flood');
      return;
    }
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    let res;
    try {
      res = this.dispatch(conn, msg);
    } catch (e) {
      console.error('[erro]', msg.t, e);
      res = { ok: false, error: 'Erro interno do servidor.' };
    }
    if (res !== undefined) this.reply(conn, msg.rid, res);
  }

  dispatch(conn, msg) {
    if (msg.t === 'hello') return this.onHello(conn, msg);
    if (msg.t === 'ping') return { ok: true, data: { now: Date.now() } };
    if (!conn.player) return { ok: false, error: 'Sessão não iniciada.' };
    const p = conn.player;

    // ação repetida (reenvio após reconexão): ignora sem erro
    if (typeof msg.aid === 'string') {
      if (p.aids.includes(msg.aid)) return { ok: true, data: { duplicate: true } };
      p.aids.push(msg.aid);
      if (p.aids.length > 60) p.aids.shift();
    }

    switch (msg.t) {
      case 'profile': return this.onProfile(conn, msg);
      case 'lobby': this.sendLobby(conn); return { ok: true };
      case 'join': return this.onJoin(conn, msg);
      case 'watch': return this.onWatch(conn, msg);
      case 'pov': return this.onPov(conn, msg);
      case 'leave': return this.onLeave(conn);
      case 'sit': return this.withTable(p, (t) => t.sit(p, msg.seat));
      case 'play': return this.onGame(conn, msg, { type: 'play', cardId: typeof msg.cardId === 'string' ? msg.cardId : null, index: Number.isInteger(msg.index) ? msg.index : null, covered: !!msg.covered });
      case 'bet': return this.onGame(conn, msg, { type: 'bet' });
      case 'respond': return this.onGame(conn, msg, { type: 'respond', answer: String(msg.answer) });
      case 'eleven': return this.onGame(conn, msg, { type: 'eleven', choice: String(msg.choice) });
      case 'draw': return this.onGame(conn, msg, { type: 'draw', from: String(msg.from) });
      case 'discard': return this.onGame(conn, msg, { type: 'discard', cardId: typeof msg.cardId === 'string' ? msg.cardId : null });
      case 'pick': return this.onGame(conn, msg, { type: 'pick', cardId: typeof msg.cardId === 'string' ? msg.cardId : null });
      case 'pass': return this.onGame(conn, msg, { type: 'pass', cards: Array.isArray(msg.cards) ? msg.cards.slice(0, 10).map(String) : [] });
      case 'knock': return this.onGame(conn, msg, { type: 'knock' });
      case 'ability': return this.onAbility(conn, msg);
      case 'chat': return this.onChat(conn, msg.text);
      case 'quick': return this.onChat(conn, this.quickMessage(conn.player, msg.key), true);
      case 'masterLogin': return this.onMasterLogin(conn, msg);
      case 'masterLogout': return this.onMasterLogout(conn);
      case 'admin': return this.onAdmin(conn, msg);
      default: return { ok: false, error: 'Mensagem desconhecida.' };
    }
  }

  onHello(conn, msg) {
    let player = null;
    let token = null;
    if (typeof msg.token === 'string' && msg.token.length >= 20) {
      const id = this.tokenIndex.get(sha256(msg.token));
      if (id) player = this.players.get(id);
    }
    if (!player) ({ player, token } = this.createPlayer());
    if (conn.player && conn.player !== player) conn.player.conns.delete(conn);
    conn.player = player;
    player.conns.add(conn);
    player.lastSeen = Date.now();
    if (typeof msg.masterToken === 'string' && this.auth.validate(msg.masterToken)) {
      conn.isMaster = true;
      conn.masterToken = msg.masterToken;
    }
    const table = player.tableId ? this.tables.get(player.tableId) : null;
    if (!table) player.tableId = null;
    this.send(conn, {
      t: 'welcome',
      playerId: player.id,
      token, // só vem preenchido quando a sessão é nova
      profile: { name: player.name, avatar: player.avatar },
      isMaster: conn.isMaster,
      masterDefaultPassword: conn.isMaster ? !!this.usingDefaultPassword : undefined,
      tableId: player.tableId,
      catalog: this.catalog(),
      serverNow: Date.now(),
      version: VERSION,
    });
    this.sendLobby(conn);
    if (table) {
      this.send(conn, { t: 'table', view: table.viewFor(player, conn.isMaster) });
      this.send(conn, { t: 'chatHistory', tableId: table.id, messages: table.chat.slice(-40) });
      table.presenceChanged(player.id);
      table.tryAutoResume();
    }
    if (conn.isMaster) this.sendAdmin(conn);
    this.lobbyDirty = true;
    this.adminDirty = true;
    this.scheduleFlush();
    return undefined;
  }

  catalog() {
    return {
      avatars: AVATARS,
      // NPCs da taverna e, depois, os personagens jogáveis (que também podem sentar como bots)
      bots: BOT_IDS.map((id) => ({ id, name: BOTS[id].name, title: BOTS[id].title, character: !!BOTS[id].character, abilities: AB.abilitiesForBot(id).map((a) => a.id), passive: (AB.passiveForBot(id) || {}).id || null })),
      difficulties: Object.values(DIFFICULTIES).map((d) => ({ id: d.id, label: d.label })),
      variants: listVariants(),
      quick: QUICK_MESSAGES,
      quickPife: QUICK_MESSAGES_PIFE,
      abilities: AB.list(),
      pifeAbilities: PIFE.list(),
      passives: AB.listPassives(),
    };
  }

  onProfile(conn, msg) {
    const p = conn.player;
    const name = sanitizeName(msg.name);
    if (!name) return { ok: false, error: 'Digite um nome com pelo menos 2 letras.' };
    if (!AVATARS.includes(msg.avatar)) return { ok: false, error: 'Escolha um dos personagens.' };
    p.name = name;
    p.avatar = msg.avatar;
    const t = p.tableId && this.tables.get(p.tableId);
    if (t) {
      const i = t.seatOf(p.id);
      if (i >= 0 && t.status !== 'playing' && t.status !== 'paused') {
        t.seats[i].name = name;
        t.seats[i].avatar = msg.avatar;
        t.changed();
      }
    }
    this.persist();
    return { ok: true, data: { name, avatar: p.avatar } };
  }

  withTable(p, fn) {
    const t = p.tableId && this.tables.get(p.tableId);
    if (!t) return { ok: false, error: 'Você não está em uma mesa.' };
    return fn(t);
  }

  leaveCurrent(conn, exceptTableId = null) {
    const p = conn.player;
    if (!p.tableId || p.tableId === exceptTableId) return;
    const t = this.tables.get(p.tableId);
    if (t) t.leave(p);
    p.tableId = null;
  }

  onJoin(conn, msg) {
    const p = conn.player;
    const t = this.tables.get(msg.tableId);
    if (!t) return { ok: false, error: 'Mesa não encontrada.' };
    this.leaveCurrent(conn, t.id);
    const r = t.join(p, { seat: Number.isInteger(msg.seat) ? msg.seat : null, password: msg.password }, conn.isMaster);
    if (!r.ok) return r;
    p.tableId = t.id;
    this.send(conn, { t: 'chatHistory', tableId: t.id, messages: t.chat.slice(-40) });
    this.tableChanged(t);
    return { ok: true, data: { tableId: t.id, seat: r.seat, spectator: r.spectator, message: r.message } };
  }

  onWatch(conn, msg) {
    const p = conn.player;
    const t = this.tables.get(msg.tableId);
    if (!t) return { ok: false, error: 'Mesa não encontrada.' };
    this.leaveCurrent(conn, t.id);
    const r = conn.isMaster ? { ok: true } : t.watch(p, msg.password);
    if (!r.ok) return r;
    p.tableId = t.id;
    this.send(conn, { t: 'chatHistory', tableId: t.id, messages: t.chat.slice(-40) });
    this.tableChanged(t);
    return { ok: true, data: { tableId: t.id, spectator: true } };
  }

  /** Espectador troca de perspectiva: mesa inteira (seat null) ou um dos jogadores. */
  onPov(conn, msg) {
    const p = conn.player;
    const t = p.tableId && this.tables.get(p.tableId);
    if (!t) return { ok: false, error: 'Você não está em uma mesa.' };
    const r = t.setPov(p, Number.isInteger(msg.seat) ? msg.seat : null, conn.isMaster);
    if (!r.ok) return r;
    for (const c of this.viewersOf(t)) if (c.player === p) this.send(c, { t: 'table', view: t.viewFor(p, c.isMaster) });
    return { ok: true, data: { pov: r.pov } };
  }

  onLeave(conn) {
    this.leaveCurrent(conn);
    this.send(conn, { t: 'left' });
    this.lobbyDirty = true;
    this.scheduleFlush();
    return { ok: true };
  }

  /** Ação de jogo. Valida quem pode agir pelo assento — nunca confia no cliente. */
  onGame(conn, msg, action) {
    const p = conn.player;
    const t = p.tableId && this.tables.get(p.tableId);
    if (!t) return { ok: false, error: 'Você não está em uma mesa.' };
    const seat = t.actingSeatOf(p.id, conn.isMaster);
    if (seat < 0) return { ok: false, error: 'Espectadores não podem jogar.' };
    if (Number.isInteger(msg.seat) && msg.seat !== seat) return { ok: false, error: 'Você não controla esse assento.' };
    if (!t.canActFor(seat, p, conn.isMaster)) return { ok: false, error: 'Você não controla esse assento agora.' };
    return t.act(seat, action);
  }

  /** Habilidade especial: só o dono do assento (humano) pode usar. */
  onAbility(conn, msg) {
    const p = conn.player;
    const t = p.tableId && this.tables.get(p.tableId);
    if (!t) return { ok: false, error: 'Você não está em uma mesa.' };
    const seat = t.actingSeatOf(p.id, conn.isMaster);
    if (seat < 0) return { ok: false, error: 'Só jogadores sentados usam habilidades.' };
    if (!t.canActFor(seat, p, conn.isMaster)) return { ok: false, error: 'Você não controla esse assento agora.' };
    const r = t.useAbility(seat, {
      ability: typeof msg.ability === 'string' ? msg.ability.slice(0, 32) : null,
      target: Number.isInteger(msg.target) ? msg.target : null,
      cardId: typeof msg.cardId === 'string' ? msg.cardId.slice(0, 4) : null,
      index: Number.isInteger(msg.index) ? msg.index : null,
      toCard: typeof msg.toCard === 'string' ? msg.toCard.slice(0, 4) : null,
      // Espelho: quem proteger (o assento ou a mesa); Ordem do General e Persuasão: a ordem e a favor de quem
      ward: msg.ward === 'table' ? 'table' : Number.isInteger(msg.ward) ? msg.ward : null,
      order: typeof msg.order === 'string' ? msg.order.slice(0, 16) : null,
      favor: Number.isInteger(msg.favor) ? msg.favor : null,
    });
    return r;
  }

  /** Fala de um personagem sentado, registrada no chat da mesa (frases de habilidade). */
  sayInChat(t, seat, text) {
    const s = t.seats[seat];
    if (!s || s.kind === 'empty') return;
    const msg = makeMessage({ from: s.kind === 'human' ? s.playerId : `seat:${seat}`, name: t.displayName(seat), text, kind: 'user' });
    msg.seat = seat;
    msg.ability = true;
    t.pushChat(msg);
    this.broadcastTable(t, { t: 'chat', tableId: t.id, message: msg });
    this.persist();
  }

  /** Mensagem rápida da lista do jogo daquela mesa. */
  quickMessage(p, key) {
    const t = p.tableId && this.tables.get(p.tableId);
    const list = t && t.gameType === 'pife' ? QUICK_MESSAGES_PIFE : QUICK_MESSAGES;
    return typeof key === 'string' && Object.hasOwn(list, key) ? list[key] : undefined;
  }

  onChat(conn, rawText, quick = false) {
    const p = conn.player;
    const t = p.tableId && this.tables.get(p.tableId);
    if (!t) return { ok: false, error: 'Entre em uma mesa para conversar.' };
    if (!p.name) return { ok: false, error: 'Escolha um nome primeiro.' };
    if (t.muted.has(p.id) && !conn.isMaster) return { ok: false, error: 'O Mestre silenciou você nesta mesa.' };
    const text = sanitizeText(rawText);
    if (!text) return { ok: false, error: quick ? 'Mensagem rápida inválida.' : 'Mensagem vazia.' };
    const why = conn.isMaster ? null : this.spam.check(p.id, text);
    if (why) return { ok: false, error: why };
    const name = conn.isMaster && t.seatOf(p.id) < 0 ? `Mestre` : p.name;
    const msg = makeMessage({ from: p.id, name, text, kind: conn.isMaster ? 'master' : quick ? 'quick' : 'user' });
    const seat = t.seatOf(p.id);
    msg.seat = seat >= 0 ? seat : null;
    t.pushChat(msg);
    this.broadcastTable(t, { t: 'chat', tableId: t.id, message: msg });
    this.persist();
    return { ok: true };
  }

  // ------------------------------------------------------------------ Mestre
  onMasterLogin(conn, msg) {
    const r = this.auth.login(msg.password, conn.ip);
    if (!r.ok) return r;
    conn.isMaster = true;
    conn.masterToken = r.token;
    if (!conn.player.name) conn.player.name = 'Mestre';
    this.sendAdmin(conn);
    this.persist();
    return { ok: true, data: { masterToken: r.token, defaultPassword: !!this.usingDefaultPassword } };
  }

  onMasterLogout(conn) {
    if (conn.masterToken) this.auth.logout(conn.masterToken);
    const p = conn.player;
    for (const t of this.tables.values()) {
      const i = t.controlledSeatOf(p.id);
      if (i >= 0) t.releaseControl(i);
    }
    conn.isMaster = false;
    conn.masterToken = null;
    this.persist();
    return { ok: true };
  }

  requireMaster(conn) {
    return conn.isMaster && this.auth.validate(conn.masterToken);
  }

  onAdmin(conn, msg) {
    if (!this.requireMaster(conn)) {
      conn.isMaster = false;
      return { ok: false, error: 'Acesso negado: somente o Mestre pode fazer isso.' };
    }
    const p = conn.player;
    const op = String(msg.op || '');
    if (op === 'overview') { this.sendAdmin(conn); return { ok: true }; }
    if (op === 'createTable') return this.adminCreateTable(msg);
    if (op === 'changePassword') return this.auth.changePassword(msg.current, msg.next);

    const t = this.tables.get(msg.tableId);
    if (!t) return { ok: false, error: 'Mesa não encontrada.' };
    const seat = Number.isInteger(msg.seat) ? msg.seat : null;
    const seatOk = seat !== null && seat >= 0 && seat < t.n;
    let r;
    switch (op) {
      case 'updateTable': r = t.update(this.tableOptions(msg, true)); break;
      case 'deleteTable': r = this.adminDeleteTable(t); break;
      case 'addBot': r = t.addBot(String(msg.botId), String(msg.difficulty || 'normal'), seat); break;
      case 'removeBot': r = seatOk ? t.removeBot(seat) : { ok: false, error: 'Assento inválido.' }; break;
      case 'setDifficulty': r = seatOk ? t.setDifficulty(seat, String(msg.difficulty)) : { ok: false, error: 'Assento inválido.' }; break;
      case 'takeControl': {
        if (!seatOk) return { ok: false, error: 'Assento inválido.' };
        this.leaveCurrent(conn, t.id);
        r = t.takeControl(seat, p.id);
        if (r.ok) p.tableId = t.id;
        break;
      }
      case 'releaseControl': r = seatOk ? t.releaseControl(seat) : { ok: false, error: 'Assento inválido.' }; break;
      case 'watch': {
        this.leaveCurrent(conn, t.id);
        const ctrl = t.controlledSeatOf(p.id);
        if (ctrl >= 0) t.releaseControl(ctrl);
        p.tableId = t.id;
        this.send(conn, { t: 'chatHistory', tableId: t.id, messages: t.chat.slice(-40) });
        this.tableChanged(t);
        r = { ok: true };
        break;
      }
      case 'start': r = t.start(); break;
      case 'pause': r = t.pause(); break;
      case 'resume': r = t.resume(); break;
      case 'restart': r = t.restart(); break;
      case 'end': r = t.end(); break;
      case 'swapSeats': r = t.swapSeats(msg.a, msg.b); break;
      case 'assignSeat': {
        const target = this.players.get(msg.playerId);
        if (!target || target.tableId !== t.id) return { ok: false, error: 'O jogador precisa estar assistindo a esta mesa.' };
        r = t.assignSeat(seat, target);
        break;
      }
      case 'autopilot': r = seatOk ? t.setAutopilot(seat, !!msg.on, String(msg.difficulty || 'normal')) : { ok: false, error: 'Assento inválido.' }; break;
      case 'kick': {
        r = t.kick(String(msg.playerId));
        const target = this.players.get(String(msg.playerId));
        if (target && target.tableId === t.id) {
          target.tableId = null;
          for (const c of target.conns) this.send(c, { t: 'kicked', tableId: t.id, reason: 'Você foi expulso da mesa pelo Mestre.' });
        }
        break;
      }
      case 'mute': r = t.setMuted(String(msg.playerId), !!msg.muted); break;
      case 'deleteMessage': {
        r = t.deleteChat(String(msg.messageId));
        if (r.ok) this.broadcastTable(t, { t: 'chatDelete', tableId: t.id, messageId: String(msg.messageId) });
        break;
      }
      case 'clearChat': {
        t.chat = [];
        this.broadcastTable(t, { t: 'chatHistory', tableId: t.id, messages: [] });
        r = { ok: true };
        break;
      }
      default: return { ok: false, error: 'Operação desconhecida.' };
    }
    if (r && r.ok) { this.adminDirty = true; this.lobbyDirty = true; this.persist(); this.scheduleFlush(); }
    return r;
  }

  tableOptions(msg, partial = false) {
    const o = {};
    if (!partial || msg.name !== undefined) o.name = sanitizeText(msg.name || '', 32) || undefined;
    if (!partial || msg.mode !== undefined) o.mode = msg.mode === '2v2' ? '2v2' : '1v1';
    // o jogo e os lugares são escolhidos ao criar a mesa e não mudam depois
    if (!partial) { o.gameType = msg.gameType === 'pife' ? 'pife' : 'truco'; o.seatCount = parseInt(msg.seats, 10); }
    if (msg.target !== undefined) o.target = parseInt(msg.target, 10); // vitórias para ganhar (Pife)
    if (msg.abilities !== undefined) o.abilities = !!msg.abilities; // com ou sem habilidades (Pife)
    if (msg.isPrivate !== undefined) o.isPrivate = !!msg.isPrivate;
    if (typeof msg.password === 'string' && msg.password.trim()) o.password = msg.password.trim().slice(0, 64);
    if (msg.maxHumans !== undefined) o.maxHumans = parseInt(msg.maxHumans, 10);
    if (msg.turnTime !== undefined) o.turnTime = parseInt(msg.turnTime, 10);
    if (msg.rulesId !== undefined) o.rulesId = String(msg.rulesId);
    if (msg.autoStart !== undefined) o.autoStart = !!msg.autoStart;
    if (msg.locked !== undefined) o.locked = !!msg.locked;
    if (msg.openCards !== undefined) o.openCards = !!msg.openCards;
    for (const k of Object.keys(o)) if (o[k] === undefined || Number.isNaN(o[k])) delete o[k];
    return o;
  }

  adminCreateTable(msg) {
    if (this.tables.size >= 60) return { ok: false, error: 'Limite de mesas atingido.' };
    const o = this.tableOptions(msg);
    if (!o.name) o.name = `Mesa ${this.tables.size + 1}`;
    if (o.isPrivate && !o.password) return { ok: false, error: 'Mesas privadas precisam de senha.' };
    const t = createTable(o, this.hooks(), this.cfg);
    this.tables.set(t.id, t);
    t.addLog(`Mesa criada pelo Mestre (${t.gameType === 'pife' ? `Pife, ${t.n} lugares` : t.mode}).`);
    if (Array.isArray(msg.bots)) {
      for (const b of msg.bots.slice(0, t.n)) if (b && b.botId) t.addBot(String(b.botId), String(b.difficulty || 'normal'), Number.isInteger(b.seat) ? b.seat : null);
    }
    this.tableChanged(t);
    this.adminDirty = true;
    this.lobbyDirty = true;
    this.persist();
    this.scheduleFlush();
    return { ok: true, data: { tableId: t.id } };
  }

  adminDeleteTable(t) {
    t.clearTimers();
    this.tables.delete(t.id);
    for (const p of this.players.values()) {
      if (p.tableId === t.id) {
        p.tableId = null;
        for (const c of p.conns) this.send(c, { t: 'tableClosed', tableId: t.id, reason: 'O Mestre fechou esta mesa.' });
      }
    }
    return { ok: true };
  }

  // -------------------------------------------------------- sincronização
  viewersOf(t) {
    const out = [];
    for (const c of this.conns) if (c.player && c.player.tableId === t.id) out.push(c);
    return out;
  }

  broadcastTable(t, msg) {
    const text = JSON.stringify(msg);
    for (const c of this.viewersOf(t)) this.send(c, text);
  }

  tableChanged(t) {
    this.dirtyTables.add(t.id);
    this.lobbyDirty = true;
    this.adminDirty = true;
    this.persist();
    this.scheduleFlush();
  }

  tableEvents(t, events) {
    this.broadcastTable(t, { t: 'events', tableId: t.id, events });
  }

  scheduleFlush() {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    setImmediate(() => this.flush());
  }

  flush() {
    this.flushScheduled = false;
    for (const id of this.dirtyTables) {
      const t = this.tables.get(id);
      if (!t) continue;
      for (const c of this.viewersOf(t)) this.send(c, { t: 'table', view: t.viewFor(c.player, c.isMaster) });
    }
    this.dirtyTables.clear();
    if (this.lobbyDirty) {
      this.lobbyDirty = false;
      const text = JSON.stringify({ t: 'lobby', tables: this.lobbyList() });
      for (const c of this.conns) if (c.player && !c.player.tableId) this.send(c, text);
    }
    if (this.adminDirty) {
      this.adminDirty = false;
      for (const c of this.conns) if (c.isMaster) this.sendAdmin(c);
    }
  }

  lobbyList() {
    return [...this.tables.values()].sort((a, b) => a.createdAt - b.createdAt).map((t) => t.lobbySummary());
  }

  sendLobby(conn) {
    this.send(conn, { t: 'lobby', tables: this.lobbyList() });
  }

  sendAdmin(conn) {
    if (!this.requireMaster(conn)) return;
    let online = 0;
    for (const p of this.players.values()) if (p.conns.size) online++;
    this.send(conn, {
      t: 'admin',
      tables: [...this.tables.values()].sort((a, b) => a.createdAt - b.createdAt).map((t) => t.adminSummary((id) => this.getPlayer(id))),
      online,
      defaultPassword: !!this.usingDefaultPassword,
    });
  }

  shutdown() {
    // as mesas param de vez: conexões que fecharem depois disso não reagendam jogadas
    for (const t of this.tables.values()) { t.closed = true; t.clearTimers(); }
    this.store.saveNow();
  }
}

module.exports = { GameServer };
