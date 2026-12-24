'use strict';
/** Cliente WebSocket mínimo para os testes de integração (usa o WebSocket nativo do Node ≥ 22). */
let ridSeq = 0;

class TestClient {
  constructor(url) {
    this.url = url;
    this.inbox = [];
    this.waiters = [];
    this.pending = new Map();
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => resolve(this);
      this.ws.onerror = (e) => reject(e);
      this.ws.onmessage = (ev) => this._onMsg(JSON.parse(ev.data));
    });
  }

  _onMsg(msg) {
    if (msg.t === 'ack' && this.pending.has(msg.rid)) {
      this.pending.get(msg.rid)(msg);
      this.pending.delete(msg.rid);
      return;
    }
    if (msg.t === 'welcome') this.welcome = msg;
    if (msg.t === 'table') this.view = msg.view;
    if (msg.t === 'admin') this.admin = msg;
    if (msg.t === 'lobby') this.lobby = msg.tables;
    this.inbox.push(msg);
    for (const w of this.waiters.slice()) {
      if (w.pred(msg)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(msg); }
    }
  }

  raw(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  req(msg, timeout = 3000) {
    const rid = ++ridSeq;
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('timeout ' + msg.t)), timeout);
      this.pending.set(rid, (m) => { clearTimeout(to); resolve(m); });
      this.raw({ ...msg, rid });
    });
  }

  waitFor(rawPred, timeout = 4000, label = '') {
    const pred = (m) => { try { return rawPred(m); } catch { return false; } };
    const found = this.inbox.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve: (m) => { clearTimeout(to); resolve(m); } };
      this.waiters.push(w);
      const to = setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) { this.waiters.splice(i, 1); reject(new Error('waitFor timeout ' + label)); }
      }, timeout);
    });
  }

  /** Espera uma visão da mesa que satisfaça a condição. */
  waitView(rawPred, timeout = 4000, label = '') {
    const pred = (v) => { try { return rawPred(v); } catch { return false; } };
    if (this.view && pred(this.view)) return Promise.resolve(this.view);
    return this.waitFor((m) => m.t === 'table' && pred(m.view), timeout, label).then((m) => m.view);
  }

  clear() { this.inbox = []; }

  async hello(token = null, masterToken = null) {
    this.raw({ t: 'hello', token, masterToken });
    const w = await this.waitFor((m) => m.t === 'welcome');
    if (w.token) this.token = w.token;
    return w;
  }

  close() {
    try { this.ws.close(); } catch { /* */ }
  }
}

module.exports = { TestClient };
