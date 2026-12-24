'use strict';
/**
 * Falas dos bots no Pife. O que não fala de truco (conversa de mesa, fim de partida, habilidades) vem das
 * falas de sempre; o resto é próprio daqui. Nenhuma fala depende das cartas na mão: bot não dá pista.
 *   took: alguém pegou do lixo a carta que ele descartou · winHand: bateu · winOut: bateu fora da vez
 *   use_x: usou a habilidade x · abShown: cartas reveladas pelo Relâmpago · abIce: lixo congelado
 */
const { PHRASES } = require('../ai/personalities');

const OWN = {
  brena: {
    greet: ['Sentem-se! No Pife também é a Brena quem dá as cartas!', 'Nove cartas pra cada um e juízo pra ninguém!'],
    took: ['Ei! Esse lixo era só pra enfeitar!', 'Pegou, é? Essa vai pra sua conta!'],
    winHand: ['BATI! Pode servir a rodada!', 'Três jogos na mesa, meu bem!'],
    winOut: ['Opa! Essa carta é minha. BATI!', 'Largou justo a minha? Obrigada, querido!'],
  },
  tovin: {
    greet: ['Bem-vindos! Hoje o prato do dia é derrota!', 'Opa! Deixa eu largar a bandeja e comprar umas cartas!'],
    took: ['Ih, dei de bandeja!', 'Servi a carta certa pra pessoa errada...'],
    winHand: ['BATI! Saiu do forno agora!', 'Mesa posta: três jogos completos!'],
    winOut: ['Não joga fora que eu aproveito! BATI!', 'Sobra de mesa também mata a fome. BATI!'],
    winMatch: ['Ganhei! Hidromel pra todo mundo... por conta de vocês!'],
  },
  oren: {
    greet: ['Sentem-se. No Pife, paciência vale mais que sorte.', 'Vamos ver do que vocês são feitos.'],
    took: ['Interessante. Vou me lembrar disso.', 'Hm. Agora sei o que você procura.'],
    winHand: ['Bati. Sem pressa.', 'Três jogos. Como tinha de ser.'],
    winOut: ['Essa eu estava esperando. Bati.', 'Obrigado pela carta. Bati.'],
  },
  leni: {
    greet: ['Nome, mesa e nove cartas. Anotado no livro.', 'Boa noite. Tudo o que acontecer aqui vai para o registro.'],
    took: ['Registrado: levou a carta que eu descartei.', 'Anotei essa. Não vai se repetir.'],
    winHand: ['Três jogos, conferidos e assinados. Bati.', 'A conta fechou. Bati.'],
    winOut: ['Essa carta consta no meu livro. Bati.', 'Descarte recebido e lançado. Bati!'],
  },
  dalia: {
    greet: ['Sentem-se pertinho... eu não mordo. Muito.', 'Nove cartas, queridos. Qual delas vocês vão me dar?'],
    took: ['Gostou do presente?', 'Ora... e eu que joguei essa fora.'],
    winHand: ['E... voilà! Bati, queridos.', 'Três jogos. E quase nenhum truque, eu juro.'],
    winOut: ['Largou bem na minha mão. Bati!', 'Que gentileza, era essa mesma! Bati.'],
  },
  dara: {
    greet: ['Sentem! Hoje eu forjo três jogos em cada rodada!', 'Quem perder carrega o carvão amanhã!'],
    took: ['Ô! Devolve que era sucata minha!', 'Pegou meu ferro-velho, foi?'],
    winHand: ['BATI! Ferro quente é assim!', 'Três jogos bem malhados! BATI!'],
    winOut: ['Essa peça encaixa aqui! BATI!', 'Do seu lixo pra minha forja. BATI!'],
  },
  elfo: {
    greet: ['Que a noite nos guie nesta partida.', 'Boa noite, viajantes. As cartas já sussurram.'],
    took: ['Essa carta já não me falava mais nada.', 'Leve. A noite devolve.'],
    winHand: ['As cartas se alinharam. Bati.', 'Três jogos, como as três luas. Bati.'],
    winOut: ['Os espíritos me trouxeram essa carta. Bati.', 'Era essa que eu ouvia chegar. Bati.'],
    winMatch: ['A noite foi minha. Obrigado pela partida.', 'Vitória. Os espíritos agradecem.'],
  },
  guerreiro: {
    greet: ['Escudo erguido, cartas na mão. Vamos lá!', 'Que vença o mais honrado.'],
    took: ['Bom proveito, adversário.', 'Uma carta não ganha a guerra.'],
    winHand: ['Bati! Formação completa!', 'Três jogos lado a lado. Bati!'],
    winOut: ['Abriu a guarda! Bati!', 'Essa brecha eu vi. Bati!'],
    winMatch: ['Vitória honrada!', 'Uma glória conquistada carta a carta!'],
  },
  lupina: {
    greet: ['Auuu! Bora jogar!', 'Cheguei com fome de vitória!'],
    took: ['Ei! Eu ia voltar pra roer esse osso!', 'Grr! Larga a minha carta!'],
    winHand: ['BATI! Auuuu!', 'Três jogos de uma mordida só! BATI!'],
    winOut: ['Farejei essa de longe! BATI!', 'Caiu no chão, é da loba! BATI!'],
  },
  cartomante: {
    greet: ['Senhoras e senhores, nove cartas e muitos truques!', 'O espetáculo vai começar!'],
    took: ['Escolheu a carta que eu deixei escolher.', 'Uma salva de palmas pra quem pegou!'],
    winHand: ['Três jogos num estalar de dedos! Bati!', 'E era esta a sua derrota? Bati!'],
    winOut: ['Era esta a minha carta! Bati!', 'Do lixo ao espetáculo! Bati!'],
  },
  andarilho: {
    greet: ['...', 'Joguem.'],
    took: ['Notei.', 'Hm.'],
    winHand: ['Bati.', 'Acabou.'],
    winOut: ['Minha. Bati.', 'Obrigado. Bati.'],
  },
  maga: {
    greet: ['Elsa Sylwood. Lembrem-se do nome.', 'Nove cartas cada um. Por enquanto, inteiras.'],
    took: ['Pegou minhas cinzas? Fique com elas.', 'Cuidado, essa ainda está quente.'],
    winHand: ['Bati! Faísca, chama e incêndio!', 'Três jogos em chamas. Bati!'],
    winOut: ['Essa faísca era minha! Bati!', 'Jogou lenha na minha fogueira. Bati!'],
  },
  berserk: {
    greet: ['Rápido! Compra e descarta!', 'Reina Kurasaki. Não pisca.'],
    took: ['Tsc! Pegou rápido.', 'Ei! Eu nem olhei direito!'],
    winHand: ['BATI! Nem deu tempo, né?', 'Três jogos. Rápido assim. BATI!'],
    winOut: ['Peguei antes de cair! BATI!', 'Piscou, perdeu! BATI!'],
  },
};

// Falas das habilidades cujo efeito no Pife é outro (as demais são as de sempre).
const ABILITY = {
  leni: {
    abMirror: ['Espelho encantado não consta no regulamento.', 'Um espelho. Vou anotar o reflexo.'],
  },
  brena: {
    use_molhar_vira: ['Opa! Derramei no lixo. Que pena!', 'Um brinde ao lixo! Ficou encharcado!', 'Quem quiser carta daí, vai ter que torcer!'],
    abVira: ['Ué, não era essa carta que estava em cima!', 'Que loba ligeira! Trocou bem debaixo do meu nariz!'],
    abMirror: ['Espelho na minha taverna? Quem vai limpar isso?', 'Um espelho... e nem assim eu fico mais bonita!'],
    abShown: ['Ei! Isso é espiar a cozinha dos outros!', 'Raio dentro da taverna? E ainda mostra as minhas cartas!'],
    abIce: ['Congelou o lixo? Quem vai descongelar isso?!', 'Gelo eu só quero no balde, maga!'],
  },
  tovin: {
    abMirror: ['Uau, um espelho flutuando! Dá pra ver minha cara de susto!', 'Dois de mim? Que confusão!'],
    abShown: ['Ai! Todo mundo viu? Todo mundo viu.', 'Lá se foi o segredo da minha cozinha!'],
    abIce: ['O lixo virou picolé!', 'Escorreguei só de olhar!'],
  },
  oren: {
    abVira: ['Trocou a de cima. Refaço as contas.'],
    abMirror: ['Um reflexo, um aviso.'],
    abReflected: ['Erro meu: esqueci do espelho.'],
    abShown: ['Agora todos sabem duas. Faltam sete.', 'Vista à vontade. Já mudei de plano.'],
    abIce: ['Gelo no lixo. Compro do monte, então.', 'Uma volta no frio. Eu espero.'],
  },
  dalia: {
    abMirror: ['Um espelho! Finalmente uma plateia à minha altura.', 'Que truque bonito. Quase tão bom quanto os meus.'],
    abShown: ['Que indelicadeza, mostrar o que uma dama esconde!', 'Luz demais estraga qualquer truque.'],
    abIce: ['Brrr. Eu não vim vestida para isso.', 'Frio e sem graça. O lixo, não você, querida.'],
  },
  dara: {
    use_martelada: ['MARTELADA! Passa uma pro lado!', 'PAM! Cada um larga uma!', 'Mais uma! Essa mesa não vai sobrar!'],
    abVira: ['Ei! Quem mexeu no lixo?', 'Rápida feito faísca! Mas eu vi, hein!'],
    abShown: ['Ô! Para de alumiar as minhas cartas!', 'Todo mundo viu? Então vou no braço mesmo!'],
    abIce: ['Gelo? Traz pra forja que eu derreto!', 'Lixo congelado! Me dá o martelo!'],
  },
  elfo: {
    use_marca: ['Sua alma agora carrega minha marca.', 'O que você largar virá até mim.'],
    abShown: ['O raio mostra o que a noite guardava.'],
    abIce: ['Até o inverno respeita a sua vez, maga.'],
  },
  guerreiro: {
    abShown: ['Lutar de cartas abertas? Que seja.'],
    abIce: ['Um general espera o degelo.'],
  },
  lupina: {
    use_pancada: ['PANCADA! Passa duas pra frente!', 'Bati na mesa! Auuu! Todo mundo passa!', 'Bagunça na mesa!'],
    use_comer_vira: ['Nhac! Comi o lixo todo!', 'Tava com fome! Não sobrou nem o osso!', 'Hmm, papel com tinta... delícia!'],
    abShown: ['Grrr! Para de olhar as minhas cartas!'],
    abIce: ['Brrr! Quem congelou o meu lanche?!'],
  },
  cartomante: {
    abShown: ['Ei! Mágico não mostra o truque antes da hora!'],
    abIce: ['Congelado? Isso atrapalha o número!'],
  },
  andarilho: {
    abShown: ['Luz. Que incômodo.'],
    abIce: ['O frio não me alcança.'],
  },
  maga: {
    abShown: ['Meu próprio raio? Que ousadia.'],
    abIce: ['Gelo? Eu faço melhor.'],
  },
  berserk: {
    use_pancada_rapida: ['Uma só? Eu jogo duas!', 'De novo! Sou rápida demais!', 'Pisca aí. Joguei outra.'],
    use_troca_rapida: ['Troca Rápida!', 'Essa de cima? Era. Não é mais!', 'Rápida feito vento!'],
    abShown: ['Tsc! Olharam, foi? Já troquei de plano.'],
    abIce: ['Gelo? Eu odeio esperar!'],
  },
};

const SHARED = ['loseHand', 'winMatch', 'loseMatch', 'idle'];
const FROM_TRUCO = /^(use_|subst|ab[A-Z])/;
// falas de habilidade que só fazem sentido no Truco ficam de fora (e lá os espelhos são quatro)
const TRUCO_ONLY = /truco|\bviras?\b|manilha|parceir|equipe|quarenta|mistur|embaralh|em dobro|ecoar|blefe|correr|a menos|sta mão|numa mão|ninguém podia jogar|espelhos|quatro/i;
const useful = (lines) => lines.filter((l) => !TRUCO_ONLY.test(l));

const PIFE_PHRASES = Object.fromEntries(Object.entries(OWN).map(([id, own]) => [id, {
  ...Object.fromEntries(SHARED.map((k) => [k, PHRASES[id][k]])),
  ...Object.fromEntries(Object.entries(PHRASES[id]).filter(([k]) => FROM_TRUCO.test(k)).map(([k, lines]) => [k, useful(lines)])),
  ...own,
  ...ABILITY[id],
}]));

module.exports = { PIFE_PHRASES };
