'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const { forcedHand, play } = require('./helpers');

test('distribuição: 3 cartas por jogador, vira separada, sem duplicatas (1v1 e 2v2)', () => {
  for (const mode of ['1v1', '2v2']) {
    for (let seed = 1; seed <= 300; seed++) {
      const m = E.createMatch({ mode });
      assert.ok(E.startHand(m, C.seededRng(seed)).ok);
      const all = [...m.hand.cards.flat(), m.hand.vira];
      assert.equal(m.hand.cards.length, m.n);
      for (const hand of m.hand.cards) assert.equal(hand.length, 3);
      assert.equal(new Set(all).size, all.length, 'cartas duplicadas');
      for (const id of all) assert.ok(C.isValidCard(id));
      assert.equal(m.hand.manilhaRank, C.manilhaRankFor(m.hand.vira));
    }
  }
});

test('carteador e "mão" giram a cada mão', () => {
  const m = E.createMatch({ mode: '2v2' });
  const maos = [];
  for (let i = 0; i < 4; i++) {
    E.startHand(m, C.seededRng(i + 1));
    maos.push(m.hand.mao);
    assert.equal(m.hand.mao, (m.hand.dealer + 1) % 4);
    m.phase = 'handOver';
  }
  assert.deepEqual(maos, [0, 1, 2, 3]);
});

test('vence a mão quem ganha duas vazas', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '2o');
  assert.deepEqual(m.hand.results, [0]);
  assert.equal(m.hand.turn, 0, 'vencedor da vaza começa a próxima');
  play(m, 0, 'Kc'); const r = play(m, 1, 'Qe');
  assert.equal(m.phase, 'handOver');
  assert.deepEqual(m.score, [1, 0]);
  assert.ok(r.events.some((e) => e.type === 'handEnd' && e.winnerTeam === 0 && e.points === 1));
});

test('manilha vence o 3 e a ordem dos naipes decide entre manilhas', () => {
  const m = forcedHand({ cards: [['5o', '4c', '6o'], ['3o', '5p', '7c']], vira: '4e', mao: 0 });
  play(m, 0, '5o'); play(m, 1, '3o');
  assert.deepEqual(m.hand.results, [0], 'pica-fumo vence o 3');
  play(m, 0, '4c'); play(m, 1, '5p');
  assert.deepEqual(m.hand.results, [0, 1]);
});

test('empate na 1ª: a 2ª decide; quem cangou começa a próxima', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['3o', 'Ae', '7c']], vira: '4o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '3o');
  assert.deepEqual(m.hand.results, ['tie']);
  assert.equal(m.hand.turn, 1, 'quem cangou torna');
  play(m, 1, 'Ae'); play(m, 0, 'Kc');
  assert.equal(m.phase, 'handOver');
  assert.deepEqual(m.score, [0, 1]);
});

test('variante "torna quem abriu": após empate começa quem abriu a vaza', () => {
  const m = forcedHand({ rulesId: 'paulista-torna', cards: [['3p', 'Kc', '6o'], ['3o', 'Ae', '7c']], vira: '4o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '3o');
  assert.equal(m.hand.turn, 0);
});

test('vence a 1ª e empata a 2ª: leva quem venceu a 1ª', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Ke', '7c']], vira: '4o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '2o');
  play(m, 0, 'Kc'); play(m, 1, 'Ke');
  assert.equal(m.phase, 'handOver');
  assert.deepEqual(m.score, [1, 0]);
});

test('1x1 e empate na 3ª: leva quem venceu a 1ª', () => {
  const m = forcedHand({ cards: [['3p', '4c', 'Ko'], ['2o', 'Ac', 'Ke']], vira: '7o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '2o');
  play(m, 0, '4c'); play(m, 1, 'Ac');
  assert.deepEqual(m.hand.results, [0, 1]);
  assert.equal(m.hand.turn, 1);
  play(m, 1, 'Ke'); play(m, 0, 'Ko');
  assert.deepEqual(m.hand.results, [0, 1, 'tie']);
  assert.deepEqual(m.score, [1, 0]);
});

test('duas primeiras empatadas: a 3ª decide', () => {
  const m = forcedHand({ cards: [['3p', 'Ko', '2o'], ['3o', 'Kc', '6c']], vira: '4o', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '3o');
  play(m, 1, 'Kc'); play(m, 0, 'Ko');
  assert.equal(m.hand.turn, 0);
  play(m, 0, '2o'); play(m, 1, '6c');
  assert.deepEqual(m.score, [1, 0]);
});

test('três vazas empatadas: ninguém pontua (padrão) / vence o "mão" (variante)', () => {
  const mk = (rulesId) => {
    const m = forcedHand({ rulesId, cards: [['3p', 'Ko', '6o'], ['3o', 'Kc', '6c']], vira: '4o', mao: 0 });
    play(m, 0, '3p'); play(m, 1, '3o');
    play(m, 1, 'Kc'); play(m, 0, 'Ko');
    play(m, 0, '6o'); play(m, 1, '6c');
    return m;
  };
  const a = mk('paulista');
  assert.equal(a.phase, 'handOver');
  assert.deepEqual(a.score, [0, 0]);
  assert.equal(a.hand.result.winnerTeam, 'none');
  const b = mk('paulista-mao');
  assert.deepEqual(b.score, [1, 0]);
});

test('tabela completa de decisão da mão por vazas', () => {
  const R = { allTiedWinner: 'none' };
  const cases = [
    [[0, 0], 0], [[1, 1], 1], [['tie', 0], 0], [['tie', 1], 1], [[0, 'tie'], 0], [[1, 'tie'], 1],
    [[0, 1], null], [['tie', 'tie'], null],
    [[0, 1, 0], 0], [[0, 1, 1], 1], [[1, 0, 'tie'], 1], [[0, 1, 'tie'], 0],
    [['tie', 'tie', 1], 1], [['tie', 'tie', 'tie'], 'none'], [[0], null],
  ];
  for (const [res, exp] of cases) assert.equal(E.handWinner(res, R, 0), exp, JSON.stringify(res));
  assert.equal(E.handWinner(['tie', 'tie', 'tie'], { allTiedWinner: 'mao' }, 1), 1);
});

test('2v2: empate entre parceiros conta como vitória da dupla', () => {
  const m = forcedHand({ mode: '2v2', cards: [['3p', '4c', '6o'], ['2o', '4o', '6c'], ['3c', 'Ke', 'Qp'], ['Ko', '7e', 'Ap']], vira: '4e', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '2o'); play(m, 2, '3c'); play(m, 3, 'Ko');
  assert.deepEqual(m.hand.results, [0]);
  assert.equal(m.hand.tricks[0].winnerSeat, 0);
  assert.equal(m.hand.turn, 0);
});

test('2v2: empate entre adversários cangou; ordem de jogo anti-horária', () => {
  const m = forcedHand({ mode: '2v2', cards: [['3p', '4c', '6o'], ['3o', '4o', '6c'], ['Kc', 'Ke', 'Qp'], ['Ko', '7e', 'Ap']], vira: '4e', mao: 2 });
  assert.equal(m.hand.turn, 2);
  play(m, 2, 'Kc'); assert.equal(m.hand.turn, 3);
  play(m, 3, 'Ko'); assert.equal(m.hand.turn, 0);
  play(m, 0, '3p'); assert.equal(m.hand.turn, 1);
  play(m, 1, '3o');
  assert.deepEqual(m.hand.results, ['tie']);
  assert.equal(m.hand.turn, 1, 'quem cangou por último torna');
});

test('fora da vez / carta que não está na mão são rejeitadas', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(E.playCard(m, 1, { cardId: '2o' }).ok, false);
  assert.equal(E.playCard(m, 0, { cardId: '2o' }).ok, false);
  assert.equal(E.playCard(m, 0, { cardId: 'zz' }).ok, false);
  assert.equal(E.playCard(m, 0, { index: 7 }).ok, false);
  assert.ok(E.playCard(m, 0, { index: 0 }).ok);
});

test('carta coberta: proibida na 1ª vaza, permitida depois e perde para qualquer carta', () => {
  const m = forcedHand({ cards: [['3p', '3c', '6o'], ['2o', '4e', '7c']], vira: 'Ko', mao: 0 });
  assert.equal(E.playCard(m, 0, { cardId: '3p', covered: true }).ok, false);
  play(m, 0, '3p'); play(m, 1, '2o');
  assert.ok(E.canCover(m));
  play(m, 0, '3c', true); play(m, 1, '4e');
  assert.deepEqual(m.hand.results, [0, 1], 'coberta perde até para o 4');
  // visões: o dono vê a coberta; o adversário não
  assert.equal(E.getView(m, 0).hand.tricks[1].plays[0].card, '3c');
  assert.equal(E.getView(m, 1).hand.tricks[1].plays[0].card, null);
  assert.equal(E.getView(m, null).hand.tricks[1].plays[0].card, null);
});

test('variante sem cartas cobertas', () => {
  const m = forcedHand({ rulesId: 'paulista-aberta', cards: [['3p', '3c', '6o'], ['2o', '4e', '7c']], vira: 'Ko', mao: 0 });
  play(m, 0, '3p'); play(m, 1, '2o');
  assert.equal(E.playCard(m, 0, { cardId: '3c', covered: true }).ok, false);
});

test('TRUCO aceito: mão passa a valer 3 e quem pediu não pode aumentar de novo', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.equal(E.askBet(m, 1).ok, false, 'fora da vez');
  assert.ok(E.askBet(m, 0).ok);
  assert.equal(E.askBet(m, 0).ok, false, 'pedido duplicado');
  assert.equal(E.playCard(m, 0, { cardId: '3p' }).ok, false, 'não joga com pedido pendente');
  assert.equal(E.respondBet(m, 0, 'accept').ok, false, 'própria equipe não responde');
  assert.ok(E.respondBet(m, 1, 'accept').ok);
  assert.equal(m.hand.value, 3);
  assert.equal(E.askBet(m, 0).ok, false, 'mesma equipe não reaumenta');
  play(m, 0, '3p');
  assert.equal(E.legalActions(m, 1).bet, 6, 'adversário pode pedir SEIS');
  play(m, 1, '2o');
  play(m, 0, 'Kc'); play(m, 1, 'Qe');
  assert.deepEqual(m.score, [3, 0]);
});

test('correr do TRUCO entrega o valor anterior (1 ponto)', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  E.askBet(m, 0);
  const r = E.respondBet(m, 1, 'run');
  assert.ok(r.ok);
  assert.equal(m.phase, 'handOver');
  assert.deepEqual(m.score, [1, 0]);
  assert.equal(m.hand.result.reason, 'run');
});

test('escada TRUCO → SEIS → NOVE → DOZE; não passa de 12; correr do DOZE dá 9', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  assert.ok(E.askBet(m, 0).ok);
  assert.equal(m.hand.pending.proposed, 3);
  assert.ok(E.respondBet(m, 1, 'raise').ok);
  assert.equal(m.hand.value, 3);
  assert.equal(m.hand.pending.proposed, 6);
  assert.equal(m.hand.pending.toTeam, 0);
  assert.equal(E.respondBet(m, 1, 'accept').ok, false, 'quem aumentou não responde');
  assert.ok(E.respondBet(m, 0, 'raise').ok);
  assert.equal(m.hand.pending.proposed, 9);
  assert.ok(E.respondBet(m, 1, 'raise').ok);
  assert.equal(m.hand.pending.proposed, 12);
  assert.equal(E.respondBet(m, 0, 'raise').ok, false, 'não existe aumento acima de 12');
  assert.ok(E.respondBet(m, 0, 'run').ok);
  assert.deepEqual(m.score, [0, 9]);
});

test('SEIS e DOZE aceitos durante a mão', () => {
  const m = forcedHand({ cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0, score: [0, 0] });
  E.askBet(m, 0); E.respondBet(m, 1, 'accept');
  play(m, 0, '3p');
  assert.ok(E.askBet(m, 1).ok); // SEIS
  assert.ok(E.respondBet(m, 0, 'accept').ok);
  assert.equal(m.hand.value, 6);
  assert.equal(E.askBet(m, 1).ok, false);
  play(m, 1, '2o');
  assert.ok(E.askBet(m, 0).ok); // NOVE
  assert.ok(E.respondBet(m, 1, 'accept').ok);
  play(m, 0, 'Kc');
  assert.ok(E.askBet(m, 1).ok); // DOZE
  assert.ok(E.respondBet(m, 0, 'accept').ok);
  assert.equal(m.hand.value, 12);
  assert.equal(E.legalActions(m, 1).bet, null);
  play(m, 1, 'Qe');
  assert.equal(m.phase, 'matchOver');
  assert.deepEqual(m.score, [12, 0]);
  assert.equal(m.winnerTeam, 0);
});

test('Mão de Onze: equipe com 11 decide; vale 3; sem truco; correr dá 1 ao adversário', () => {
  const m = E.createMatch({ mode: '1v1' });
  m.score = [11, 5];
  E.startHand(m, C.seededRng(3));
  assert.equal(m.phase, 'eleven');
  assert.equal(m.hand.special, 'eleven');
  assert.equal(E.askBet(m, m.hand.turn).ok, false);
  assert.equal(E.decideEleven(m, 1, 'play').ok, false, 'só a equipe com 11 decide');
  assert.equal(E.playCard(m, m.hand.turn, { index: 0 }).ok, false, 'não joga antes da decisão');
  assert.ok(E.decideEleven(m, 0, 'play').ok);
  assert.equal(m.phase, 'playing');
  assert.equal(m.hand.value, 3);
  assert.equal(E.askBet(m, m.hand.turn).ok, false, 'sem truco na mão de onze');

  const m2 = E.createMatch({ mode: '1v1' });
  m2.score = [4, 11];
  E.startHand(m2, C.seededRng(4));
  assert.ok(E.decideEleven(m2, 1, 'run').ok);
  assert.deepEqual(m2.score, [5, 11]);
});

test('Mão de Onze 2v2: só a dupla com 11 vê as cartas do parceiro', () => {
  const m = E.createMatch({ mode: '2v2' });
  m.score = [11, 3];
  E.startHand(m, C.seededRng(9));
  const v0 = E.getView(m, 0);
  assert.deepEqual(v0.hand.partnerCards, m.hand.cards[2]);
  assert.equal(E.getView(m, 1).hand.partnerCards, null);
  assert.equal(E.getView(m, 3).hand.partnerCards, null);
  assert.ok(E.decideEleven(m, 2, 'play').ok);
  assert.equal(E.getView(m, 0).hand.partnerCards, null, 'depois da decisão volta a ficar oculto');
});

test('Mão de Onze perdida dá 3 pontos ao adversário', () => {
  const m = forcedHand({ score: [11, 2], cards: [['4p', '5c', '6o'], ['3o', '2e', 'Ac']], vira: 'Ko', mao: 0 });
  m.phase = 'eleven'; m.hand.special = 'eleven'; m.hand.elevenTeam = 0; m.hand.betsAllowed = false;
  assert.ok(E.decideEleven(m, 0, 'play').ok);
  play(m, 0, '4p'); play(m, 1, '3o');
  play(m, 1, '2e'); play(m, 0, '5c');
  assert.deepEqual(m.score, [11, 5]);
});

test('Mão de Ferro: às cegas, sem truco/coberta, vencedor leva a partida', () => {
  const m = E.createMatch({ mode: '2v2' });
  m.score = [11, 11];
  E.startHand(m, C.seededRng(5));
  assert.equal(m.hand.special, 'iron');
  assert.equal(m.phase, 'playing');
  for (let s = 0; s < 4; s++) {
    const v = E.getView(m, s);
    assert.equal(v.hand.myCards, null, 'ninguém vê a própria mão');
    assert.equal(v.hand.counts[s], 3);
  }
  const t = m.hand.turn;
  assert.equal(E.askBet(m, t).ok, false);
  assert.equal(E.playCard(m, t, { cardId: m.hand.cards[t][0] }).ok, false, 'por id não');
  assert.equal(E.playCard(m, t, { index: 0, covered: true }).ok, false, 'sem coberta');
  let guard = 0;
  while (m.phase === 'playing' && guard++ < 20) {
    assert.ok(E.playCard(m, m.hand.turn, { index: 0 }).ok);
  }
  if (m.hand.result.winnerTeam === 'none') {
    assert.deepEqual(m.score, [11, 11]);
  } else {
    assert.equal(m.phase, 'matchOver');
    assert.equal(m.score[m.winnerTeam], 12);
  }
});

test('placar limitado a 12 e fim de partida', () => {
  const m = forcedHand({ score: [10, 0], cards: [['3p', 'Kc', '6o'], ['2o', 'Qe', '7c']], vira: '4o', mao: 0 });
  E.askBet(m, 0); E.respondBet(m, 1, 'accept');
  play(m, 0, '3p'); play(m, 1, '2o'); play(m, 0, 'Kc'); play(m, 1, 'Qe');
  assert.deepEqual(m.score, [12, 0]);
  assert.equal(m.phase, 'matchOver');
  assert.equal(E.startHand(m).ok, false);
});

test('visão nunca expõe cartas ocultas de outros jogadores', () => {
  const m = E.createMatch({ mode: '2v2' });
  E.startHand(m, C.seededRng(11));
  for (let s = 0; s < 4; s++) {
    const json = JSON.stringify(E.getView(m, s));
    for (let o = 0; o < 4; o++) {
      if (o === s) continue;
      for (const c of m.hand.cards[o]) {
        if (c === m.hand.vira) continue;
        assert.ok(!json.includes(`"${c}"`), `assento ${s} viu ${c} do assento ${o}`);
      }
    }
  }
  const spec = JSON.stringify(E.getView(m, null));
  for (const c of m.hand.cards.flat()) assert.ok(!spec.includes(`"${c}"`));
});

test('partidas aleatórias completas mantêm invariantes (1v1 e 2v2)', () => {
  for (const mode of ['1v1', '2v2']) {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = C.seededRng(seed * 31);
      const m = E.createMatch({ mode });
      let steps = 0;
      while (m.phase !== 'matchOver' && steps++ < 5000) {
        if (m.phase === 'idle' || m.phase === 'handOver') { assert.ok(E.startHand(m, rng).ok); continue; }
        const act = E.pendingActors(m);
        const seat = act.seats[rng(act.seats.length)];
        if (act.kind === 'eleven') { assert.ok(E.decideEleven(m, seat, rng(4) ? 'play' : 'run').ok); continue; }
        if (act.kind === 'respond') {
          const opts = ['accept', 'run'];
          if (E.legalActions(m, seat).respond.raiseTo) opts.push('raise');
          assert.ok(E.respondBet(m, seat, opts[rng(opts.length)]).ok);
          continue;
        }
        const legal = E.legalActions(m, seat);
        if (legal.bet && rng(6) === 0) { assert.ok(E.askBet(m, seat).ok); continue; }
        const n = m.hand.cards[seat].length;
        const r = E.playCard(m, seat, { index: rng(n), covered: legal.cover && rng(5) === 0 });
        assert.ok(r.ok, r.error);
        const seen = [...m.hand.cards.flat(), m.hand.vira, ...m.hand.tricks.flatMap((t) => t.plays.map((p) => p.card))];
        assert.equal(new Set(seen).size, seen.length);
      }
      assert.equal(m.phase, 'matchOver', `partida ${mode}/${seed} não terminou`);
      assert.ok(m.score.every((x) => x >= 0 && x <= 12));
      assert.equal(m.score[m.winnerTeam], 12);
    }
  }
});
