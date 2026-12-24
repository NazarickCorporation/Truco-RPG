'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ids, CARD, startServer, player, master, create, bots, rig, until } = require('./pife-server');
const { PIFE_PHRASES } = require('../server/pife/phrases');
const A = require('../server/pife/abilities');

const QUASE = ids('Aoa 2oa 3oa 5ea 5ca 5pa 9cb Tcb Kpa'); // a uma carta: 8 ou J de copas
const RUIM = ids('2ea 4pa 6ca 8oa Tea Qpa Kca 9ea 7pb');
const RUIM2 = ids('2pb 4eb 6oa 8pb Tpb Qob Keb 7ca 3ea');
const RUIM3 = ids('Aea 3pa 5eb 7ob 9pa Jea Kob 4ca 2cb');
const cardsIn = (x) => new Set([...JSON.stringify(x).matchAll(CARD)].map((y) => y[1]));

/** Mesa de humanos já em jogo. */
async function humans(srv, avatars, opts = {}) {
  const m = await master(srv);
  const id = await create(m, { seats: avatars.length, turnTime: 0, openCards: false, ...opts });
  const list = [];
  for (const [i, av] of avatars.entries()) {
    const c = await player(srv, ['Ana', 'Beto', 'Caio', 'Duda', 'Enzo', 'Fabi'][i], av);
    assert.ok((await c.req({ t: 'join', tableId: id, seat: i })).ok);
    list.push(c);
  }
  assert.ok((await m.req({ t: 'admin', op: 'start', tableId: id })).ok);
  return { m, id, t: srv.game.tables.get(id), list, close() { for (const c of [...list, m]) c.close(); } };
}

test('a mesa nasce com habilidades; o Mestre pode criar sem, e mudar vale na próxima partida', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const cat = (await (await srv.client()).hello()).catalog;
    assert.equal(cat.pifeAbilities.length, A.list().length);
    assert.deepEqual(cat.pifeAbilities.find((a) => a.id === 'ordem').ask, ['target', 'order']);
    const id = await create(m, { seats: 2, target: 1, turnTime: 0, bots: bots(['oren', 'elfo']) });
    const t = srv.game.tables.get(id);
    assert.deepEqual(t.abilitiesOf(1).map((a) => a.id), ['sentinela', 'marca', 'espelho']);
    assert.equal(t.gameInfo().abilities, true);
    assert.ok(!/sem habilidades/.test(t.rulesName()));
    const off = srv.game.tables.get(await create(m, { seats: 2, abilities: false, bots: bots(['oren', 'elfo']) }));
    assert.equal(off.abilitiesOf(1).length, 0);
    assert.equal(off.gameInfo().abilities, false);
    assert.match(off.rulesName(), /sem habilidades/);
    assert.equal(off.toJSON().abilities, false);

    assert.ok((await m.req({ t: 'admin', op: 'takeControl', tableId: id, seat: 0 })).ok);
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId: id })).ok);
    assert.ok((await m.req({ t: 'admin', op: 'updateTable', tableId: id, abilities: false })).ok);
    assert.equal(t.abilitiesOf(1).length, 3, 'a partida em andamento não muda');
    assert.deepEqual([t.gameInfo().abilities, t.gameInfo().abilitiesLive], [false, true], 'as Regras falam desta partida');
    rig(t, [QUASE, RUIM], { top: ['Jcb'] });
    assert.ok((await m.req({ t: 'draw', from: 'monte' })).ok);
    assert.ok((await m.req({ t: 'knock' })).ok);
    assert.equal(t.status, 'finished');
    assert.ok((await m.req({ t: 'admin', op: 'start', tableId: id })).ok);
    assert.equal(t.abilitiesOf(1).length, 0);
    m.close();
  } finally { await srv.stop(); }
});

test('usar pela rede: quem não pode é recusado, e o registro e o chat contam a todos', async () => {
  const srv = await startServer();
  try {
    const g = await humans(srv, ['guerreiro', 'elfo', 'maga']);
    const [a, b, c] = g.list;
    const w = await player(srv, 'Vera');
    await w.req({ t: 'watch', tableId: g.id });
    rig(g.t, [RUIM, RUIM2, RUIM3]);
    assert.match((await b.req({ t: 'ability', ability: 'sentinela' })).error, /sua vez/);
    assert.match((await a.req({ t: 'ability', ability: 'telepatia', target: 1 })).error, /não tem essa habilidade/);
    assert.match((await w.req({ t: 'ability', ability: 'ordem', target: 1, order: 'monte' })).error, /sentados/);
    assert.match((await a.req({ t: 'ability', ability: 'ordem', target: 1, order: 'virar' })).error, /ordem/);
    assert.match((await a.req({ t: 'ability', ability: 'ordem', target: 0, order: 'monte' })).error, /adversário/);
    for (const bad of [{ ability: { a: 1 } }, { ability: 'ordem', target: '1', order: ['monte'] }, { ability: '__proto__' }]) {
      const r = await a.req({ t: 'ability', ...bad });
      assert.equal(r.ok, false);
      assert.ok(!/interno/i.test(r.error), r.error);
    }
    assert.ok(g.t.setAutopilot(0, true).ok);
    assert.equal(g.t.useAbility(0, { ability: 'reflexao', target: 1 }).ok, false, 'piloto automático não usa');
    assert.ok(g.t.setAutopilot(0, false).ok);
    rig(g.t, [RUIM, RUIM2, RUIM3]);
    assert.ok((await a.req({ t: 'ability', ability: 'ordem', target: 1, order: 'monte' })).ok);
    assert.match((await a.req({ t: 'ability', ability: 'ordem', target: 2, order: 'monte' })).error, /já usou/);
    const v = await b.waitView((x) => x.game.hand.orders.length);
    assert.deepEqual(v.game.hand.orders, [{ target: 1, by: 0, order: 'monte', via: 'ordem' }]);
    assert.ok(g.t.log.some((l) => /Ana usou Ordem do General em Beto \(comprar do monte\)/.test(l.text)), JSON.stringify(g.t.log.slice(-2)));
    assert.ok(g.t.chat.some((x) => /Ordem do General: Beto/.test(x.text)));
    const chips = v.seats[0].abilities;
    assert.deepEqual(chips.map((x) => [x.id, x.usesLeft]), [['reflexao', 1], ['ordem', 0]]);
    assert.equal((await c.waitView((x) => x.game.hand.orders.length)).you.abilities.length, 3);
    w.close(); g.close();
  } finally { await srv.stop(); }
});

test('escolher uma de 3 e passar cartas pela rede; ninguém recebe carta que não pode ver', async () => {
  const srv = await startServer();
  try {
    const g = await humans(srv, ['cartomante', 'lupina', 'maga']);
    const [a, b, c] = g.list;
    const w = await player(srv, 'Vera');
    await w.req({ t: 'watch', tableId: g.id });
    rig(g.t, [RUIM, RUIM2, RUIM3], { top: ids('Jcb 9ob 3cb') });
    // a mesa montada, e não a sorteada, tem de ter chegado a todos antes de olhar o que cada um recebe
    const monte = g.t.match.hand.monte.length;
    await Promise.all([a, b, c, w].map((x, i) => x.waitView((v) => v.game.hand.monteCount === monte && (i > 2 || [RUIM, RUIM2, RUIM3][i].every((k) => v.game.hand.myCards.includes(k))))));
    for (const x of [a, b, c, w]) x.clear();
    assert.ok((await a.req({ t: 'ability', ability: 'manga' })).ok);
    const v = await a.waitView((x) => x.game.hand.peek);
    assert.deepEqual(v.game.hand.peek.cards.slice().sort(), ids('3cb 9ob Jcb'));
    assert.match((await b.req({ t: 'pick', cardId: 'Jcb' })).error, /vez/);
    assert.match((await a.req({ t: 'pick', cardId: '2pb' })).error, /3 cartas/);
    assert.match((await a.req({ t: 'pick', cardId: ['Jcb'] })).error, /3 cartas/);
    assert.ok((await a.req({ t: 'pick', cardId: 'Jcb' })).ok);
    assert.ok((await a.req({ t: 'discard', cardId: '2ea' })).ok);
    // Pancada: todos passam 2, sem esperar a vez
    assert.ok((await b.req({ t: 'ability', ability: 'pancada' })).ok);
    const pv = await c.waitView((x) => x.game.legal && x.game.legal.pass === 2);
    assert.deepEqual(pv.actors.seats, [0, 1, 2]);
    assert.match((await w.req({ t: 'pass', cards: ids('2pb 4eb') })).error, /Espectadores/);
    assert.match((await c.req({ t: 'pass', cards: ids('Aea 2pb') })).error, /não está na sua mão/);
    assert.match((await c.req({ t: 'pass', cards: 'Aea' })).error, /2 cartas/);
    assert.match((await c.req({ t: 'pass', cards: Array(200).fill('Aea') })).error, /2 cartas/);
    assert.ok((await c.req({ t: 'pass', cards: ids('Aea 3pa') })).ok);
    assert.ok((await a.req({ t: 'pass', cards: ids('4pa 6ca') })).ok);
    assert.equal((await a.req({ t: 'pass', cards: ids('8oa Tea') })).ok, false, 'uma vez só');
    assert.ok((await b.req({ t: 'pass', cards: ids('2pb 4eb') })).ok);
    const end = await b.waitView((x) => x.game.hand.step === 'draw' && x.game.hand.turn === 1 && x.game.hand.myCards.includes('4pa'));
    assert.deepEqual(end.game.hand.myGot.slice().sort(), ids('4pa 6ca'));
    const saw = { a: cardsIn(a.inbox), b: cardsIn(b.inbox), c: cardsIn(c.inbox), w: cardsIn(w.inbox) };
    const hidden = { a: ids('6oa 8pb 5eb 7ob 2pb 4eb'), b: ids('8oa Tea Jcb 9ob 3cb 5eb 7ob Aea 3pa'), c: ids('8oa Tea Jcb 9ob 6oa 4pa 6ca'), w: ids('8oa Jcb 9ob 6oa 5eb 4pa 2pb Aea') };
    for (const k of Object.keys(hidden)) for (const card of hidden[k]) assert.ok(!saw[k].has(card), `${k} recebeu ${card}`);
    w.close(); g.close();
  } finally { await srv.stop(); }
});

test('na hora de passar, os bots não esperam o humano, e quem está ausente não trava a mesa', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 4, turnTime: 1, bots: bots([null, 'oren', 'tovin', null]) });
    const a = await player(srv, 'Ana', 'lupina'), b = await player(srv, 'Beto', 'maga');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await b.req({ t: 'join', tableId: id, seat: 3 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2, RUIM3, ids('Apa 3ca 5oa 7ea 9ob Jpa Kpb 4cb 6eb')]);
    assert.ok((await a.req({ t: 'ability', ability: 'pancada' })).ok);
    const p = await until(() => { const x = t.match.hand.fx.passing; return x && x.picks[1] && x.picks[2] && x; }, 900, 'bots passarem');
    assert.ok(!p.picks[0] && !p.picks[3], 'os humanos ainda escolhem');
    assert.ok((await a.req({ t: 'pass', cards: ids('2ea 4pa') })).ok);
    await until(() => t.match.hand.step !== 'pass', 3000, 'o relógio resolver por quem não escolheu');
    assert.deepEqual(t.match.hand.cards.map((c) => c.length).sort(), [9, 9, 9, 9]);
    for (const x of [a, b, m]) x.close();
  } finally { await srv.stop(); }
});

test('tempo esgotado no meio da manga ou da Jogada Dupla: a mesa termina a vez inteira', async () => {
  const srv = await startServer();
  try {
    const g = await humans(srv, ['cartomante', 'maga'], { turnTime: 1 });
    rig(g.t, [RUIM, RUIM2]);
    assert.ok((await g.list[0].req({ t: 'ability', ability: 'manga' })).ok);
    await until(() => g.t.match.hand.turn === 1, 3000, 'a vez passar');
    assert.equal(g.t.match.hand.cards[0].length, 9);
    g.close();
    const d = await humans(srv, ['berserk', 'maga'], { turnTime: 1 });
    rig(d.t, [RUIM, RUIM2]);
    assert.ok((await d.list[0].req({ t: 'ability', ability: 'pancada_rapida' })).ok);
    const lixo = d.t.match.hand.lixo.length;
    await until(() => d.t.match.hand.turn === 1, 3000, 'a vez passar');
    assert.equal(d.t.match.hand.lixo.length, lixo + 2, 'descartou as duas');
    d.close();
  } finally { await srv.stop(); }
});

test('piloto automático joga os passos novos, mas não usa habilidade', async () => {
  const srv = await startServer();
  try {
    const g = await humans(srv, ['lupina', 'cartomante']);
    const [a] = g.list;
    rig(g.t, [RUIM, RUIM2]);
    assert.ok(g.t.setAutopilot(1, true).ok);
    assert.ok((await a.req({ t: 'ability', ability: 'pancada' })).ok);
    assert.ok((await a.req({ t: 'pass', cards: ids('2ea 4pa') })).ok);
    await until(() => g.t.match.hand.step === 'draw', 2000, 'o automático passar');
    for (let i = 0; i < 4 && g.t.match.phase === 'playing'; i++) {
      await until(() => g.t.match.phase !== 'playing' || g.t.match.hand.turn === 0, 3000, 'a vez da Ana');
      if (g.t.match.phase !== 'playing') break;
      if (!(await a.req({ t: 'draw', from: 'monte' })).ok) break;
      if (!(await a.req({ t: 'discard', cardId: g.t.match.hand.cards[0].at(-1) })).ok) break;
    }
    assert.ok((g.t.match.abilityLog || []).every((e) => e.seat === 0));
    g.close();
  } finally { await srv.stop(); }
});

test('Honestidade: com a Leni sentada ninguém usa; quando ela sai, volta a valer', async () => {
  const srv = await startServer();
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 3, turnTime: 0, bots: bots([null, 'leni', 'oren']) });
    const a = await player(srv, 'Ana', 'guerreiro');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, RUIM2, RUIM3]);
    const v = await a.waitView((x) => x.game.hand.myCards.includes('2ea'));
    assert.equal(v.seats[1].passive, 'honestidade');
    assert.ok(v.you.abilities.every((s) => s.sealed && !s.usable && /Leni/.test(s.reason)));
    assert.match((await a.req({ t: 'ability', ability: 'reflexao', target: 2 })).error, /Honestidade/);
    t.seats[1] = { ...t.seats[1], botId: 'tovin', displayName: 'Tovin' };
    t.changed();
    assert.ok((await a.req({ t: 'ability', ability: 'reflexao', target: 2 })).ok);
    a.close(); m.close();
  } finally { await srv.stop(); }
});

test('os bots usam habilidades na mesa, e dão tempo de um humano bater antes de mexer em algo', async () => {
  const srv = await startServer({ botDelayMs: 60 });
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 3, turnTime: 0, bots: [{ botId: 'lupina', seat: 1, difficulty: 'hard' }, { botId: 'elfo', seat: 2, difficulty: 'hard' }] });
    const a = await player(srv, 'Ana', 'maga');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    t.match.hand.turnNo = 13;
    rig(t, [QUASE, RUIM2, RUIM3], { turn: 0, step: 'draw' });
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    const before = Date.now();
    assert.ok((await a.req({ t: 'discard', cardId: 'Kpa' })).ok);
    await until(() => t.match.abilityLog && t.match.abilityLog.length, 4000, 'a Luci usar algo');
    assert.ok(Date.now() - before >= 60 * 3 - 15, `usou cedo demais: ${Date.now() - before} ms`);
    a.close(); m.close();
  } finally { await srv.stop(); }
});

test('bot que só vai comprar do monte não espera: a mesa não fica mais lenta que antes', async () => {
  const srv = await startServer({ botDelayMs: 100 });
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 3, turnTime: 0, abilities: false, bots: bots([null, 'oren', 'tovin']) });
    const a = await player(srv, 'Ana', 'maga');
    await a.req({ t: 'join', tableId: id, seat: 0 });
    await m.req({ t: 'admin', op: 'start', tableId: id });
    const t = srv.game.tables.get(id);
    rig(t, [RUIM, QUASE, RUIM3]);
    assert.ok((await a.req({ t: 'draw', from: 'monte' })).ok);
    const at = Date.now();
    assert.ok((await a.req({ t: 'discard', cardId: '2ea' })).ok);
    await until(() => t.match.hand.step === 'discard' || t.match.phase !== 'playing', 2000, 'o bot comprar');
    assert.ok(Date.now() - at < 100 * 2.6, `demorou ${Date.now() - at} ms`);
    a.close(); m.close();
  } finally { await srv.stop(); }
});

test('mesa de 6 bots Difícil com habilidades joga até o fim, sem carta escondida para quem assiste', async () => {
  const srv = await startServer({ botDelayMs: 1, handPauseMs: 5 });
  try {
    const m = await master(srv);
    const id = await create(m, { seats: 6, target: 3, openCards: false, bots: bots(['brena', 'maga', 'dalia', 'elfo', 'lupina', 'andarilho'], 'hard') });
    const w = await player(srv, 'Vera');
    await w.req({ t: 'watch', tableId: id });
    const t = srv.game.tables.get(id);
    const leaks = [];
    const viewFor = t.viewFor.bind(t);
    t.viewFor = (p, isM) => {
      const v = viewFor(p, isM);
      if (!isM && t.match && t.match.hand && t.match.phase === 'playing') {
        const pub = new Set([...t.match.hand.lixo, ...t.match.hand.picks.map((x) => x.card), ...t.match.hand.fx.reserved.map((r) => r.card)]);
        for (const c of cardsIn(v.game)) if (!pub.has(c)) leaks.push(c);
      }
      return v;
    };
    await m.req({ t: 'admin', op: 'start', tableId: id });
    await w.waitView((x) => x.status === 'finished', 15000, 'fim da partida');
    assert.deepEqual(leaks, []);
    assert.ok(t.match.abilityLog.length > 5, `usos: ${t.match.abilityLog.length}`);
    const adm = await m.waitFor((x) => x.t === 'admin' && x.tables.some((y) => y.id === id && y.status === 'finished'));
    const row = adm.tables.find((y) => y.id === id);
    assert.ok(row.abilityLog.length && row.abilityLog.every((e) => e.name && e.handNo));
    w.close(); m.close();
  } finally { await srv.stop(); }
});

test('partida salva: as habilidades voltam como estavam; a da 1.24 termina sem elas e a próxima tem', async () => {
  const srv = await startServer();
  let id, a, token;
  try {
    const g = await humans(srv, ['guerreiro', 'elfo'], { target: 1 });
    [a] = g.list; id = g.id; token = a.token;
    rig(g.t, [RUIM, RUIM2]);
    assert.ok((await a.req({ t: 'ability', ability: 'reflexao', target: 1 })).ok);
    g.close();
  } finally { await srv.stop(); }
  const again = await startServer({ dataDir: srv.cfg.dataDir });
  try {
    const t = again.game.tables.get(id);
    assert.equal(t.abilitiesOn, true);
    assert.deepEqual(Object.keys(t.match.hand.fx.blind), ['1']);
    assert.equal(A.usesLeft(t.match, 0, 'reflexao'), 0);
  } finally { await again.stop(); }

  // como a 1.24 gravava: sem o campo na mesa, sem efeitos nem usos na partida
  const files = fs.readdirSync(srv.cfg.dataDir).map((f) => path.join(srv.cfg.dataDir, f)).filter((f) => fs.statSync(f).isFile());
  const file = files.find((f) => fs.readFileSync(f, 'utf8').includes(id));
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const td = data.tables.find((x) => x.id === id);
  delete td.abilities;
  for (const k of ['abilities', 'uses', 'cracks', 'honesty', 'abilityLog']) delete td.match[k];
  delete td.match.hand.fx;
  td.match.hand.cards[0] = QUASE.slice();
  td.match.hand.monte = [...td.match.hand.monte.filter((c) => !QUASE.includes(c) && c !== 'Jcb'), 'Jcb'];
  fs.writeFileSync(file, JSON.stringify(data));
  const old = await startServer({ dataDir: srv.cfg.dataDir });
  try {
    const t = old.game.tables.get(id);
    assert.deepEqual([t.abilitiesOn, t.abilitiesOf(0).length], [true, 0]);
    const c = await old.client();
    await c.hello(token);
    t.resume();
    assert.match((await c.req({ t: 'ability', ability: 'reflexao', target: 1 })).error, /próxima partida/);
    assert.ok((await c.req({ t: 'draw', from: 'monte' })).ok);
    assert.ok((await c.req({ t: 'knock' })).ok);
    assert.equal(t.status, 'finished');
    assert.ok(t.start().ok);
    assert.equal(t.abilitiesOf(0).length, 2);
    c.close();
  } finally { await old.stop(); }
});

test('falas de habilidade: todo personagem comenta a sua, e nada fala de truco', () => {
  const useKey = (id) => (id === 'substituicao' ? 'substUse' : `use_${id}`);
  for (const [who, lines] of Object.entries(PIFE_PHRASES)) {
    for (const a of A.forBot(who)) assert.ok((lines[useKey(a.id)] || []).length, `${who} sem fala para ${a.id}`);
    for (const [key, ls] of Object.entries(lines)) {
      for (const l of ls) {
        assert.ok(!/truco|manilha|vaza|\bviras?\b|zap|parceir|equipe|quarenta|mistur|em dobro|espelhos|quatro/i.test(l), `${who}.${key}: ${l}`);
        assert.ok(l.length <= 90, `${who}.${key}: fala comprida`);
      }
    }
  }
  for (const who of ['brena', 'tovin', 'oren', 'leni', 'dalia', 'dara']) {
    for (const key of ['abMirror', 'abReflected']) if (who !== 'dalia' || key === 'abMirror') assert.ok(PIFE_PHRASES[who][key].length, `${who} sem ${key}`);
  }
});

test('o Espelho do Pife é um só: a fala de quem invoca também', async () => {
  const srv = await startServer();
  try {
    const g = await humans(srv, ['elfo', 'maga', 'guerreiro']);
    rig(g.t, [RUIM, RUIM2, RUIM3], { turn: 0 });
    assert.ok((await g.list[0].req({ t: 'ability', ability: 'espelho' })).ok);
    const said = g.t.chat ? g.t.chat.map((c) => c.text) : [];
    assert.ok(said.includes('Espelho do véu, negue e devolva!'), said.join(' | '));
    g.close();
  } finally { await srv.stop(); }
});
