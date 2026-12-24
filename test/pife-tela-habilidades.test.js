'use strict';
// Habilidades do Pife no navegador: o que os avisos, as plaquinhas e os botões dizem.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { P, ids, QUASE, RUIM, RUIM2, RUIM3, rig, good } = require('./pife-helpers');
const A = require('../server/pife/abilities');

const mod = (rel) => import(pathToFileURL(path.join(__dirname, '..', 'public', rel)).href);
const NAMES = ['Ana', 'Beto', 'Caio'];
/** A visão e o "nome" de cada lugar do ponto de vista de um assento (null = quem assiste). */
const nameFor = (me) => (i) => (i === me ? 'Você' : NAMES[i]);
const viewOf = (m, me, extra = {}) => ({ game: P.getView(m, me), you: { viewSeat: me, canAct: me !== null }, seats: NAMES.map((name) => ({ name })), ...extra });
const use = (m, seat, id, params) => good(A.useAbility(m, seat, id, params)).events.find((e) => e.type === 'ability');
const TRUCO = /truco|manilha|\bvira\b|vaza|dupla adver|parceiro|undefined|null|NaN/i;

test('todo uso de habilidade tem um aviso para quem usou, para o alvo e para o resto da mesa', async () => {
  const { abilityLine } = await mod('js/ui/pife-text.js');
  for (const a of A.list()) {
    const m = rig([RUIM, RUIM2, RUIM3], { lixo: ids('3cb 9oa Acb 6eb'), lastSeat: 2 });
    const params = { target: 1, order: 'devolver', cardId: '2ea', toCard: '5c' };
    const ev = use(m, 0, a.id, params);
    const lines = [0, 1, 2, null].map((me) => abilityLine(ev, a.name, nameFor(me), me));
    for (const [i, l] of lines.entries()) {
      assert.ok(l.text.includes(a.name), `${a.id}: ${l.text}`);
      assert.ok(!TRUCO.test(l.text), `${a.id}: ${l.text}`);
      assert.ok(l.text.length <= 150, `${a.id}: comprido: ${l.text}`);
      assert.ok(!/ de você|em Você|\bde Você/.test(l.text), `${a.id}: ${l.text}`);
      assert.equal(l.kind, i === 0 ? 'success' : i === 1 && a.attack ? 'warn' : 'info', `${a.id}, visto por ${i}`);
    }
    assert.match(lines[0].text, /^Você usou/);
    assert.match(lines[2].text, /^Ana usou/);
  }
});

test('ataque devolvido pelo espelho: o aviso diz de quem é o espelho e quem sofreu', async () => {
  const { abilityLine } = await mod('js/ui/pife-text.js');
  const m = rig([RUIM, RUIM2, RUIM3]);
  m.hand.fx.mirrors = { 1: 1 };
  const ev = use(m, 0, 'reflexao', { target: 1 });
  const [caster, owner, other] = [0, 1, 2].map((me) => abilityLine(ev, 'Reflexão', nameFor(me), me));
  assert.match(caster.text, /espelho de Beto.*Reflexão.*você/i);
  assert.equal(caster.kind, 'warn');
  assert.match(owner.text, /Seu espelho.*Ana/);
  assert.equal(owner.kind, 'success');
  assert.match(other.text, /espelho de Beto.*Ana/);
});

test('a mão que mudou: diz o que saiu, o que entrou e quem fez', async () => {
  const { changeLine, wetLine } = await mod('js/ui/pife-text.js');
  assert.equal(changeLine({ kind: 'maos_fantasmas', by: 'Kennay' }, ['5ca'], ['Kpb']), 'Kennay levou o seu 5♥ e deixou o K♣ no lugar.');
  assert.equal(changeLine({ kind: 'maos_fantasmas', by: 'Você', from: 'Beto' }, ['5ca'], ['Kpb']), 'Você entregou o 5♥ e levou o K♣ de Beto.');
  assert.equal(changeLine({ kind: 'gota_fogo', by: 'Elsa' }, ['Qca'], ['Kpb']), 'Elsa queimou a sua Q♥. Do monte veio o K♣.');
  assert.equal(changeLine({ kind: 'moldar', by: 'Você' }, ['5ca'], ['Kpc']), 'O 5♥ virou K♣.');
  assert.equal(changeLine({ kind: 'passou', by: 'Você', from: 'Caio' }, ['5ca', '2eb'], ['Kpb', 'Qoa']), 'Caio passou para você: K♣ e Q♦.');
  assert.equal(changeLine({ kind: 'maos_fantasmas', by: 'Kennay' }, [], []), null, 'nada mudou');
  assert.equal(wetLine('Brena', 'Qca'), 'Brena molhou a sua Q♥ de cerveja: ela não sai da sua mão por 2 voltas.');
  assert.equal(wetLine('Brena', '5ca'), 'Brena molhou o seu 5♥ de cerveja: ele não sai da sua mão por 2 voltas.');
});

test('plaquinha: cada efeito em jogo aparece no lugar certo, com explicação', async () => {
  const { effectChips } = await mod('js/ui/pife-text.js');
  const m = rig([RUIM, RUIM2, RUIM3]);
  const { fx, turnNo } = m.hand;
  fx.blind = { 1: { by: 0 } }; fx.orders = { 1: { by: 0, order: 'devolver', via: 'persuasao' } }; fx.marks = { 1: { by: 2 } };
  fx.wet = { 2: { by: 0, card: '9pa', until: turnNo + 3 } }; fx.mirrors = { 2: 1, 0: 1 }; fx.spies = [{ by: 0, target: 2 }]; fx.sentinels = [0];
  const h = P.getView(m, 0).hand;
  const chips = (seat, me = 0) => effectChips(h, seat, nameFor(me)).map((c) => c.text);
  assert.deepEqual(chips(1), ['✦ marcado', '♪ devolve a carta', '✸ ofuscado']);
  assert.deepEqual(chips(2), ['◇ espelho', '◉ mente lida', '≈ carta molhada']);
  assert.deepEqual(chips(0), ['◇ espelho', '☽ sentinela']);
  for (const s of [0, 1, 2]) for (const c of effectChips(h, s, nameFor(0))) assert.ok(c.title && c.cls && !TRUCO.test(c.title) && !/de Você|de você/.test(c.title), c.title);
});

test('lixo bloqueado: a etiqueta da pilha diz por quê', async () => {
  const { pileNote } = await mod('js/ui/pife-text.js');
  const m = rig([RUIM, RUIM2, RUIM3], { lixo: ids('9oa Acb'), lastSeat: 2 });
  const note = (me = 0) => pileNote(P.getView(m, me).hand, me, nameFor(me));
  assert.equal(note(), null);
  m.hand.fx.reserved = [{ card: 'Acb', for: 2 }];
  assert.equal(note(0), 'só Caio');
  assert.equal(note(2), 'só sua');
  m.hand.fx.reserved = [{ card: '9oa', for: 2 }];
  assert.equal(note(0), null, 'a de cima está livre');
  m.hand.fx.soaked = { by: 1, until: m.hand.turnNo + 2 };
  assert.equal(note(), 'encharcado');
  m.hand.fx.ice = { by: 1, until: m.hand.turnNo + 2 };
  assert.equal(note(), 'congelado');
});

test('aviso do topo: ordem, gelo, segunda jogada, escolha e passagem de cartas', async () => {
  const { statusLine } = await mod('js/ui/pife-text.js');
  const say = (m, me) => statusLine(viewOf(m, me), nameFor(me));
  const m = rig([RUIM, RUIM2, RUIM3], { lixo: ids('9oa Acb'), lastSeat: 2 });
  m.hand.fx.orders = { 0: { by: 1, order: 'lixo', via: 'ordem' } };
  assert.match(say(m, 0), /ordem.*pegue.*lixo/i);
  m.hand.fx.orders = { 0: { by: 1, order: 'monte', via: 'ordem' } };
  assert.match(say(m, 0), /ordem.*compre do monte/i);
  m.hand.fx.orders = { 0: { by: 1, order: 'devolver', via: 'ordem' } };
  good(P.draw(m, 0, 'monte'));
  assert.match(say(m, 0), /ordem.*descarte a carta que comprou/i);
  const i = rig([RUIM, RUIM2, RUIM3], { lixo: ids('9oa Acb'), lastSeat: 2 });
  i.hand.fx.ice = { by: 1, until: i.hand.turnNo + 1 };
  assert.match(say(i, 0), /congelado.*compre do monte/i);
  const d = rig([RUIM, RUIM2, RUIM3]);
  use(d, 0, 'pancada_rapida');
  good(P.draw(d, 0, 'monte')); good(P.discard(d, 0, '2ea'));
  assert.match(say(d, 0), /mais uma vez/i);
  const k = rig([RUIM, RUIM2, RUIM3]);
  use(k, 0, 'manga');
  assert.match(say(k, 0), /fique com uma/i);
  assert.equal(say(k, 1), 'Ana está escolhendo uma carta');
  const p = rig([RUIM, RUIM2, RUIM3]);
  use(p, 0, 'pancada');
  assert.equal(say(p, 1), 'Escolha 2 cartas para passar a Caio');
  assert.equal(say(p, 2), 'Escolha 2 cartas para passar a Ana');
  good(P.pass(p, 1, ids('2pb 4eb')));
  assert.equal(say(p, 1), 'Esperando Ana e Caio passarem as cartas');
  good(P.pass(p, 0, ids('2ea 4pa')));
  assert.equal(say(p, 1), 'Esperando Caio passar as cartas');
  assert.equal(statusLine(viewOf(p, null), nameFor(null)), 'Esperando Caio passar as cartas');
});

test('botões dos passos novos: passar, pegar a reservada, entregar e cancelar', async () => {
  const { actionList } = await mod('js/ui/pife-text.js');
  const show = (legal, extra = {}) => actionList({ phase: 'playing', hand: { lixo: ['4ca', 'Tcb'] } }, legal, { picked: null, chosen: [], canArrange: true, ...extra }).map((b) => (b.disabled ? `(${b.label})` : b.label));
  assert.deepEqual(show({ pass: 2 }), ['(Passar 0 de 2)', 'Organizar']);
  assert.deepEqual(show({ pass: 2 }, { chosen: ['5ca'] }), ['(Passar 1 de 2)', 'Organizar']);
  assert.deepEqual(show({ pass: 2 }, { chosen: ['5ca', 'Kpa'] }), ['Passar 5♥ e K♣', 'Organizar']);
  assert.deepEqual(show({ play: true, draw: true, monte: true, reserved: '4ca' }), ['Comprar', 'Pegar 4♥ (sua)', 'Organizar']);
  assert.deepEqual(show({ play: true, draw: true, monte: true, takeDiscard: true, reserved: 'Tcb' }), ['Comprar', 'Pegar 10♥', 'Organizar'], 'reservada em cima: um botão só');
  assert.deepEqual(show({ play: true, draw: true, monte: false, takeDiscard: true }), ['Pegar 10♥', 'Organizar'], 'por ordem, só o lixo');
  assert.deepEqual(show({ play: true, draw: true, monte: true }, { mode: 'give' }), ['(Entregar)', 'Cancelar']);
  assert.deepEqual(show({ play: true, draw: true, monte: true }, { mode: 'give', picked: 'Kpa' }), ['Entregar K♣', 'Cancelar']);
  assert.deepEqual(show({ play: true, discard: true, knock: true }, { mode: 'forge-pick' }), ['BATER!', 'Cancelar']);
  assert.deepEqual(show({ play: true, pick: true }), ['Organizar']);
});

test('carta que não pode ser descartada: o motivo na carta e no aviso', async () => {
  const { BLOCKED } = await mod('js/ui/pife-text.js');
  for (const why of ['lixo', 'molhada', 'ordem']) assert.ok(BLOCKED[why].tag && BLOCKED[why].text.length > 20);
});

test('levantar carta para passar: escolhe até o número pedido e o toque de novo tira', async () => {
  const { toggleChosen } = await mod('js/pife-hand.js');
  assert.deepEqual(toggleChosen([], 'a', 2), ['a']);
  assert.deepEqual(toggleChosen(['a'], 'a', 2), []);
  assert.deepEqual(toggleChosen(['a', 'b'], 'c', 2), ['b', 'c'], 'a mais antiga sai');
  assert.deepEqual(toggleChosen(['a'], 'c', 1), ['c']);
});

test('etiqueta da carta na mão: o mais urgente primeiro', async () => {
  const { cardNote } = await mod('js/ui/pife-text.js');
  const h = { sentinel: { danger: ['5ca'] }, myWet: '6oa', forged: { Kpc: 'moldar', '3oc': 'falsificacao' }, shown: [{ seat: 0, card: '9ob' }, { seat: 0, card: '5ca' }] };
  const note = (id, picked = null, legal = {}) => cardNote(h, id, legal, picked);
  assert.equal(note('2ca'), null);
  assert.deepEqual(note('5ca'), { cls: 'shown', text: 'à vista' }, 'o espírito só grita com a carta levantada');
  assert.deepEqual(note('5ca', '5ca'), { cls: 'danger', text: 'perigo!' });
  assert.deepEqual(note('6oa'), { cls: 'why', text: 'molhada' }, 'molhada aparece desde já');
  assert.deepEqual(note('9ob', null, { blocked: { '9ob': 'lixo' }, discard: true }), { cls: 'why', text: 'do lixo' });
  assert.deepEqual(note('Kpc'), { cls: 'sombra', text: 'moldada' });
  assert.deepEqual(note('3oc'), { cls: 'falsa', text: 'falsa' });
  assert.equal(cardNote({}, '?0', {}, null), null, 'quem assiste a cartas fechadas');
});

test('descarte por ordem: só a etiqueta da carta comprada, as outras é que não saem', async () => {
  const { cardNote } = await mod('js/ui/pife-text.js');
  const m = rig([RUIM, RUIM2, RUIM3], { lixo: ids('9oa Acb'), lastSeat: 2 });
  m.hand.fx.orders = { 0: { by: 1, order: 'devolver', via: 'ordem' } };
  good(P.draw(m, 0, 'monte'));
  const g = P.getView(m, 0);
  const notes = g.hand.myCards.map((c) => cardNote(g.hand, c, g.legal, null)).filter(Boolean);
  assert.deepEqual(notes, [{ cls: 'back', text: 'devolva esta' }], 'nove etiquetas iguais só atrapalhariam');
});

test('pergunta do topo enquanto a habilidade espera uma carta da mão', async () => {
  const { askLine } = await mod('js/ui/pife-text.js');
  assert.equal(askLine('Mãos Fantasmas', 'give'), 'Mãos Fantasmas: escolha a carta que você vai entregar');
  assert.equal(askLine('Moldar Sombras', 'forge-pick'), 'Moldar Sombras: escolha a carta que vai mudar');
});

test('mãos abertas para quem assiste: as cartas moldadas e falsificadas vão marcadas', () => {
  const m = rig([RUIM, RUIM2, RUIM3]);
  use(m, 0, 'moldar', { cardId: '2ea', toCard: '5c' });
  assert.deepEqual(P.openHands(m).forged, [{ seat: 0, card: '5cc', kind: 'sombra' }]);
});

test('na seleção e nas Regras: de quem é, quando e quantas vezes, com o texto do servidor', async () => {
  const { abilitiesOf, abilityLimit } = await mod('js/ui/pife-text.js');
  const list = require('../server/pife/abilities').list();
  assert.deepEqual(abilitiesOf(list, 'elfo').map((a) => a.name), ['Sentinela Espectral', 'Marca da Reverberação', 'Espelho das Preces Negadas']);
  assert.deepEqual(abilitiesOf(list, 'leni'), []);
  assert.deepEqual(abilitiesOf(undefined, 'elfo'), [], 'catálogo ainda não chegou');
  const by = (id) => abilityLimit(list.find((a) => a.id === id));
  assert.equal(by('reflexao'), '1 por rodada');
  assert.equal(by('moldar'), '1 por partida');
  assert.equal(by('manga'), '1 por rodada, antes de comprar');
});
