'use strict';
/**
 * Ponto de entrada: servidor HTTP (arquivos estáticos) + WebSocket (/ws).
 *   npm start   →   http://localhost:3000
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { version: VERSION } = require('../package.json');
const config = require('./config');
const { attachWebSocketServer } = require('./ws');
const { GameServer } = require('./game-server');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
    "connect-src 'self' ws: wss:; media-src 'self' blob:; script-src 'self'; object-src 'none'; base-uri 'self'",
};

function createServer(cfg = config) {
  const game = new GameServer(cfg);
  const cache = new Map();

  function serveStatic(req, res) {
    let urlPath;
    try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); } catch { urlPath = '/'; }
    if (urlPath === '/') urlPath = '/index.html';
    const file = path.normalize(path.join(cfg.publicDir, urlPath));
    if (!file.startsWith(cfg.publicDir + path.sep)) { res.writeHead(403); res.end(); return; }
    const ext = path.extname(file).toLowerCase();
    fs.stat(file, (serr, st) => fs.readFile(file, (err, buf) => {
      if (serr || err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS }); res.end('Não encontrado'); return; }
      // "no-cache" + ETag: o navegador guarda o arquivo, mas confere a cada visita
      // (resposta 304, sem baixar de novo). Assim uma versão nova aparece na hora.
      const etag = `W/"${buf.length.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        ETag: etag,
        'Last-Modified': st.mtime.toUTCString(),
        ...SECURITY_HEADERS,
      };
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { 'Cache-Control': 'no-cache', ETag: etag, ...SECURITY_HEADERS });
        res.end();
        return;
      }
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && ['.html', '.js', '.css', '.json', '.svg', '.ttf'].includes(ext);
      if (gz) {
        let z = cache.get(file);
        if (!z || z.size !== buf.length || z.mtime !== st.mtimeMs) { z = { size: buf.length, mtime: st.mtimeMs, data: zlib.gzipSync(buf) }; cache.set(file, z); }
        headers['Content-Encoding'] = 'gzip';
        headers.Vary = 'Accept-Encoding';
        res.writeHead(200, headers);
        res.end(z.data);
      } else {
        res.writeHead(200, headers);
        res.end(buf);
      }
    }));
  }

  const server = http.createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, version: VERSION, tables: game.tables.size, connections: game.conns.size }));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    serveStatic(req, res);
  });

  const wss = attachWebSocketServer(server, {
    path: '/ws',
    maxPayload: 16 * 1024,
    allowedOrigins: cfg.allowedOrigins,
    onConnection(conn, req) {
      let ip = req.socket.remoteAddress || 'unknown';
      if (cfg.trustProxy && req.headers['x-forwarded-for']) ip = String(req.headers['x-forwarded-for']).split(',')[0].trim();
      game.handleConnection(conn, ip);
    },
  });

  return { server, game, wss };
}

if (require.main === module) {
  const { server, game, wss } = createServer();
  server.listen(config.port, config.host, () => {
    console.log(`🍺 Truco da Taverna aberto em http://localhost:${config.port}`);
    if (game.usingDefaultPassword) {
      console.warn('⚠️  Usando a senha inicial do Mestre. Troque-a no painel ou defina MASTER_PASSWORD_HASH (veja o README).');
    }
  });
  const stop = () => {
    console.log('Fechando a taverna...');
    game.shutdown();
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { createServer };
