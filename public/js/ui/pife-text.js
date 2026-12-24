// Textos da mesa de Pife. Em todos, nameOf(assento) dá "Você" ou o nome de quem está ali.
import { cardName, SUIT_GLYPH } from '../cards-art.js';

/** "10♥" */
export const short = (id) => `${id[0] === 'T' ? '10' : id[0]}${SUIT_GLYPH[id[1]]}`;

/** "o 10 de Copas", "a Dama de Paus" ("o seu…", "a sua…" quando a carta era de quem lê). */
export function theCard(id, mine = false) {
  const she = id[0] === 'Q';
  return `${she ? 'a' : 'o'} ${mine ? (she ? 'sua ' : 'seu ') : ''}${cardName(id)}`;
}

/** Quem bateu, e com a carta de quem. */
export function knockLine(r, nameOf) {
  const who = `${nameOf(r.winnerTeam)} bateu`;
  if (r.how === 'vez') return `${who}!`;
  const giver = nameOf(r.from), mine = giver === 'Você';
  return `${who}${r.how === 'fora' ? ' fora da vez' : ''} com ${theCard(r.card, mine)}${mine ? '' : ` de ${giver}`}!`;
}

/** Nome de quem jogou no lugar i a partida que acabou, mesmo que já tenha saído ou outro tenha sentado ali. */
export function resultName(view, i, nameOf) {
  const was = view.names && view.names[i];
  return was && view.seats[i].name !== was ? was : nameOf(i);
}

const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}` : list.join(''));

/** Botões da vez, na ordem em que aparecem. `mode`: habilidade pedindo uma carta da mão ('give' | 'forge-pick'). */
export function actionList(g, legal, { picked, chosen = [], canArrange, mode = null }) {
  const top = g.hand.lixo[g.hand.lixo.length - 1], out = [];
  if (legal.knock || legal.claim) out.push({ id: 'knock', label: legal.claim ? `BATER com ${short(top)}` : 'BATER!' });
  if (mode) {
    if (mode === 'give') out.push({ id: 'give', label: picked ? `Entregar ${short(picked)}` : 'Entregar', disabled: !picked });
    out.push({ id: 'cancel', label: 'Cancelar' });
    return out;
  }
  if (legal.pass) out.push({ id: 'pass', label: chosen.length === legal.pass ? `Passar ${and(chosen.map(short))}` : `Passar ${chosen.length} de ${legal.pass}`, disabled: chosen.length !== legal.pass });
  if (legal.monte) out.push({ id: 'draw', label: 'Comprar' });
  if (legal.draw && legal.takeDiscard && !legal.claim) out.push({ id: 'take', label: `Pegar ${short(top)}` });
  if (legal.reserved && !(legal.takeDiscard && legal.reserved === top)) out.push({ id: 'reserve', label: `Pegar ${short(legal.reserved)} (sua)` });
  if (legal.discard) out.push({ id: 'discard', label: picked ? `Descartar ${short(picked)}` : 'Descartar', disabled: !picked || !!(legal.blocked && legal.blocked[picked]) });
  if (canArrange && g.phase === 'playing' && !legal.knock && !legal.claim) out.push({ id: 'organize', label: 'Organizar' });
  return out;
}

/** Aviso do topo quando a partida acaba. */
export function finishLine(view, nameOf) {
  const w = view.game && view.game.winnerTeam;
  if (!Number.isInteger(w)) return 'Partida encerrada';
  const name = nameOf(w);
  return name === 'Você' ? 'Fim de jogo: você venceu!' : `Fim de jogo: vitória de ${name}`;
}

/** Por que uma carta da mão não pode ser descartada: a etiqueta nela e o aviso de quem tenta. */
export const BLOCKED = {
  lixo: { tag: 'do lixo', text: 'Essa carta acabou de vir do lixo. Descarte outra.' },
  molhada: { tag: 'molhada', text: 'Essa carta está molhada de cerveja e gruda na mão. Descarte outra.' },
  ordem: { tag: 'por ordem', text: 'Por ordem, você tem de devolver a carta que comprou.' },
};

/** Etiqueta de uma carta da mão ({ cls, text } ou null), a mais urgente. */
export function cardNote(h, id, legal, picked) {
  const blocked = (legal.discard && legal.blocked) || {};
  // por ordem só uma carta sai: é ela que leva a etiqueta, e não as outras nove
  const forced = Object.values(blocked).includes('ordem');
  if (picked === id && h.sentinel && h.sentinel.danger.includes(id)) return { cls: 'danger', text: 'perigo!' };
  if (forced && !blocked[id]) return { cls: 'back', text: 'devolva esta' };
  if (blocked[id] && !forced) return { cls: 'why', text: BLOCKED[blocked[id]].tag };
  if (h.myWet === id) return { cls: 'why', text: BLOCKED.molhada.tag };
  if ((h.shown || []).some((x) => x.card === id)) return { cls: 'shown', text: 'à vista' };
  const via = h.forged && h.forged[id];
  return via ? FORGED[via] : null;
}
const FORGED = { moldar: { cls: 'sombra', text: 'moldada' }, falsificacao: { cls: 'falsa', text: 'falsa' } };

/** O que a habilidade espera da mão, no aviso do topo. */
export const askLine = (name, mode) => `${name}: escolha a carta que ${mode === 'give' ? 'você vai entregar' : 'vai mudar'}`;

/** Aviso do topo enquanto a rodada corre. */
export function statusLine(view, nameOf) {
  const g = view.game, h = g.hand, legal = g.legal, me = view.you.viewSeat;
  const cards = (n) => `${n} carta${n > 1 ? 's' : ''}`;
  if (view.you.canAct && legal) {
    if (legal.claim) return `Você pode bater com ${theCard(h.lixo[h.lixo.length - 1])}!`;
    if (legal.pass) return `Escolha ${cards(legal.pass)} para passar a ${nameOf((me + 1) % g.n)}`;
    if (legal.play) return `${h.again ? 'Jogada Dupla!' : 'Sua vez!'} ${myTurn(h, legal, me)}`;
  }
  if (h.pass) {
    const late = h.counts.map((_, i) => i).filter((i) => !h.pass.done.includes(i)).map(nameOf);
    return `Esperando ${and(late)} passar${late.length > 1 ? 'em' : ''} as cartas`;
  }
  if (h.step === 'pick') return `${nameOf(h.turn)} está escolhendo uma carta`;
  return `Vez de ${nameOf(h.turn)}`;
}

function myTurn(h, legal, me) {
  const order = (h.orders.find((o) => o.target === me) || {}).order;
  if (legal.knock) return 'Você pode bater!';
  if (legal.pick) return 'Olhe as 3 cartas e fique com uma';
  if (legal.discard) return Object.values(legal.blocked).includes('ordem') ? 'Por ordem, descarte a carta que comprou' : 'Escolha uma carta para descartar';
  if (h.again) return 'Compre do monte mais uma vez';
  if (!legal.monte) return 'Por ordem, pegue a carta do lixo';
  if (order && order !== 'lixo') return 'Por ordem, compre do monte';
  if (legal.takeDiscard) return 'Compre do monte ou pegue o lixo';
  const why = h.ice ? 'O lixo está congelado: ' : h.soaked ? 'O lixo está encharcado: ' : h.blinded.includes(me) ? 'Você está ofuscado: ' : '';
  return why ? `${why}compre do monte` : 'Compre do monte';
}

// ---------------------------------------------------------------- habilidades
const ORDERED = {
  monte: { chip: 'compra do monte', will: 'compra do monte', ask: 'Compre do monte' },
  lixo: { chip: 'pega do lixo', will: 'tem de pegar a carta do lixo', ask: 'Pegue a carta do lixo' },
  devolver: { chip: 'devolve a carta', will: 'devolve a carta que comprar', ask: 'Devolva a carta que comprar' },
};
export const orderLabel = (id) => ORDERED[id].ask;
/** Em jogo num lugar, para a plaquinha: [{ cls, text, title }]. */
export function effectChips(h, seat, nameOf) {
  const out = [];
  const at = (list) => (list || []).find((x) => x.target === seat);
  const by = (x) => (nameOf(x.by) === 'Você' ? 'sua' : `de ${nameOf(x.by)}`);
  const put = (cls, text, title) => out.push({ cls, text, title });
  const mark = at(h.marks), order = at(h.orders), wet = at(h.wet), read = at(h.watching);
  if (mark) put('marked', '✦ marcado', `Marca da Reverberação ${by(mark)}: o próximo descarte fica reservado para quem marcou`);
  if (order) {
    const oren = order.via === 'persuasao';
    put(oren ? 'ordered.persuaded-order' : 'ordered', `${oren ? '♪' : '⚑'} ${ORDERED[order.order].chip}`, `${oren ? 'Persuasão' : 'Ordem do General'} ${by(order)}: na próxima vez, ${ORDERED[order.order].will}`);
  }
  if (h.blinded.includes(seat)) put('blind', '✸ ofuscado', 'Reflexão: não pega do lixo nem bate com descarte até o fim da próxima vez');
  if (h.mirrors.some((x) => x.seat === seat)) put('mirror', '◇ espelho', 'Espelho das Preces Negadas: o próximo ataque volta para quem lançar');
  if (read) put('mind', '◉ mente lida', `Telepatia ${by(read)}: a mão está sendo vista até o fim da rodada`);
  if (wet) put('wet', '≈ carta molhada', 'Uma carta molhada de cerveja não pode ser descartada');
  if (h.sentinels.includes(seat)) put('seen', '☽ sentinela', 'Sentinela Espectral: um espírito avisa quando um descarte daria a batida a alguém');
  return out;
}

/** Por que a carta de cima do lixo não está livre para todos, ou null. */
export function pileNote(h, me, nameOf) {
  if (h.ice) return 'congelado';
  if (h.soaked) return 'encharcado';
  const r = h.reserved.find((x) => x.card === h.lixo[h.lixo.length - 1]);
  return r ? (r.for === me ? 'só sua' : `só ${nameOf(r.for)}`) : null;
}

/** O que acontece, contado a todos. `u` usou, `t` sofre; `me` = o assento de quem lê. */
function effectOf(ev, u, t, nameOf, me) {
  const mine = t === me;
  const T = mine ? 'você' : nameOf(t), U = u === me ? 'você' : nameOf(u);
  const card = mine ? 'uma carta sua' : `uma carta de ${T}`;
  switch (ev.ability) {
    case 'sentinela': return 'um espírito avisa antes de um descarte perigoso';
    case 'marca': return `o próximo descarte ${mine ? 'seu' : `de ${T}`} fica reservado para ${U}`;
    case 'espelho': return 'o próximo ataque volta para quem lançar';
    case 'reflexao': return `até o fim da próxima vez, ${T} não pega do lixo nem bate com descarte`;
    case 'ordem': case 'persuasao': return `na próxima vez, ${T} ${ORDERED[ev.order].will}`;
    case 'pancada': case 'martelada': return `cada um passa ${ev.count > 1 ? `${ev.count} cartas` : '1 carta'} para o próximo`;
    case 'comer_vira': return 'o lixo sumiu, e o descarte desta vez vai junto';
    case 'manga': return 'escolhe 1 entre 3 cartas do monte';
    case 'maos_fantasmas': return `${card} foi levada, e outra ficou no lugar`;
    case 'substituicao': return `${card} foi trocada`;
    case 'moldar': return 'uma carta da mão virou outra';
    case 'falsificacao': return 'uma carta da mão agora passa por outra';
    case 'extracao': return 'escolhe 1 entre 3 cartas cobertas do lixo';
    case 'gota_fogo': return `${card} virou cinza`;
    case 'relampago': return `todos veem ${and(ev.cards.map(short))} ${mine ? 'da sua mão' : `da mão de ${T}`}`;
    case 'fluxo_gelo': return 'ninguém pega do lixo nem bate com descarte por uma volta';
    case 'molhar_vira': return 'ninguém pega do lixo por uma volta, mas dá para bater com o descarte';
    case 'pancada_rapida': return 'compra e descarta duas vezes nesta vez';
    case 'troca_rapida': return `no lixo, saiu ${short(ev.old)} e entrou ${short(ev.card)}`;
    case 'cerveja': return `${card} ficou molhada: não sai da mão por 2 voltas`;
    case 'telepatia': return `${mine ? 'a sua mão' : `a mão de ${T}`} fica à vista ${u === me ? 'só para você' : `de ${U}`} até o fim da rodada`;
    default: return '';
  }
}

/** O aviso de uma habilidade usada: { text, kind }. `me` = o assento de quem lê (null = quem assiste). */
export function abilityLine(ev, name, nameOf, me) {
  if (ev.reflected) {
    const owner = ev.reflected.by, caster = ev.seat;
    const whose = owner === me ? 'Seu espelho' : `O espelho de ${nameOf(owner)}`;
    return {
      text: `🪞 ${whose} devolveu ${name} para ${caster === me ? 'você' : nameOf(caster)}: ${effectOf(ev, owner, caster, nameOf, me)}.`,
      kind: caster === me ? 'warn' : owner === me ? 'success' : 'info',
    };
  }
  const target = Number.isInteger(ev.target) ? ` em ${ev.target === me ? 'você' : nameOf(ev.target)}` : '';
  return {
    text: `${nameOf(ev.seat)} usou ${name}${target}: ${effectOf(ev, ev.seat, ev.target, nameOf, me)}.`,
    kind: ev.seat === me ? 'success' : ev.target === me && target ? 'warn' : 'info',
  };
}

const she = (id) => id[0] === 'Q';
const art = (id) => `${she(id) ? 'a' : 'o'} ${short(id)}`;
const yours = (id) => `${she(id) ? 'a sua' : 'o seu'} ${short(id)}`;

/** A minha carta que a cerveja molhou. */
export const wetLine = (by, id) => `${by} molhou ${yours(id)} de cerveja: ${she(id) ? 'ela' : 'ele'} não sai da sua mão por 2 voltas.`;

/** O que mudou na minha mão. `ch`: { kind, by, from }; `lost` e `got`: as cartas que saíram e entraram. */
export function changeLine({ kind, by, from }, lost, got) {
  if (!got.length) return null;
  const out = lost[0], came = got[0];
  if (kind === 'passou') return `${from} passou para você: ${and(got.map(short))}.`;
  if (!out) return null;
  if (kind === 'gota_fogo') return `${by} queimou ${yours(out)}. Do monte veio ${art(came)}.`;
  if (kind === 'moldar' || kind === 'falsificacao') return `${art(out).replace(/^./, (c) => c.toUpperCase())} virou ${short(came)}.`;
  if (by === 'Você') return `Você entregou ${art(out)} e levou ${art(came)} de ${from}.`;
  return `${by} levou ${yours(out)} e deixou ${art(came)} no lugar.`;
}

/** As habilidades de um personagem no Pife (a lista vem do servidor). */
export const abilitiesOf = (list, who) => (list || []).filter((a) => a.who.includes(who));

/** Quantas vezes e em que momento. */
export const abilityLimit = (a) => `1 por ${a.per}${a.when === 'compra' ? ', antes de comprar' : ''}`;
