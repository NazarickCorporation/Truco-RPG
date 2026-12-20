'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const AB = require('../server/truco/abilities');
const E2 = require('../server/truco/engine');
const os = require('os');
const fs = require('fs');
const path = require('path');
const baseConfig = require('../server/config');
const { createServer } = require('../server/index');
const { TestClient } = require('./client');

const PASSWORD = 'makhyma';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(extra = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taverna-'));
  const cfg = { ...baseConfig, dataDir, persist: true, botDelayMs: 40, handPauseMs: 60, masterPasswordHash: '', masterPasswordPlain: '', ...extra };
  const { server, game, wss } = createServer(cfg);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  return {
    cfg, game, url,
    async client() { const c = new TestClient(url); await c.open(); return c; },
    async stop() { game.shutdown(); wss.close(); await new Promise((r) => server.close(r)); },
  };
}

async function player(srv, name, avatar = 'elfo') {
  const c = await srv.client();
  await c.hello();
  const r = await c.req({ t: 'profile', name, avatar });
  assert.ok(r.ok, r.error);
  return c;
}

async function master(srv) {
  const c = await srv.client();
  await c.hello();
  const r = await c.req({ t: 'masterLogin', password: PASSWORD });
  assert.ok(r.ok, r.error);
  c.masterToken = r.data.masterToken;
  return c;
}

test('somente o Mestre cria mesas e acessa funções administrativas', async () => {
  const srv = await startServer();
  try {
    const p = await player(srv, 'Aragorn');
    let r = await p.req({ t: 'admin', op: 'createTable', name: 'Hack', mode: '1v1' });
    assert.equal(r.ok, false);
    assert.match(r.error, /Mestre/);
    assert.equal(srv.game.tables.size, 0);

    r = await p.req({ t: 'masterLogin', password: 'senha-errada' });
    assert.equal(r.ok, false);
    r = await p.req({ t: 'admin', op: 'createTable', name: 'Hack' });
    assert.equal(r.ok, false);

    // token de Mestre inventado não vale
    const fake = await srv.client();
    await fake.hello(null, 'x'.repeat(43));
    r = await fake.req({ t: 'admin', op: 'overview' });
    assert.equal(r.ok, false);

    const m = await master(srv);
    r = await m.req({ t: 'admin', op: 'createTable', name: 'Mesa do Dragão', mode: '2v2' });
    assert.ok(r.ok, r.error);
    assert.equal(srv.game.tables.size, 1);
    const tableId = r.data.tableId;

    for (const op of ['deleteTable', 'start', 'pause', 'addBot', 'kick', 'takeControl']) {
      r = await p.req({ t: 'admin', op, tableId, botId: 'brena', seat: 0, playerId: m.welcome.playerId });
      assert.equal(r.ok, false, `jogador comum executou ${op}`);
    }
    assert.ok(srv.game.tables.has(tableId));
    p.close(); m.close(); fake.close();
  } finally { await srv.stop(); }
});

test('login do Mestre limita tentativas por IP', async () => {
  const srv = await startServer();
  try {
    const c = await srv.client();
    await c.hello();
    for (let i = 0; i < 5; i++) assert.equal((await c.req({ t: 'masterLogin', password: 'nope' + i })).ok, false);
    const r = await c.req({ t: 'masterLogin', password: PASSWORD });
    assert.equal(r.ok, false);
    assert.match(r.error, /Muitas tentativas/);
    c.close();
  } finally { await srv.stop(); }
});

test('entrada de participantes: assentos exclusivos, mesa cheia, espectadores e senha', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    let r = await m.req({ t: 'admin', op: 'createTable', name: 'Privada', mode: '1v1', isPrivate: true, password: 'segredo', autoStart: false });
    const tableId = r.data.tableId;
    const a = await player(srv, 'Ana');
    const b = await player(srv, 'Beto', 'lupina');
    const c = await player(srv, 'Caio', 'guerreiro');

    assert.equal((await a.req({ t: 'join', tableId, password: 'errada' })).ok, false);
    // dois jogadores pedindo o mesmo assento ao mesmo tempo: só um consegue
    const [ra, rb] = await Promise.all([
      a.req({ t: 'join', tableId, password: 'segredo', seat: 0 }),
      b.req({ t: 'join', tableId, password: 'segredo', seat: 0 }),
    ]);
    assert.equal([ra.ok, rb.ok].filter(Boolean).length, 1);
    const loser = ra.ok ? b : a;
    r = await loser.req({ t: 'join', tableId, password: 'segredo' });
    assert.ok(r.ok);
    assert.equal(r.data.seat, 1);
    r = await c.req({ t: 'join', tableId, password: 'segredo' });
    assert.equal(r.ok, false, 'mesa cheia');
    r = await c.req({ t: 'watch', tableId, password: 'segredo' });
    assert.ok(r.ok);
    const v = await c.waitView((vv) => vv.id === tableId);
    assert.equal(v.you.role, 'spectator');

    // bloqueio de entrada
    await m.req({ t: 'admin', op: 'updateTable', tableId, locked: true });
    const d = await player(srv, 'Dani');
    r = await d.req({ t: 'watch', tableId, password: 'segredo' });
    assert.equal(r.ok, false);
    for (const x of [m, a, b, c, d]) x.close();
  } finally { await srv.stop(); }
});

test('partida 1v1 entre humanos: turnos validados no servidor e cartas ocultas', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Duelo', mode: '1v1', autoStart: false, turnTime: 0 });
    const a = await player(srv, 'Ana');
    const b = await player(srv, 'Beto', 'cartomante');
    await a.req({ t: 'join', tableId, seat: 0 });
    await b.req({ t: 'join', tableId, seat: 1 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const va = await a.waitView((v) => v.game && v.game.hand && v.game.phase === 'playing');
    const vb = await b.waitView((v) => v.game && v.game.hand && v.game.phase === 'playing');
    assert.equal(va.game.hand.myCards.length, 3);
    // nenhuma mensagem recebida por A contém as cartas de B (exceto a vira)
    const vira = va.game.hand.vira;
    const all = JSON.stringify(a.inbox);
    for (const card of vb.game.hand.myCards) if (card !== vira) assert.ok(!all.includes(`"${card}"`), `A viu ${card}`);

    const turn = va.game.hand.turn;
    const [mover, other] = turn === 0 ? [a, b] : [b, a];
    const moverView = turn === 0 ? va : vb;
    const otherView = turn === 0 ? vb : va;
    let r = await other.req({ t: 'play', cardId: otherView.game.hand.myCards[0] });
    assert.equal(r.ok, false, 'jogou fora da vez');
    r = await mover.req({ t: 'play', cardId: otherView.game.hand.myCards[0] });
    assert.equal(r.ok, false, 'jogou carta do adversário');
    const card = moverView.game.hand.myCards[0];
    r = await mover.req({ t: 'play', cardId: card, aid: 'acao-1' });
    assert.ok(r.ok, r.error);
    // reenvio da mesma ação (aid repetido) não é aplicado duas vezes
    r = await mover.req({ t: 'play', cardId: moverView.game.hand.myCards[1], aid: 'acao-1' });
    assert.ok(r.ok && r.data.duplicate);
    const seen = await other.waitView((v) => v.game.hand.tricks[0].plays.length === 1);
    assert.equal(seen.game.hand.tricks[0].plays[0].card, card);
    assert.equal(seen.game.hand.counts[turn], 2);

    // truco pelo jogador da vez
    r = await other.req({ t: 'bet' });
    assert.ok(r.ok, r.error);
    const pend = await mover.waitView((v) => v.game.hand.pending);
    assert.equal(pend.game.hand.pending.proposed, 3);
    assert.ok(pend.game.legal.respond);
    r = await other.req({ t: 'respond', answer: 'accept' });
    assert.equal(r.ok, false, 'respondeu o próprio pedido');
    r = await mover.req({ t: 'respond', answer: 'accept' });
    assert.ok(r.ok);
    await other.waitView((v) => v.game.hand.value === 3);
    for (const x of [m, a, b]) x.close();
  } finally { await srv.stop(); }
});

test('partida 2v2 com humanos e bots chega ao fim jogada no servidor', async () => {
  const srv = await startServer({ botDelayMs: 5, handPauseMs: 10 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Quarteto', mode: '2v2', autoStart: false, turnTime: 1,
      bots: [{ botId: 'brena', seat: 1, difficulty: 'easy' }, { botId: 'oren', seat: 2, difficulty: 'normal' }, { botId: 'leni', seat: 3, difficulty: 'hard' }] });
    const a = await player(srv, 'Ana');
    const r = await a.req({ t: 'join', tableId });
    assert.equal(r.data.seat, 0);
    // o humano não joga: o cronômetro (1s) faz a IA jogar por ele — partida não trava
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t = srv.game.tables.get(tableId);
    await a.waitView((v) => v.game && v.game.handNo >= 2, 45000, 'segunda mão');
    // acelera: coloca o humano no piloto automático
    await m.req({ t: 'admin', op: 'autopilot', tableId, seat: 0, on: true });
    const end = await a.waitView((v) => v.status === 'finished', 90000, 'fim');
    assert.ok(end.game.score.includes(12));
    assert.equal(t.results.length, 1);
    for (const x of [m, a]) x.close();
  } finally { await srv.stop(); }
});

test('reconexão: assento preservado e estado restaurado com o mesmo token', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Volta', mode: '1v1', autoStart: true, turnTime: 0,
      bots: [{ botId: 'leni', seat: 1 }] });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId, seat: 0 });
    const v1 = await a.waitView((v) => v.game && v.game.hand, 6000, 'mão iniciada');
    const token = a.token;
    a.close();
    await m.waitFor((msg) => msg.t === 'admin' && msg.tables[0].seats[0].online === false, 3000, 'offline');
    const t = srv.game.tables.get(tableId);
    assert.equal(t.seats[0].kind, 'human', 'assento preservado');
    assert.equal(t.status, 'playing', 'partida não foi encerrada');

    const a2 = await srv.client();
    const w = await a2.hello(token);
    assert.equal(w.playerId, v1.you.playerId);
    assert.equal(w.tableId, tableId);
    const v2 = await a2.waitView((v) => v.id === tableId);
    assert.equal(v2.you.seat, 0);
    assert.ok(v2.seats[0].online);
    assert.equal(v2.game.handNo >= 1, true);
    for (const x of [m, a2]) x.close();
  } finally { await srv.stop(); }
});

test('Mestre controla um bot manualmente; IA não joga por ele; devolução retoma a IA', async () => {
  const srv = await startServer({ botDelayMs: 30 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Bots', mode: '1v1', autoStart: false, turnTime: 0,
      bots: [{ botId: 'brena', seat: 0 }, { botId: 'oren', seat: 1 }] });
    const t = srv.game.tables.get(tableId);
    let r = await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 0 });
    assert.ok(r.ok, r.error);
    const outsider = await player(srv, 'Intruso');
    await outsider.req({ t: 'watch', tableId });
    r = await m.req({ t: 'admin', op: 'start', tableId });
    assert.ok(r.ok, r.error);

    // espera chegar a vez do assento 0 (controlado pelo Mestre)
    const v = await m.waitView((vv) => vv.game && vv.game.phase === 'playing' && vv.actors && vv.actors.seats.includes(0) && vv.game.legal && (vv.game.legal.play || vv.game.legal.respond), 6000, 'vez do mestre');
    assert.equal(v.you.controlledSeat, 0);
    assert.ok(Array.isArray(v.game.hand.myCards), 'Mestre vê as cartas do bot que controla');
    const before = JSON.stringify(t.match.hand.tricks);
    await sleep(300); // 10x o atraso da IA
    assert.equal(JSON.stringify(t.match.hand.tricks), before, 'a IA jogou no lugar do Mestre');

    // espectador comum não pode jogar pelo bot
    r = await outsider.req({ t: 'play', index: 0, seat: 0 });
    assert.equal(r.ok, false);

    if (v.game.legal.respond) r = await m.req({ t: 'respond', answer: 'accept' });
    else r = await m.req({ t: 'play', cardId: v.game.hand.myCards[0] });
    assert.ok(r.ok, r.error);

    r = await m.req({ t: 'admin', op: 'releaseControl', tableId, seat: 0 });
    assert.ok(r.ok);
    const hand = t.match.handNo;
    const played = t.match.hand.tricks.flatMap((x) => x.plays).length;
    await sleep(600);
    const progressed = t.match.handNo > hand || t.match.hand.tricks.flatMap((x) => x.plays).length > played;
    assert.ok(progressed, 'IA voltou a jogar');
    for (const x of [m, outsider]) x.close();
  } finally { await srv.stop(); }
});

test('chat: mensagens rápidas, anti-spam e silenciamento pelo Mestre', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Prosa', mode: '1v1', autoStart: false });
    const a = await player(srv, 'Ana');
    const b = await player(srv, 'Beto');
    await a.req({ t: 'join', tableId });
    await b.req({ t: 'join', tableId });
    let r = await a.req({ t: 'quick', key: 'truco' });
    assert.ok(r.ok);
    const got = await b.waitFor((x) => x.t === 'chat' && x.message.text === 'TRUCO!');
    assert.equal(got.message.name, 'Ana');
    r = await a.req({ t: 'chat', text: '<script>alert(1)</script>   oi\u0000' });
    assert.ok(r.ok);
    let fails = 0;
    for (let i = 0; i < 8; i++) if (!(await a.req({ t: 'chat', text: 'spam ' + i })).ok) fails++;
    assert.ok(fails >= 3, 'anti-spam');
    r = await m.req({ t: 'admin', op: 'mute', tableId, playerId: b.welcome.playerId, muted: true });
    assert.ok(r.ok);
    r = await b.req({ t: 'chat', text: 'olá' });
    assert.equal(r.ok, false);
    for (const x of [m, a, b]) x.close();
  } finally { await srv.stop(); }
});

test('mesas e partidas são recuperadas após reinício do servidor', async () => {
  const srv = await startServer();
  const m = await master(srv);
  const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Persistente', mode: '1v1', autoStart: false, turnTime: 0,
    bots: [{ botId: 'leni', seat: 1 }] });
  const a = await player(srv, 'Ana');
  await a.req({ t: 'join', tableId, seat: 0 });
  await m.req({ t: 'admin', op: 'start', tableId });
  await a.waitView((v) => v.game && v.game.hand);
  const token = a.token;
  const score = srv.game.tables.get(tableId).match.score.slice();
  a.close(); m.close();
  await sleep(50);
  await srv.stop();

  const { GameServer } = require('../server/game-server');
  const g2 = new GameServer(srv.cfg);
  const t2 = g2.tables.get(tableId);
  assert.ok(t2, 'mesa restaurada');
  assert.equal(t2.status, 'paused');
  assert.deepEqual(t2.match.score, score);
  assert.equal(t2.seats[0].name, 'Ana');
  // o token do jogador continua válido
  const { sha256 } = require('../server/auth');
  assert.ok(g2.tokenIndex.has(sha256(token)));
  g2.shutdown();
});

test('habilidades pela rede: validadas no servidor e sem vazar cartas', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Arcana', mode: '1v1', autoStart: false, turnTime: 0 });
    const k = await player(srv, 'Kennay', 'cartomante');
    const s = await player(srv, 'Seirios', 'guerreiro');
    await k.req({ t: 'join', tableId, seat: 0 });
    await s.req({ t: 'join', tableId, seat: 1 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const vk = await k.waitView((v) => v.game && v.game.phase === 'playing');
    assert.deepEqual(vk.you.abilities.map((a) => a.id), ['manga', 'maos_fantasmas']);
    assert.equal(vk.you.abilities[0].uses, 4, 'a Carta na Manga do Kennay tem 4 usos');
    assert.deepEqual(vk.seats[1].abilities.map((a) => a.id), ['reflexao', 'ordem']);
    const turn = vk.game.hand.turn;
    const [first, second] = turn === 0 ? [k, s] : [s, k];

    // fora da vez: recusado
    let r = await second.req({ t: 'ability', target: turn });
    assert.equal(r.ok, false);
    // Mestre como espectador não usa habilidade
    r = await m.req({ t: 'ability' });
    assert.equal(r.ok, false);

    if (first === k) {
      // Kennay troca a carta mais fraca; só ele recebe a carta nova
      const t = srv.game.tables.get(tableId);
      const mr = t.match.hand.manilhaRank;
      const C = require('../server/truco/cards');
      const mine = t.match.hand.cards[0].slice().sort((x, y) => C.cardPower(x, mr) - C.cardPower(y, mr));
      s.clear();
      r = await k.req({ t: 'ability', cardId: mine[0] });
      assert.ok(r.ok, r.error);
      assert.ok(C.cardPower(r.data.newCard, mr) > C.cardPower(mine[0], mr));
      const ev = await s.waitFor((x) => x.t === 'events' && x.events.some((e) => e.type === 'ability'));
      assert.ok(!JSON.stringify(s.inbox).includes(`"${r.data.newCard}"`), 'adversário soube da carta nova');
      assert.equal(ev.events.find((e) => e.type === 'ability').ability, 'manga');
      // usos por partida: pode repetir na mesma vaza até acabarem (4 usos, no caso do Kennay)
      const weakest = () => t.match.hand.cards[0].slice().sort((x, y) => C.cardPower(x, mr) - C.cardPower(y, mr))[0];
      let full = false; // a mão pode ficar tão boa que não sobra carta mais forte no monte
      for (let n = 2; n <= 4 && !full; n++) {
        r = await k.req({ t: 'ability', cardId: weakest() });
        if (!r.ok && /mais forte/.test(r.error)) full = true;
        else assert.ok(r.ok, `uso ${n}: ${r.error}`);
      }
      if (!full) {
        r = await k.req({ t: 'ability', cardId: weakest() });
        assert.equal(r.ok, false, 'usos esgotados');
        assert.match(r.error, /4 usos/);
      }
    } else {
      // Seirios ofusca Kennay: Kennay não recebe as próprias cartas e não escolhe por id
      r = await s.req({ t: 'ability' });
      assert.ok(r.ok, r.error);
      const blindView = await k.waitView((v) => v.game.hand.blind === true);
      assert.equal(blindView.game.hand.myCards, null);
      const sv = await s.waitView((v) => v.game.hand.blinded.includes(0));
      await s.req({ t: 'play', cardId: sv.game.hand.myCards[0] });
      const kv = await k.waitView((v) => v.game.hand.turn === 0 && v.game.hand.blind);
      const real = srv.game.tables.get(tableId).match.hand.cards[0][0];
      r = await k.req({ t: 'play', cardId: real });
      assert.equal(r.ok, false);
      r = await k.req({ t: 'play', index: 0 });
      assert.ok(r.ok, r.error);
      void kv;
    }
    for (const x of [m, k, s]) x.close();
  } finally { await srv.stop(); }
});

test('Sentinela Espectral pela rede: fala no chat, espírito público e grito só para a dupla', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Vigia', mode: '2v2', autoStart: false, turnTime: 0 });
    const a = await player(srv, 'Meia Noite', 'elfo');
    const b = await player(srv, 'Seirios', 'guerreiro');
    const p = await player(srv, 'Luci', 'lupina');
    const d = await player(srv, 'Kennay', 'cartomante');
    for (const [c, seat] of [[a, 0], [b, 1], [p, 2], [d, 3]]) assert.ok((await c.req({ t: 'join', tableId, seat })).ok);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const va = await a.waitView((v) => v.game && v.game.phase === 'playing');
    assert.deepEqual(va.you.abilities.map((x) => x.id), ['sentinela', 'marca', 'espelho']);
    // usos por personagem: a Pancada da Luci tem 6 e a Carta na Manga do Kennay tem 4
    const vp = await p.waitView((v) => v.game && v.game.phase === 'playing');
    assert.deepEqual(vp.you.abilities.map((x) => [x.id, x.uses]), [['pancada', 6], ['comer_vira', null]]);
    const vd = await d.waitView((v) => v.game && v.game.phase === 'playing');
    assert.deepEqual(vd.you.abilities.map((x) => [x.id, x.uses]), [['manga', 4], ['maos_fantasmas', 4]]);

    // mão sem saída para a dupla do Meia Noite, e é a vez dele
    const t = srv.game.tables.get(tableId);
    const h = t.match.hand;
    h.cards = [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']];
    h.origin = h.cards.map((cs, s) => Object.fromEntries(cs.map((c) => [c, s])));
    h.vira = '7o'; h.manilhaRank = 'Q';
    h.mao = 0; h.turn = 0; h.tricks = [{ leader: 0, plays: [], winnerTeam: null, winnerSeat: null }];
    // os adversários ficam sem habilidade pronta, para a análise depender só das cartas
    t.match.abilityReadyAt = { 1: { reflexao: 99 }, 3: {} };
    t.match.abilityUses = { 3: { manga: 4, maos_fantasmas: 4 } };
    t.changed();
    for (const c of [a, b, p, d]) c.clear();

    // fora da vez não invoca
    assert.equal((await p.req({ t: 'ability', ability: 'sentinela' })).ok, false);
    const r = await a.req({ t: 'ability', ability: 'sentinela' });
    assert.ok(r.ok, r.error);
    // todos recebem a fala no chat, em nome de quem invocou
    for (const c of [a, b, p, d]) {
      const chat = await c.waitFor((x) => x.t === 'chat' && x.message.text === 'Sentinela Espectral, vigie!');
      assert.equal(chat.message.name, 'Meia Noite');
      assert.equal(chat.message.seat, 0);
    }
    // quem invocou e o parceiro recebem o grito
    for (const c of [a, p]) {
      const v = await c.waitView((x) => x.game.hand.sentinel && x.game.hand.sentinel.alert);
      assert.deepEqual(v.game.hand.sentinel, { by: 0, alert: true, cheer: false, screams: 1, cheers: 0 });
    }
    // os adversários veem o espírito, mas nunca o alerta
    for (const c of [b, d]) {
      const v = await c.waitView((x) => x.game.hand.sentinels.includes(0));
      assert.equal(v.game.hand.sentinel, null);
      assert.ok(!JSON.stringify(c.inbox).includes('"alert"'), 'adversário recebeu o alerta');
      assert.ok(!JSON.stringify(c.inbox).includes('lossRate'));
    }
    // a sentinela mostra as mãos dos dois adversários a quem invocou e ao parceiro
    for (const c of [a, p]) {
      const v = await c.waitView((x) => x.game.hand.visions && x.game.hand.visions.length === 2);
      assert.deepEqual(v.game.hand.visions.map((x) => [x.seat, x.kind, x.cards.join(' ')]), [[1, 'sentinela', '3p 2c Ao'], [3, 'sentinela', '3c 2e Ae']]);
    }
    // e os adversários não recebem as cartas da dupla do Meia Noite
    for (const c of [b, d]) {
      const v = await c.waitView((x) => x.game.hand.sentinels.includes(0));
      assert.equal(v.game.hand.visions, null);
      assert.equal(v.game.hand.vision, null);
      assert.ok(!['4p', '5c', '6o', '4e', '5e', '6e'].some((k) => JSON.stringify(v).includes(`"${k}"`)));
    }
    // só uma por mão
    assert.equal((await a.req({ t: 'ability', ability: 'sentinela' })).ok, false);
    // quem só assiste (sem ver as cartas) também não recebe o alerta
    assert.ok((await m.req({ t: 'admin', op: 'updateTable', tableId, openCards: false })).ok);
    const w = await player(srv, 'Curiosa', 'maga');
    assert.ok((await w.req({ t: 'watch', tableId })).ok);
    const vw = await w.waitView((x) => x.game && x.game.hand);
    assert.equal(vw.game.hand.sentinel, null);
    assert.deepEqual(vw.game.hand.sentinels, [0]);
    assert.equal(vw.game.hand.visions, null);
    assert.ok(!JSON.stringify(w.inbox).includes('"alert"'));
    for (const x of [m, a, b, p, d, w]) x.close();
  } finally { await srv.stop(); }
});

test('Mãos Fantasmas e Comer Vira pela rede: carta extra que passa de mão e mão sem manilha', async () => {
  const srv = await startServer({ handPauseMs: 80 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Fantasmas', mode: '1v1', autoStart: false, turnTime: 0 });
    const k = await player(srv, 'Kennay', 'cartomante');
    const l = await player(srv, 'Luci', 'lupina');
    await k.req({ t: 'join', tableId, seat: 0 });
    await l.req({ t: 'join', tableId, seat: 1 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    await k.waitView((v) => v.game && v.game.phase === 'playing');
    const t = srv.game.tables.get(tableId);
    const h = t.match.hand;
    h.cards = [['3p', '2c', 'Ao'], ['Qp', '5c', '6o']];
    h.origin = h.cards.map((cs, s) => Object.fromEntries(cs.map((c) => [c, s])));
    h.vira = '7o'; h.manilhaRank = 'Q';
    h.mao = 0; h.turn = 0; h.tricks = [{ leader: 0, plays: [], winnerTeam: null, winnerSeat: null }];
    t.changed();
    k.clear(); l.clear();

    // Kennay rouba uma carta: só ele recebe qual foi; a Luci fica com duas
    const r = await k.req({ t: 'ability', ability: 'maos_fantasmas' });
    assert.ok(r.ok, r.error);
    const stolen = r.data.card;
    assert.ok(['Qp', '5c', '6o'].includes(stolen));
    const vk = await k.waitView((v) => v.game.hand.myCards.length === 4);
    assert.deepEqual(vk.game.hand.myGhosts, [stolen]);
    assert.deepEqual(vk.game.hand.myOrigins, [0, 0, 0, 1], 'a carta roubada tem o verso da Luci');
    const vl = await l.waitView((v) => v.game.hand.myCards.length === 2);
    assert.deepEqual(vl.game.hand.counts, [4, 2]);
    assert.ok(!vl.game.hand.myCards.includes(stolen));
    const evL = await l.waitFor((x) => x.t === 'events' && x.events.some((e) => e.ability === 'maos_fantasmas'));
    assert.ok(!JSON.stringify(evL).includes(`"${stolen}"`), 'o evento público não diz qual carta foi');
    assert.ok(!['3p', '2c', 'Ao'].some((c) => JSON.stringify(l.inbox).includes(`"${c}"`)), 'a Luci não vê as cartas dele');
    assert.equal(vk.you.abilities.find((x) => x.id === 'maos_fantasmas').usesLeft, 3);

    // Kennay joga uma carta dele; a Luci come a vira e a mão segue sem manilha
    assert.ok((await k.req({ t: 'play', cardId: '3p' })).ok);
    await l.waitView((v) => v.game.hand.turn === 1);
    const eat = await l.req({ t: 'ability', ability: 'comer_vira' });
    assert.ok(eat.ok, eat.error);
    for (const c of [k, l]) {
      const v = await c.waitView((x) => x.game.hand.eaten);
      assert.equal(v.game.hand.vira, null);
      assert.equal(v.game.hand.manilhaRank, null);
      assert.deepEqual(v.game.hand.eaten, { card: '7o', by: 1, how: 'comida' });
    }
    assert.equal((await l.req({ t: 'ability', ability: 'comer_vira' })).ok, false, 'a vira já foi comida');
    // a Luci joga o que tiver; Kennay ganha a mão sem usar a carta roubada
    const mine = t.match.hand.cards[1].slice();
    assert.ok((await l.req({ t: 'play', cardId: mine[0] })).ok);
    await k.waitView((v) => v.game.hand.turn === 0 && v.game.hand.trickNo === 1);
    assert.ok((await k.req({ t: 'play', cardId: '2c' })).ok);
    await l.waitView((v) => v.game.hand.turn === 1);
    assert.ok((await l.req({ t: 'play', cardId: t.match.hand.cards[1][0] })).ok);

    // mão seguinte: três cartas novas e a roubada continua com ele; a vira voltou
    const next = await k.waitView((v) => v.game.handNo === 2 && v.game.phase === 'playing');
    assert.equal(next.game.hand.myCards.length, 4);
    assert.ok(next.game.hand.myCards.includes(stolen));
    assert.deepEqual(next.game.hand.myGhosts, [stolen]);
    assert.equal(next.game.hand.myOrigins[next.game.hand.myCards.indexOf(stolen)], 1);
    assert.deepEqual(next.game.hand.counts, [4, 3]);
    assert.ok(next.game.hand.vira, 'mão nova tem vira');
    assert.equal(next.game.hand.eaten, null);
    const all = [...t.match.hand.cards.flat(), t.match.hand.vira];
    assert.equal(new Set(all).size, all.length);
    // reinício do servidor não perde a carta guardada
    assert.deepEqual(t.toJSON().match.ghost[0], [stolen]);
    for (const x of [m, k, l]) x.close();
  } finally { await srv.stop(); }
});

test('Mestre sentado: passa o lugar para a IA, assume um bot, troca para outro e volta ao próprio lugar', async () => {
  const srv = await startServer({ botDelayMs: 30 });
  try {
    const m = await master(srv);
    assert.ok((await m.req({ t: 'profile', name: 'Mestre Jogador', avatar: 'elfo' })).ok);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Sentado', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'brena', seat: 1 }, { botId: 'oren', seat: 2 }, { botId: 'tovin', seat: 3 }] });
    const t = srv.game.tables.get(tableId);
    assert.ok((await m.req({ t: 'join', tableId, seat: 0 })).ok);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    let v = await m.waitView((x) => x.game && x.game.phase === 'playing');
    assert.equal(v.you.role, 'player');
    assert.equal(v.you.viewSeat, 0);

    // 1) "Bot substitui" no próprio lugar e depois assume o Oren (assento 2)
    assert.ok((await m.req({ t: 'admin', op: 'autopilot', tableId, seat: 0, on: true })).ok);
    let r = await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 2 });
    assert.ok(r.ok, r.error);
    v = await m.waitView((x) => x.you.controlledSeat === 2);
    assert.equal(v.you.viewSeat, 2, 'a mesa passa a ser vista pelo bot assumido');
    assert.equal(v.you.role, 'master-bot');
    assert.deepEqual(v.game.hand.myCards, t.match.hand.cards[2]);
    assert.equal(t.seats[0].autopilot, true, 'o lugar dele segue com a IA');
    // joga pelo Oren quando chegar a vez dele
    v = await m.waitView((x) => x.you.viewSeat === 2 && x.game.hand && x.game.legal && ((x.game.legal.play && x.game.hand.turn === 2) || x.game.legal.respond || x.game.legal.eleven), 8000, 'vez do Oren');
    r = v.game.legal.respond ? await m.req({ t: 'respond', answer: 'accept' }) : v.game.legal.eleven ? await m.req({ t: 'eleven', choice: 'play' }) : await m.req({ t: 'play', cardId: v.game.hand.myCards[0] });
    assert.ok(r.ok, r.error);

    // 2) troca direto para o Tovin (assento 3): o Oren volta para a IA
    r = await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 3 });
    assert.ok(r.ok, r.error);
    v = await m.waitView((x) => x.you.controlledSeat === 3);
    assert.equal(v.you.viewSeat, 3);
    assert.equal(t.seats[2].controller, 'ai');
    assert.equal(t.seats[0].autopilot, true);

    // 3) devolve o Tovin: volta a ver pelo próprio lugar; o "Bot substitui" que ele ligou continua
    assert.ok((await m.req({ t: 'admin', op: 'releaseControl', tableId, seat: 3 })).ok);
    v = await m.waitView((x) => x.you.controlledSeat === null && x.you.viewSeat === 0);
    assert.equal(v.you.role, 'player');
    assert.equal(t.seats[0].autopilot, true);
    assert.equal(v.you.autopilot, true);
    assert.ok((await m.req({ t: 'admin', op: 'autopilot', tableId, seat: 0, on: false })).ok);
    await m.waitView((x) => x.you.autopilot === false);

    // 4) assume um bot direto do lugar (sem ligar o "Bot substitui"): a IA segura o lugar só enquanto
    //    ele controla, e ao devolver o bot ele volta a jogar no próprio lugar
    assert.ok((await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 1 })).ok);
    v = await m.waitView((x) => x.you.controlledSeat === 1);
    assert.equal(t.seats[0].autopilot, true);
    assert.equal(t.seats[0].autopilotReason, 'master-control');
    assert.ok((await m.req({ t: 'admin', op: 'releaseControl', tableId, seat: 1 })).ok);
    v = await m.waitView((x) => x.you.controlledSeat === null && x.you.viewSeat === 0 && x.you.autopilot === false);
    assert.equal(t.seats[0].autopilot, false);
    m.close();
  } finally { await srv.stop(); }
});

test('Dália: a IA usa a Substituição sozinha e o Mestre pode usá-la ao controlar o bot', async () => {
  const srv = await startServer({ botDelayMs: 20, handPauseMs: 50 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Truques', mode: '1v1', autoStart: false, turnTime: 0,
      bots: [{ botId: 'dalia', seat: 0, difficulty: 'easy' }, { botId: 'dara', seat: 1, difficulty: 'easy' }] });
    const t = srv.game.tables.get(tableId);
    const seen = [];
    const orig = t.hooks.onEvents;
    t.hooks = { ...t.hooks, onEvents: (tt, evs) => { for (const e of evs) if (e.type === 'ability') seen.push(e); return orig(tt, evs); } };
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t0 = Date.now();
    const byDalia = () => seen.filter((e) => e.seat === 0);
    while (!byDalia().length && Date.now() - t0 < 15000 && t.status === 'playing') await new Promise((r) => setTimeout(r, 30));
    assert.ok(byDalia().length, 'a Dália (IA) usou uma habilidade');
    assert.ok(byDalia().every((e) => ['substituicao', 'telepatia', 'substituicao_total'].includes(e.ability)));
    // a Dara só tem a Martelada (o teste esperava o nome antigo, Pancada, e falhava quando ela usava antes da Dália)
    assert.ok(seen.filter((e) => e.seat === 1).every((e) => e.ability === 'martelada'));

    // agora o Mestre assume a Dália (partida reiniciada: habilidade pronta)
    let r = await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 0 });
    assert.ok(r.ok, r.error);
    r = await m.req({ t: 'admin', op: 'restart', tableId });
    assert.ok(r.ok, r.error);
    if (t.status !== 'playing') assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    // espera a vez da Dália com a habilidade pronta (respondendo truco/mão de onze se aparecer)
    const t1 = Date.now();
    let v = null;
    while (Date.now() - t1 < 20000) {
      const cur = t.viewFor({ id: m.welcome.playerId }, true);
      const sub = cur.you.abilities.find((a) => a.id === 'substituicao');
      if (sub && sub.usable) { v = cur; break; }
      const L = cur.game && cur.game.legal;
      if (L && L.respond) await m.req({ t: 'respond', answer: 'accept' });
      else if (L && L.eleven) await m.req({ t: 'eleven', choice: 'play' });
      else if (L && L.play && t.status === 'playing') await m.req({ t: 'play', index: 0 });
      await new Promise((res) => setTimeout(res, 40));
    }
    assert.ok(v, 'habilidade pronta para o Mestre');
    assert.deepEqual(v.you.abilities.map((a) => a.id), ['substituicao', 'telepatia', 'substituicao_total']);
    // um jogador comum não consegue usar pela Dália
    const p = await player(srv, 'Curioso');
    await p.req({ t: 'watch', tableId });
    r = await p.req({ t: 'ability' });
    assert.equal(r.ok, false);
    r = await m.req({ t: 'ability', ability: 'substituicao' });
    assert.ok(r.ok, r.error);
    assert.equal(typeof r.data.swapped, 'boolean');
    r = await m.req({ t: 'ability', ability: 'substituicao' });
    assert.equal(r.ok, false, 'recarga respeitada');
    // na mesma vez, outra habilidade diferente da Dália também pode ser usada
    r = await m.req({ t: 'ability', ability: 'telepatia' });
    assert.ok(r.ok, r.error);
    r = await m.req({ t: 'ability', ability: 'telepatia' });
    assert.equal(r.ok, false, 'a mesma habilidade, não');
    r = await m.req({ t: 'ability', ability: 'pancada' });
    assert.equal(r.ok, false, 'a Dália não tem Pancada');
    for (const x of [m, p]) x.close();
  } finally { await srv.stop(); }
});

test('Misumi Makoto pela rede: escolhe o personagem novo e molda uma carta sem vazar para o adversário', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Breu', mode: '1v1', autoStart: false, turnTime: 0 });
    const u = await player(srv, 'Makoto', 'andarilho');
    const o = await player(srv, 'Luci', 'lupina');
    await u.req({ t: 'join', tableId, seat: 0 });
    await o.req({ t: 'join', tableId, seat: 1 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t = srv.game.tables.get(tableId);
    // garante a vez do Makoto
    let v = await u.waitView((x) => x.game && x.game.phase === 'playing');
    assert.deepEqual(v.you.abilities.map((a) => [a.id, a.uses]), [['moldar', null], ['extracao', 6]]);
    if (v.game.hand.turn !== 0) {
      const ov = await o.waitView((x) => x.game && x.game.legal && x.game.legal.play);
      await o.req({ t: 'play', cardId: ov.game.hand.myCards[0] });
      v = await u.waitView((x) => x.game.hand.turn === 0 && x.game.legal && x.game.legal.play);
    }
    const from = v.game.hand.myCards[0];
    const target = ['3p', '3c', '3e', '3o', 'Ap', 'Ac'].find((c) => !v.game.hand.myCards.includes(c));
    o.clear();
    const r = await u.req({ t: 'ability', cardId: from, toCard: target });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.newCard, target);
    assert.ok(t.match.hand.cards[0].includes(target));
    await o.waitFor((x) => x.t === 'events' && x.events.some((e) => e.type === 'ability' && e.ability === 'moldar'));
    const leak = o.inbox.some((x) => (x.t === 'events' && JSON.stringify(x.events).includes(`"${target}"`)) || (x.t === 'table' && x.view && x.view.game && x.view.game.hand && JSON.stringify(x.view.game.hand.myCards || []).includes(`"${target}"`) && !t.match.hand.cards[1].includes(target)));
    assert.equal(leak, false, 'o adversário não soube da carta nova');
    // Luci tentando usar a habilidade do Makoto: recusado (a dela é outra e não é a vez dela)
    assert.equal((await o.req({ t: 'ability' })).ok, false);

    // Extração Sombria: sem carta na mesa não há sombra; depois que a Luci joga, ele extrai a sombra dela
    const h = t.match.hand;
    h.cards = [['4p', '5c', '6o'], ['3p', '2c', 'Ao']];
    h.origin = h.cards.map((cs, seat) => Object.fromEntries(cs.map((c) => [c, seat])));
    h.forged = []; h.vira = '7o'; h.manilhaRank = 'Q';
    h.mao = 1; h.turn = 1; h.tricks = [{ leader: 1, plays: [], winnerTeam: null, winnerSeat: null }]; h.results = [];
    t.changed();
    assert.ok((await o.req({ t: 'play', cardId: '3p' })).ok);
    v = await u.waitView((x) => x.game.hand.turn === 0 && x.game.hand.myCards.length === 3 && x.game.hand.tricks[0].plays.length === 1);
    assert.equal(v.you.abilities.find((a) => a.id === 'extracao').usable, true);
    o.clear();
    const ex = await u.req({ t: 'ability', ability: 'extracao' });
    assert.ok(ex.ok, ex.error);
    assert.deepEqual({ card: ex.data.card, tier: ex.data.tier }, { card: '3p', tier: 'forte' });
    v = await u.waitView((x) => x.game.hand.myCards.length === 4);
    assert.deepEqual(v.game.hand.myForged, [{ card: '3p', kind: 'sombra' }]);
    assert.equal(v.you.abilities.find((a) => a.id === 'extracao').usesLeft, 5);
    // o adversário só fica sabendo que ele ganhou uma carta
    const pub = (await o.waitFor((x) => x.t === 'events' && x.events.some((e) => e.ability === 'extracao'))).events.find((e) => e.ability === 'extracao');
    assert.deepEqual(Object.keys(pub).sort(), ['ability', 'count', 'handNo', 'seat', 'type']);
    const vo = await o.waitView((x) => x.game.hand.counts[0] === 4);
    assert.equal(vo.game.hand.myForged, null);
    assert.ok(!['4p', '5c', '6o'].some((c) => JSON.stringify(o.inbox).includes(`"${c}"`)), 'as cartas dele continuam escondidas');
    // a sombra jogada aparece como sombra para todos e empata com a original
    assert.ok((await u.req({ t: 'play', cardId: '3p' })).ok);
    const seen = await o.waitFor((x) => x.t === 'events' && x.events.some((e) => e.type === 'play' && e.seat === 0));
    assert.equal(seen.events.find((e) => e.type === 'play' && e.seat === 0).forged, 'sombra');
    assert.equal(seen.events.find((e) => e.type === 'trick').winnerTeam, 'tie');
    for (const x of [m, u, o]) x.close();
  } finally { await srv.stop(); }
});

test('atualizações aparecem na hora: arquivos sempre revalidados e versão no welcome', async () => {
  const srv = await startServer();
  try {
    const base = srv.url.replace('ws://', 'http://').replace('/ws', '');
    const r1 = await fetch(`${base}/js/characters.js`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('cache-control'), 'no-cache');
    const etag = r1.headers.get('etag');
    assert.ok(etag);
    assert.ok((await r1.text()).includes("'andarilho'"), 'personagem novo servido');
    const r2 = await fetch(`${base}/js/characters.js`, { headers: { 'If-None-Match': etag } });
    assert.equal(r2.status, 304);
    const { version } = require('../package.json');
    const v = await (await fetch(`${base}/js/version.js`)).text();
    assert.ok(v.includes(`'${version}'`), 'version.js igual ao package.json');
    const c = await srv.client();
    const w = await c.hello();
    assert.equal(w.version, version);
    c.close();
  } finally { await srv.stop(); }
});

test('mesa só de bots com habilidades: a partida vai até o fim e as habilidades aparecem', async () => {
  const srv = await startServer({ botDelayMs: 5, handPauseMs: 10 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Casa Cheia', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'brena', seat: 0, difficulty: 'hard' }, { botId: 'dalia', seat: 1, difficulty: 'hard' },
        { botId: 'oren', seat: 2, difficulty: 'hard' }, { botId: 'dara', seat: 3, difficulty: 'hard' }] });
    const t = srv.game.tables.get(tableId);
    const seen = [];
    const orig = t.hooks.onEvents;
    t.hooks = { ...t.hooks, onEvents: (tt, evs) => { for (const e of evs) if (e.type === 'ability') seen.push(e); return orig(tt, evs); } };
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t0 = Date.now();
    while (Date.now() - t0 < 40000 && !(t.match && t.match.phase === 'matchOver')) await new Promise((r) => setTimeout(r, 50));
    assert.equal(t.match.phase, 'matchOver', 'a partida terminou');
    const kinds = new Set(seen.map((e) => e.ability));
    assert.ok(kinds.size >= 3, `várias habilidades usadas: ${[...kinds]}`);
    const allowed = { 0: ['cerveja', 'molhar_vira'], 1: ['substituicao', 'telepatia', 'substituicao_total'], 2: ['persuasao', 'falsificacao'], 3: ['martelada'] };
    for (const e of seen) assert.ok(allowed[e.seat].includes(e.ability), `${e.ability} no assento ${e.seat}`);
    m.close();
  } finally { await srv.stop(); }
});

test('personagens jogáveis como bots: aparecem no catálogo e jogam a partida inteira com as próprias habilidades', async () => {
  const srv = await startServer({ botDelayMs: 5, handPauseMs: 10 });
  try {
    const m = await master(srv);
    const cat = srv.game.catalog();
    for (const id of ['elfo', 'guerreiro', 'lupina', 'cartomante', 'andarilho', 'maga', 'berserk']) {
      const b = cat.bots.find((x) => x.id === id);
      assert.ok(b && b.character, `${id} disponível como bot`);
    }
    assert.equal(cat.bots.find((x) => x.id === 'brena').character, false);
    assert.equal(cat.bots.find((x) => x.id === 'elfo').name, 'Meia Noite');
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Heróis', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'elfo', seat: 0, difficulty: 'hard' }, { botId: 'maga', seat: 1, difficulty: 'hard' },
        { botId: 'cartomante', seat: 2, difficulty: 'pro' }, { botId: 'andarilho', seat: 3, difficulty: 'hard' }] });
    const t = srv.game.tables.get(tableId);
    const seen = [];
    const orig = t.hooks.onEvents;
    t.hooks = { ...t.hooks, onEvents: (tt, evs) => { for (const e of evs) if (e.type === 'ability') seen.push(e); return orig(tt, evs); } };
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t0 = Date.now();
    while (Date.now() - t0 < 40000 && !(t.match && t.match.phase === 'matchOver')) await new Promise((r) => setTimeout(r, 50));
    assert.equal(t.match.phase, 'matchOver', 'a partida terminou');
    const allowed = { 0: ['sentinela', 'marca', 'espelho'], 1: ['gota_fogo', 'relampago', 'fluxo_gelo'], 2: ['manga', 'maos_fantasmas'], 3: ['moldar', 'extracao'] };
    // (um ataque devolvido pelo espelho continua sendo de quem lançou)
    for (const e of seen) assert.ok(allowed[e.seat].includes(e.ability), `${e.ability} no assento ${e.seat}`);
    assert.ok(new Set(seen.map((e) => e.ability)).size >= 3, `várias habilidades usadas: ${[...new Set(seen.map((e) => e.ability))]}`);
    // a Carta na Manga do Kennay bot tem 4 usos, como a do jogador
    assert.equal(AB.status(t.match, 2, 'manga').uses, 4);
    m.close();
  } finally { await srv.stop(); }
});

test('Makoto, Seirios e Meia Noite pela rede: falas no chat, ordem escolhida, truco cumprido por ordem e espelho na mesa', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Quartel', mode: '2v2', autoStart: false, turnTime: 0 });
    const s = await player(srv, 'Seirios', 'guerreiro');
    const k = await player(srv, 'Misumi Makoto', 'andarilho');
    const e = await player(srv, 'Meia Noite', 'elfo');
    const l = await player(srv, 'Luci', 'lupina');
    for (const [c, seat] of [[s, 0], [k, 1], [e, 2], [l, 3]]) assert.ok((await c.req({ t: 'join', tableId, seat })).ok);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    await s.waitView((v) => v.game && v.game.phase === 'playing');
    const t = srv.game.tables.get(tableId);
    const h = t.match.hand;
    h.cards = [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']];
    h.origin = h.cards.map((cs, i) => Object.fromEntries(cs.map((c) => [c, i])));
    h.vira = '7o'; h.manilhaRank = 'Q';
    h.mao = 0; h.turn = 0; h.tricks = [{ leader: 0, plays: [], winnerTeam: null, winnerSeat: null }];
    t.changed();
    const vs = await s.waitView((v) => v.game.hand.turn === 0 && v.you.abilities.some((a) => a.id === 'ordem' && a.usable));
    const st = vs.you.abilities.find((a) => a.id === 'ordem');
    assert.deepEqual(Object.keys(st.orders).map(Number).sort(), [1, 3]);
    // a ordem precisa ser escolhida e precisa ser possível
    assert.equal((await s.req({ t: 'ability', ability: 'ordem', target: 1 })).ok, false);
    const r = await s.req({ t: 'ability', ability: 'ordem', target: 1, order: 'correr' });
    assert.ok(r.ok, r.error);
    for (const c of [s, k, e, l]) {
      const chat = await c.waitFor((x) => x.t === 'chat' && x.message.text === 'Ordem do General: Misumi Makoto, corra do próximo truco!');
      assert.equal(chat.message.seat, 0);
    }
    // todos veem a ordem pendente
    const vk = await k.waitView((v) => (v.game.hand.orders || []).length === 1);
    assert.deepEqual(vk.game.hand.orders, [{ target: 1, by: 0, kind: 'correr', left: 1 }]);
    // Seirios pede truco: o Makoto corre sozinho, por ordem
    assert.ok((await s.req({ t: 'bet' })).ok);
    const ev = await l.waitFor((x) => x.t === 'events' && x.events.some((y) => y.type === 'respond' && y.ordered));
    const resp = ev.events.find((y) => y.type === 'respond');
    assert.deepEqual([resp.seat, resp.answer, resp.ordered.by], [1, 'run', 0]);
    assert.deepEqual(t.match.score, [1, 0]);
    assert.ok(t.log.some((x) => /Por ordem de Seirios, Misumi Makoto correu/.test(x.text || x)));

    // nova mão: o Meia Noite protege a mesa; a Pancada da Luci volta contra ela
    t.nextHand();
    const h2 = t.match.hand;
    h2.cards = [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']];
    h2.origin = h2.cards.map((cs, i) => Object.fromEntries(cs.map((c) => [c, i])));
    h2.vira = '7o'; h2.manilhaRank = 'Q';
    h2.turn = 2; h2.mao = 2; h2.tricks = [{ leader: 2, plays: [], winnerTeam: null, winnerSeat: null }]; h2.pending = null;
    t.changed();
    const ve = await e.waitView((v) => v.game.hand.turn === 2 && v.you.abilities.some((a) => a.id === 'espelho' && a.usable));
    assert.deepEqual(ve.you.abilities.find((a) => a.id === 'espelho').wards, [2, 0, 'table']);
    assert.ok((await e.req({ t: 'ability', ability: 'espelho', ward: 'table' })).ok);
    await l.waitView((v) => (v.game.hand.mirrors || []).some((x) => x.ward === 'table'));
    assert.ok((await e.req({ t: 'play', cardId: '4e' })).ok);
    await l.waitView((v) => v.game.hand.turn === 3);
    const rp = await l.req({ t: 'ability', ability: 'pancada' });
    assert.ok(rp.ok, rp.error);
    assert.equal(rp.data.reflected, true);
    assert.equal(rp.data.rebound.oldCard, '3c', 'a melhor carta da Luci piorou');
    assert.deepEqual(t.match.hand.cards[0], ['4p', '5c', '6o'], 'ninguém mais foi embaralhado');

    // Makoto: a fala da Extração Sombria no chat (há carta jogada na mesa)
    t.match.hand.turn = 1;
    t.match.mirrors = {};
    t.changed();
    await k.waitView((v) => v.game.hand.turn === 1);
    const rx = await k.req({ t: 'ability', ability: 'extracao' });
    assert.ok(rx.ok, rx.error);
    for (const c of [s, k, e, l]) {
      const chat = await c.waitFor((x) => x.t === 'chat' && x.message.text === 'A morte não encerra teu propósito. Erga-se.');
      assert.equal(chat.message.name, 'Misumi Makoto');
    }
    for (const c of [m, s, k, e, l]) c.close();
  } finally { await srv.stop(); }
});

test('Honestidade pela rede: com a Leni na mesa ninguém usa habilidade, e trocar um bot por ela no meio da mão apaga os efeitos', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Livro-caixa', mode: '1v1', autoStart: false, turnTime: 0,
      bots: [{ botId: 'leni', seat: 1, difficulty: 'normal' }] });
    const cat = srv.game.catalog();
    const u = await player(srv, 'Meia Noite', 'elfo');
    await u.req({ t: 'join', tableId, seat: 0 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t = srv.game.tables.get(tableId);
    // espera a vez de jogar (respondendo a algum truco da Leni no caminho)
    let v = null;
    for (let k = 0; k < 150 && !v; k++) {
      const cur = await u.waitView((x) => x.game && x.game.legal && (x.game.legal.play || x.game.legal.respond || x.game.legal.eleven), 15000, 'vez');
      if (cur.game.legal.play && cur.game.phase === 'playing') v = cur;
      else if (cur.game.legal.respond) await u.req({ t: 'respond', answer: 'accept' });
      else if (cur.game.legal.eleven) await u.req({ t: 'eleven', choice: 'play' });
      await sleep(200);
    }
    assert.ok(v, 'chegou a vez do Meia Noite');
    assert.equal(v.seats[1].passive, 'honestidade');
    assert.deepEqual(v.seats[1].abilities, []);
    const st = v.you.abilities.find((a) => a.id === 'sentinela');
    assert.equal(st.usable, false);
    assert.match(st.reason, /Honestidade: com Leni na mesa, nenhuma habilidade funciona/);
    const r = await u.req({ t: 'ability', ability: 'sentinela' });
    assert.equal(r.ok, false);
    assert.match(r.error, /Honestidade/);
    assert.equal(t.match.hand.vision[0], undefined, 'nenhuma visão foi criada');
    assert.equal(t.match.hand.sentinel[0], undefined, 'nenhuma sentinela foi invocada');
    assert.equal(cat.bots.find((b) => b.id === 'leni').passive, 'honestidade');
    u.close();

    // 2v2 só de bots: a Dália lê a mente da Dara, o Oren ofusca... o Mestre troca a Brena pela Leni e tudo acaba
    const { data: { tableId: t2 } } = await m.req({ t: 'admin', op: 'createTable', name: 'Troca de turno', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'dalia', seat: 0 }, { botId: 'brena', seat: 1 }, { botId: 'oren', seat: 2 }, { botId: 'dara', seat: 3 }] });
    const tb = srv.game.tables.get(t2);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId: t2 })).ok);
    tb.clearTimers();
    const mm = tb.match;
    mm.hand.vision = { 0: 3 }; mm.hand.visionKind = { 0: 'telepatia' };
    mm.blind = { 3: true };
    mm.persuaded = { 1: 2 };
    assert.ok(tb.addBot('leni', 'normal', 1).ok);
    assert.deepEqual(Object.keys(tb.match.immune), ['1']);
    assert.deepEqual(tb.match.hand.vision, {});
    assert.equal(!!tb.match.blind[3], false);
    assert.equal(tb.match.persuaded[1], undefined);
    assert.equal(tb.seatInfo(1, false).passive, 'honestidade');
    for (const i of [0, 2, 3]) for (const a of tb.abilitiesOf(i)) assert.match(AB.status(tb.match, i, a.id).reason, /Honestidade/);
    assert.deepEqual(tb.threatsAgainst(0), [], 'sem habilidades, a IA não teme nada');
    m.close();
  } finally { await srv.stop(); }
});

test('mesa só de bots com a Leni: ninguém usa habilidade na partida inteira', async () => {
  const srv = await startServer({ botDelayMs: 5, handPauseMs: 10 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Auditoria', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'dalia', seat: 0, difficulty: 'hard' }, { botId: 'leni', seat: 1, difficulty: 'hard' },
        { botId: 'brena', seat: 2, difficulty: 'pro' }, { botId: 'dara', seat: 3, difficulty: 'hard' }] });
    const t = srv.game.tables.get(tableId);
    const seen = [];
    const orig = t.hooks.onEvents;
    t.hooks = { ...t.hooks, onEvents: (tt, evs) => { for (const e of evs) if (e.type === 'ability') seen.push(e); return orig(tt, evs); } };
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t0 = Date.now();
    while (Date.now() - t0 < 60000 && !(t.match && t.match.phase === 'matchOver')) await sleep(50);
    assert.equal(t.match.phase, 'matchOver');
    assert.deepEqual(seen, [], 'nenhuma habilidade foi usada');
    m.close();
  } finally { await srv.stop(); }
});

test('espectador: mesa inteira com as cartas de todos, perspectiva de cada jogador, e nada disso para quem está jogando', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Arquibancada', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'oren', seat: 2, difficulty: 'easy' }, { botId: 'dara', seat: 3, difficulty: 'easy' }] });
    const a = await player(srv, 'Ana', 'elfo');
    const b = await player(srv, 'Beto', 'guerreiro');
    await a.req({ t: 'join', tableId, seat: 0 });
    await b.req({ t: 'join', tableId, seat: 1 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const t = srv.game.tables.get(tableId);
    t.clearTimers(); // congela os bots: a mão fica parada para comparar
    const hands = () => t.match.hand.cards.map((c) => c.slice());

    // quem joga não recebe nada de espectador, só as próprias cartas
    const va = await a.waitView((v) => v.game && v.game.hand && v.game.hand.myCards);
    assert.equal(va.spectate, null);
    assert.equal(va.you.spectating, false);
    assert.deepEqual(va.game.hand.myCards, hands()[0]);
    for (const c of [...hands()[1], ...hands()[2], ...hands()[3]]) assert.ok(!JSON.stringify(va).includes(`"${c}"`), `Ana recebeu ${c}`);
    // e não troca de perspectiva, nem "assistindo" a própria mesa
    let r = await a.req({ t: 'pov', seat: 1 });
    assert.equal(r.ok, false);
    await a.req({ t: 'watch', tableId });
    r = await a.req({ t: 'pov', seat: 1 });
    assert.equal(r.ok, false);
    assert.equal(a.view.spectate, null);
    assert.deepEqual(a.view.game.hand.myCards, hands()[0]);

    // espectador: mesa inteira, com as cartas (e os versos) de todos
    const e = await player(srv, 'Eva', 'lupina');
    assert.ok((await e.req({ t: 'watch', tableId })).ok);
    let ve = await e.waitView((v) => v.spectate && v.spectate.hands);
    assert.equal(ve.you.role, 'spectator');
    assert.equal(ve.you.spectating, true);
    assert.equal(ve.you.viewSeat, null);
    assert.equal(ve.you.canAct, false);
    assert.deepEqual(ve.spectate.hands, hands());
    assert.deepEqual(ve.spectate.origins, [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]]);
    assert.equal(ve.spectate.pov, null);
    assert.equal(ve.game.hand.myCards, null);
    assert.equal(ve.game.legal, null);
    // quem joga fica sabendo que há gente assistindo com as cartas abertas
    const vb = await b.waitView((v) => v.spectators === 1);
    assert.equal(vb.openCards, true);
    assert.equal(vb.spectate, null);

    // perspectiva de um jogador: exatamente o que ele vê, com as cartas na mão
    e.clear();
    r = await e.req({ t: 'pov', seat: 1 });
    assert.ok(r.ok, r.error);
    ve = await e.waitView((v) => v.you.viewSeat === 1);
    assert.deepEqual(ve.game.hand.myCards, hands()[1]);
    assert.deepEqual(ve.game.hand.myOrigins, [1, 1, 1]);
    assert.equal(ve.spectate.pov, 1);
    assert.equal(ve.you.seat, null);
    assert.equal(ve.you.canAct, false);
    assert.equal(ve.game.legal, null);
    assert.deepEqual(ve.you.abilities, []);
    // a troca de perspectiva vai só para quem pediu
    assert.equal(a.view.you.viewSeat, 0);
    // olhando pela perspectiva, continua sem poder jogar nem usar habilidade
    r = await e.req({ t: 'play', index: 0, seat: 1 });
    assert.equal(r.ok, false);
    assert.match(r.error, /Espectadores não podem jogar/);
    r = await e.req({ t: 'ability', ability: 'reflexao', target: 0 });
    assert.equal(r.ok, false);
    assert.deepEqual(hands()[1].length, 3);
    // perspectivas inválidas
    assert.equal((await e.req({ t: 'pov', seat: 7 })).ok, false);
    // volta para a mesa inteira
    r = await e.req({ t: 'pov', seat: null });
    assert.ok(r.ok);
    ve = await e.waitView((v) => v.you.viewSeat === null && v.spectate.pov === null);
    assert.equal(ve.game.hand.myCards, null);

    // o Mestre fecha as cartas da mesa: espectador comum deixa de recebê-las
    e.clear();
    assert.ok((await m.req({ t: 'admin', op: 'updateTable', tableId, openCards: false })).ok);
    ve = await e.waitView((v) => v.spectate && v.spectate.open === false);
    assert.equal(ve.spectate.hands, undefined);
    assert.equal(ve.openCards, false);
    await e.req({ t: 'pov', seat: 0 });
    ve = await e.waitView((v) => v.you.viewSeat === 0);
    assert.equal(ve.game.hand.myCards, null, 'perspectiva sem cartas');
    assert.equal(ve.game.seat, null);
    for (const c of hands().flat()) assert.ok(!JSON.stringify(ve).includes(`"${c}"`), `espectador recebeu ${c} com as cartas fechadas`);
    // ... mas o Mestre continua vendo tudo
    assert.ok((await m.req({ t: 'admin', op: 'watch', tableId })).ok);
    let vm = await m.waitView((v) => v.id === tableId && v.spectate && v.spectate.hands);
    assert.equal(vm.you.role, 'master');
    assert.equal(vm.spectate.open, true);
    assert.deepEqual(vm.spectate.hands, hands());
    await m.req({ t: 'pov', seat: 3 });
    vm = await m.waitView((v) => v.you.viewSeat === 3);
    assert.deepEqual(vm.game.hand.myCards, hands()[3]);
    // Mestre que assume um bot vira jogador: só as cartas daquele assento
    m.clear();
    assert.ok((await m.req({ t: 'admin', op: 'takeControl', tableId, seat: 2 })).ok);
    vm = await m.waitView((v) => v.you.controlledSeat === 2);
    assert.equal(vm.spectate, null);
    assert.equal(vm.you.spectating, false);
    assert.deepEqual(vm.game.hand.myCards, hands()[2]);
    for (const c of [...hands()[0], ...hands()[1], ...hands()[3]]) assert.ok(!JSON.stringify(vm).includes(`"${c}"`));
    assert.equal((await m.req({ t: 'pov', seat: 0 })).ok, false);

    // ofuscado: o jogador não vê as próprias cartas, mas o espectador (cartas abertas) vê
    assert.ok((await m.req({ t: 'admin', op: 'updateTable', tableId, openCards: true })).ok);
    t.clearTimers();
    t.match.blind = { 0: true };
    t.changed();
    await e.req({ t: 'pov', seat: 0 });
    ve = await e.waitView((v) => v.you.viewSeat === 0 && v.game.hand.blind === true && v.spectate.hands);
    assert.equal(ve.game.hand.myCards, null);
    assert.deepEqual(ve.spectate.hands[0], hands()[0]);
    const vblind = await a.waitView((v) => v.game.hand.blind === true);
    assert.equal(vblind.game.hand.myCards, null);
    assert.equal(vblind.spectate, null);

    // as cartas falsificadas aparecem marcadas só para quem assiste
    t.match.blind = {};
    const fake = '4p';
    const old = t.match.hand.cards[2][0];
    t.match.hand.cards[2][0] = fake;
    t.match.hand.forged = [{ seat: 2, card: fake, kind: 'falsa' }];
    t.changed();
    ve = await e.waitView((v) => v.spectate && v.spectate.forged && v.spectate.forged.length === 1);
    assert.deepEqual(ve.spectate.forged, [{ seat: 2, card: fake, kind: 'falsa' }]);
    assert.ok(!JSON.stringify(a.view).includes('"falsa"'));
    void old;

    // a opção fica salva com a mesa
    assert.equal(t.toJSON().openCards, true);
    assert.equal(srv.game.lobbyList().find((x) => x.id === tableId).openCards, true);
    a.close(); b.close(); e.close(); m.close();
  } finally { await srv.stop(); }
});

test('entrar para assistir (ou sair) no meio da vez de um bot não trava a mesa, e o relógio do humano continua valendo', async () => {
  const srv = await startServer({ botDelayMs: 250, handPauseMs: 60 });
  try {
    const m = await master(srv);
    const { data: { tableId } } = await m.req({ t: 'admin', op: 'createTable', name: 'Plateia', mode: '2v2', autoStart: false, turnTime: 0,
      bots: [{ botId: 'oren', seat: 0 }, { botId: 'brena', seat: 1 }, { botId: 'tovin', seat: 2 }, { botId: 'dara', seat: 3 }] });
    const t = srv.game.tables.get(tableId);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId })).ok);
    const progress = () => `${t.match.handNo}:${t.match.hand ? t.match.hand.tricks.map((x) => x.plays.length).join(',') : ''}:${t.match.score.join('-')}:${(t.match.abilityLog || []).length}`;
    const e = await player(srv, 'Eva', 'lupina');
    for (let round = 0; round < 6; round++) {
      // espera um bot estar "pensando" (jogada agendada) e mexe na plateia bem nessa hora
      const t0 = Date.now();
      while (!t.timers.ai && Date.now() - t0 < 3000) await sleep(5);
      assert.ok(t.timers.ai, 'há uma jogada de bot agendada');
      const before = progress();
      const r = round % 2 === 0 ? await e.req({ t: 'watch', tableId }) : await e.req({ t: 'leave' });
      assert.ok(r.ok, r.error);
      const t1 = Date.now();
      while (progress() === before && Date.now() - t1 < 3000) await sleep(20);
      assert.notEqual(progress(), before, `a mesa travou depois de ${round % 2 === 0 ? 'alguém entrar para assistir' : 'o espectador sair'}`);
    }
    t.clearTimers();

    // humano com relógio: a chegada de um espectador não cancela o tempo esgotado
    const { data: { tableId: t2 } } = await m.req({ t: 'admin', op: 'createTable', name: 'Relógio', mode: '1v1', autoStart: false, turnTime: 5,
      bots: [{ botId: 'leni', seat: 1, difficulty: 'easy' }] });
    const tb = srv.game.tables.get(t2);
    const a = await player(srv, 'Ana', 'elfo');
    await a.req({ t: 'join', tableId: t2, seat: 0 });
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId: t2 })).ok);
    const t0 = Date.now();
    while (!(tb.match && tb.match.phase === 'playing' && E2.pendingActors(tb.match).seats.includes(0) && tb.timers.turn) && Date.now() - t0 < 8000) await sleep(20);
    assert.ok(tb.timers.turn, 'relógio da Ana correndo');
    const deadline = tb.deadline;
    const plays = () => tb.match.hand.tricks.reduce((n, x) => n + x.plays.filter((p) => p.seat === 0).length, 0) + ':' + tb.match.handNo + ':' + tb.match.score.join('-');
    const before = plays();
    assert.ok((await e.req({ t: 'watch', tableId: t2 })).ok);
    assert.equal(tb.deadline, deadline, 'o prazo não muda');
    const t1 = Date.now();
    while (plays() === before && Date.now() - t1 < 8000) await sleep(50);
    assert.notEqual(plays(), before, 'o tempo esgotou e a taverna jogou pela Ana');
    assert.ok(Date.now() - t0 < 7500, 'dentro do prazo original, sem ganhar tempo extra');
    a.close(); e.close(); m.close();
  } finally { await srv.stop(); }
});
