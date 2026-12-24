// Os jogos da taverna: nomes e rótulos usados no lobby, no painel e na mesa.
export const GAMES = {
  truco: { id: 'truco', name: 'Truco', desc: 'Truco Paulista, um contra um ou em duplas, com as habilidades de cada aventureiro.', seats: '2 ou 4 jogadores' },
  pife: { id: 'pife', name: 'Pife', desc: 'Junte três jogos de três cartas antes dos outros e bata. Cada um por si.', seats: '2 a 6 jogadores' },
};

/** Jogo de uma mesa (sem essa informação, é Truco). */
export const gameOf = (t) => (t && GAMES[t.gameType] ? t.gameType : 'truco');

export const modeLabel = (t) => (gameOf(t) === 'pife' ? `${t.n} lugares` : t.mode);

/** Placar de uma mesa em uma linha. */
export function scoreLabel(t) {
  if (gameOf(t) !== 'pife') return `Placar ${t.score[0]} × ${t.score[1]}`;
  const top = Math.max(...t.score);
  if (!top) return 'Ninguém bateu ainda';
  // t.names: quem jogou a partida que acabou (pode já ter saído do lugar)
  const lead = t.seats.map((s, i) => (t.names && t.names[i]) || s.name || `Lugar ${i + 1}`).filter((_, i) => t.score[i] === top);
  return `Na frente: ${lead.length > 1 ? `${lead.slice(0, -1).join(', ')} e ${lead[lead.length - 1]}` : lead[0]} (${top})`;
}
