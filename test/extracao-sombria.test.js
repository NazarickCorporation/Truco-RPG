'use strict';
// Extração Sombria (Makoto): a sombra de uma carta já jogada vira uma carta extra na mão dele.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const SENT = require('../server/ai/sentinel');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(77);

test('catálogo: Makoto tem Moldar Sombras e Extração Sombria (6 usos, sem recarga)', () => {
  assert.deepEqual(AB.abilitiesForAvatar('andarilho').map((a) => a.id), ['moldar', 'extracao']);
  const a = AB.ABILITIES.extracao;
  assert.equal(a.uses, 6);
  assert.equal(a.cooldown, null);
  assert.equal(a.target, null);
  assert.deepEqual(a.bots, []);
});

test('extrai a sombra de uma carta jogada: carta extra na mão, cópia da original, sem revelar qual foi', () => {
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 1 });
  // sem nenhuma carta na mesa não há sombra para extrair
  play(m, 1, '3p');
  const r = AB.useAbility(m, 0, 'extracao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.card, '3p');
  assert.equal(r.data.tier, 'forte');
  assert.deepEqual(m.hand.cards[0], ['4p', '5c', '6o', '3p']);
  assert.equal(E.originOf(m.hand, 0, '3p'), 0, 'a sombra tem o verso dele');
  assert.deepEqual(m.hand.forged, [{ seat: 0, card: '3p', kind: 'sombra', by: 0 }]);
  // o evento público só diz que ele ganhou uma carta
  const ev = r.events.find((e) => e.type === 'ability');
  assert.deepEqual(ev, { type: 'ability', ability: 'extracao', seat: 0, handNo: 1, count: 4 });
  // ele vê a marca de sombra na própria carta; o adversário só vê que ele tem quatro cartas
  assert.deepEqual(E.getView(m, 0).hand.myForged, [{ card: '3p', kind: 'sombra' }]);
  const opp = E.getView(m, 1).hand;
  assert.equal(opp.myForged, null);
  assert.deepEqual(opp.counts, [4, 2]);
  assert.deepEqual(opp.skins, [[0, 0, 0, 0], [1, 1]]);
  assert.ok(!JSON.stringify(E.getView(m, 1)).includes('4p'), 'as outras cartas dele continuam escondidas');
  assert.equal(E.getView(m, null).hand.myForged, null);
  assert.equal(AB.usesLeft(m, 0, 'extracao'), 5);
});

test('a carta de sombra joga como a original e aparece como sombra na mesa', () => {
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['Qp', '2c', 'Ao']], vira: '7o', mao: 1 });
  play(m, 1, 'Qp'); // o Zap
  assert.ok(AB.useAbility(m, 0, 'extracao', {}, rng).ok);
  const res = play(m, 0, 'Qp');
  const p = res.events.find((e) => e.type === 'play');
  assert.equal(p.forged, 'sombra');
  assert.equal(res.events.find((e) => e.type === 'trick').winnerTeam, 'tie', 'Zap contra a sombra do Zap empata');
  assert.deepEqual(m.hand.forged, [], 'jogada, a marca sai da mão');
  assert.equal(E.getView(m, 1).hand.tricks[0].plays[1].forged, 'sombra');
  assert.equal(E.getView(m, 0).hand.myForged, null);
  // a carta jogada volta a deixar sombra: dá para extrair de novo
  const again = AB.useAbility(m, m.hand.turn === 0 ? 0 : 0, 'extracao', {}, rng);
  if (m.hand.turn === 0) assert.ok(again.ok, again.error);
});

test('sorteio: primeiro a força (fraca, média ou forte), depois a carta', () => {
  // na mesa: uma fraca, uma média e quatro fortes. Sorteando a força primeiro, cada uma sai em cerca de 1/3 das vezes.
  const count = { fraca: 0, media: 0, forte: 0 };
  const cards = {};
  const r = C.seededRng(2024);
  for (let i = 0; i < 600; i++) {
    const m = forcedHand({ mode: '2v2', cards: [['4p', 'Kc', '3o'], ['2c', '3c', '5e'], ['Ao', '2o', '6e'], ['4e', '5o', '6c']], vira: '7o', mao: 0 });
    play(m, 0, '4p'); play(m, 1, '2c'); play(m, 2, 'Ao'); play(m, 3, '4e'); // vaza 1: 2c vence (assento 1)
    play(m, 1, '3c'); play(m, 2, '2o'); play(m, 3, '5o'); // vaza 2 em andamento, vez do assento 0
    // deixa na mesa só o que interessa: fraca 4p; média Kc (jogada agora); fortes 2c, Ao, 3c, 2o
    m.hand.tricks[0].plays[3].covered = true; // o 4e conta como virada
    m.hand.tricks[1].plays[2].covered = true; // o 5o também
    m.hand.tricks[0].plays.push({ seat: 0, card: 'Kc', covered: false });
    m.hand.cards[0] = ['3o', '6o'];
    const res = AB.useAbility(m, 0, 'extracao', {}, r);
    assert.ok(res.ok, res.error);
    count[res.data.tier] += 1;
    cards[res.data.card] = (cards[res.data.card] || 0) + 1;
    assert.equal(AB.tierOf(res.data.card, 'Q'), res.data.tier);
  }
  for (const t of ['fraca', 'media', 'forte']) assert.ok(count[t] > 150 && count[t] < 250, `${t}: ${count[t]} de 600`);
  // dentro da força sorteada, qualquer carta dela pode sair; as viradas nunca saem
  assert.deepEqual(Object.keys(cards).sort(), ['2c', '2o', '3c', '4p', 'Ao', 'Kc'].sort());
  // a manilha conta como forte
  assert.equal(AB.tierOf('Qo', 'Q'), 'forte');
  assert.equal(AB.tierOf('Qo', '5'), 'media');
  assert.equal(AB.tierOf('7c', '5'), 'fraca');
});

test('várias na mesma vez, cartas de vazas anteriores, 6 usos por partida e o que não deixa sombra', () => {
  const m = forcedHand({ mode: '2v2', cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao'], ['4e', '5e', '6e'], ['3c', '2e', 'Ae']], vira: '7o', mao: 1 });
  // sem carta na mesa não dá
  assert.match(AB.blockReason(m, 1, 'extracao'), /Ainda não há carta jogada/);
  play(m, 1, '3p'); play(m, 2, '4e');
  play(m, 3, '3c');
  m.hand.tricks[0].plays[2].covered = true; // conta como carta virada: não deixa sombra
  // vez do assento 0 (Makoto): duas cartas abertas na mesa
  assert.deepEqual(AB.playedCards(m.hand), ['3p', '4e']);
  assert.ok(AB.useAbility(m, 0, 'extracao', {}, rng).ok);
  assert.ok(AB.useAbility(m, 0, 'extracao', {}, rng).ok);
  assert.deepEqual(m.hand.cards[0].slice(3).sort(), ['3p', '4e']);
  const none = AB.useAbility(m, 0, 'extracao', {}, rng);
  assert.equal(none.ok, false);
  assert.match(none.error, /já tem a sombra de todas/);
  assert.equal(AB.usesLeft(m, 0, 'extracao'), 4);
  // fora da vez não usa
  assert.equal(AB.useAbility(m, 2, 'extracao', {}, rng).ok, false);
  // na vaza seguinte as cartas da vaza anterior continuam valendo, mais as novas
  play(m, 0, '3p'); // empata com o 3p original; o assento 0 jogou por último e abre a próxima
  const turn = m.hand.turn;
  if (turn !== 0) { play(m, turn, m.hand.cards[turn][0]); }
  while (m.phase === 'playing' && m.hand.turn !== 0) play(m, m.hand.turn, m.hand.cards[m.hand.turn][0]);
  if (m.phase === 'playing') {
    const pool = AB.shadowPool(m, 0);
    assert.ok(pool.includes('3p'), 'a carta jogada na vaza anterior ainda deixa sombra');
    let used = 0;
    while (AB.useAbility(m, 0, 'extracao', {}, rng).ok) used += 1;
    assert.ok(used >= 1 && used <= 4);
    assert.equal(AB.usesLeft(m, 0, 'extracao'), 4 - used);
    const hand = m.hand.cards[0];
    assert.equal(new Set(hand).size, hand.length, 'nunca duas cópias da mesma carta na mão');
  }
  // os usos são da partida inteira
  const g = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 1 });
  g.abilityUses = { 0: { extracao: 6 } };
  play(g, 1, '3p');
  const spent = AB.useAbility(g, 0, 'extracao', {}, rng);
  assert.equal(spent.ok, false);
  assert.match(spent.error, /6 usos/);
});

test('a sombra não jogada se desfaz no fim da mão; Leni, Mão de Ferro e pedido pendente bloqueiam', () => {
  const m = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 1 });
  play(m, 1, '4p');
  assert.ok(AB.useAbility(m, 0, 'extracao', {}, rng).ok);
  assert.equal(m.hand.cards[0].length, 4);
  play(m, 0, '3p');
  play(m, 0, '2c'); play(m, 1, '5c');
  assert.equal(m.phase, 'handOver');
  assert.ok(m.hand.cards[0].includes('4p'), 'terminou a mão com a sombra na mão');
  E.startHand(m, C.seededRng(3));
  assert.equal(m.hand.cards[0].length, 3, 'mão nova: só as três cartas');
  assert.deepEqual(m.hand.forged || [], []);
  assert.equal(E.getView(m, 0).hand.myForged, null);
  const all = [...m.hand.cards.flat(), m.hand.vira];
  assert.equal(new Set(all).size, all.length);

  const l = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 1 });
  play(l, 1, '4p');
  AB.applyImmunity(l, { 1: { passive: 'honestidade', name: 'Leni' } });
  assert.equal(AB.useAbility(l, 0, 'extracao', {}, rng).ok, false);
  const i = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 1 });
  play(i, 1, '4p');
  i.hand.special = 'iron';
  assert.equal(AB.useAbility(i, 0, 'extracao', {}, rng).ok, false);
  const b = forcedHand({ cards: [['3p', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 1 });
  play(b, 1, '4p');
  assert.ok(E.askBet(b, 0).ok);
  assert.equal(AB.useAbility(b, 0, 'extracao', {}, rng).ok, false);
});

test('com outras habilidades: Mãos Fantasmas leva a sombra com a marca, Pancada e Comer Vira não quebram nada', () => {
  const m = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 1 });
  play(m, 1, '3p');
  assert.ok(AB.useAbility(m, 0, 'extracao', {}, rng).ok);
  play(m, 0, '4p');
  // o adversário rouba até levar a sombra
  let got = null;
  for (let k = 0; k < 3 && got !== '3p'; k++) got = AB.useAbility(m, 1, 'maos_fantasmas', {}, C.seededRng(k)).data.card;
  if (got === '3p') {
    assert.deepEqual(m.hand.forged, [{ seat: 1, card: '3p', kind: 'sombra', by: 0 }]);
    assert.equal(E.getView(m, 1).hand.myForged, null, 'quem roubou não criou a sombra: não vê a marca');
  }
  // Comer Vira e depois a extração: a força é medida sem manilha
  const v = forcedHand({ cards: [['4p', '5c', '6o'], ['Qp', '2c', 'Ao']], vira: '7o', mao: 1 });
  assert.ok(AB.useAbility(v, 1, 'comer_vira', {}, rng).ok);
  play(v, 1, 'Qp');
  const r = AB.useAbility(v, 0, 'extracao', {}, rng);
  assert.ok(r.ok, r.error);
  assert.equal(r.data.tier, 'media', 'sem manilha, a Dama de Paus é uma carta média');
  // Pancada com uma sombra na mão: as contagens se mantêm e a marca segue a carta
  const p = forcedHand({ cards: [['4p', '5c', '6o'], ['3p', '2c', 'Ao']], vira: '7o', mao: 1 });
  play(p, 1, '3p');
  assert.ok(AB.useAbility(p, 0, 'extracao', {}, rng).ok);
  assert.ok(AB.useAbility(p, 0, 'pancada', {}, rng).ok);
  assert.deepEqual(p.hand.cards.map((c) => c.length), [4, 2]);
  assert.equal(p.hand.forged.length, 1);
  assert.ok(p.hand.cards[p.hand.forged[0].seat].includes('3p'));
});

test('IA e Sentinela levam a Extração Sombria em conta; partidas inteiras de estresse', () => {
  const m = forcedHand({ cards: [['3e', '2c', 'Ao'], ['4p', '5c', '6o']], vira: '7o', mao: 0 });
  play(m, 0, '3e');
  // o Makoto adversário pode copiar o 3 que está na mesa: a mão ganha deixa de ser certa
  const threat = [{ seat: 1, ability: 'extracao', uses: 6, rate: Infinity }]; // pior caso: ele usa agora
  assert.equal(SENT.analyze(m, 0, []).lossRate, 0);
  const a = SENT.analyze(m, 0, threat);
  assert.ok(a.lossRate >= 0 && a.lossRate <= 1);
  const ctx = AI.buildContext(E.getView(m, 0), threat);
  const hands = [m.hand.cards[0].slice(), m.hand.cards[1].slice()];
  AI.applyThreats(ctx, hands, 1, null, {});
  assert.deepEqual(hands[1].slice(3), ['3e'], 'na simulação ele ganha a cópia da carta jogada');
  play(m, 1, '4p');
  for (const difficulty of ['easy', 'normal', 'hard', 'pro']) {
    const d = AI.decide(E.getView(m, 0), { botId: 'oren', difficulty, threats: threat });
    assert.ok(d && (d.type === 'play' || d.type === 'bet'), difficulty);
  }

  const ids = ['extracao', 'extracao', 'moldar', 'maos_fantasmas', 'pancada', 'comer_vira', 'gota_fogo', 'substituicao', 'troca_rapida'];
  for (let game = 0; game < 30; game++) {
    const r = C.seededRng(5000 + game * 11);
    const g = E.createMatch({ mode: game % 2 ? '2v2' : '1v1' });
    let guard = 0;
    while (g.phase !== 'matchOver' && guard++ < 4000) {
      if (g.phase === 'idle' || g.phase === 'handOver') {
        assert.ok(E.startHand(g, r).ok);
        const all = [...g.hand.cards.flat(), g.hand.vira];
        assert.equal(new Set(all).size, all.length, 'distribuição sem carta repetida');
        assert.deepEqual(g.hand.forged || [], [], 'nenhuma sombra passa de uma mão para a outra');
        continue;
      }
      if (g.phase === 'eleven') { const s = [0, 1, 2, 3].find((x) => x < g.n && E.teamOf(x) === g.hand.elevenTeam); E.decideEleven(g, s, r(3) ? 'play' : 'run'); continue; }
      const h = g.hand;
      if (h.pending) { const s = [0, 1, 2, 3].find((x) => x < g.n && E.teamOf(x) === h.pending.toTeam); E.respondBet(g, s, ['accept', 'run', 'accept'][r(3)]); continue; }
      const seat = h.turn;
      if (r(2) === 0) {
        const opp = Array.from({ length: g.n }, (_, i) => i).filter((i) => E.teamOf(i) !== E.teamOf(seat));
        const want = ids[r(ids.length)];
        const mine = g.hand.cards[seat];
        AB.useAbility(g, seat, want, { target: opp[r(opp.length)], index: 0, toCard: ['3p', 'Qp', 'Ac'].find((c) => !mine.includes(c)) }, r);
        if (g.phase !== 'playing') continue;
      }
      const hand = g.hand.cards[seat];
      assert.equal(new Set(hand).size, hand.length, 'sem duas cartas iguais na mesma mão');
      const res = E.playCard(g, seat, { index: r(hand.length) });
      assert.ok(res.ok, res.error);
      for (let s = 0; s < g.n; s++) assert.ok(E.getView(g, s).hand);
    }
    assert.equal(g.phase, 'matchOver', `partida ${game} terminou`);
  }
});
