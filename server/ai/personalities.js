'use strict';
/**
 * Personagens da taverna (NPCs) e seus traços de jogo.
 *  aggression: reduz o limiar para pedir/aceitar (ousadia)
 *  bluff:      chance base de blefar com mão fraca
 *  caution:    aumenta o limiar quando há risco de perder a partida
 *  variance:   imprevisibilidade (ruído nas decisões)
 *  chattiness: frequência de falas
 *  readsOpponents: usa o histórico de blefes dos adversários mesmo fora do Difícil
 */
const BOTS = {
  brena: {
    id: 'brena', name: 'Brena', title: 'A Taverneira',
    aggression: 0.12, bluff: 0.26, caution: -0.04, variance: 0.05, chattiness: 0.8,
    theatrical: true, readsOpponents: false,
  },
  oren: {
    id: 'oren', name: 'Oren', title: 'O Garçom',
    aggression: 0.04, bluff: 0.17, caution: 0.0, variance: 0.15, chattiness: 0.7,
    theatrical: false, readsOpponents: false,
  },
  leni: {
    id: 'leni', name: 'Leni', title: 'O Taverneiro',
    aggression: -0.05, bluff: 0.06, caution: 0.07, variance: 0.02, chattiness: 0.5,
    theatrical: false, readsOpponents: true,
  },
};

const DIFFICULTIES = {
  easy: { id: 'easy', label: 'Fácil', samples: 24, noise: 0.16, bluffMul: 0.6, gullible: 0.16, modelOpponents: false, play: 'simple' },
  normal: { id: 'normal', label: 'Normal', samples: 80, noise: 0.06, bluffMul: 1.0, gullible: 0.05, modelOpponents: false, play: 'heuristic' },
  hard: { id: 'hard', label: 'Difícil', samples: 260, noise: 0.015, bluffMul: 1.1, gullible: 0, modelOpponents: true, play: 'montecarlo' },
};

const PHRASES = {
  brena: {
    greet: ['Sentem-se, forasteiros! Aqui quem perde paga a rodada!', 'Mais uma partida? Adoro tirar moedas de aventureiros!', 'Embaralhei com carinho... pra vocês perderem com estilo!'],
    truco: ['TRUCO, meu bem! Vai encarar?', 'Pede a conta ou aceita o TRUCO?', 'TRUCO! E não me olha com essa cara!', 'Ai, ai... TRUCO! Quero ver tremer!'],
    six: ['SEIS! A taverna inteira tá olhando, hein!', 'SEIS! Ninguém foge da Brena!'],
    nine: ['NOVE! Agora a coisa ficou quente!', 'NOVE, e eu nem suei ainda!'],
    twelve: ['DOZE! Tudo ou nada, querido!', 'DOZE! Que os deuses da cerveja me ouçam!'],
    accept: ['Aceito! Achou que eu ia correr?', 'Desce essa carta, valentão!', 'Aceito, e já pode ir pegando a carteira!'],
    raise: ['Aceito e aumento! Hahaha!', 'Truco é pouco pra mim!'],
    run: ['Hmpf... dessa vez eu deixo passar.', 'Corro, mas vou lembrar da sua cara!', 'Tá bom, leva esse ponto e não se acostuma.'],
    opponentRuns: ['Vai correr agora? Que decepção!', 'Correu! Eu sabia que tinha medo de mim!', 'Fugiu feito rato do porão!'],
    winTrick: ['Essa é minha!', 'Hah! Toma essa!', 'Pode recolher, essa vaza é da casa!'],
    loseTrick: ['Sorte de principiante...', 'Aproveita enquanto dura!'],
    winHand: ['Mais uma pra conta da Brena!', 'Serve mais uma rodada, que eu tô ganhando!', 'Hahaha! Quem manda aqui sou eu!'],
    loseHand: ['Grr! Essa doeu.', 'Tá, tá... a próxima é minha.', 'Quem embaralhou essa porcaria?'],
    winMatch: ['VITÓRIA! A cerveja é por conta de vocês!', 'Ninguém vence a Brena na própria taverna!'],
    loseMatch: ['Hmpf! Revanche! Agora!', 'Vocês tiveram sorte... muita sorte.'],
    manilha: ['ZAP na mesa! Chora!', 'Olha a manilha, olha a manilha!'],
    elevenPlay: ['Mão de onze? Eu jogo de olhos fechados!'],
    elevenRun: ['Melhor não arriscar... dessa vez.'],
    iron: ['Mão de ferro! Que a sorte esteja do meu lado!'],
    idle: ['Alguém quer mais cerveja?', 'Joga logo que o barril tá esvaziando!', 'Vai pensar até o amanhecer?'],
    partnerWin: ['Isso, parceiro! Assim que eu gosto!'],
  },
  oren: {
    greet: ['Bem-vindos! Hoje o prato do dia é derrota!', 'Opa! Deixa eu largar a bandeja e jogar umas!', 'Truco e frango assado: combinação perfeita!'],
    truco: ['TRUCO! Essa mão tá melhor que o jantar de hoje!', 'TRUCO! Saindo quentinho da cozinha!', 'Pediu frango? Toma um TRUCO!', 'TRUCO, freguês!'],
    six: ['SEIS! Com batatas de acompanhamento!', 'SEIS! A casa recomenda!'],
    nine: ['NOVE! Isso tá mais apimentado que o ensopado!'],
    twelve: ['DOZE! Fecha a conta, garçom! Ah, sou eu!'],
    accept: ['Aceito! Mesa servida!', 'Bora! Pode trazer!', 'Aceito, e capricha no tempero!'],
    raise: ['Aceito e ainda aumento! Gorjeta extra!', 'Aumenta que é por conta da casa!'],
    run: ['Vou nessa... a cozinha tá me chamando!', 'Corro! Mas é só porque esqueci o forno ligado.'],
    opponentRuns: ['Saiu sem pagar a conta!', 'Correu? A comida nem esfriou!'],
    winTrick: ['Mais uma pro cardápio!', 'Hehe! Servido!', 'Saiu do forno agora!'],
    loseTrick: ['Ops, deixei cair a bandeja.', 'Essa passou do ponto...'],
    winHand: ['Essa mão tá melhor que o jantar de hoje!', 'Hahaha! Gorjeta pra mim!', 'Pedido entregue!'],
    loseHand: ['Queimei o assado...', 'Ih, essa foi pro lixo.'],
    winMatch: ['Ganhamos! Rodada de hidromel pra todo mundo... menos pra vocês!'],
    loseMatch: ['Tudo bem, eu lavo a louça...', 'Ganharam, mas a sobremesa é minha!'],
    manilha: ['Olha o tempero especial!', 'Manilha fresquinha!'],
    elevenPlay: ['Mão de onze? Vamos servir!'],
    elevenRun: ['Essa receita não deu certo... corro.'],
    iron: ['Mão de ferro! Fechem os olhos e rezem!'],
    idle: ['Alguém viu meu pano de prato?', 'Psiu! O cozinheiro tá roubando batata!', 'Tem pão quentinho saindo, hein!'],
    partnerWin: ['Boa, parceiro! Prato cheio!'],
  },
  leni: {
    greet: ['Sentem-se. Aqui as cartas não mentem.', 'Já vi muito aventureiro perder a bolsa nesta mesa.', 'Vamos ver do que vocês são feitos.'],
    truco: ['Truco.', 'Vamos ver se você aguenta: TRUCO.', 'TRUCO. Pense bem antes de responder.'],
    six: ['SEIS. Sem pressa.', 'Seis. Você não vai gostar do final.'],
    nine: ['NOVE. A paciência sempre compensa.'],
    twelve: ['DOZE. Acabou a brincadeira.'],
    accept: ['Já vi esse blefe antes, garoto.', 'Aceito.', 'Mostre o que tem.'],
    raise: ['Aceito. E aumento.', 'Já vi esse blefe antes, garoto. Aumento!'],
    run: ['Sei a hora de recuar.', 'Fica pra próxima.'],
    opponentRuns: ['Sábia decisão.', 'Correr também é estratégia.'],
    winTrick: ['Como previsto.', 'Hm.', 'Paciência.'],
    loseTrick: ['Interessante...', 'Anotado.'],
    winHand: ['Experiência não se compra.', 'Mais uma para a casa.'],
    loseHand: ['Boa mão. Não vai se repetir.', 'Hm. Você aprende rápido.'],
    winMatch: ['A casa sempre vence. Lembrem disso.'],
    loseMatch: ['Bem jogado. A próxima cerveja é minha.', 'Vocês mereceram. Desta vez.'],
    manilha: ['Zap.', 'A carta certa na hora certa.'],
    elevenPlay: ['Mão de onze. Jogamos.'],
    elevenRun: ['Não vale o risco.'],
    iron: ['Mão de ferro. Que a sorte decida.'],
    idle: ['Sem pressa. A taverna fecha tarde.', 'Observe as mãos, não os olhos.', 'Cada carta conta uma história.'],
    partnerWin: ['Bem jogado.'],
  },
};

/** Falas usadas quando um humano é substituído temporariamente pela IA. */
const GENERIC_PHRASES = {
  timeout: ['O tempo acabou! A taverna joga por você.'],
};

module.exports = { BOTS, DIFFICULTIES, PHRASES, GENERIC_PHRASES };
