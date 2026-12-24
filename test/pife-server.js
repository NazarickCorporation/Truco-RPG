'use strict';
/** Apoio dos testes de mesa do Pife: servidor de verdade numa porta livre, jogadores e Mestre pela rede. */
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const baseConfig = require('../server/config');
const { createServer } = require('../server/index');
const { TestClient } = require('./client');

const ids = (s) => s.split(' ');
const CARD = /"([A2-9TJQK][oecp][a-z])"/g;

async function startServer(extra = {}) {
  const dataDir = extra.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'pife-'));
  const cfg = { ...baseConfig, dataDir, persist: true, botDelayMs: 15, handPauseMs: 30, masterPasswordHash: '', masterPasswordPlain: '', ...extra };
  const { server, game, wss } = createServer(cfg);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  return {
    cfg, game, url,
    async client() { const c = new TestClient(url); await c.open(); return c; },
    async stop() { game.shutdown(); wss.close(); await new Promise((r) => server.close(r)); },
  };
}
async function player(srv, name, avatar = 'elfo', token = null) {
  const c = await srv.client();
  await c.hello(token);
  assert.ok((await c.req({ t: 'profile', name, avatar })).ok);
  return c;
}
async function master(srv) {
  const c = await srv.client();
  await c.hello();
  assert.ok((await c.req({ t: 'masterLogin', password: 'makhyma' })).ok);
  return c;
}
async function create(m, opts) {
  const r = await m.req({ t: 'admin', op: 'createTable', name: 'Pife', gameType: 'pife', autoStart: false, ...opts });
  assert.ok(r.ok, r.error);
  return r.data.tableId;
}
const bots = (list, difficulty = 'normal') => list.map((botId, seat) => ({ botId, difficulty, seat })).filter((b) => b.botId);
/** Monta a rodada em andamento no servidor. */
function rig(t, hands, { lixo = [], lastSeat = null, turn = 0, step = 'draw', top = [] } = {}) {
  const h = t.match.hand;
  h.cards = hands.map((c) => c.slice());
  const used = new Set([...hands.flat(), ...lixo, ...top]);
  const { makeDeck } = require('../server/pife/cards');
  h.monte = [...makeDeck().filter((c) => !used.has(c)), ...top];
  h.lixo = lixo.slice();
  h.origins = Object.fromEntries(hands.flatMap((cs, s) => cs.map((c) => [c, s])).concat(lixo.map((c) => [c, lastSeat || 0])));
  h.lastDiscard = lixo.length && lastSeat !== null ? { card: lixo.at(-1), seat: lastSeat } : null;
  h.turn = turn; h.step = step; h.taken = null; h.drawn = null; h.picks = [];
  t.abilityHoldUntil = 0; t.discardedAt = 0;
  t.changed(); t.schedule();
}
/** Espera uma condição do servidor. */
async function until(fn, ms = 4000, what = 'condição') {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error(`Tempo esgotado esperando: ${what}`);
}

module.exports = { ids, CARD, startServer, player, master, create, bots, rig, until };
