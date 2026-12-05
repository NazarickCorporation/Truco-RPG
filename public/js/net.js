// Conexão em tempo real com o servidor (WebSocket) com reconexão automática.
const TOKEN_KEY = 'taverna.token';
const MASTER_KEY = 'taverna.master';

export class Net {
  constructor() {
    this.handlers = new Map();
    this.pending = new Map();
    this.rid = 0;
    this.aid = 0;
    this.status = 'connecting';
    this.backoff = 600;
    this.ws = null;
    this.serverOffset = 0;
  }

  get token() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
  set token(v) { try { localStorage.setItem(TOKEN_KEY, v); } catch { /* */ } }
  get masterToken() { try { return localStorage.getItem(MASTER_KEY); } catch { return null; } }
  set masterToken(v) { try { if (v) localStorage.setItem(MASTER_KEY, v); else localStorage.removeItem(MASTER_KEY); } catch { /* */ } }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  emit(type, msg) {
    for (const fn of this.handlers.get(type) || []) {
      try { fn(msg); } catch (e) { console.error(e); }
    }
  }

  setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.emit('status', s);
  }

  connect() {
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    this.setStatus('connecting');
    let ws;
    try { ws = new WebSocket(url); } catch { this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 600;
      this.setStatus('online');
      ws.send(JSON.stringify({ t: 'hello', token: this.token, masterToken: this.masterToken }));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.serverNow) this.serverOffset = msg.serverNow - Date.now();
      if (msg.t === 'table' && msg.view && msg.view.serverNow) this.serverOffset = msg.view.serverNow - Date.now();
      if (msg.t === 'ack') {
        const p = this.pending.get(msg.rid);
        if (p) { this.pending.delete(msg.rid); clearTimeout(p.to); p.resolve(msg); }
        return;
      }
      if (msg.t === 'welcome' && msg.token) this.token = msg.token;
      this.emit(msg.t, msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.setStatus('offline');
      for (const [, p] of this.pending) { clearTimeout(p.to); p.resolve({ ok: false, error: 'Conexão perdida.' }); }
      this.pending.clear();
      this.retry();
    };
    ws.onerror = () => { /* onclose cuida */ };
  }

  retry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(8000, this.backoff * 1.7);
  }

  send(msg) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  request(msg, timeout = 8000) {
    return new Promise((resolve) => {
      const rid = ++this.rid;
      if (!this.send({ ...msg, rid })) { resolve({ ok: false, error: 'Sem conexão com a taverna.' }); return; }
      const to = setTimeout(() => { this.pending.delete(rid); resolve({ ok: false, error: 'O servidor demorou a responder.' }); }, timeout);
      this.pending.set(rid, { resolve, to });
    });
  }

  /** Ação de jogo com identificador único (evita duplicidade em reenvios). */
  action(msg) {
    return this.request({ ...msg, aid: `${Date.now().toString(36)}-${++this.aid}` });
  }

  serverNow() { return Date.now() + this.serverOffset; }
}
