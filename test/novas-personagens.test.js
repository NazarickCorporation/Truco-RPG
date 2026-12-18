'use strict';
// Elsa Sylwood (Maga da Destruição) e a Reina (Berserk Velocista).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../server/truco/engine');
const C = require('../server/truco/cards');
const AB = require('../server/truco/abilities');
const AI = require('../server/ai/bot');
const { AVATARS } = require('../server/tables');
const { forcedHand, play } = require('./helpers');

const rng = C.seededRng(91);
const SPELLS = ['gota_fogo', 'relampago', 'fluxo_gelo'];
const two = () => forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 0 });
const four = () => forcedHand({ mode: '2v2', cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c'], ['5e', '5o', 'Jc'], ['2p', '6c', 'Ae']], vira: '4o', mao: 0 });
const inPlay = (m) => [m.hand.vira, ...m.hand.cards.flat(), ...(m.hand.discarded || []), ...m.hand.tricks.flatMap((t) => t.plays.map((p) => p.card).filter(Boolean))];

test('catálogo: as duas personagens novas e as habilidades de cada uma', () => {
  assert.ok(AVATARS.includes('maga') && AVATARS.includes('berserk'));
  assert.deepEqual(AB.abilitiesForAvatar('maga').map((a) => [a.id, a.uses, a.cooldown, a.target]),
    [['gota_fogo', 2, null, 'opponent'], ['relampago', 2, null, 'opponent'], ['fluxo_gelo', 2, null, 'opponent']]);
  assert.deepEqual(AB.abilitiesForAvatar('berserk').map((a) => [a.id, a.uses, a.cooldown, a.target]),
    [['pancada_rapida', 6, null, null], ['troca_rapida', 4, null, null]]);
  for (const id of [...SPELLS, 'pancada_rapida', 'troca_rapida']) assert.deepEqual(AB.ABILITIES[id].bots, [], `${id} é só de jogador`);
});

test('magias da Elsa: destroem UMA carta sorteada do alvo, sem revelar qual', () => {
  const hit = new Set();
  const dice = C.seededRng(300); // um gerador só: sementes vizinhas começam todas iguais
  for (const id of SPELLS) {
    for (let k = 0; k < 30; k++) {
      const m = two();
      const mine = m.hand.cards[0].slice();
      const before = m.hand.cards[1].slice();
      const r = AB.useAbility(m, 0, id, {}, dice);
      assert.ok(r.ok, r.error);
      assert.equal(m.hand.cards[1].length, 2);
      const lost = before.filter((c) => !m.hand.cards[1].includes(c));
      assert.equal(lost.length, 1);
      hit.add(lost[0]);
      assert.deepEqual(m.hand.discarded, lost);
      assert.deepEqual(m.hand.cards[0], mine, 'a mão de quem lançou não muda');
      // evento público: alvo, quantas sobraram, o elemento e o verso; nunca a carta
      assert.deepEqual(r.events, [{ type: 'ability', ability: id, seat: 0, handNo: m.handNo, target: 1, left: 2, element: AB.DESTROY[id], skin: 1 }]);
      assert.ok(!JSON.stringify(r).includes(`"${lost[0]}"`), 'nem quem lançou fica sabendo qual carta era');
      // a carta sai do jogo: não volta pelo monte, e só o dono vê que a perdeu
      assert.ok(!AB.remainingDeck(m).includes(lost[0]));
      assert.deepEqual(E.getView(m, 1).hand.myCards, m.hand.cards[1]);
      assert.ok(!JSON.stringify(E.getView(m, 0)).includes(`"${lost[0]}"`));
      assert.deepEqual(E.getView(m, 0).hand.counts, [3, 2]);
      assert.equal(m.hand.turn, 0, 'usar a magia não gasta a vez');
    }
  }
  assert.deepEqual([...hit].sort(), ['3p', '7c', 'Qe'], 'qualquer carta pode ser a sorteada (não é sempre a melhor)');
});

test('magias da Elsa: 2 usos de cada, sem recarga, todos na mesma vez se ela quiser', () => {
  const m = four();
  let n = 0;
  for (const id of SPELLS) {
    for (let k = 0; k < 2; k++) {
      const st = AB.status(m, 0, id);
      assert.equal(st.usable, true, `${id} uso ${k + 1}: ${st.reason}`);
      assert.equal(st.usesLeft, 2 - k);
      assert.equal(st.readyIn, 0);
      assert.deepEqual(st.targets, [1, 3].filter((s) => m.hand.cards[s].length > 0));
      // em dupla, precisa escolher o alvo
      const noTarget = AB.useAbility(m, 0, id, {}, rng);
      if (st.targets.length > 1) { assert.equal(noTarget.ok, false); assert.match(noTarget.error, /Escolha qual adversário/); }
      const target = st.targets.length > 1 ? (n % 2 ? 3 : 1) : st.targets[0];
      const r = st.targets.length > 1 ? AB.useAbility(m, 0, id, { target }, rng) : noTarget;
      assert.ok(r.ok, r.error);
      n++;
    }
    const over = AB.useAbility(m, 0, id, { target: 1 }, rng);
    assert.equal(over.ok, false);
    assert.match(over.error, /os 2 usos desta partida já foram gastos/);
  }
  assert.equal(n, 6);
  assert.equal(m.hand.cards[1].length + m.hand.cards[3].length, 0, 'seis cartas destruídas: os dois adversários ficaram sem nada');
  assert.equal(m.hand.discarded.length, 6);
  assert.equal(new Set(inPlay(m)).size, inPlay(m).length, 'nenhuma carta duplicada');
  // não pode mirar no parceiro nem em quem não tem carta
  const m2 = four();
  assert.equal(AB.useAbility(m2, 0, 'gota_fogo', { target: 2 }, rng).ok, false);
  // os usos valem para a partida inteira: na mão seguinte continuam gastos
  m.phase = 'handOver';
  E.startHand(m, C.seededRng(5));
  m.hand.turn = 0;
  for (const id of SPELLS) assert.equal(AB.status(m, 0, id).usesLeft, 0);
});

test('adversário sem cartas passa a vez sozinho, e a mão termina normalmente', () => {
  const m = two();
  for (const id of SPELLS) assert.ok(AB.useAbility(m, 0, id, {}, rng).ok);
  assert.deepEqual(m.hand.cards[1], []);
  assert.equal(AB.status(m, 0, 'gota_fogo').usable, false, 'ninguém mais com cartas para mirar');
  assert.match(AB.status(m, 0, 'gota_fogo').reason, /Nenhum adversário com cartas/);
  let r = play(m, 0, '4c');
  assert.ok(r.events.some((e) => e.type === 'play' && e.seat === 1 && e.empty), 'o adversário passou sem carta');
  if (m.phase === 'playing') r = play(m, 0, m.hand.cards[0][0]);
  if (m.phase === 'playing') r = play(m, 0, m.hand.cards[0][0]);
  assert.notEqual(m.phase, 'playing');
  assert.equal(m.score[0], 1);
  assert.equal(m.score[1], 0);
  // no meio da vaza: o alvo já jogou, perde o resto e a mão segue
  const m2 = forcedHand({ cards: [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], vira: '4o', mao: 1 });
  play(m2, 1, 'Qe');
  assert.ok(AB.useAbility(m2, 0, 'relampago', {}, rng).ok);
  assert.ok(AB.useAbility(m2, 0, 'relampago', {}, rng).ok);
  assert.deepEqual(m2.hand.cards[1], []);
  play(m2, 0, 'Kc');
  assert.equal(m2.hand.tricks[0].winnerSeat, 0);
  assert.equal(m2.phase === 'playing' ? m2.hand.turn : 0, 0);
});

test('carta forjada destruída perde a marca; magias não funcionam com a Leni nem na Mão de Ferro', () => {
  const m = two();
  m.hand.cards[1] = ['5p'];
  m.hand.forged = [{ seat: 1, card: '5p', kind: 'sombra' }];
  assert.ok(AB.useAbility(m, 0, 'fluxo_gelo', {}, rng).ok);
  assert.deepEqual(m.hand.forged, []);
  const m2 = two();
  AB.applyImmunity(m2, { 1: { passive: 'honestidade', name: 'Leni' } });
  for (const id of [...SPELLS, 'pancada_rapida', 'troca_rapida']) {
    const r = AB.useAbility(m2, 0, id, {}, rng);
    assert.equal(r.ok, false, id);
    assert.match(r.error, /Honestidade/);
  }
  const m3 = two();
  m3.hand.special = 'iron';
  for (const id of [...SPELLS, 'pancada_rapida', 'troca_rapida']) assert.match(AB.useAbility(m3, 0, id, {}, rng).error, /Mão de Ferro/);
});

test('Pancada Rápida: embaralha como a Pancada, 6 usos, repetível na mesma vez', () => {
  const m = four();
  const all = m.hand.cards.flat().sort();
  const owner = Object.fromEntries(m.hand.cards.flatMap((cs, s) => cs.map((c) => [c, s])));
  let moved = false;
  for (let k = 0; k < 6; k++) {
    const st = AB.status(m, 0, 'pancada_rapida');
    assert.equal(st.usable, true, st.reason);
    assert.equal(st.usesLeft, 6 - k);
    const before = JSON.stringify(m.hand.cards);
    const r = AB.useAbility(m, 0, 'pancada_rapida', {}, C.seededRng(40 + k));
    assert.ok(r.ok, r.error);
    assert.deepEqual(m.hand.cards.flat().sort(), all, 'as mesmas cartas, só redistribuídas');
    assert.deepEqual(m.hand.cards.map((c) => c.length), [3, 3, 3, 3]);
    assert.deepEqual(r.events[0].counts, [3, 3, 3, 3]);
    assert.deepEqual(r.events[0].skins.after, E.handSkins(m.hand));
    assert.ok(!/"[2-7QJKA][oecp]"/.test(JSON.stringify(r.events)), 'o evento não revela cartas');
    for (let s = 0; s < 4; s++) for (const c of m.hand.cards[s]) assert.equal(E.originOf(m.hand, s, c), owner[c], 'cada carta leva o verso de quem era a dona');
    if (JSON.stringify(m.hand.cards) !== before) moved = true;
  }
  assert.ok(moved);
  assert.match(AB.useAbility(m, 0, 'pancada_rapida', {}, rng).error, /os 6 usos desta partida já foram gastos/);
  assert.equal(AB.usesLeft(m, 0, 'troca_rapida'), 4, 'os usos da outra habilidade são separados');
});

test('Troca Rápida: a vira é trocada por uma carta do monte e a manilha muda na hora', () => {
  const seen = new Set();
  const dice = C.seededRng(700);
  for (let k = 0; k < 40; k++) {
    const m = two();
    const used = inPlay(m);
    const r = AB.useAbility(m, 0, 'troca_rapida', {}, dice);
    assert.ok(r.ok, r.error);
    const nv = m.hand.vira;
    seen.add(nv);
    assert.notEqual(nv, '4o');
    assert.ok(!used.includes(nv), 'a nova vira não é carta de mão, da mesa nem a vira antiga');
    assert.equal(m.hand.manilhaRank, C.manilhaRankFor(nv));
    assert.deepEqual(r.events, [{ type: 'ability', ability: 'troca_rapida', seat: 0, handNo: m.handNo, oldVira: '4o', vira: nv, manilhaRank: m.hand.manilhaRank, changed: m.hand.manilhaRank !== '5' }]);
    assert.ok(AB.remainingDeck(m).includes('4o'), 'a vira antiga volta para o monte');
    assert.ok(!AB.remainingDeck(m).includes(nv));
    // todos veem a vira nova (é pública)
    for (const s of [0, 1, null]) { assert.equal(E.getView(m, s).hand.vira, nv); assert.equal(E.getView(m, s).hand.manilhaRank, m.hand.manilhaRank); }
    assert.deepEqual(m.hand.cards, [['4c', 'Kc', '6o'], ['3p', 'Qe', '7c']], 'as mãos não mudam');
  }
  assert.ok(seen.size > 15, 'a carta é realmente sorteada');
  // 4 usos por partida, quantos quiser na mesma vez
  const m = two();
  for (let k = 0; k < 4; k++) assert.ok(AB.useAbility(m, 0, 'troca_rapida', {}, rng).ok);
  assert.match(AB.useAbility(m, 0, 'troca_rapida', {}, rng).error, /os 4 usos desta partida já foram gastos/);
});

test('Troca Rápida no meio da vaza: a carta que já está na mesa passa a valer pela manilha nova', () => {
  // vira 4 → manilha 5: o adversário abre com o Zap (5 de paus)
  const m = forcedHand({ cards: [['6c', 'Kc', '7o'], ['5p', 'Qe', 'Ac']], vira: '4o', mao: 1 });
  play(m, 1, '5p');
  // a loba troca a vira por um 5: a manilha passa a ser o 6, e o 5 de paus vira uma carta comum
  const pool = AB.remainingDeck(m);
  const r = AB.useAbility(m, 0, 'troca_rapida', {}, () => pool.indexOf('5o'));
  assert.ok(r.ok, r.error);
  assert.equal(m.hand.vira, '5o');
  assert.equal(m.hand.manilhaRank, '6');
  assert.equal(r.events[0].changed, true);
  play(m, 0, '6c'); // agora é manilha de copas
  assert.equal(m.hand.tricks[0].winnerSeat, 0, 'o 6 de copas (manilha nova) ganha do antigo Zap');
  // e a Persuasão passa a prender a carta mais forte pela manilha nova
  const m2 = forcedHand({ cards: [['6c', 'Kc', '7o'], ['5p', '6e', 'Ac']], vira: '4o', mao: 0 });
  m2.persuaded = { 1: 0 };
  assert.equal(E.getView(m2, 1).hand.forcedCard, '5p');
  const pool2 = AB.remainingDeck(m2);
  assert.ok(AB.useAbility(m2, 0, 'troca_rapida', {}, () => pool2.indexOf('5o')).ok);
  assert.equal(E.getView(m2, 1).hand.forcedCard, '6e');
});

test('IA: bots levam em conta as magias da Elsa e a Troca Rápida da Reina', () => {
  // o bot (0) tem o Zap e um 3; sem ameaça, confia; com a maga cheia de usos, muito menos
  const m = forcedHand({ cards: [['5p', '3c', '2o'], ['Ke', 'Jc', 'Ao']], vira: '4o', mao: 0 });
  const view = E.getView(m, 0);
  // rate: Infinity = pior caso (ela gasta até dois usos nesta mão); sem rate, a média realista
  const est = (threats) => { const c = AI.buildContext(view, threats); c.aware = 1; return AI.winProbability(c, 1200, {}); };
  const base = est([]);
  const mage = est(SPELLS.map((ability) => ({ seat: 1, ability, uses: 2, rate: Infinity })));
  assert.ok(base > 0.9, `sem ameaça: ${base.toFixed(2)}`);
  assert.ok(mage < base - 0.4, `com as seis magias prontas, no pior caso: ${mage.toFixed(2)}`);
  const one = est([{ seat: 1, ability: 'gota_fogo', uses: 1, rate: Infinity }]);
  assert.ok(one < base && one > mage, `uma magia só pesa menos: ${one.toFixed(2)}`);
  // ninguém gasta as seis magias numa mão: na média realista o medo é bem menor
  const usual = est(SPELLS.map((ability) => ({ seat: 1, ability, uses: 2 })));
  assert.ok(usual > mage + 0.1 && usual < base, `seis magias, uso realista: ${usual.toFixed(2)}`);
  // e quem nunca gasta as magias (média baixa) quase não assusta
  const lazy = est(SPELLS.map((ability) => ({ seat: 1, ability, uses: 2, rate: 0.1 })));
  assert.ok(lazy > usual, `quem nunca usa: ${lazy.toFixed(2)}`);
  // mão que depende das manilhas: a Troca Rápida pode tirar o valor delas
  const m2 = forcedHand({ cards: [['5p', '5c', '4e'], ['3e', '3c', '2o']], vira: '4o', mao: 0 });
  const v2 = E.getView(m2, 0);
  const est2 = (threats) => { const c = AI.buildContext(v2, threats); c.aware = 1; return AI.winProbability(c, 1200, {}); };
  const b2 = est2([]);
  const swap = est2([{ seat: 1, ability: 'troca_rapida', uses: 4, rate: Infinity }]);
  assert.ok(b2 > 0.9, `duas manilhas: ${b2.toFixed(2)}`);
  assert.ok(swap < b2 - 0.3, `com a Troca Rápida pronta: ${swap.toFixed(2)}`);
  // a Pancada Rápida pesa como a Pancada
  const fast = est2([{ seat: 1, ability: 'pancada_rapida', uses: 6, rate: Infinity }]);
  assert.ok(fast < b2 - 0.1, `com a Pancada Rápida pronta: ${fast.toFixed(2)}`);
});

test('estresse: partidas inteiras com as habilidades novas usadas ao acaso', () => {
  const NEW = [...SPELLS, 'pancada_rapida', 'troca_rapida'];
  // (as que mudam a vira ou dão cartas extras têm testes próprios; aqui ficam de fora)
  const old = Object.keys(AB.ABILITIES).filter((id) => !NEW.includes(id) && !['comer_vira', 'molhar_vira', 'maos_fantasmas', 'extracao'].includes(id));
  for (const mode of ['1v1', '2v2']) {
    for (let g = 0; g < 8; g++) {
      const r = C.seededRng(2000 + g);
      const m = E.createMatch({ mode });
      E.startHand(m, r);
      let steps = 0;
      let used = 0;
      let copies = new Set(); // cartas que já foram cópia forjada nesta mão (essas podem aparecer duas vezes)
      let handNo = m.handNo;
      while (m.phase !== 'matchOver' && steps++ < 6000) {
        if (m.phase === 'handOver') { E.startHand(m, r); continue; }
        if (m.handNo !== handNo) { handNo = m.handNo; copies = new Set(); }
        for (const f of m.hand.forged || []) copies.add(f.card);
        const actors = E.pendingActors(m);
        assert.ok(actors, 'sempre há alguém para agir');
        const seat = actors.seats[0];
        const h = m.hand;
        // invariantes: nenhuma carta em dois lugares (fora as cópias forjadas) e a manilha sempre segue a vira
        const real = inPlay(m).filter((c) => !copies.has(c));
        assert.equal(new Set(real).size, real.length, 'carta duplicada');
        assert.equal(h.manilhaRank, C.manilhaRankFor(h.vira));
        for (let s = 0; s < m.n; s++) assert.ok(h.cards[s].length >= 0 && h.cards[s].length <= 3);
        const view = E.getView(m, seat);
        assert.equal(view.hand.vira, h.vira);
        if (actors.kind === 'play' && r(100) < 30) {
          const id = NEW[r(NEW.length)];
          const st = AB.status(m, seat, id);
          if (st.usable) {
            const res = AB.useAbility(m, seat, id, { target: st.targets.length ? st.targets[r(st.targets.length)] : null }, r);
            assert.ok(res.ok, `${id}: ${res.error}`);
            used++;
            continue;
          }
        }
        if (actors.kind === 'play' && r(100) < 15) {
          const sts = old.map((id) => AB.status(m, seat, id)).filter((s) => s.usable);
          const d = sts.length ? AI.decideAbility(view, { difficulty: 'hard' }, sts) : null;
          if (d) { assert.ok(AB.useAbility(m, seat, d.ability, d, r).ok); continue; }
        }
        const d = AI.decide(view, { botId: 'oren', difficulty: 'easy', memory: { opp: {} }, threats: NEW.map((ability) => ({ seat: (seat + 1) % m.n, ability, uses: 2 })) });
        let res;
        if (d.type === 'play') res = E.playCard(m, seat, d);
        else if (d.type === 'bet') res = E.askBet(m, seat);
        else if (d.type === 'respond') res = E.respondBet(m, seat, d.answer);
        else if (d.type === 'eleven') res = E.decideEleven(m, seat, d.choice);
        assert.ok(res && res.ok, `${d.type}: ${res && res.error}`);
      }
      assert.equal(m.phase, 'matchOver', `${mode} partida ${g} terminou`);
      assert.ok(used > 5, `habilidades novas usadas: ${used}`);
    }
  }
});
