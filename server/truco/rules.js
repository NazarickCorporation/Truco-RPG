'use strict';
/**
 * Convenção de regras do Truco Paulista usada pelo servidor.
 *
 * As variantes regionais ficam isoladas aqui. Cada mesa escolhe UMA variante ao
 * ser criada; a variante é copiada para dentro da partida e não muda até a
 * partida ser reiniciada — nunca se misturam regras durante um jogo.
 *
 * Convenção padrão ("Paulista — Taverna"):
 *  - 40 cartas; vira define a manilha (valor seguinte, circular). Zap > Copas > Espadas > Ouros.
 *  - Mão vale 1. TRUCO (3) → SEIS (6) → NOVE (9) → DOZE (12).
 *    Só quem está na vez pode pedir; a equipe que fez o último aumento aceito não pode aumentar de novo.
 *    Quem corre entrega o valor anterior da mão. Aumentar implica aceitar o pedido anterior.
 *  - Empates ("cangar"):
 *      1ª empatada → quem vencer a 2ª leva; 2ª também empatada → a 3ª decide.
 *      Vencida a 1ª, empate na 2ª ou na 3ª → leva quem venceu a 1ª.
 *      As três empatadas → ninguém pontua (configurável).
 *      Empate entre parceiros conta como vitória da dupla.
 *    Após uma vaza empatada, começa a próxima quem cangou (o último a igualar a maior carta).
 *  - Carta coberta: permitida a partir da 2ª vaza; vale menos que qualquer carta aberta.
 *  - Mão de Onze: a equipe com 11 (e só ela) vê as cartas do parceiro e decide:
 *      jogar (a mão vale 3, sem pedidos de truco) ou correr (adversário ganha 1).
 *  - Mão de Ferro: as duas equipes com 11. Todos jogam às cegas (ninguém vê a própria mão),
 *      sem truco nem carta coberta; quem vencer a mão vence a partida.
 *  - Partida até 12 pontos.
 */

const BASE_RULES = Object.freeze({
  id: 'paulista',
  name: 'Paulista — Taverna (padrão)',
  targetScore: 12,
  betLadder: [1, 3, 6, 9, 12],
  coveredFromTrick: 2,        // 1..3 = a partir de qual vaza pode cobrir; 0 = nunca
  tieNextLeader: 'cangou',    // 'cangou' | 'starter' (quem abriu a vaza empatada)
  allTiedWinner: 'none',      // 'none' | 'mao' (equipe do "mão" leva)
  elevenHandValue: 3,
  elevenRunPoints: 1,
  elevenSeesPartner: true,
  ironHand: true,             // Mão de Ferro às cegas quando ambas têm 11
});

const VARIANTS = {
  paulista: BASE_RULES,
  'paulista-mao': Object.freeze({
    ...BASE_RULES,
    id: 'paulista-mao',
    name: 'Paulista — três empates: vence o "mão"',
    allTiedWinner: 'mao',
  }),
  'paulista-aberta': Object.freeze({
    ...BASE_RULES,
    id: 'paulista-aberta',
    name: 'Paulista — sem cartas cobertas',
    coveredFromTrick: 0,
  }),
  'paulista-torna': Object.freeze({
    ...BASE_RULES,
    id: 'paulista-torna',
    name: 'Paulista — após empate, torna quem abriu',
    tieNextLeader: 'starter',
  }),
};

function getRules(id) {
  return VARIANTS[id] || BASE_RULES;
}

function listVariants() {
  return Object.values(VARIANTS).map((r) => ({ id: r.id, name: r.name }));
}

function nextBetValue(rules, value) {
  const i = rules.betLadder.indexOf(value);
  if (i < 0 || i >= rules.betLadder.length - 1) return null;
  return rules.betLadder[i + 1];
}

const BET_NAMES = { 3: 'TRUCO', 6: 'SEIS', 9: 'NOVE', 12: 'DOZE' };

module.exports = { BASE_RULES, VARIANTS, getRules, listVariants, nextBetValue, BET_NAMES };
