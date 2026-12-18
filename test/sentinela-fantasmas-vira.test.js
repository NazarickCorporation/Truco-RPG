'use strict';
// Sentinela Espectral (Meia Noite), Mãos Fantasmas (Kennay) e Comer Vira (Luci).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const SENT = require('../server/ai/sentinel');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(41);
const holds = (view, cards) => cards.filter((c) => JSON.stringify(view).includes(`"${c}"`));
const finishHand = (m) => {
  const no = m.hand.no;
  for (let g = 0; g < 30 && m.hand.no === no && m.phase === 'playing'; g++) {
    const seat = m.hand.turn;
    play(m, seat, m.hand.cards[seat][0]);
  }
};

test('catálogo: as habilidades novas, as recargas e os usos por personagem', () => {
  assert.deepEqual(AB.abilitiesForAvatar('elfo').map((a) => a.id), ['sentinela', 'marca', 'espelho']);
  assert.deepEqual(AB.abilitiesForAvatar('lupina').map((a) => a.id), ['pancada', 'comer_vira']);
  assert.deepEqual(AB.abilitiesForAvatar('cartomante').map((a) => a.id), ['manga', 'maos_fantasmas']);
  assert.equal(AB.ABILITIES.sentinela.cooldown, 2);
  assert.equal(AB.ABILITIES.comer_vira.cooldown, 3);
  assert.equal(AB.ABILITIES.maos_fantasmas.uses, 4);
  assert.equal(AB.ABILITIES.maos_fantasmas.cooldown, null);
  // nenhuma NPC ganhou estas habilidades (a Brena tem a Molhar Vira, que é parecida com a Comer Vira)
  for (const id of ['sentinela', 'comer_vira', 'maos_fantasmas']) assert.deepEqual(AB.ABILITIES[id].bots, []);

  // a Pancada da Luci tem 6 usos e a Martelada da Dara, 15; a Carta na Manga do Kennay tem 4 e a do Tovin, 6
  const m = forcedHand({ mode: '2v2', cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c'], ['4e', '5e', '6e'], ['Ap', 'Jo', 'Ko']], vira: '4o', mao: 0 });
  AB.applyOwners(m, { 0: 'lupina', 1: 'dara', 2: 'cartomante', 3: 'tovin' });
  assert.equal(AB.status(m, 0, 'pancada').uses, 6);
  assert.equal(AB.status(m, 1, 'martelada').uses, 15);
  assert.equal(AB.status(m, 2, 'manga').uses, 4);
  assert.equal(AB.status(m, 3, 'manga').uses, 6);
  assert.equal(AB.usesLeft(m, 0, 'pancada'), 6);
  for (let i = 0; i < 6; i++) assert.ok(AB.useAbility(m, 0, 'pancada', {}, rng).ok, `pancada ${i + 1}`);
  const r = AB.useAbility(m, 0, 'pancada', {}, rng);
  assert.equal(r.ok, false);
  assert.match(r.error, /6 usos/);
});

// ------------------------------------------------------------------ Sentinela Espectral
test('Sentinela: todos veem o espírito, mas o alerta só chega a quem invocou e ao parceiro', () => {
  const m = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']], vira: '7o', mao: 0 });
  const r = AB.useAbility(m, 0, 'sentinela', {}, rng);
  assert.ok(r.ok, r.error);
  const ev = r.events.find((e) => e.type === 'ability');
  assert.deepEqual(Object.keys(ev).sort(), ['ability', 'handNo', 'seat', 'type']);
  assert.deepEqual(SENT.refresh(m), [0], 'mão sem saída: a sentinela grita na hora');
  assert.equal(m.hand.sentinel[0].alert, true);

  for (const seat of [0, 2]) {
    const v = E.getView(m, seat).hand;
    assert.deepEqual(v.sentinel, { by: 0, alert: true, cheer: false, screams: 1, cheers: 0 }, `assento ${seat}`);
    assert.deepEqual(v.sentinels, [0]);
  }
  for (const seat of [1, 3, null]) {
    const v = E.getView(m, seat);
    assert.deepEqual(v.hand.sentinels, [0], 'o espírito é público');
    assert.equal(v.hand.sentinel, null, `assento ${seat} não recebe o alerta`);
    assert.ok(!JSON.stringify(v).includes('alert'), 'nem o alerta nem a taxa aparecem');
    assert.ok(!JSON.stringify(v).includes('lossRate'));
  }
  // a sentinela mostra as mãos dos adversários a quem invocou e ao parceiro, mas não a mão de um ao outro
  assert.deepEqual(holds(E.getView(m, 0), ['3p', '2c', 'Ao', '3c', '2e', 'Ae']), ['3p', '2c', 'Ao', '3c', '2e', 'Ae']);
  assert.deepEqual(holds(E.getView(m, 0), ['4e', '5e', '6e']), []);
  assert.deepEqual(holds(E.getView(m, 2), ['4p', '5c', '6o']), []);
});

test('Sentinela: fica quieta quando há como ganhar e muda de ideia conforme a mão anda', () => {
  // mão forte: quieta
  let m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  assert.deepEqual(SENT.refresh(m), []);
  assert.deepEqual(E.getView(m, 0).hand.sentinel, { by: 0, alert: false, cheer: true, screams: 0, cheers: 1 }, 'mão ganha: comemora');

  // há um caminho para ganhar: quieta. Depois de uma jogada errada, o caminho some e ela grita.
  m = forcedHand({ cards: [['3p', '5c', '6o'], ['2p', '2c', '4o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  assert.deepEqual(SENT.refresh(m), []);
  assert.equal(SENT.analyze(m, 0).lossRate, 0);
  play(m, 0, '3p'); // gasta o 3 logo de saída: o adversário entrega o 4 e guarda os dois 2
  play(m, 1, '4o');
  assert.equal(SENT.analyze(m, 0).lossRate, 1);
  assert.deepEqual(SENT.refresh(m), [0]);
  assert.equal(E.getView(m, 0).hand.sentinel.screams, 1);
  // não grita de novo enquanto continuar em alerta
  assert.deepEqual(SENT.refresh(m), []);
  assert.equal(E.getView(m, 0).hand.sentinel.screams, 1);
});

test('Sentinela: a análise é exata (minimax com todas as cartas), inclusive com empates', () => {
  const lost = (cards, vira, mao = 0, mode = '1v1') => SENT.analyze(forcedHand({ mode, cards, vira, mao }), 0).lossRate === 1;
  // cartas todas piores: perdida. Todas melhores: ganha.
  assert.equal(lost([['4p', '5c', '6o'], ['3p', '2c', 'Ao']], '7o'), true);
  assert.equal(lost([['3p', '2c', 'Ao'], ['4p', '5c', '6o']], '7o'), false);
  // um Zap sozinho não ganha a mão contra duas cartas melhores que as outras duas
  assert.equal(lost([['Qp', '4c', '5o'], ['3e', '2c', '6o']], '7o'), true);
  // Zap e mais uma carta boa: ganha
  assert.equal(lost([['Qp', '3c', '4o'], ['3e', '2c', '6o']], '7o'), false);
  // cartas iguais dos dois lados: quem joga por último escolhe quando empatar e leva a mão.
  // A sentinela de quem abre grita; a de quem responde fica quieta.
  assert.equal(lost([['3p', '2c', 'Ao'], ['3e', '2o', 'Ae']], '7o', 0), true);
  assert.equal(lost([['3p', '2c', 'Ao'], ['3e', '2o', 'Ae']], '7o', 1), false);
  // uma carta só para cada um, iguais: empata e ninguém leva, então não está perdida
  const tied = forcedHand({ cards: [['3p'], ['3e']], vira: '7o', mao: 0 });
  tied.hand.results = ['tie', 'tie'];
  assert.equal(SENT.analyze(tied, 0).lossRate, 0);
  // em dupla o que vale é a equipe: o parceiro tem as cartas boas
  assert.equal(lost([['4p', '5c', '6o'], ['Ko', 'Je', '7c'], ['3p', '2c', 'Ao'], ['Kp', 'Jo', '7e']], '4o', 0, '2v2'), false);
  assert.equal(lost([['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']], '7o', 0, '2v2'), true);
  // adversário sem cartas (magias, roubo): não tem como perder
  assert.equal(lost([['4p', '5c', '6o'], []], '7o'), false);
  // e o contrário: sem nenhuma carta, não tem como ganhar
  assert.equal(lost([[], ['4p', '5c', '6o']], '7o', 1), true);
});

test('Sentinela: leva em conta a habilidade forte que o adversário ainda pode usar', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  // sem ameaça: mão ganha
  assert.equal(SENT.analyze(m, 0, []).lossRate, 0);
  // a Elsa com as três magias carregadas pode destruir a mão inteira: quase sempre perdida
  const elsa = [{ seat: 1, ability: 'gota_fogo', uses: 2 }, { seat: 1, ability: 'relampago', uses: 2 }, { seat: 1, ability: 'fluxo_gelo', uses: 2 }];
  assert.ok(SENT.analyze(m, 0, elsa).lossRate >= SENT.ALERT_AT);
  assert.deepEqual(SENT.refresh(m, () => elsa), [0]);
  // o Makoto moldando um Zap não vira esta mão (as outras duas cartas dele continuam fracas): quieta
  assert.ok(SENT.analyze(m, 0, [{ seat: 1, ability: 'moldar', uses: 1 }]).lossRate < SENT.CALM_AT);
  // habilidade do próprio parceiro não conta como ameaça
  const m4 = forcedHand({ mode: '2v2', cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o'], ['3e', '2o', 'Ae'], ['4e', '5e', '6e']], vira: '7o', mao: 0 });
  assert.equal(SENT.analyze(m4, 0, [{ seat: 2, ability: 'gota_fogo', uses: 2 }]).lossRate, 0);
});

test('Sentinela: dura até o fim da mão, recarrega em 2 mãos e some com a Leni ou na Mão de Ferro', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'sentinela', {}, rng).ok);
  const again = AB.useAbility(m, 0, 'sentinela', {}, rng);
  assert.equal(again.ok, false);
  finishHand(m);
  if (m.phase !== 'matchOver') E.startHand(m, C.seededRng(9));
  assert.deepEqual(E.getView(m, 0).hand.sentinels, [], 'na mão seguinte o espírito já foi embora');
  assert.equal(E.getView(m, 0).hand.sentinel, null);
  assert.equal(AB.readyIn(m, 0, 'sentinela'), 1, 'usou na mão 1, volta na mão 3');
  finishHand(m);
  E.startHand(m, C.seededRng(10));
  assert.equal(AB.readyIn(m, 0, 'sentinela'), 0);

  // Honestidade: com a Leni na mesa o espírito some e não pode ser invocado
  const h = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(h, 0, 'sentinela', {}, rng).ok);
  SENT.refresh(h);
  AB.applyImmunity(h, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.deepEqual(E.getView(h, 0).hand.sentinels, []);
  assert.equal(E.getView(h, 0).hand.sentinel, null);
  assert.equal(AB.blockReason(h, 0, 'sentinela') !== null, true);
});

test('IA: o bot parceiro confia no grito, e ninguém blefa contra uma sentinela', () => {
  // parceiro (assento 2) com mão boa recebe um truco; sem sentinela costuma aceitar, com o grito corre
  const mk = (alert) => {
    const m = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['3e', '2o', 'Ae'], ['Qp', 'Qc', '3c']], vira: '7o', mao: 1 });
    AB.useAbility(m, 1, 'pancada', {}, () => 0); // só para gastar a vez de habilidade sem mexer no teste
    m.hand.cards = [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['3e', '2o', 'Ae'], ['Qp', 'Qc', '3c']];
    // (a sentinela também mostra as cartas: o "calmo" é sem sentinela nenhuma)
    m.hand.sentinel = alert ? { 0: { alert: true, cheer: false, screams: 1, cheers: 0, lossRate: 1 } } : {};
    assert.ok(E.askBet(m, 1).ok);
    return E.getView(m, 2);
  };
  const count = (alert) => {
    let run = 0;
    for (let i = 0; i < 60; i++) if (AI.decide(mk(alert), { botId: 'oren', difficulty: 'hard' }).answer === 'run') run += 1;
    return run;
  };
  const calm = count(false);
  const scared = count(true);
  assert.ok(scared >= 50, `com o grito o bot corre (${scared}/60)`);
  assert.ok(calm <= 30, `sem o grito ele costuma ficar (${calm}/60 correram)`);

  // com o alerta o bot parceiro não pede truco
  const m = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['4e', '5e', '6e'], ['Qp', 'Qc', '3c'], ['4c', '5o', '6c']], vira: '7o', mao: 2 });
  m.hand.sentinel = { 0: { alert: true, screams: 1, lossRate: 1 } };
  for (let i = 0; i < 40; i++) assert.notEqual(AI.decide(E.getView(m, 2), { botId: 'dara', difficulty: 'hard' }).type, 'bet');

  // adversário fraco não blefa contra quem tem sentinela (ela enxerga a mão)
  const w = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 0 });
  w.hand.sentinel = { 1: { alert: false, screams: 0, lossRate: 0 } };
  for (let i = 0; i < 200; i++) assert.notEqual(AI.decide(E.getView(w, 0), { botId: 'tovin', difficulty: 'normal' }).type, 'bet');
});

// ------------------------------------------------------------------ Mãos Fantasmas
test('Mãos Fantasmas: rouba uma carta sorteada, que vira carta extra com o verso da vítima', () => {
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 0 });
  const r = AB.useAbility(m, 0, 'maos_fantasmas', {}, C.seededRng(3));
  assert.ok(r.ok, r.error);
  const stolen = r.data.card;
  assert.ok(['3p', '2c', 'Ao'].includes(stolen));
  assert.equal(m.hand.cards[0].length, 4);
  assert.equal(m.hand.cards[1].length, 2);
  assert.ok(m.hand.cards[0].includes(stolen) && !m.hand.cards[1].includes(stolen));
  assert.equal(E.originOf(m.hand, 0, stolen), 1, 'a carta leva o verso da vítima');
  // o evento é público e não diz qual carta foi
  const ev = r.events.find((e) => e.type === 'ability');
  assert.deepEqual({ target: ev.target, left: ev.left, count: ev.count, skin: ev.skin, kept: ev.kept }, { target: 1, left: 2, count: 4, skin: 1, kept: true });
  assert.deepEqual(holds(ev, ['3p', '2c', 'Ao']), []);
  // quem roubou sabe qual é a carta extra; o adversário e quem assiste não recebem as cartas dele
  assert.deepEqual(E.getView(m, 0).hand.myGhosts, [stolen]);
  assert.equal(E.getView(m, 1).hand.myGhosts, null);
  assert.deepEqual(E.getView(m, 1).hand.counts, [4, 2]);
  assert.deepEqual(holds(E.getView(m, 1), ['4p', '5c', '6o', stolen]), []);
  assert.deepEqual(holds(E.getView(m, null), ['4p', '5c', '6o', '3p', '2c', 'Ao']), []);
  assert.deepEqual(E.getView(m, null).hand.skins, [[0, 0, 0, 1], [1, 1]]);
});

test('Mãos Fantasmas: 4 usos, todos de uma vez se quiser; quem fica sem cartas passa a vez', () => {
  // 1 contra 1: três roubos esvaziam a mão do adversário; o quarto não tem alvo
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 0 });
  for (let i = 0; i < 3; i++) assert.ok(AB.useAbility(m, 0, 'maos_fantasmas', {}, rng).ok, `roubo ${i + 1}`);
  assert.equal(m.hand.cards[0].length, 6);
  assert.equal(m.hand.cards[1].length, 0);
  assert.equal(AB.usesLeft(m, 0, 'maos_fantasmas'), 1);
  const none = AB.useAbility(m, 0, 'maos_fantasmas', {}, rng);
  assert.equal(none.ok, false);
  assert.match(none.error, /Nenhum adversário com cartas/);
  // o adversário sem cartas passa automaticamente e a mão termina
  const r = E.playCard(m, 0, { cardId: '4p' });
  assert.ok(r.ok && r.events.some((e) => e.type === 'play' && e.seat === 1 && e.empty));
  play(m, 0, '5c');
  assert.equal(m.phase === 'handOver' || m.phase === 'matchOver', true);
  assert.equal(m.hand.result.winnerTeam, 0);

  // em dupla: os quatro usos na mesma vez, escolhendo o alvo; 7 cartas na mão
  const d = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']], vira: '7o', mao: 0 });
  assert.equal(AB.useAbility(d, 0, 'maos_fantasmas', {}, rng).ok, false, 'em dupla é preciso escolher o alvo');
  for (const target of [1, 3, 1, 3]) assert.ok(AB.useAbility(d, 0, 'maos_fantasmas', { target }, rng).ok);
  assert.deepEqual(d.hand.cards.map((c) => c.length), [7, 1, 3, 1]);
  assert.equal(AB.usesLeft(d, 0, 'maos_fantasmas'), 0);
  assert.equal(E.getView(d, 0).hand.myGhosts.length, 4);
  const spent = AB.useAbility(d, 0, 'maos_fantasmas', { target: 1 }, rng);
  assert.equal(spent.ok, false);
  assert.match(spent.error, /4 usos/);
  // não dá para roubar do parceiro
  const p = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']], vira: '7o', mao: 0 });
  assert.equal(AB.useAbility(p, 0, 'maos_fantasmas', { target: 2 }, rng).ok, false);
});

test('Mãos Fantasmas: a carta não jogada passa para a mão seguinte; a jogada deixa de ser extra', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  const stolen = AB.useAbility(m, 0, 'maos_fantasmas', {}, C.seededRng(8)).data.card;
  // ele joga só as cartas dele (a mão acaba em duas vazas) e guarda a roubada
  play(m, 0, '3p'); play(m, 1, m.hand.cards[1][0]);
  play(m, 0, '2c'); play(m, 1, m.hand.cards[1][0]);
  assert.equal(m.phase, 'handOver');
  assert.ok(m.hand.cards[0].includes(stolen));
  E.startHand(m, C.seededRng(12));
  const h = m.hand;
  assert.equal(h.cards[0].length, 4, 'três cartas novas e a que ele guardou');
  assert.equal(h.cards[1].length, 3);
  assert.ok(h.cards[0].includes(stolen));
  assert.equal(E.originOf(h, 0, stolen), 1, 'continua com o verso da antiga dona');
  assert.deepEqual(E.getView(m, 0).hand.myGhosts, [stolen]);
  // nenhuma carta repetida: a guardada ficou fora do baralho desta mão
  const all = [...h.cards[0], ...h.cards[1], h.vira];
  assert.equal(new Set(all).size, all.length);

  // rouba de novo: duas extras ao mesmo tempo; joga uma delas e ela deixa de ser extra
  if (h.turn !== 0) play(m, h.turn, h.cards[h.turn][0]);
  const second = AB.useAbility(m, 0, 'maos_fantasmas', {}, C.seededRng(5)).data.card;
  assert.equal(h.cards[0].length, 5);
  assert.deepEqual(E.getView(m, 0).hand.myGhosts.slice().sort(), [stolen, second].sort());
  play(m, 0, second);
  assert.deepEqual(E.getView(m, 0).hand.myGhosts, [stolen]);
  finishHand(m);
  if (m.phase === 'matchOver') return;
  const stillHas = m.hand.cards[0].includes(stolen);
  E.startHand(m, C.seededRng(13));
  assert.equal(m.hand.cards[0].length, stillHas ? 4 : 3);
  assert.ok(!m.hand.cards[0].includes(second) || m.ghost[0] === undefined || !m.ghost[0].includes(second), 'a carta jogada não volta como extra');
  assert.equal(AB.usesLeft(m, 0, 'maos_fantasmas'), 2, 'os usos são por partida');
});

test('Mãos Fantasmas: até 4 cartas extras guardadas ao mesmo tempo, sem repetir carta no baralho', () => {
  const m = forcedHand({ mode: '2v2', cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o'], ['3e', '2o', 'Ae'], ['4e', '5e', '6e']], vira: '7o', mao: 0 });
  for (const target of [1, 3, 1, 3]) assert.ok(AB.useAbility(m, 0, 'maos_fantasmas', { target }, rng).ok);
  const extras = E.getView(m, 0).hand.myGhosts.slice().sort();
  assert.equal(extras.length, 4);
  // joga só as cartas próprias; as quatro roubadas atravessam várias mãos
  for (let hand = 0; hand < 3 && m.phase !== 'matchOver'; hand++) {
    const no = m.hand.no;
    for (let g = 0; g < 30 && m.hand.no === no && m.phase === 'playing'; g++) {
      const seat = m.hand.turn;
      const own = m.hand.cards[seat].filter((c) => seat !== 0 || !extras.includes(c));
      play(m, seat, (own.length ? own : m.hand.cards[seat])[0]);
    }
    if (m.phase === 'matchOver') break;
    E.startHand(m, C.seededRng(20 + hand));
    assert.equal(m.hand.cards[0].length, 7, `mão ${m.hand.no}: 3 novas + 4 guardadas`);
    assert.deepEqual(E.getView(m, 0).hand.myGhosts.slice().sort(), extras);
    const all = [...m.hand.cards.flat(), m.hand.vira];
    assert.equal(new Set(all).size, all.length, 'sem carta repetida');
    assert.deepEqual(m.hand.cards.map((c) => c.length), [7, 3, 3, 3]);
    for (const c of extras) assert.notEqual(E.originOf(m.hand, 0, c), 0, 'verso de quem era a dona');
  }
});

test('Mãos Fantasmas: carta que sai da mão dele (Pancada) deixa de ser extra; cópia forjada leva a marca; Leni bloqueia', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  const stolen = AB.useAbility(m, 0, 'maos_fantasmas', {}, C.seededRng(8)).data.card;
  assert.deepEqual(AB.ghostCards(m, 0), [stolen]);
  // como numa Pancada: a carta roubada volta para o outro lado e ele recebe outra no lugar
  const others = m.hand.cards[1].slice();
  m.hand.cards = [['3p', '2c', 'Ao', others[0]], [stolen, others[1]]];
  assert.deepEqual(AB.ghostCards(m, 0), []);
  assert.equal(E.getView(m, 0).hand.myGhosts, null);
  finishHand(m);
  if (m.phase !== 'matchOver') {
    E.startHand(m, C.seededRng(4));
    assert.equal(m.hand.cards[0].length, 3, 'nada para guardar');
  }

  // cópia forjada (Moldar Sombras) roubada: a marca vai junto com a carta
  const f = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p']], vira: '7o', mao: 1 });
  assert.ok(AB.useAbility(f, 1, 'moldar', { cardId: '4p', toCard: 'Qp' }, rng).ok);
  play(f, 1, 'Qp');
  f.hand.cards[1] = ['Kc'];
  f.hand.forged = [{ seat: 1, card: 'Kc', kind: 'sombra' }];
  assert.ok(AB.useAbility(f, 0, 'maos_fantasmas', {}, rng).ok);
  assert.deepEqual(f.hand.forged, [{ seat: 0, card: 'Kc', kind: 'sombra' }]);

  const l = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  AB.applyImmunity(l, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.equal(AB.useAbility(l, 0, 'maos_fantasmas', {}, rng).ok, false);
  // Mão de Ferro: nada de habilidade, mas as cartas guardadas continuam na mão
  const i = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  i.hand.special = 'iron';
  assert.equal(AB.useAbility(i, 0, 'maos_fantasmas', {}, rng).ok, false);
});

test('IA com cartas extras: o piloto automático do Kennay joga com 4 a 7 cartas na mão, e os bots enfrentam quem tem mais de três', () => {
  for (const extra of [1, 2, 3, 4]) {
    const m = forcedHand({ mode: '2v2', cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o'], ['3e', '2o', 'Ae'], ['4e', '5e', '6e']], vira: '7o', mao: 0 });
    const targets = [1, 3, 1, 3].slice(0, extra);
    for (const target of targets) assert.ok(AB.useAbility(m, 0, 'maos_fantasmas', { target }, rng).ok);
    assert.equal(m.hand.cards[0].length, 3 + extra);
    for (const difficulty of ['easy', 'normal', 'hard', 'pro']) {
      // quem tem as cartas extras (no piloto automático)
      const mine = AI.decide(E.getView(m, 0), { botId: 'oren', difficulty });
      assert.ok(mine && (mine.type === 'bet' || (mine.type === 'play' && m.hand.cards[0].includes(mine.cardId))), `${difficulty} com ${3 + extra} cartas`);
      // e o parceiro, que só sabe quantas cartas cada um tem
      const view = E.getView(m, 2);
      assert.ok(AI.winProbability(AI.buildContext(view), 60) >= 0);
    }
    // a partida segue com os bots jogando até o fim da mão
    const no = m.hand.no;
    for (let g = 0; g < 40 && m.hand.no === no && m.phase === 'playing'; g++) {
      if (m.hand.pending) { const s = [0, 1, 2, 3].find((x) => E.teamOf(x) === m.hand.pending.toTeam); assert.ok(E.respondBet(m, s, 'accept').ok); continue; }
      const seat = m.hand.turn;
      const d = AI.decide(E.getView(m, seat), { botId: 'tovin', difficulty: 'hard', noBet: true });
      assert.equal(d.type, 'play');
      assert.ok(E.playCard(m, seat, { cardId: d.cardId, covered: !!d.covered }).ok);
    }
    assert.notEqual(m.phase, 'playing');
  }
});

// ------------------------------------------------------------------ Comer Vira
test('Comer Vira: a mão fica sem manilha e sem Zap, na hora, até para a vaza em andamento', () => {
  // vira 7o: as Damas são manilha. O adversário abre com o Zap; a Luci come a vira e ganha com um 3.
  const m = forcedHand({ cards: [['Qp', 'Kc', '5o'], ['3e', '6c', '6o']], vira: '7o', mao: 0 });
  play(m, 0, 'Qp');
  const r = AB.useAbility(m, 1, 'comer_vira', {}, rng);
  assert.ok(r.ok, r.error);
  assert.equal(m.hand.vira, null);
  assert.equal(m.hand.manilhaRank, null);
  const ev = r.events.find((e) => e.type === 'ability');
  assert.equal(ev.eaten, '7o');
  assert.equal(ev.oldRank, 'Q');
  for (const seat of [0, 1, null]) {
    const v = E.getView(m, seat).hand;
    assert.equal(v.vira, null);
    assert.equal(v.manilhaRank, null);
    assert.deepEqual(v.eaten, { card: '7o', by: 1, how: 'comida' });
  }
  const res = play(m, 1, '3e');
  assert.equal(res.events.find((e) => e.type === 'trick').winnerSeat, 1, 'sem manilha, o 3 ganha da Dama');
  // a vira comida saiu do jogo: não volta pelo monte
  assert.ok(!AB.remainingDeck(m).includes('7o'));
  // não dá para comer duas vezes, nem trocar uma vira que não existe
  play(m, 1, '6o'); play(m, 0, 'Kc');
  assert.equal(m.hand.turn, 0);
  assert.match(AB.blockReason(m, 0, 'troca_rapida'), /foi comida/);
  assert.match(AB.blockReason(m, 0, 'comer_vira'), /já foi comida/);
  assert.equal(AB.couldUseThisHand(m, 0, 'troca_rapida'), false);
  assert.equal(AB.couldUseThisHand(m, 1, 'comer_vira'), false);
});

test('Comer Vira: sem manilha, cartas iguais empatam; recarga de 3 mãos; a vira volta na mão seguinte', () => {
  const m = forcedHand({ cards: [['Qp', 'Qc', '5o'], ['Qe', 'Qo', '6o']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'comer_vira', {}, rng).ok);
  play(m, 0, 'Qp');
  const res = play(m, 1, 'Qo');
  assert.equal(res.events.find((e) => e.type === 'trick').winnerTeam, 'tie', 'Zap e Pica-fumo viram duas Damas comuns');
  const again = AB.useAbility(m, m.hand.turn, 'comer_vira', {}, rng);
  assert.equal(again.ok, false);
  finishHand(m);
  assert.equal(AB.readyIn(m, 0, 'comer_vira') > 0, true);
  if (m.phase !== 'matchOver') {
    E.startHand(m, C.seededRng(6));
    assert.ok(C.isValidCard(m.hand.vira), 'mão nova, vira nova');
    assert.equal(m.hand.manilhaRank, C.manilhaRankFor(m.hand.vira));
    assert.equal(E.getView(m, 0).hand.eaten, null);
    assert.equal(AB.readyIn(m, 0, 'comer_vira'), 2, 'usou na mão 1, volta na mão 4');
  }
});

test('Comer Vira: as outras habilidades continuam funcionando sem manilha', () => {
  // Carta na Manga: mais forte pela ordem comum
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['Qe', 'Kc', '7c']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(m, 0, 'comer_vira', {}, rng).ok);
  const r = AB.useAbility(m, 0, 'manga', { cardId: '4p' }, rng);
  assert.ok(r.ok, r.error);
  assert.ok(C.cardPower(r.data.newCard, null) > C.cardPower('4p', null));
  // Persuasão e Cerveja escolhem a mais forte pela ordem comum (o 3, não a antiga manilha)
  const p = forcedHand({ cards: [['4p', '5c', '6o'], ['Qp', '3c', '7c']], vira: '7o', mao: 0 });
  assert.ok(AB.useAbility(p, 0, 'comer_vira', {}, rng).ok);
  assert.ok(AB.useAbility(p, 0, 'cerveja', {}, rng).ok);
  assert.deepEqual(p.hand.cards[1], ['Qp', '7c']);
  // a IA joga normalmente numa mão sem vira, em todas as dificuldades, e a sentinela analisa sem manilha
  const a = forcedHand({ cards: [['Qp', '4c', '5o'], ['3e', '2c', 'Ao']], vira: '7o', mao: 0 });
  assert.equal(SENT.analyze(a, 0).lossRate, 1, 'um Zap e duas fracas contra três boas');
  assert.ok(AB.useAbility(a, 0, 'comer_vira', {}, rng).ok);
  assert.equal(SENT.analyze(a, 0).lossRate, 1, 'sem manilha fica pior ainda');
  for (const difficulty of ['easy', 'normal', 'hard', 'pro']) {
    const d = AI.decide(E.getView(a, 0), { botId: 'oren', difficulty, threats: [{ seat: 1, ability: 'comer_vira', uses: 1 }, { seat: 1, ability: 'maos_fantasmas', uses: 4 }] });
    assert.ok(d && (d.type === 'play' || d.type === 'bet'), difficulty);
  }
  // falsificação sem manilha: a IA escolhe uma carta válida
  const view = E.getView(a, 0);
  const st = [{ id: 'falsificacao', usable: true, targets: [] }];
  for (let i = 0; i < 30; i++) {
    const want = AI.decideAbility(view, { botId: 'oren', difficulty: 'hard' }, st);
    if (want && want.toCard) assert.ok(C.isValidCard(want.toCard), want.toCard);
  }
});

// ------------------------------------------------------------------ partidas inteiras
test('estresse: partidas inteiras com as habilidades novas misturadas às antigas não quebram nada', () => {
  const ids = ['sentinela', 'maos_fantasmas', 'comer_vira', 'pancada', 'manga', 'troca_rapida', 'gota_fogo', 'marca', 'espelho', 'molhar_vira', 'martelada', 'relampago', 'pancada_rapida', 'cerveja', 'substituicao', 'persuasao', 'reflexao'];
  for (let game = 0; game < 30; game++) {
    const r = C.seededRng(1000 + game * 7);
    const mode = game % 2 ? '2v2' : '1v1';
    const m = E.createMatch({ mode });
    let guard = 0;
    while (m.phase !== 'matchOver' && guard++ < 4000) {
      if (m.phase === 'idle' || m.phase === 'handOver') {
        assert.ok(E.startHand(m, r).ok);
        const h = m.hand;
        const all = [...h.cards.flat(), h.vira];
        assert.equal(new Set(all).size, all.length, 'distribuição sem carta repetida');
        for (let s = 0; s < m.n; s++) assert.equal(h.cards[s].length, 3 + ((m.ghost[s] || []).length), 'três cartas e as extras guardadas');
        continue;
      }
      if (m.phase === 'eleven') { const s = [0, 1, 2, 3].find((x) => x < m.n && E.teamOf(x) === m.hand.elevenTeam); E.decideEleven(m, s, r(3) ? 'play' : 'run'); continue; }
      const h = m.hand;
      if (h.pending) { const s = [0, 1, 2, 3].find((x) => x < m.n && E.teamOf(x) === h.pending.toTeam); E.respondBet(m, s, ['accept', 'run', 'accept'][r(3)]); continue; }
      const seat = h.turn;
      if (r(3) === 0) {
        const id = ids[r(ids.length)];
        const opp = Array.from({ length: m.n }, (_, i) => i).filter((i) => E.teamOf(i) !== E.teamOf(seat));
        AB.useAbility(m, seat, id, { target: opp[r(opp.length)], index: 0 }, r);
        SENT.refresh(m, (s) => [{ seat: (s + 1) % m.n, ability: 'gota_fogo', uses: 1 }], { samples: 6 });
        // (um espelho pode devolver o ataque e deixar quem lançou sem cartas: ele passa a vez)
        if (m.phase !== 'playing' || m.hand.turn !== seat) continue;
      }
      if (r(9) === 0 && E.canBet(m, seat)) { E.askBet(m, seat); continue; }
      if (!m.hand.cards[seat].length) { assert.fail('vez de quem não tem cartas'); }
      const res = E.playCard(m, seat, { index: r(m.hand.cards[seat].length) });
      assert.ok(res.ok, res.error);
      SENT.refresh(m, () => [], { samples: 4 });
      // as visões de todos continuam válidas e sem as cartas extras dos outros
      for (let s = 0; s < m.n; s++) {
        const v = E.getView(m, s);
        assert.ok(v.hand.counts.every((c) => c >= 0 && c <= 7));
      }
    }
    assert.equal(m.phase, 'matchOver', `partida ${game} terminou`);
  }
});
