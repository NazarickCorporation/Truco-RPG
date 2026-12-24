'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ids, CARD, startServer, player, master, create, bots, rig } = require('./pife-server');

const QUASE = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa');
const RUIM = ids('2ea 4pa 6ca 8oa Tea Qpa Kca 9ea 7pb');
const RUIM2 = ids('2pb 4eb 6oa 8pb Tpb Qob Keb 7ca 3ea');

test('só o Mestre cria mesa de Pife, de 2 a 6 lugares, e o Truco continua sendo o padrão', async () => {
  const srv = await startServer();
  try {
    const p = await player(srv, 'Ana');
    const no = await p.req({ t: 'admin', op: 'createTable', name: 'x', gameType: 'pife', seats: 6 });
    assert.equal(no.ok, false);
    const m = await master(srv);
    for (const [seats, want] of [[2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [9, 6], [1, 2], ['abc', 4], [undefined, 4]]) {
      const id = await create(m, { seats, target: 5 });
      const t = srv.game.tables.get(id);
      assert.equal(t.n, want, `lugares ${seats}`);
      assert.equal(t.gameType, 'pife');
      assert.equal(t.maxHumans, want);
      const s = t.lobbySummary();
      assert.deepEqual([s.gameType, s.n, s.target, s.score.length, s.free], ['pife', want, 5, want, want]);
    }
    const r = await m.req({ t: 'admin', op: 'createTable', name: 'Truco', mode: '2v2', seats: 6 });
    const t = srv.game.tables.get(r.data.tableId);
    assert.deepEqual([t.gameType, t.n, t.mode], ['truco', 4, '2v2']);
    assert.equal(t.lobbySummary().gameType, 'truco');
    const six = await create(m, { seats: 6, bots: bots(Array(6).fill('brena')) });
    assert.deepEqual(srv.game.tables.get(six).seats.map((s) => s.displayName), ['Brena', 'Brena II', 'Brena III', 'Brena IV', 'Brena V', 'Brena VI']);
    p.close(); m.close();
  } finally { await srv.stop(); }
});

test('mesa de 6 bots joga a partida inteira e registra o resultado; com habilidades desligadas ninguém tem', async () => {
  const srv = await startServer({ botDelayMs: 1, handPauseMs: 5 });
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 6, target: 2, abilities: false, bots: bots(['brena', 'leni', 'dalia', 'elfo', 'lupina', 'maga']) });
    await m.req({ t: 'admin', op: 'watch', tableId: id });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    assert.ok(t.seats.every((_, i) => t.abilitiesOf(i).length === 0 && t.passiveOf(i) === null));
    const v = await m.waitView((x) => x.status === 'finished', 8000, 'fim da partida');
    assert.equal(v.gameType, 'pife');
    assert.equal(v.game.score[v.game.winnerTeam], 2);
    assert.ok(v.seats.every((s) => s.abilities.length === 0 && !s.passive));
    const res = t.results.at(-1);
    assert.equal(res.teams.length, 6);
    assert.equal(res.winnerTeam, v.game.winnerTeam);
    assert.ok(t.log.some((l) => /Vitória de/.test(l.text)));
    const adm = await m.waitFor((x) => x.t === 'admin' && x.tables.some((y) => y.id === id && y.status === 'finished'));
    assert.equal(adm.tables.find((y) => y.id === id).target, 2);
    m.close();
  } finally { await srv.stop(); }
});

test('humano compra, descarta e bate pela rede; nenhuma carta escondida chega a ninguém', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 3, turnTime: 0, openCards: false });
    const a = await player(srv, 'Ana'), b = await player(srv, 'Beto', 'lupina'), c = await player(srv, 'Caio', 'maga'), w = await player(srv, 'Vera');
    for (const [i, x] of [a, b, c].entries()) assert.ok((await x.req({ t: 'join', tableId: id, seat: i })).ok);
    assert.ok((await w.req({ t: 'watch', tableId: id })).ok);
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2, QUASE], { top: ['Jcb'] });
    await a.waitView((v) => v.game.hand.myCards.includes('2ea'));
    for (const x of [a, b, c, w]) x.clear();
    // fora da vez, carta alheia, ordem errada
    assert.match((await b.req({ t: 'draw', from: 'monte' })).error, /não é a sua vez/i);
    assert.match((await a.req({ t: 'discard', cardId: '2ea' })).error, /compre/i);
    assert.equal((await w.req({ t: 'draw', from: 'monte' })).ok, false);
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    assert.match((await a.req({ t: 'discard', cardId: '2pb' })).error, /não está na sua mão/i);
    assert.match((await c.req({ t: 'knock' })).error, /ainda não/i);
    assert.ok((await a.req({ t: 'discard', cardId: 'Jcb' })).ok);
    const cv = await c.waitView((v) => v.game.legal && v.game.legal.claim);
    assert.equal(cv.game.hand.turn, 1, 'a vez é de outro, e mesmo assim o Caio pode bater');
    // até aqui, cada um só recebeu as próprias cartas e o lixo
    const hidden = { a: [...RUIM2, ...QUASE], b: [...RUIM, ...QUASE, ...[]], c: [...RUIM, ...RUIM2], w: [...RUIM, ...RUIM2, ...QUASE] };
    for (const [k, x] of Object.entries({ a, b, c, w })) {
      const got = new Set([...JSON.stringify(x.inbox).matchAll(CARD)].map((y) => y[1]));
      for (const card of hidden[k]) assert.ok(!got.has(card), `${k} recebeu ${card}`);
    }
    assert.ok(![a, b, w].some((x) => JSON.stringify(x.inbox).includes('"claim":true')), 'só o Caio sabe que pode bater');
    assert.ok((await c.req({ t: 'knock' })).ok);
    const end = await b.waitView((v) => v.game.phase === 'handOver');
    assert.deepEqual(end.game.score, [0, 0, 1]);
    assert.equal(end.game.hand.result.how, 'fora');
    for (const x of [a, b, c, w, m]) x.close();
  } finally { await srv.stop(); }
});

test('sair no meio do descarte: a IA termina a vez com 10 cartas e a mesa segue', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 2, turnTime: 0, bots: [{ botId: 'oren', seat: 1 }] });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2]);
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    assert.equal(t.match.hand.cards[0].length, 10);
    const turn = t.match.hand.turnNo;
    await a.req({ t: 'leave' });
    for (let i = 0; i < 100 && t.match.hand.turnNo === turn; i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(t.match.hand.turnNo > turn || t.match.handNo > 1, 'a vez andou');
    a.close(); m.close();
  } finally { await srv.stop(); }
});

test('conexão que cai com 10 cartas na mão: a IA termina a vez quando o tempo acaba', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 2, turnTime: 1, bots: [{ botId: 'oren', seat: 1 }] });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2]);
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    const turn = t.match.hand.turnNo;
    a.close();
    for (let i = 0; i < 150 && t.match.hand.turnNo === turn; i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(t.match.hand.turnNo > turn, 'a vez andou');
    assert.equal(t.seats[0].name, 'Ana', 'o lugar continua dela');
    m.close();
  } finally { await srv.stop(); }
});

test('quem venceu e saiu da mesa: o lobby e a mesa ainda sabem o nome', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 2, target: 1, turnTime: 0, bots: [{ botId: 'oren', seat: 1 }] });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    assert.equal(t.lobbySummary().names, null, 'durante a partida valem os nomes dos lugares');
    rig(t, [QUASE, RUIM], { top: ['Jcb'] });
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    assert.ok((await a.req({ t: 'knock' })).ok);
    assert.equal(t.status, 'finished');
    await a.req({ t: 'leave' });
    assert.equal(t.seats[0].kind, 'empty');
    assert.deepEqual(t.lobbySummary().names, ['Ana', 'Oren']);
    const b = await player(srv, 'Beto');
    await b.req({ t: 'join', tableId: id, seat: 0 });
    const v = await b.waitView((x) => x.status === 'finished');
    assert.deepEqual(v.names, ['Ana', 'Oren']);
    await m.req({ t: 'admin', op: 'start', tableId: id });
    assert.equal(t.lobbySummary().names, null, 'a partida nova usa os nomes de agora');
    b.close(); a.close(); m.close();
  } finally { await srv.stop(); }
});

test('tempo esgotado: a mesa compra e descarta no lugar do jogador, uma vez só', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 2, turnTime: 1 });
    const a = await player(srv, 'Ana'), b = await player(srv, 'Beto', 'lupina');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await b.req({ t: 'join', tableId: id, seat: 1 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2]);
    await b.waitView((v) => v.game.hand.turn === 0 && v.game.hand.myCards.includes('2pb'));
    b.clear(); b.view = null; // o sorteio pode ter dado a primeira vez ao Beto
    await b.waitView((v) => v.game.legal && v.game.legal.draw, 3500, 'vez do Beto');
    assert.equal(t.match.hand.cards[0].length, 9);
    assert.equal(t.match.hand.lixo.length, 1);
    assert.equal(b.inbox.filter((x) => x.t === 'events').flatMap((x) => x.events).filter((e) => e.type === 'timeout').length, 1);
    a.close(); b.close(); m.close();
  } finally { await srv.stop(); }
});

test('bot bate fora da vez, e quem está mais perto da vez tem prioridade entre os bots', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 4, turnTime: 0, bots: [null, 'oren', 'leni', 'dara'].map((botId, seat) => botId && { botId, seat, difficulty: 'hard' }).filter(Boolean) });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    const outra = ids('Aob 2ob 3ob 5eb 5cb 5pb 9ca Tca Kpb');
    rig(t, [RUIM.concat('Jcb'), RUIM2, outra, QUASE], { turn: 0, step: 'discard' });
    assert.ok((await a.req({ t: 'discard', cardId: 'Jcb' })).ok);
    const v = await a.waitView((x) => x.game.phase === 'handOver', 4000, 'alguém bateu');
    assert.deepEqual(v.game.score, [0, 0, 1, 0]);
    a.close(); m.close();
  } finally { await srv.stop(); }
});

test('mensagem do outro jogo é recusada sem estragar a partida', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const a = await player(srv, 'Ana', 'guerreiro'), b = await player(srv, 'Beto', 'lupina');
    const pife = await create(m, { seats: 2, turnTime: 0, abilities: false });
    await a.req({ t: 'join', tableId: pife, seat: 0 });
    await b.req({ t: 'join', tableId: pife, seat: 1 });
    await m.req({ t: 'admin', op: 'start', tableId: pife });
    const t = srv.game.tables.get(pife);
    rig(t, [RUIM, RUIM2]);
    const before = JSON.stringify(t.match);
    for (const msg of [{ t: 'play', cardId: '2ea' }, { t: 'bet' }, { t: 'respond', answer: 'accept' }, { t: 'eleven', choice: 'play' }, { t: 'ability', ability: 'reflexao', target: 1 }, { t: 'draw' }, { t: 'draw', from: { a: 1 } }, { t: 'discard', cardId: ['2ea'] }]) {
      const r = await a.req(msg);
      assert.equal(r.ok, false, JSON.stringify(msg));
      assert.ok(r.error && !/interno/i.test(r.error), `${msg.t}: ${r.error}`);
    }
    assert.match((await a.req({ t: 'ability', ability: 'reflexao', target: 1 })).error, /sem habilidades/);
    assert.equal(JSON.stringify(t.match), before);
    await a.req({ t: 'leave' }); await b.req({ t: 'leave' });
    const r = await m.req({ t: 'admin', op: 'createTable', name: 'Truco', mode: '1v1', autoStart: false, turnTime: 0 });
    await a.req({ t: 'join', tableId: r.data.tableId, seat: 0 });
    await b.req({ t: 'join', tableId: r.data.tableId, seat: 1 });
    await m.req({ t: 'admin', op: 'start', tableId: r.data.tableId });
    for (const msg of [{ t: 'draw', from: 'monte' }, { t: 'discard', cardId: '4o' }, { t: 'knock' }]) {
      const x = await a.req(msg);
      assert.equal(x.ok, false, msg.t);
      assert.ok(x.error && !/interno/i.test(x.error), `${msg.t}: ${x.error}`);
    }
    for (const x of [a, b, m]) x.close();
  } finally { await srv.stop(); }
});

test('salvar e voltar: a partida de Pife continua igual, e mesa salva sem o jogo é Truco', async () => {
  const srv = await startServer();
  let id, a, token, before;
  try {
    const m = await master(srv);
    id = await create(m, { seats: 5, target: 4, turnTime: 0, bots: bots([null, 'oren', 'leni', 'dara', 'tovin']) });
    a = await player(srv, 'Ana');
    token = a.token;
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const hands = [RUIM, RUIM2, ids('Aea 3eb 6eb 8eb Teb Qeb 4oa 7ob 9oa'), ids('Apa 3pa 6pa 9pa Joa Qoa Kob 4ca 8ca'), ids('Aca 3ca 6cb 9ca Jpa Qca Kcb 4pb 8pa')];
    rig(srv.game.tables.get(id), hands);
    before = JSON.parse(JSON.stringify(srv.game.tables.get(id).match));
    await m.req({ t: 'admin', op: 'createTable', name: 'Antiga', mode: '2v2', autoStart: false });
    a.close(); m.close();
  } finally { await srv.stop(); }
  // tira o campo do jogo da mesa de Truco, como nas partidas salvas pela 1.23
  const files = fs.readdirSync(srv.cfg.dataDir).map((f) => path.join(srv.cfg.dataDir, f)).filter((f) => fs.statSync(f).isFile());
  const file = files.find((f) => fs.readFileSync(f, 'utf8').includes('"Antiga"'));
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const td of data.tables) if (td.name === 'Antiga') delete td.gameType;
  fs.writeFileSync(file, JSON.stringify(data));

  const again = await startServer({ dataDir: srv.cfg.dataDir });
  try {
    const t = again.game.tables.get(id);
    assert.equal(t.gameType, 'pife');
    assert.deepEqual([t.n, t.target, t.status], [5, 4, 'paused']);
    assert.deepEqual(JSON.parse(JSON.stringify(t.match)), before);
    const old = [...again.game.tables.values()].find((x) => x.name === 'Antiga');
    assert.deepEqual([old.gameType, old.n], ['truco', 4]);
    const b = await again.client();
    await b.hello(token);
    const v = await b.waitView((x) => x.status === 'playing' && x.game.legal && x.game.legal.draw, 4000, 'retomou');
    assert.equal(v.game.hand.myCards.length, 9);
    b.close();
  } finally { await again.stop(); }
});

test('assistir: mãos abertas só quando a mesa permite; o Mestre assume um bot', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 3, turnTime: 0, openCards: false, bots: bots(['oren', 'leni', null]) });
    const a = await player(srv, 'Ana'), w = await player(srv, 'Vera');
    await a.req({ t: 'join', tableId: id, seat: 2 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    await m.req({ t: 'admin', op: 'takeControl', tableId: id, seat: 0 });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2, QUASE], { turn: 0 });
    await w.req({ t: 'watch', tableId: id });
    let v = await w.waitView((x) => x.game && x.game.hand);
    assert.equal(v.spectate.hands, undefined);
    assert.equal(v.game.legal, null);
    v = await m.waitView((x) => x.you.controlledSeat === 0 && x.game.hand.myCards && x.game.hand.myCards.includes('2ea'));
    assert.equal(v.you.canAct, true);
    assert.ok((await m.req({ t: 'draw', from: 'monte' })).ok);
    await m.req({ t: 'admin', op: 'updateTable', tableId: id, openCards: true, target: 7, gameType: 'truco', seats: 2 });
    v = await w.waitView((x) => x.spectate && x.spectate.hands);
    assert.deepEqual(v.spectate.hands.map((c) => c.length), [10, 9, 9]);
    assert.equal(v.spectate.origins[1].length, 9);
    assert.deepEqual([t.target, t.gameType, t.n], [7, 'pife', 3], 'vitórias mudam; jogo e lugares não');
    assert.equal(t.match.target, 3, 'a partida em andamento segue com o combinado');
    for (const x of [a, w, m]) x.close();
  } finally { await srv.stop(); }
});

test('mensagens rápidas próprias do Pife', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 2 });
    const a = await player(srv, 'Ana');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    const q = a.welcome.catalog.quickPife;
    assert.ok(Object.keys(q).length >= 5);
    assert.ok(!Object.values(q).some((x) => /truco/i.test(x)));
    const key = Object.keys(q)[0];
    assert.ok((await a.req({ t: 'quick', key })).ok);
    await a.waitFor((x) => x.t === 'chat' && x.message.text === q[key]);
    a.close(); m.close();
  } finally { await srv.stop(); }
});
