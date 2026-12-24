// A mão do Pife: ordem escolhida pelo jogador e lugar de cada carta na tela (sem DOM).

const RATIO = 186 / 132; // altura ÷ largura das cartas

/** Ordem do jogador com as cartas que ele tem agora: as que saíram somem, as novas entram no fim. */
export function mergeOrder(order, cards) {
  const has = new Set(cards);
  const kept = order.filter((id) => has.has(id));
  const known = new Set(kept);
  return [...kept, ...cards.filter((id) => !known.has(id))];
}

/** Outra mão, e não a mesma depois de algumas compras e descartes. */
export function isNewHand(order, cards) {
  return cards.length > 0 && order.filter((id) => cards.includes(id)).length * 2 < Math.max(1, order.length);
}

/**
 * Carta levantada depois de uma atualização da mesa. had/has: podia/pode descartar.
 * Ao chegar a hora do descarte ela baixa: assim descartar sempre pede dois toques nessa hora.
 */
export function keepPicked(picked, cards, had, has) {
  return cards.includes(picked) && !(has && !had) ? picked : null;
}

/** Leva uma carta para a posição `to` (contada já sem ela). */
export function moveCard(order, id, to) {
  if (!order.includes(id)) return order.slice();
  const out = order.filter((x) => x !== id);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, id);
  return out;
}

/**
 * Tamanho das cartas e lugar de cada uma para n cartas numa janela vw × vh.
 * Celular em pé: duas fileiras, seis em cima, para nenhum jogo de três ficar partido.
 */
export function layoutHand(n, vw, vh) {
  const phone = vw <= 600, low = !phone && vh <= 520;
  const width = Math.round(phone ? vw - 16 : low ? vw - 290 : vw <= 924 ? vw - 24 : Math.min(780, vw - 540));
  const cw = Math.round(phone ? Math.min(vw * 0.235, vh * 0.125, 112) : low ? vh * 0.24 : Math.min(124, vh * 0.18, width * 0.235));
  const ch = Math.round(cw * RATIO);
  const perRow = phone && n > 6 ? 6 : Math.max(1, n);
  const rows = Math.ceil(n / perRow);
  // leque: só com uma fileira
  const tilt = rows > 1 ? 0 : Math.min(3, (low ? 9 : 13) / Math.max(1, n - 1));
  const lean = ch * Math.sin(tilt * (n - 1) / 2 * Math.PI / 180); // quanto o canto de cima da carta da ponta sai para o lado
  const step = Math.min(cw * (rows > 1 ? 0.75 : 0.86), perRow > 1 ? (width - cw - 2 * lean) / (perRow - 1) : 0);
  const rowH = Math.round(ch * 0.6);
  const sag = rows > 1 ? 0 : Math.min(1.1, 22 / Math.max(1, ((n - 1) / 2) ** 2));
  const slots = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, n - row * perRow);
    const off = (i % perRow) - (inRow - 1) / 2;
    return { row, x: width / 2 + off * step - cw / 2, y: row * rowH + off * off * sag, rot: off * tilt };
  });
  return { cw, ch, width, height: (rows - 1) * rowH + ch, rows, slots };
}

/** Lugar mais perto do ponto (x, y) da mão, onde a carta arrastada entra. */
export function slotAt(layout, x, y) {
  const { slots, cw, ch } = layout;
  let best = 0, dist = Infinity;
  slots.forEach((s, i) => {
    // primeiro a fileira, depois o lugar nela
    const d = Math.abs(s.x + cw / 2 - x) + (layout.rows > 1 ? Math.abs(s.y + ch / 2 - y) * 4 : 0);
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}

/** Cartas escolhidas para passar: o toque põe ou tira; passando do número pedido, sai a mais antiga. */
export function toggleChosen(chosen, id, count) {
  if (chosen.includes(id)) return chosen.filter((c) => c !== id);
  return [...chosen, id].slice(-count);
}
