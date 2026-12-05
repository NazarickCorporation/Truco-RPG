'use strict';
/**
 * Servidor WebSocket (RFC 6455) sem dependências externas.
 * Suporta mensagens de texto, fragmentação, ping/pong, fechamento e limite de tamanho.
 * Os navegadores usam o WebSocket nativo — nada a instalar no cliente.
 */
const crypto = require('crypto');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { CONT: 0x0, TEXT: 0x1, BIN: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xa };

class WSConnection extends EventEmitter {
  constructor(socket, req, { maxPayload }) {
    super();
    this.socket = socket;
    this.req = req;
    this.maxPayload = maxPayload;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentOp = null;
    this.fragmentSize = 0;
    this.closed = false;
    this.alive = true;
    socket.setNoDelay(true);
    socket.on('data', (d) => this._onData(d));
    socket.on('close', () => this._finish(1006, 'socket closed'));
    socket.on('error', () => this._finish(1006, 'socket error'));
  }

  get readyState() {
    return this.closed ? 3 : 1;
  }

  _onData(chunk) {
    if (this.closed) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (!this.closed) {
      const frame = this._parseFrame();
      if (!frame) break;
      this._handleFrame(frame);
    }
  }

  _parseFrame() {
    const b = this.buffer;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const rsv = b[0] & 0x70;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (rsv) { this.close(1002, 'RSV'); return null; }
    if (!masked) { this.close(1002, 'frames do cliente devem ser mascarados'); return null; }
    if (len === 126) {
      if (b.length < 4) return null;
      len = b.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      const hi = b.readUInt32BE(2);
      if (hi !== 0) { this.close(1009, 'muito grande'); return null; }
      len = b.readUInt32BE(6); off = 10;
    }
    if (len > this.maxPayload) { this.close(1009, 'mensagem muito grande'); return null; }
    if (b.length < off + 4 + len) return null;
    const mask = b.subarray(off, off + 4);
    off += 4;
    const payload = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) payload[i] = b[off + i] ^ mask[i & 3];
    this.buffer = b.subarray(off + len);
    return { fin, opcode, payload };
  }

  _handleFrame({ fin, opcode, payload }) {
    switch (opcode) {
      case OP.TEXT:
      case OP.BIN:
        if (this.fragmentOp !== null) { this.close(1002, 'fragmento inesperado'); return; }
        if (fin) { this._deliver(opcode, payload); return; }
        this.fragmentOp = opcode; this.fragments = [payload]; this.fragmentSize = payload.length;
        return;
      case OP.CONT:
        if (this.fragmentOp === null) { this.close(1002, 'continuação sem início'); return; }
        this.fragments.push(payload);
        this.fragmentSize += payload.length;
        if (this.fragmentSize > this.maxPayload) { this.close(1009, 'mensagem muito grande'); return; }
        if (fin) {
          const op = this.fragmentOp;
          const data = Buffer.concat(this.fragments);
          this.fragmentOp = null; this.fragments = []; this.fragmentSize = 0;
          this._deliver(op, data);
        }
        return;
      case OP.PING:
        this._send(OP.PONG, payload);
        return;
      case OP.PONG:
        this.alive = true;
        return;
      case OP.CLOSE: {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        this.close(code === 1005 ? 1000 : code, '');
        return;
      }
      default:
        this.close(1002, 'opcode desconhecido');
    }
  }

  _deliver(opcode, data) {
    if (opcode === OP.TEXT) this.emit('message', data.toString('utf8'));
    else this.emit('binary', data);
  }

  _send(opcode, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode; header[1] = 127; header.writeUInt32BE(0, 2); header.writeUInt32BE(len, 6);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }

  send(data) {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    this._send(OP.TEXT, Buffer.from(text, 'utf8'));
  }

  ping() {
    this._send(OP.PING, Buffer.alloc(0));
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const r = Buffer.from(String(reason).slice(0, 100), 'utf8');
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0);
    r.copy(p, 2);
    try { this._send(OP.CLOSE, p); } catch { /* ignore */ }
    this._finish(code, reason);
    setTimeout(() => this.socket.destroy(), 200).unref();
  }

  terminate() {
    this._finish(1006, 'terminated');
    this.socket.destroy();
  }

  _finish(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this.socket.end();
    this.emit('close', code, reason);
  }
}

/**
 * Anexa o servidor WebSocket a um http.Server.
 * @param {import('http').Server} server
 * @param {{path?:string, maxPayload?:number, allowedOrigins?:string[], heartbeatMs?:number, onConnection:(conn:WSConnection, req)=>void}} opts
 */
function attachWebSocketServer(server, opts) {
  const path = opts.path || '/ws';
  const maxPayload = opts.maxPayload || 32 * 1024;
  const heartbeatMs = opts.heartbeatMs || 25000;
  const conns = new Set();

  server.on('upgrade', (req, socket) => {
    const url = (req.url || '').split('?')[0];
    const key = req.headers['sec-websocket-key'];
    const reject = (code, msg) => {
      socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      socket.destroy();
    };
    if (url !== path) return reject(404, 'Not Found');
    if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key) return reject(400, 'Bad Request');
    if (req.headers['sec-websocket-version'] !== '13') return reject(426, 'Upgrade Required');
    if (opts.allowedOrigins && opts.allowedOrigins.length) {
      const origin = req.headers.origin || '';
      if (!opts.allowedOrigins.includes(origin)) return reject(403, 'Forbidden');
    }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const conn = new WSConnection(socket, req, { maxPayload });
    conns.add(conn);
    conn.on('close', () => conns.delete(conn));
    opts.onConnection(conn, req);
  });

  // Detecção de conexões mortas (queda de rede, celular dormindo etc.)
  const timer = setInterval(() => {
    for (const c of conns) {
      if (!c.alive) { c.terminate(); continue; }
      c.alive = false;
      c.ping();
    }
  }, heartbeatMs);
  timer.unref();

  return {
    connections: conns,
    close() {
      clearInterval(timer);
      for (const c of conns) c.close(1001, 'servidor encerrando');
    },
  };
}

module.exports = { attachWebSocketServer, WSConnection };
