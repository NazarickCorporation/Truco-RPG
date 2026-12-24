# 🍺 Truco da Taverna

Truco Paulista e, desde a versão 1.24, **Pife**: multiplayer em tempo real, jogado **em primeira pessoa** numa taverna medieval ilustrada em alta resolução.
Você está sentado à mesa de madeira, com suas cartas na mão, olhando para os adversários do outro lado.
Os outros jogadores e os seis bots da casa (Brena, Tovin, Oren, Leni, Dália e Dara) aparecem sentados à mesa. O Mestre também pode sentar os próprios aventureiros (Meia Noite, Seirios, Luci, Kennay, Misumi Makoto, Elsa Sylwood e Reina Kurasaki) como bots.

- Servidor **Node.js puro, sem dependências**: não há nada para baixar além do próprio Node.
- WebSocket próprio (RFC 6455) para o tempo real; os navegadores usam o WebSocket nativo.
- Todas as regras, cartas, pontos, turnos, bots e permissões são decididos **no servidor**.
- Cada aventureiro tem **habilidades especiais** com animação e som próprios (Sentinela Espectral, Marca da Reverberação e Espelho das Preces Negadas; Reflexão e Ordem do General; Pancada e Comer Vira; Carta na Manga e Mãos Fantasmas; Moldar Sombras e Extração Sombria; as três magias da Elsa Sylwood e as duas habilidades da Reina). Os bots também têm habilidades: Dara (Martelada), Tovin (Carta na Manga), Oren (Persuasão e Falsificação), Brena (Jogar Cerveja e Molhar Vira) e Dália (Substituição, Telepatia e Substituição Total). A Leni, a única honesta, não usa truques, mas tem a passiva **Honestidade**: com ela na mesa, nenhuma habilidade funciona. Pancada, Martelada e Carta na Manga, que dependem da sorte, têm **usos por partida** em vez de recarga.
- No Pife, desde a versão 1.25, os mesmos personagens usam habilidades com **efeitos próprios**, feitos para um jogo mais longo (veja "Habilidades no Pife").
- Arte: os personagens enviados (recortados automaticamente e, desde a versão 1.21, com acabamento HD e a luz da taverna) e, desde a versão 1.19, todo o resto em alta resolução: a taverna renderizada com luz e sombras de verdade, a mesa de madeira com textura e brilho, as cartas vetoriais dos dez baralhos, efeitos suaves e a interface com as fontes Cinzel e Alegreya.
- Som: música medieval, burburinho, lareira, madeira rangendo e canecas **sintetizados no navegador** (Web Audio), com volumes separados e botão de silenciar.

---

## 1. Rodar no seu computador

Requisitos: **Node.js 20 ou mais novo** (recomendado 22 LTS). Baixe em <https://nodejs.org>.

```bash
cd truco-da-taverna
npm start
```

Abra **http://localhost:3000**.
Para jogar com o celular na mesma rede Wi-Fi, use o IP do computador, por exemplo `http://192.168.0.10:3000`.

> `npm install` é opcional: o projeto não tem dependências.

### Primeiros passos

1. Na tela inicial, toque em **Acesso do Mestre** e digite a senha inicial: `makhyma`.
2. No **Painel do Mestre**, clique em **+ Criar mesa**: jogo (Truco ou Pife), nome, 1v1 ou 2v2 (no Pife, de 2 a 6 lugares, quantas vitórias valem a partida e com ou sem habilidades), pública ou privada, máximo de humanos, tempo por jogada, variante de regras e bots em cada assento.
3. Outros aparelhos abrem o mesmo endereço, tocam em **Entrar na Taverna**, escolhem o jogo, o nome e o personagem e entram na mesa pelo lobby.
4. Com todos os lugares ocupados, a partida começa sozinha se o "início automático" estiver ligado. Se não estiver, o Mestre clica em **Iniciar**.

**Troque a senha inicial** em *Painel do Mestre → Alterar senha*, ou defina `MASTER_PASSWORD_HASH` (seção 3).

### Atualizando para uma versão nova

1. Pare o servidor antigo: no terminal onde ele está rodando, aperte **Ctrl+C**. Se o servidor antigo continuar rodando, ele segue mostrando a versão antiga.
2. Substitua a pasta pelos arquivos novos. Para manter mesas e senha, copie antes a pasta `data/`.
3. Rode `npm start` de novo e abra o jogo. A versão aparece no rodapé da tela inicial (por exemplo, `versão 1.18.0`).
4. Se o servidor estiver hospedado (Render etc.), envie os arquivos novos e faça um novo deploy.

A partir da versão 1.5.0, o navegador sempre confere se há arquivos novos, e a página se recarrega sozinha quando percebe que o servidor foi atualizado. Se algum aparelho ainda mostrar a versão anterior à 1.5.0, faça uma vez um recarregamento forçado: **Ctrl+F5** no computador, ou feche a aba e abra de novo no celular.

---

## 2. Testes

```bash
npm test        # requer Node 22+ (os testes de integração usam o WebSocket nativo do Node)
```

São 364 testes. Eles cobrem:

| Área | Arquivo |
|---|---|
| Força das cartas, manilhas, vira, sequência circular, embaralhamento | `test/cards.test.js` |
| Distribuição sem duplicatas, vitória das mãos, todos os empates, pontuação, TRUCO/SEIS/NOVE/DOZE, correr, aumentos ilegais, Mão de Onze, Mão de Ferro, cartas cobertas, 1v1 e 2v2, sigilo das cartas, centenas de partidas aleatórias | `test/engine.test.js` |
| IA: só ações legais, sem acesso a cartas ocultas, decisões coerentes, Difícil vence Fácil | `test/ai.test.js` |
| Gráficos: o salão renderizado cobre a janela da câmera, imagens e fontes servidas com o tipo certo, todo baralho tem desenho em alta resolução, sprites dos personagens em WebP HD com transparência e as proporções de sempre, cartas jogadas nítidas e legíveis | `test/graphics.test.js` |
| Habilidades: recarga, uso só na própria vez, alvo em dupla, sigilo da Telepatia, jogada às cegas da Reflexão (inclusive na mão seguinte), Pancada preservando quantidades, Carta na Manga sempre mais forte e vinda do monte, bot ofuscado, Substituição (troca certa, sem troca quando não há carta melhor, alvo em dupla, IA da Dália decidindo só com a própria visão), Moldar Sombras (qualquer carta, validações, cópia que empata com a verdadeira, aura só em jogada aberta, carta forjada acompanhando a Substituição) | `test/abilities.test.js` |
| Habilidades dos bots: quais habilidades cada bot tem, recargas independentes, várias habilidades diferentes na mesma vez (as de recarga uma vez; Pancada e Carta na Manga repetidas na mesma vaza até acabarem os usos), a IA da Dália encadeando Telepatia e Substituição só quando compensa, Persuasão (carta mais forte sai coberta, inclusive na mão seguinte), Jogar Cerveja (carta some sem ser revelada e não volta pelo monte), passe automático de quem fica sem cartas, Telepatia (visão marcada e usada pela IA), Substituição Total (troca completa e bloqueio com quantidades diferentes), Falsificação (cópia dourada), escolhas válidas da IA para cada habilidade e 12 partidas completas com todas as habilidades | `test/bot-abilities.test.js` |
| Honestidade da Leni: com ela na mesa nenhuma habilidade funciona para ninguém (adversários, parceiro e habilidades que só mexem nas próprias cartas), com o motivo certo, efeitos em andamento apagados quando ela chega no meio da mão, habilidades de volta quando ela sai, e partidas inteiras sem nenhuma habilidade | `test/honestidade.test.js` |
| Versos das cartas: cada carta tem o verso de quem a recebeu na distribuição e o leva junto na Pancada (inclusive em Pancadas seguidas), na Substituição e na Substituição Total, até a mesa; Moldar mantém o verso, Carta na Manga traz o do dono, Cerveja tira a carta com o verso; eventos só com versos (nunca cartas); partidas salvas antes disso continuam funcionando | `test/origens.test.js` |
| IA e habilidades alheias: a Dália que lê a mente do Makoto deixa de confiar na vitória com o Moldar Sombras pronto e nunca aumenta nesse caso, quais ameaças a mesa aponta (recarga, usos, vaza, Mão de Ferro, Leni), Cerveja, Persuasão, Falsificação e Substituição baixando a confiança, bots que guardam Pancada e Carta na Manga para a hora certa, e a dificuldade Profissional jogando partidas inteiras | `test/ai-threats.test.js` |
| Elsa Sylwood e Reina Kurasaki: catálogo e usos por partida, cada magia destrói **uma** carta sorteada do alvo sem revelá-la a ninguém, as três magias duas vezes na mesma vez, quem fica sem cartas passa a vez, cópia forjada destruída perde a marca, bloqueio pela Honestidade e pela Mão de Ferro, Pancada Rápida com as mesmas regras da Pancada, Troca Rápida tirando a vira nova do monte (a manilha acompanha, muda o vencedor da vaza em andamento e a carta presa pela Persuasão), estimativas da IA contra essas ameaças e partidas inteiras de estresse | `test/novas-personagens.test.js` |
| Sentinela Espectral revelando as cartas: Meia Noite e o parceiro veem as mãos de todos os adversários (e só delas), os adversários e quem assiste não recebem nenhuma carta, as cartas acompanham as jogadas e somem no fim da mão, 1 contra 1, ofuscado e Mão de Ferro, Telepatia e Sentinela juntas sem repetir, o bot parceiro usando só o que foi mostrado, Honestidade, a comemoração (vitória certa) e o grito, e a análise contando o Moldar Sombras e a Extração Sombria do Makoto | `test/sentinela-visao.test.js` |
| Marca da Reverberação e Espelho das Preces Negadas: a marca pública que atravessa as mãos, uma por dono, o golpe em dobro para cada habilidade com alvo (Mãos Fantasmas roubando duas cartas sem revelá-las, magias, Cerveja, Reflexão em duas jogadas, Persuasão em duas cartas, Telepatia lendo também o parceiro, Substituição duas vezes), nenhum eco de quem não é da equipe; os quatro espelhos devolvendo quatro ataques diferentes e sumindo, ativos entre as mãos, protegendo o parceiro, Substituição Total só anulada, sem pingue-pongue entre espelhos, espelho e marca juntos, Honestidade, a IA não atacando quem tem espelhos; Molhar Vira, rachaduras da Martelada para todos e entre as mãos, Reflexão com recarga de 1 mão | `test/marca-espelho.test.js` |
| IA contra o pedidor compulsivo (pede truco em toda mão), nas dificuldades Difícil e Profissional, sem ameaça e com as habilidades da Elsa, do Kennay e do Makoto: o bot não corre de quase tudo e ganha a maioria das partidas; leitura de blefe pela frequência de pedidos | `test/ia-truco.test.js` |
| Troca Rápida sempre mudando a manilha (400 trocas); Carta na Manga alcançando o Zap que está com o adversário (cópia marcada só para quem puxou, cerca de 1/4 das vezes acima do 3, empate com o verdadeiro na mesma vaza, sem segundo Zap na própria mão, sem Zap sem vira, sem cópia quando o Zap está no monte); Espelho protegendo só ele, só o parceiro ou a mesa (opções, nunca um adversário), mesa protegida contra Pancada, Comer/Molhar/Trocar Vira, Martelada sem rachar, Carta na Manga, Moldar, Falsificação e Extração (a carta escolhida ou a melhor fica mais fraca, sem revelar qual), a própria equipe usando a mesa à vontade, ataques com alvo passando, eco da Marca e mão sem carta mais fraca; Ordem do General: catálogo e recarga igual à da Persuasão, opções por alvo (e por quê), carta forte virada na próxima jogada, aceitar e correr cumpridos sozinhos, pedir truco na vez do alvo (e esperando quando ele não pode pedir), atacar o parceiro gastando a magia do alvo, ajudar com a Carta na Manga e com a Substituição (nunca a um adversário), guardar as habilidades por duas mãos, espelho devolvendo a ordem, eco da Marca valendo em dobro, Leni, IA dando ordens válidas e pedindo truco depois de mandar correr, e partidas inteiras de estresse sem carta repetida além das cópias | `test/ordem-espelho-mesa.test.js` |
| Persuasão com as opções da Ordem do General (1.22): as mesmas sete opções para cada alvo, sem escolha vale a carta virada de sempre, persuadido ainda recebe as outras, aceitar, correr e pedir truco cumpridos sozinhos com "persuadido por", atacar o parceiro e ajudar o Oren gastando a habilidade do alvo, guardar as habilidades com o aviso da Persuasão, espelho devolvendo ao Oren, eco da Marca em dobro, Leni, IA do Oren escolhendo opções válidas e variadas, fala no chat e histórico | `test/persuasao-ordens.test.js` |
| Reflexão sem bloquear habilidades (1.23): ofuscado usa as habilidades e continua ofuscado, Carta na Manga, Mãos Fantasmas e Moldar Sombras às cegas sem revelar qual carta entrou nem onde (e as cartas mudam de lugar), escolha da própria carta só pela posição, e bots ofuscados usando as habilidades que não escolhem carta própria | `test/reflexao-habilidades.test.js` |
| Sentinela Espectral, Mãos Fantasmas e Comer Vira: catálogo e usos por personagem (Pancada 6 com a Luci, Martelada 15 com a Dara, Carta na Manga 4 com o Kennay e 6 com o Tovin), o alerta da sentinela só para quem invocou e o parceiro, análise exata por minimax (inclusive empates e mãos vazias), habilidades dos adversários na conta, duração e recarga, o bot parceiro confiando no grito e ninguém blefando contra a sentinela; roubo de carta sorteada sem revelá-la, 4 usos de uma vez, carta extra que passa de mão sem repetir carta no baralho, até 4 extras, carta que deixa de ser extra, IA jogando com 4 a 7 cartas; mão sem manilha na hora, empates, recarga, vira nova na mão seguinte, as outras habilidades sem manilha, e partidas inteiras de estresse | `test/sentinela-fantasmas-vira.test.js` |
| Extração Sombria: catálogo (6 usos, sem recarga), carta extra copiada de uma carta jogada sem revelar qual, marca de sombra só para quem criou, sorteio primeiro da força e depois da carta (medido em 600 sorteios), cartas viradas e cópias repetidas fora do sorteio, várias extrações na mesma vez e cartas de vazas anteriores, sombra que se desfaz no fim da mão, bloqueios (Leni, Mão de Ferro, pedido pendente), convivência com Mãos Fantasmas, Pancada e Comer Vira, IA e Sentinela contando a ameaça, e partidas inteiras de estresse | `test/extracao-sombria.test.js` |
| Pife, regras: 104 cartas com duas cópias de cada, trincas (naipes diferentes), sequências (ás antes do 2 ou depois do rei), a batida com 9 e com 10 cartas e a organização da mão | `test/pife-regras.test.js` |
| Pife, motor: compra do monte e do lixo, carta que não pode voltar, bater na vez, com o lixo e fora da vez, duas batidas ao mesmo tempo valendo só a primeira, monte refeito, partida até a meta e a visão de cada um sem cartas ocultas | `test/pife-motor.test.js` |
| Pife, IA: bate sempre que pode, pega do lixo o que fecha jogo, não desmancha jogo pronto, conta as cartas que já saíram, Difícil ganha mais que Fácil e partidas inteiras de 2 a 6 bots | `test/pife-ia.test.js` |
| Pife, mesa pelo servidor real: só o Mestre cria (2 a 6 lugares), mensagens de um jogo recusadas no outro, cartas ocultas na rede, espectadores, tempo esgotado, saída no meio da vez, Mestre assumindo bot, mesas de Truco antigas e mesas de Pife salvas | `test/pife-mesa.test.js` |
| Pife, cartas: contornos, nomes e desenho dos naipes do 8, 9 e 10, simétricos e sem se encostarem; o Truco continua com 40 cartas | `test/pife-cartas.test.js` |
| Pife, tela: a mão cabe em 16 tamanhos de tela, arrastar para um lugar, assentos sem rostos cobertos de 2 a 6 jogadores e os textos da mesa | `test/pife-tela.test.js` |
| Pife, efeitos das habilidades no motor: lixo congelado, encharcado e reservado, ordens, carta molhada, jogada dupla, passar cartas ao mesmo tempo, escolher 1 de 3, sempre uma jogada possível e nenhuma carta perdida ou repetida | `test/pife-efeitos.test.js` |
| Pife, regras das 23 habilidades: quem tem cada uma, quando vale, 1 uso por rodada ou partida, um ataque por volta, espelho, Leni e o que cada um pode ver | `test/pife-habilidades.test.js` |
| Pife, bots com habilidades: só com a própria visão, sem travar e partidas inteiras | `test/pife-ia-habilidades.test.js` |
| Pife, habilidades pelo servidor real: mesa com e sem elas, nada oculto na rede, saída e piloto automático no meio de uma escolha, mesas da 1.24 e reinício | `test/pife-mesa-habilidades.test.js` |
| Pife, habilidades na tela: botões, avisos, marcas nas cartas e os textos de cada efeito | `test/pife-tela-habilidades.test.js` |
| Servidor real via WebSocket: só o Mestre cria mesas, bloqueio de ações administrativas, limite de tentativas de senha, entrada nos assentos (inclusive disputa simultânea), espectadores, senha de mesa, partidas 1v1 e 2v2, cartas ocultas na rede, ações duplicadas, reconexão, controle manual de bot pelo Mestre, chat/anti-spam/silenciar, recuperação após reinício, habilidades pela rede sem vazar cartas, Dália usando a Substituição sozinha e pelo Mestre (com várias habilidades na mão do Mestre), mesa só de bots com habilidades indo até o fim, personagens jogáveis sentados como bots (catálogo e partida inteira com as habilidades deles), Mestre sentado que passa o lugar para a IA, assume um bot, troca para outro e volta ao próprio lugar, Makoto, Seirios e Meia Noite pela rede (fala da Extração Sombria e da ordem no chat, ordem escolhida e validada, corrida cumprida por ordem com o placar, espelhos protegendo a mesa contra a Pancada da Luci), Honestidade da Leni pela rede (inclusive o Mestre trocando um bot por ela no meio da mão), mesa só de bots com a Leni sem nenhuma habilidade, Misumi Makoto moldando uma carta sem vazar para o adversário, modo espectador (mesa inteira com as cartas de todos, perspectiva de cada jogador, nada disso para quem está sentado, mesa de cartas fechadas, Mestre sempre vendo, Mestre que assume um bot vendo só aquele assento), plateia entrando e saindo no meio da vez de um bot sem travar a mesa nem cancelar o relógio do jogador | `test/integration.test.js` |

---

## 3. Configuração (variáveis de ambiente)

Copie `.env.example` para `.env` ou cadastre as variáveis no painel da hospedagem.

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | `3000` | Porta HTTP (Render/Railway definem sozinhos). |
| `MASTER_PASSWORD_HASH` | hash da senha inicial | Hash **scrypt** da senha do Mestre. |
| `MASTER_PASSWORD` | — | Alternativa em texto puro, convertida em hash ao iniciar. Prefira o hash. |
| `DATA_DIR` | `data` | Pasta onde mesas, partidas, jogadores e sessões são salvos. |
| `ALLOWED_ORIGINS` | — | Lista de origens aceitas no WebSocket, ex.: `https://meu-truco.onrender.com`. |
| `TRUST_PROXY` | `true` | Usa `X-Forwarded-For` (atrás de proxy) para limitar tentativas de login por IP. |
| `BOT_DELAY_MS` / `HAND_PAUSE_MS` | `1100` / `3200` | Ritmo dos bots e pausa entre mãos. |
| `PERSIST` | `true` | `false` desliga o salvamento em disco. |

### Senha do Mestre

- A senha **nunca** vai para o JavaScript do navegador: o servidor compara com o hash em tempo constante.
- Gerar um hash novo:
  ```bash
  npm run hash-password -- "MinhaNovaSenha!2027"
  ```
  Cole o resultado em `MASTER_PASSWORD_HASH`. No terminal, use aspas simples, porque o hash contém `$`.
- Ordem de prioridade: senha trocada pelo painel (`DATA_DIR/master.json`) → `MASTER_PASSWORD_HASH` → `MASTER_PASSWORD` → senha inicial.
- Cinco erros seguidos bloqueiam o IP por 10 minutos. As sessões de Mestre expiram em 12 horas e caem todas quando a senha é trocada.

---

## 4. Publicar na internet

O jogo é **um único processo Node** que serve a página e o WebSocket no mesmo endereço.
Em HTTPS, o navegador usa `wss://` sozinho. **Rode uma única instância**: o estado das partidas fica na memória desse processo, que também grava em disco.

### Render (recomendado)

1. Envie a pasta para um repositório no GitHub.
2. No Render, escolha **New → Web Service**. Configure:
   - Runtime **Node**, Build `npm install`, Start `npm start`
   - Health check: `/healthz`
   - Variáveis: `NODE_VERSION=22` e `MASTER_PASSWORD_HASH=...`
3. Para guardar mesas entre reinícios, adicione um **Disk** montado em `/var/data` e defina `DATA_DIR=/var/data`. O arquivo `render.yaml` já traz tudo isso: use **New → Blueprint**.

> **Plano grátis do Render:** o serviço "dorme" após cerca de 15 minutos sem acesso. A primeira visita depois disso demora uns 30 a 60 segundos, e o disco persistente não está disponível nesse plano. Sem disco, as mesas e a senha trocada pelo painel somem a cada novo deploy ou reinício. Por isso, nesse caso, defina a senha por `MASTER_PASSWORD_HASH`. Para uma taverna sempre aberta, use um plano pago (Starter) com disco.

### Railway

1. **New Project → Deploy from GitHub repo**. O Railway detecta o Node e roda `npm start`.
2. Em *Variables*, defina `MASTER_PASSWORD_HASH`. Crie um **Volume** montado em `/data` e defina `DATA_DIR=/data`.
3. Em *Settings → Networking*, gere um domínio público.

### VPS / Docker

```bash
docker build -t truco-da-taverna .
docker run -d --name taverna -p 80:3000 -v taverna-dados:/data \
  -e MASTER_PASSWORD_HASH='scrypt$...' truco-da-taverna
```

Sem Docker, use `pm2 start server/index.js --name taverna`. Atrás do Nginx, encaminhe também o WebSocket (`Upgrade`/`Connection`) para a porta 3000.

**O que precisa ficar ligado:** apenas o processo Node. Não há banco de dados nem serviço externo.

---

## 5. Como funciona o jogo

### Telas
- **Início:** Entrar na Taverna, Como Jogar, Configurações e Acesso do Mestre.
- **Escolha do jogo** (1.24): depois de Entrar na Taverna, Truco ou Pife, com quantas mesas cada um tem.
- **Seleção:** nome (obrigatório) e um dos sete avatares: Meia Noite (Mago Élfico), Seirios (Guerreiro Blindado), Luci (Guerreira Lupina), Kennay (Mago das Cartas), Misumi Makoto (Andarilho das Sombras), Elsa Sylwood (Maga da Destruição) e Reina Kurasaki (Berserk Velocista). Cada cartão mostra as habilidades (com a recarga ou os usos por partida) e uma prévia do baralho do avatar. No Pife os personagens e os baralhos são os mesmos, e as habilidades não aparecem porque ainda não existem nesse jogo.
- **Lobby:** as mesas do jogo escolhido, com duas abas para passar de um jogo ao outro.

### Baralhos personalizados
Cada avatar humano joga com um baralho próprio, e dois bots também têm o seu (Dália e Oren). Todos na mesa veem as cartas e os versos de cada jogador no estilo dele. Desde a versão 1.24, cada um dos dez baralhos tem também o 8, o 9 e o 10, usados no Pife. Os outros bots e a vira usam o baralho clássico da taverna.

| Avatar | Baralho |
|---|---|
| Meia Noite | **Madeira encantada:** cartas de madeira com as inscrições brilhando como magia da natureza, na cor do naipe (Paus verde, Copas rosa, Ouros dourado, Espadas azul). Na mão, o brilho pulsa. |
| Seirios | **Rústico de campanha:** papel envelhecido, tinta desbotada e falhada, vinco de dobra, arranhões, marca de caneca e bordas lascadas. |
| Luci | **Marcado de sangue:** cartas comuns bem manchadas (encharcado num canto, respingos, escorridos e um arrasto), pintadas em textura suave de alta resolução. Os índices dos cantos ficam por cima, com contorno claro, para a leitura continuar fácil. |
| Misumi Makoto | **Tecidas de sombra:** cartas feitas de escuridão viva. Fumaça violeta gira no breu, as bordas se desfazem em fiapos e as inscrições brilham pálidas (carmim nos naipes vermelhos, lavanda nos pretos). O verso tem uma lua crescente num redemoinho de fumaça. Na mão, as cartas respiram uma aura escura e soltam fumaça pelo topo. |
| Dália (bot) | **Arcano violeta:** veludo roxo-escuro atravessado por filamentos de energia violeta, borda luminosa e gemas nos cantos; as inscrições brilham em lilás e rosa. O verso tem uma dália de luz dentro de um círculo de runas. Na mão (quando o Mestre a controla), as cartas pulsam e soltam faíscas. |
| Oren (bot) | **Reserva do taverneiro:** o baralho de luxo da casa. Linho marfim com filete de ouro, moldura carmim interrompida nos cantos, losangos dourados nas laterais e inscrições em carmim, ébano e ouro. O verso é damasco bordô com moldura dupla dourada e um medalhão com o cervo da taverna. Na mão, um brilho de ouro corre pela carta. |
| Kennay | **Lâminas de aço:** cartas de metal escovado com desenhos coloridos gravados, bordas retas afiadas como fio de faca (com bisel) e pontas chanfradas. Na mão, um reflexo percorre a lâmina. |
| Elsa Sylwood | **Tríade elemental:** páginas de grimório verde-musgo (a cor do capuz dela), com a borda indo do laranja do fogo ao roxo do raio e ao azul do gelo. Cada naipe é um elemento: Copas arde em fogo, Ouros em brasa dourada, Espadas é de gelo e Paus estala em relâmpago, e o fundo acompanha (calor subindo, geada nos cantos ou filetes de raio). O verso tem o orbe azul do cajado cercado pela chama, pelo raio e pelo floco de gelo. Na mão, cada carta brilha na cor do seu elemento. |
| Reina Kurasaki | **Aço da alcateia:** couro azul-noite numa moldura de aço com bisel e rebites, tufos de pelo junto às bordas, três marcas de garra e riscos de velocidade. As inscrições são prata fria (naipes pretos) e carmim (naipes vermelhos) e deixam um vulto para a direita, como se a carta ainda estivesse em movimento. O verso tem a cabeça de uma loba de olhos azuis num medalhão, sobre três rasgos de garra. Na mão, um risco de luz corta as cartas de tempos em tempos. |

As cartas são desenhadas no navegador em alta resolução (vetores e a fonte Cinzel em contornos), em `public/js/cards-hd.js`: naipes, figuras de Rei, Dama e Valete espelhadas, moldura e verso próprios de cada baralho, e a manilha com borda de folha de ouro. A versão antiga em pixel art continua em `public/js/cards-art.js` (`cardCanvasPixel`) só para referência.

### Habilidades especiais
Cada aventureiro tem uma ou mais habilidades (Meia Noite e Elsa têm três; Seirios, Luci, Kennay, Makoto e Reina têm duas). O botão de cada uma fica ao lado do TRUCO, com o ícone (pixel art ampliada e suavizada) e uma barrinha que mostra a recarga (ou, nas habilidades de usos por partida, quantos usos restam). No celular, os botões se arrumam em fileiras ao lado da vira. As plaquinhas dos outros jogadores também mostram o ícone e quantas mãos faltam (ou `×2`, `×1`... para os usos).

| Aventureiro | Habilidade | Recarga | Efeito |
|---|---|---|---|
| Meia Noite | **Sentinela Espectral** | 2 mãos | Ele diz no chat "Sentinela Espectral, vigie!" e invoca um pequeno espírito encapuzado, de corpo translúcido e olhos azulados, que flutua ao redor dele até o fim da mão (todos veem o espírito). O espírito **revela as cartas de todos os adversários** a Meia Noite e, em dupla, ao parceiro dele: elas aparecem na plaquinha de cada adversário (com o aviso "◉ Meia Noite mostra" para o parceiro) e de frente no leque deles na cena, com um contorno azul, e acompanham as jogadas. Os adversários veem o olho azul sobre si e sabem que estão sendo vistos. A sentinela também analisa a mão com lógica: resolve o resto dela supondo que os dois lados joguem o melhor possível e contando as habilidades que os adversários ainda podem usar (inclusive o Moldar Sombras e a Extração Sombria do Makoto). Se concluir que a equipe **não tem como ganhar a mão**, solta um **grito espectral**; se perceber que **a vitória é certa**, solta um **som feliz** e pula de alegria. No meio do caminho, fica quieta. Ela reavalia a cada jogada e a cada habilidade. O grito, a comemoração e o estado dela ("quieta", "SEM SAÍDA!" ou "VITÓRIA CERTA!", presos ao quadro da vira) só aparecem para Meia Noite e o parceiro. |
| Meia Noite | **Marca da Reverberação** | 3 mãos | Ele diz no chat "Alma, reverbere!" e grava um símbolo espiritual luminoso sobre um adversário (em dupla, escolhe qual). A marca é pública (uma runa dourada sobre a cabeça e "✦ marcado" na plaquinha) e **fica no adversário, mão após mão, até reagir**: na próxima vez que Meia Noite ou um parceiro usar uma habilidade nesse adversário, o golpe **acontece em dobro** — as Mãos Fantasmas do Kennay roubam duas cartas, as magias da Elsa destroem duas, a Cerveja estraga duas, a Reflexão ofusca as duas próximas jogadas, a Persuasão vira as duas próximas cartas fortes, a Telepatia lê também a mente do parceiro do marcado e a Substituição troca duas vezes. Um ataque do próprio marcado que os espelhos devolvem nele também conta. Cada Meia Noite mantém **uma marca por vez**: marcar outro adversário apaga a anterior. |
| Meia Noite | **Espelho das Preces Negadas** | 6 mãos | Ele diz no chat "Espelhos do véu, neguem e devolvam!", **escolhe o que proteger — ele mesmo, o parceiro (em dupla) ou a mesa —** e invoca **quatro grandes espelhos espirituais**. Protegendo uma pessoa, os espelhos giram em volta dela; quando um adversário usa uma habilidade **contra essa pessoa**, um espelho entra na frente e **reflete o ataque**: quem lançou sofre o próprio efeito (a magia queima uma carta dele, as Mãos Fantasmas fazem o alvo roubar dele, a Telepatia passa a mostrar a mão dele, a Ordem do General volta para o Seirios...). A Substituição Total refletida é apenas anulada, e um espelho do outro lado não devolve de volta. **Protegendo a mesa**, os espelhos giram em volta dela e as habilidades de um adversário que mexem na mesa — Pancada, Martelada, Pancada Rápida, Comer Vira, Molhar Vira, Troca Rápida, Extração Sombria, Moldar Sombras, Falsificação e Carta na Manga — **não acontecem e voltam de modo negativo**: a carta de quem usou (a que ele escolheu, ou a melhor dele) vira uma **carta mais fraca**, sorteada do monte; só ele fica sabendo quais. O uso da habilidade é gasto do mesmo jeito, e a Martelada devolvida não racha a mesa. Cada espelho se quebra ao refletir; os quatro ficam ativos, **mão após mão, até devolverem quatro ataques diferentes**. O quadro da vira mostra "MESA PROTEGIDA ×4" para todos; as plaquinhas mostram quem está protegido. |
| Seirios | **Reflexão** | 1 mão | Ele reflete a luz no escudo e ofusca um adversário (em dupla, escolhe qual). Na **próxima jogada** do alvo, ele não vê as próprias cartas (inclusive para decidir truco), não pode jogar coberta e escolhe uma das cartas viradas às cegas, pela posição. A ordem das cartas dele é embaralhada no servidor. Ofuscado, ele **continua usando as habilidades dele** (desde a versão 1.23). Se uma delas mexer nas cartas dele (Carta na Manga, Moldar Sombras, Mãos Fantasmas, Substituição...), ele escolhe a carta às cegas, pela posição, não fica sabendo qual carta entrou nem onde, e as cartas mudam de lugar de novo. Se a mão acabar antes, o clarão vale para a mão seguinte. Depois da jogada, a vista volta. |
| Seirios | **Ordem do General** | 4 mãos | Ele ergue a espada e grita uma ordem no chat ("Ordem do General: Elsa, aceite o próximo truco!"). Primeiro escolhe o adversário (em dupla), depois a ordem: **jogar virada a carta mais forte** na próxima jogada; **aceitar o próximo truco**; **correr do próximo truco**; **pedir truco** assim que for a vez dele; **atacar o próprio parceiro** com uma habilidade de ataque dele (a Elsa queima uma carta do parceiro, o Kennay rouba do parceiro, a Brena derrama cerveja nele...); **usar uma habilidade a favor do Seirios ou do parceiro do Seirios** (a Carta na Manga do Kennay ou do Tovin melhora a pior carta de quem é ajudado, a Substituição da Dália entrega a melhor carta dela, o Moldar Sombras do Makoto e a Falsificação do Oren transformam a pior carta numa carta forte, a Extração dá uma sombra extra e a Telepatia deixa ler a mente do próprio alvo); ou **guardar as habilidades** até o fim da próxima mão. As ordens de truco e a da carta virada ficam no adversário, mão após mão, até serem cumpridas, e **o servidor as cumpre sozinho** na hora certa (o pedido e a resposta aparecem com "por ordem de Seirios"). O painel mostra só as ordens possíveis para aquele adversário (e o motivo das outras). Todos veem a bandeirinha do general sobre quem tem ordem pendente. A Persuasão do Oren tem as mesmas opções. Recarga de 4 mãos, como a Persuasão. |
| Luci | **Pancada** | 6 usos por partida | Ela soca a mesa: tudo pula, as cartas de todas as mãos voam para o centro, giram em velocidades diferentes, se cruzam no ar e voam para mãos diferentes. Cada jogador fica com a mesma quantidade de cartas, sorteadas entre todas as que estavam nas mãos (pode até voltar alguma que já era dele). **Cada carta leva o verso de quem a recebeu na distribuição:** se o 3 de espadas do Kennay cair na sua mão, ele continua com o verso de aço, na sua mão e na mesa quando for jogado. Os versos são visíveis para todos, como numa mesa de verdade, então dá para ver de quem eram as cartas que foram parar em cada mão (mas não quais são). |
| Luci | **Comer Vira** | 3 mãos | Ela abocanha a carta virada do monte. Sem vira não há manilha: até o fim daquela mão **nenhuma carta é manilha** (nem o Zap, o gato) e todas valem pela ordem comum, do 3 ao 4; cartas de mesmo valor empatam. Vale na hora, inclusive para as cartas já jogadas na vaza em andamento. A vira comida sai do jogo, e na mão seguinte há uma vira nova. Sem vira, a Troca Rápida da Reina não tem o que trocar. |
| Kennay | **Carta na Manga** | 4 usos por partida | Ele escolhe uma carta da mão e a troca por uma do monte (nunca uma que esteja em outra mão, na mesa ou seja a vira). A força da nova é sorteada (primeiro o nível de força, depois a carta), mas é **sempre maior** que a trocada. **O Zap sempre pode sair da manga**: se ele estiver com alguém (ou já tiver ido à mesa), sai uma **cópia** do Zap, que empata com o verdadeiro se os dois caírem na mesma vaza; na mão dele ela aparece marcada como "CÓPIA" e, jogada aberta, brilha em roxo. Ele só não puxa um segundo Zap se já tiver um na mão. Só ele fica sabendo qual carta entrou; os outros veem a carta saindo da manga. |
| Kennay | **Mãos Fantasmas** | 4 usos por partida | Duas mãos espectrais atravessam a mesa e trazem uma carta **sorteada** de um adversário (em dupla, ele escolhe de qual). O adversário fica com uma carta a menos e Kennay com uma a mais, com o verso de quem era a dona. Só ele e a vítima sabem qual carta foi. A carta roubada é uma **carta extra**, marcada com "EXTRA" na mão dele: se ele não a jogar, ela **continua com ele nas mãos seguintes** (fica fora do baralho, então nunca aparece repetida), e dá para guardar até quatro ao mesmo tempo (sete cartas na mão). Jogada, deixa de ser extra. Se a carta sair da mão dele por outra habilidade (uma Pancada, por exemplo), também deixa de ser extra. Os quatro usos podem ser gastos de uma vez. |
| Misumi Makoto | **Moldar Sombras** | 6 mãos | Ele escolhe uma das suas cartas e, num painel com as 40 cartas em ordem de força (manilhas primeiro), escolhe em qual ela se transforma, inclusive o Zap. A carta se desfaz em fumaça e se refaz na nova forma. A carta de sombra é uma **cópia**: pode existir ao mesmo tempo que a verdadeira na mão de outro jogador, e se as duas caírem na mesma vaza, elas empatam. Assim, escolher uma carta nunca revela nada sobre as mãos alheias. Ao ser jogada aberta, a carta moldada aparece na mesa envolta numa aura de sombra. Só ele fica sabendo qual carta criou. A recarga é a mais longa do jogo porque ele escolhe exatamente a carta que quer. |
| Misumi Makoto | **Extração Sombria** | 6 usos por partida | A cada uso ele diz no chat "A morte não encerra teu propósito. Erga-se." e puxa a sombra de uma carta que **já foi jogada aberta na mesa nesta mão**, por ele ou por qualquer outro jogador (vale carta de vaza anterior), e ela vira uma **carta de sombras extra** na mão dele: uma cópia da original, com a mesma força. Ele não escolhe: sorteia-se primeiro a **força** (fraca: 4 a 7; média: Q, J, K; forte: A, 2, 3 e manilhas) entre as que existem na mesa, e depois a carta. Só ele sabe de qual carta veio a sombra; os outros veem apenas que ele ficou com uma carta a mais, e a cópia aparece como sombra quando é jogada. Cartas viradas não deixam sombra, e ele não pode ter duas cópias da mesma carta. A sombra que não for jogada **se desfaz no fim da mão**. Sem recarga: os 6 usos podem ser gastos quando e quantas vezes ele quiser, até vários na mesma vez (dá para chegar a oito cartas na mão). |
| Elsa Sylwood | **Gota de Fogo** | 2 usos por partida | Uma pequena bola de fogo sai do orbe do cajado, cai na mão de um adversário (em dupla, ela escolhe qual) e **destrói uma carta sorteada**. A carta sai do jogo e só o dono fica sabendo qual era. |
| Elsa Sylwood | **Relâmpago** | 2 usos por partida | Um raio roxo-azulado fulmina uma carta sorteada de um adversário. Mesmo efeito da Gota de Fogo. |
| Elsa Sylwood | **Fluxo de Gelo** | 2 usos por partida | Uma rajada constante de ar azulado e branco congela uma carta sorteada de um adversário, que estilhaça. Mesmo efeito da Gota de Fogo. |
| Reina Kurasaki | **Pancada Rápida** | 6 usos por partida | A Pancada da Luci em supervelocidade: a loba vira um vulto, a mesa estala e as cartas de todas as mãos já voltaram embaralhadas em menos de um segundo, cada uma com o verso de quem era a dona. As regras são as mesmas da Pancada (cada um continua com a mesma quantidade de cartas). |
| Reina Kurasaki | **Troca Rápida** | 4 usos por partida | Ela troca a carta da **vira** por outra sorteada do monte (nunca uma que esteja numa mão, na mesa ou destruída), **sempre de outro valor: a manilha sempre muda**. A nova manilha vale na hora, inclusive para as cartas já jogadas na vaza em andamento; vazas já decididas não mudam. A vira antiga volta para o monte. |

Como usar:

- A habilidade só pode ser usada **na sua vez, antes de jogar a carta**. Usar a habilidade não gasta a vez.
- Não vale com pedido de truco aguardando resposta nem na Mão de Ferro.
- Quem está ofuscado (desde a versão 1.23) continua usando as habilidades dele, mas não enxerga as cartas que a Sentinela revela enquanto durar o clarão. Isso vale por pessoa: se o parceiro do Meia Noite for ofuscado, só ele deixa de ver as cartas mostradas; se o ofuscado for o Meia Noite, o parceiro continua vendo.
- As cartas reveladas pela Sentinela valem para parceiro humano ou bot (o bot parceiro passa a jogar sabendo as mãos dos adversários). A Telepatia da Dália continua só dela.
- A recarga é contada em **mãos** a partir da mão em que a habilidade foi usada. Todas começam prontas, e um toque de sino avisa quando voltam.
- **As habilidades da Elsa e da Reina não têm recarga:** cada uma tem um número de usos por partida (2 para cada magia, 6 para a Pancada Rápida, 4 para a Troca Rápida), gastos quando e quantas vezes a jogadora quiser, até todos na mesma vez. Somando as três magias, a Elsa destrói até 6 cartas por partida e pode zerar a mão de um adversário numa só vez: **quem fica sem cartas passa a vez sem jogar** (a vaza é decidida entre as cartas que foram à mesa). Com a Leni na mesa, nada disso funciona.
- **Pancada e Carta na Manga dependem da sorte**, por isso não têm recarga: cada uma tem um número de **usos por partida** (Pancada: 6 com a Luci; Martelada: 15 com a Dara; Carta na Manga: 4 com o Kennay e 6 com o Tovin), que o jogador gasta quando e **quantas vezes quiser**, até várias vezes seguidas na mesma vaza (por exemplo, puxar três cartas da manga de uma vez). Os usos voltam na partida seguinte.
- Os bots reagem às habilidades com falas próprias. O piloto automático não usa habilidades.

#### Habilidades dos bots
| Bot | Habilidade | Recarga | Efeito |
|---|---|---|---|
| Dara | **Martelada** | 15 usos por partida | Ela desce o martelo de ferreira na mesa e todas as cartas das mãos são embaralhadas entre os jogadores, como na Pancada da Luci. A cada martelada aparecem **rachaduras novas no tampo**, que ficam até o fim da partida (a partir da sétima, buracos cada vez maiores; nas últimas, uma racha atravessa a mesa). Depois das 15, a mesa está quase totalmente destruída. |
| Tovin | **Carta na Manga** | 6 usos por partida | Igual à do Kennay: troca a carta mais fraca por uma do monte, sempre mais forte. Só ele sabe qual entrou. |
| Oren | **Persuasão** | 4 mãos | Com voz mansa e uma espiral dourada, ele convence um adversário (em dupla, escolhe qual) e diz no chat o que quer ("Brena, você está com cara de quem pede truco... peça!"). Desde a versão 1.22 são **as mesmas opções da Ordem do General**: **jogar virada a carta mais forte** na próxima jogada; **aceitar** ou **correr do próximo truco**; **pedir truco** na vez dele; **atacar o próprio parceiro** com uma habilidade dele; **usar uma habilidade a favor do Oren ou do parceiro dele**; ou **guardar as habilidades** até o fim da próxima mão. O painel mostra só as opções possíveis para aquele adversário (e o motivo das outras). Na carta virada, a de sempre: o alvo vê a carta presa em destaque e as outras apagadas, notas douradas giram sobre a cabeça dele, e se a mão acabar antes a persuasão vale para a mão seguinte (persuadido não pode jogar coberta por conta própria, porque já vai sair coberta). O que fica para depois (o truco) aparece com uma nota dourada sobre a cabeça e "♪ pedir truco" na plaquinha, e o servidor cumpre sozinho na hora certa ("Persuadido por Oren, Brena pediu truco"). Quem já vai jogar a carta virada ainda pode ser convencido das outras opções. Sem escolher a opção (bots antigos), vale a carta virada. |
| Oren | **Falsificação** | 6 mãos | Pena, tinta e carimbo: ele transforma uma das cartas dele em **qualquer carta do baralho**, como o Moldar Sombras do Makoto. É uma cópia (pode coexistir com a verdadeira, e as duas empatam na mesma vaza). Jogada aberta, aparece na mesa com um **selo dourado**. |
| Brena | **Molhar Vira** | 3 mãos | Ela "esbarra" na mesa e a caneca inteira cai sobre a vira. A carta encharcada fica na mesa, pingando, e **sem vira não há manilha nem Zap** até o fim daquela mão, como na Comer Vira da Luci (que tem a mesma recarga). Vale na hora, até para as cartas já jogadas na vaza em andamento. O quadro da vira mostra a carta molhada e "Manilha: nenhuma". |
| Brena | **Jogar Cerveja** | 4 mãos | Ela "tropeça" com a caneca e derrama cerveja na **melhor carta** de um adversário (em dupla, escolhe qual). A carta encharcada sai do jogo: o dono vê qual era (ela escorre e some da mão), os outros só sabem que ele ficou com uma carta a menos. A carta não volta pelo monte (nem pela Carta na Manga). |
| Dália | **Substituição** | 4 mãos | Troca a **pior carta dela** pela **melhor carta** de um adversário. As duas cartas cruzam a mesa e mudam de mão com o verso de quem era a dona (a sua carta na mão da Dália continua com o seu verso; a dela, na sua mão, com o violeta). Se ele não tiver nenhuma carta mais forte que a pior dela, nada muda, mas a recarga é gasta do mesmo jeito. |
| Dália | **Telepatia** | 3 mãos | Os olhos dela brilham em violeta e ondas mentais chegam à cabeça do alvo: ela vê as cartas dele até o fim da mão. O alvo é avisado e todos veem um olho violeta sobre ele. |
| Leni | **Honestidade** (passiva) | — | A única honesta da taverna. **Com a Leni na mesa, nenhuma habilidade funciona**, para ninguém: nem as dos adversários, nem as do parceiro dela, nem as que só mexem nas próprias cartas (Carta na Manga, Moldar Sombras, Falsificação). Os botões ficam apagados com o motivo, e os bots jogam só no truco. Se o Mestre colocar a Leni na mesa no meio de uma mão, quem estava ofuscado, persuadido ou vendo as cartas de alguém volta ao normal na hora (cartas já transformadas continuam como estão). Quando ela sai, as habilidades voltam. Não tem botão nem recarga, e a plaquinha dela mostra o escudo dourado. |
| Dália | **Substituição Total** | 6 mãos | Um redemoinho de cartas cruza a mesa: ela troca **todas** as cartas dela com as de um adversário, que fica com as dela. Cada carta mantém o verso de quem era a dona. Só funciona se os dois tiverem o **mesmo número de cartas**. |

Regras comuns às habilidades dos bots (e às dos aventureiros):

- Na sua vez, quem tem **mais de uma habilidade pode usar várias**, uma depois da outra, antes de jogar a carta: a Dália pode ler a mente com a Telepatia e, sabendo as cartas do alvo, fazer a Substituição. As de recarga, naturalmente, só uma vez; as de usos por partida podem se repetir. Cada habilidade tem a **sua própria recarga** (ou os seus usos). A IA dos bots faz o mesmo: depois de cada habilidade, dá tempo de a animação terminar e decide de novo. Para não torrar os usos, os bots Normal, Difícil e Profissional só repetem a Pancada ou a Carta na Manga na mesma vaza quando a mão vale mais (truco aceito) ou a partida está no fim. A Dália, com a mente do alvo lida, só faz a Substituição quando o alvo tem uma carta melhor que a pior dela.
- **Cartas que mudam de mão levam o verso de quem era a dona** (Pancada, Martelada, Substituição e Substituição Total). A carta moldada ou falsificada mantém o verso que tinha, e a que sai da manga vem com o verso de quem a puxou.
- Quem fica **sem cartas** (por causa da cerveja) passa a vez automaticamente nas vazas que faltarem; a jogada vazia não vale nada e não aparece na mesa.
- A IA dos bots decide sozinha, na vez dela e antes de jogar, usando só a própria visão: as cartas dela, a mesa e, no caso da Dália, as cartas que ela leu com a Telepatia (é por isso que ela costuma ler a mente primeiro e só faz a Substituição Total quando a mão do alvo é claramente melhor). Ninguém consulta cartas alheias por fora das regras. A preferência de alvo é quem ainda vai jogar na vaza.
- Quando o Mestre assume um bot pelo painel, aparece **um botão para cada habilidade** do bot, com a recarga de cada uma. As plaquinhas dos bots mostram todos os ícones.
- Cada bot tem falas próprias ao usar a habilidade, e quem é alvo reage.

Cada habilidade tem banner, partículas e som sintetizado próprios:

- **Marca da Reverberação:** um feixe de luz dourada sai dos olhos do Meia Noite e se grava no alvo, que fica com uma runa dourada girando sobre a cabeça; gongo luminoso. Quando a marca reage: "REVERBERAÇÃO!", a runa explode em anéis de luz, um gongo grave e o golpe se repete na cena.
- **Espelho das Preces Negadas:** quatro espelhos ovais de moldura prateada surgem e passam a girar devagar em volta de quem protegem (ou da mesa), com um reflexo correndo pela superfície; quatro tons de vidro e um coro distante. Num ataque refletido, um espelho sai da órbita e entra na frente do golpe ("REFLETIDO!" ou "ANULADO!"), o ataque volta para quem lançou e o espelho se estilhaça; "ting" de vidro e o golpe voltando. Protegendo a mesa, o espelho desce sobre o tampo, a habilidade bate nele e volta como sombra para a mão de quem a usou ("MESA PROTEGIDA!" quando não há carta mais fraca para dar).
- **Ordem do General:** "ORDEM DO GENERAL!", o Seirios ergue a espada e um rastro dourado e vermelho voa até o adversário; corneta de guerra, tambor e o tinido da espada. O que o adversário faz por ordem acontece logo depois (um golpe no parceiro, ou um presente dourado cruzando a mesa até quem ele foi obrigado a ajudar), e quem obedece reclama ("Desculpa, parceiro! Foi ordem do general!").
- **Reflexão:** clarão girando no escudo, raio de luz e "shiiing" metálico. Para quem é ofuscado, a tela fica branca, sobra um brilho sobre as cartas e se ouve um zumbido no ouvido.
- **Pancada:** soco na madeira com rosnado, lascas, onda de choque, tremor de câmera, canecas tilintando e o som das cartas sendo embaralhadas.
- **Carta na Manga:** a carta some na manga e volta trocada, com brilho arcano roxo e o tinido da lâmina de metal.
- **Sentinela Espectral (vitória certa):** o espírito aperta os olhos num sorriso, pula de alegria soltando estrelinhas, o quadro da vira mostra "VITÓRIA CERTA!" em verde e se ouve um "uu-hu!" agudo com um arpejo de sinos e palminhas (só para Meia Noite e o parceiro).
- **Sentinela Espectral:** um redemoinho frio, três notas de vidro e o espírito surge flutuando (em volta da cabeça de quem invocou; para o próprio jogador, dando voltas sobre a mesa, acima da mão). No grito ele cresce, abre a boca e solta ondas de choque azuladas, com tremor de câmera, clarão frio e duas vozes agudas desafinadas.
- **Mãos Fantasmas:** duas mãos espectrais verde-água voam até o leque do alvo, seguram uma carta (de verso) e voltam com ela. A vítima vê a própria carta ser levada; quem roubou vê a carta descer na mão dele com a marca "EXTRA".
- **Comer Vira:** a vira voa da mesa até a boca da Luci, "NHAC!", migalhas para todo lado e o som da mordida, do papel mastigado e da engolida. No lugar da vira ficam as migalhas, e o quadro da vira passa a dizer "SEM VIRA, manilha nenhuma".
- **Gota de Fogo:** o orbe acende, a bolinha de fogo cruza a mesa deixando brasas e a carta queima de baixo para cima até virar cinza; assobio, estouro e crepitar.
- **Relâmpago:** raio roxo-azulado em zigue-zague do orbe até a mão do alvo, com clarão e tremor; a carta treme, pisca e se parte. Zumbido de carga, estalo seco e trovão.
- **Fluxo de Gelo:** um cone de ar frio com riscos de vento sopra por mais de um segundo; a carta vai ficando branca de gelo e estilhaça. Sopro longo, cristais tilintando e o estilhaço.
- **Pancada Rápida:** a loba treme em vultos, o golpe cai em um décimo de segundo e as cartas giram e voltam em meio segundo, tudo em azul-ciano; zunido de vento e embaralhada acelerada.
- **Troca Rápida:** um vulto vai até o monte e volta, a vira gira no lugar e aparece trocada, e o quadro da vira pisca com a manilha nova; dois sopros e um sininho.
- Quem é alvo de uma magia vê a própria carta subir da mão e queimar, ser fulminada ou congelar, com o nome dela no aviso. Os outros veem a carta de verso.
- **Moldar Sombras:** a sala escurece, a carta vira fumaça e se refaz. O som tem um zumbido grave, sussurros e um acorde sombrio.
- **Extração Sombria:** a sala escurece, a fumaça sobe de todas as cartas jogadas ao mesmo tempo (ninguém vê de qual saiu a cópia), junta-se numa carta e voa para a mão dele. Na mão de quem usou, a carta nova se forma do escuro com a etiqueta "SOMBRA". Som de sopro ao contrário, um grave curto e duas notas escuras.
- **Substituição:** pétalas violeta e duas cartas cruzando a mesa; som de duas vozes mágicas que se cruzam.
- **Telepatia:** anéis de ondas mentais saindo dos olhos da Dália e chegando à cabeça do alvo; zumbido pulsante e sinos em eco.
- **Substituição Total:** a tela escurece em roxo e várias cartas cruzam a mesa em leque; glissandos cruzados e um acorde grande.
- **Persuasão:** espiral dourada e anéis hipnóticos em volta do alvo; um "hmm" grave e uma melodia de caixinha de música. Quando a carta presa é jogada, sai um brilho dourado.
- **Falsificação:** a pena risca, o carimbo de lacre cai e a carta brilha em ouro; som de pena no papel e o "tum" do carimbo.
- **Jogar Cerveja:** um arco de cerveja sai da caneca da Brena e espirra espuma na mão do alvo; som de líquido borbulhando e splash.
- **Molhar Vira:** o arco de cerveja cai sobre a vira, a espuma espirra, fica uma poça e a carta, âmbar e pingando; splash e chiado de espuma.
- **Martelada:** a Dara ergue o martelo e desce com tudo: lascas e faíscas, "MARTELADA!", a mesa pula e racha (as rachaduras ficam); pancada seca e madeira estalando, mais longa quanto mais destruída a mesa.

No servidor, a lógica fica em `server/truco/abilities.js`. O Mestre vê no painel quem usou o quê, em cada mão.
- **Lobby:** mesas em tempo real, com modalidade, ocupantes, vagas, estado, cadeado de mesa privada e os botões **Entrar** e **Assistir**. Sem mesas, aparece "Os aventureiros aguardam o Mestre preparar as mesas."
- **Mesa:** visão em primeira pessoa com:
  - placar, valor da mão e vazas
  - vira e manilha
  - indicador de vez com cronômetro
  - suas cartas (manilhas destacadas; o Zap tem selo próprio)
  - botões TRUCO/SEIS/NOVE/DOZE e "Jogar coberta"
  - botão da habilidade especial do seu aventureiro, com recarga (um botão por habilidade quando o Mestre controla um bot)
  - painel de resposta (QUERO / CORRER / aumentar) e decisão da Mão de Onze, mostrando as cartas do parceiro
  - chat recolhível com mensagens rápidas, regras e configurações

### Mesa em primeira pessoa
- A cena é uma projeção 3D de verdade, em alta resolução:
  - o salão (paredes de pedra, vigas, piso, lareira, janelas para a vila sob a lua, estandartes, escudo, placa do Javali Dourado, balcão com garrafas, barris, mesa dos fundos e lanternas) é renderizado com antecedência por um traçador de raios, com luz das lanternas, do fogo e da lua, sombras suaves e oclusão, e vem como imagem (`public/assets/scene/room_land.webp` para telas deitadas e `room_port.webp` para celular em pé)
  - por cima, desenhado a cada quadro na resolução da tela: fogo da lareira com brasas, velas, tocha, lanternas tremulando, fachos de luar com poeira, estrelas piscando, frequentadores bebendo e fumando cachimbo, e fumaça
  - o tampo da mesa é pintado pixel a pixel na resolução da tela com a textura de madeira (`table_wood.webp`), relevo dos veios, luz da vela e das lanternas com brilho especular, borda chanfrada e sombras da vela e da caneca; as rachaduras da Martelada também são suaves
  - enquanto as imagens carregam (ou numa tela muito mais larga que o painel), aparece por baixo o cenário antigo, calculado no próprio navegador
- Em 1v1, o adversário fica do outro lado da mesa. Em 2v2, o parceiro fica à frente e os adversários nas cabeceiras laterais, do lado de fora da borda da mesa (a largura da mesa se ajusta ao formato da tela). A ordem de jogo é anti-horária, como no truco brasileiro.
- Mexa o mouse ou arraste o dedo na cena para olhar levemente ao redor. A opção "Reduzir movimentos" atenua o efeito.
- Os personagens respiram, piscam, olham as cartas, erguem a caneca e observam a mesa. Eles também reagem:
  - comemoram, se irritam, se surpreendem e caçoam
  - no TRUCO, inclinam-se e batem na mesa
- SEIS, NOVE e DOZE têm efeitos cada vez mais fortes: clarões, raios, brasas e tremor.

### Assistir a uma partida
Quem clica em **Assistir** no lobby (ou entra numa partida em andamento) vira espectador e ganha um painel de perspectiva, no canto inferior direito (no celular, uma fileira de retratos acima das cartas):

- **Mesa inteira** (padrão): o espectador não senta no lugar de ninguém e vê **todos os jogadores** em volta da mesa. Em 1v1, um em cada cabeceira; em 2v2, dois nas cabeceiras e dois ao fundo, com parceiros alternados e a ordem de jogo correndo da direita para a esquerda. As **cartas de cada um** aparecem na plaquinha sobre a cabeça dele e no leque que ele segura, já virado para a câmera. No celular, as mãos ficam num painel 2×2 na parte de baixo da tela, com a vez destacada.
- **Perspectiva de um jogador:** um clique no nome dele e a cena passa para os olhos daquele jogador, com **as cartas dele na mão**, exatamente como ele vê: adversários com as cartas viradas, o que a Sentinela ou a Telepatia mostram a ele, a carta presa pela Persuasão. Dá para trocar de jogador ou voltar para a mesa inteira a qualquer momento, e a troca vale só para quem pediu.
- Quem assiste vê um pouco mais que o jogador em dois casos: se ele estiver **ofuscado** ou na **Mão de Ferro** (não vê as próprias cartas), o espectador vê as cartas com um aviso; e as cartas **moldadas ou falsificadas** aparecem marcadas (`SOMBRA`, `FALSA`).
- As cartas mantêm o verso de quem era a dona, também para o espectador.
- O espectador não joga, não usa habilidades e não aparece para os outros como jogador. Tudo é narrado em terceira pessoa e o placar aparece como Equipe A e Equipe B.
- **Quem está jogando é avisado:** um selo "👁 N assistindo (veem as cartas)" aparece sob o aviso de vez.
- **Cartas abertas ou fechadas:** por padrão, quem assiste vê as cartas. Como um jogador poderia abrir outra janela e espiar a própria mesa como espectador, o Mestre pode desligar isso por mesa, em **Configurar → Espectadores veem as cartas**. Com a opção desligada, o espectador continua podendo ver a mesa inteira e trocar de perspectiva, mas só com os versos das cartas. O Mestre sempre vê as cartas quando assiste (e, quando **assume** um bot, vê só as daquele assento, como qualquer jogador).

### Mesa de Pife (1.24)
- De 2 a 6 lugares, cada um por si. Os adversários ficam em arco, do outro lado da mesa, e a vez passa para a direita, como no Truco.
- O **monte** e o **lixo** ficam no centro. Dá para comprar tocando neles ou nos botões.
- **A mão:** arraste as cartas para a ordem que quiser (com o mouse ou o dedo) ou toque em **Organizar**. Um risco dourado marca as cartas que já formam um jogo. No celular em pé, a mão ocupa duas fileiras.
- **Descartar:** toque na carta (ela sobe) e toque de novo, ou use o botão. A carta que acabou de vir do lixo fica apagada, porque não pode voltar para ele na mesma vez.
- **Bater:** o botão aparece quando a mão fecha, também fora da vez. No fim da rodada, a mesa mostra os três jogos de quem bateu e a carta que sobrou.
- **Baralhos:** a carta do monte ganha o estilo de quem comprou. A do lixo continua com o estilo de quem a tinha.
- Chat, assistir (mesa inteira ou perspectiva de um jogador), reconexão, tempo por jogada e o Mestre assumindo um bot funcionam como no Truco.
- **Habilidades** (1.25): cada uma tem um botão, que abre uma janela com o efeito e as escolhas (rival, carta, ordem). Se ela não puder ser usada agora, a janela diz por quê. No computador os botões ficam à esquerda da mão; no celular, acima dela.
- O que está valendo aparece na plaquinha de cada um (ordem recebida, marcado, ofuscado, carta molhada, mente lida, cartas mostradas pelo Relâmpago), sobre o lixo (congelado, encharcado, reservado) e, para você, embaixo do aviso de vez.

### Painel do Mestre
- Criar, nomear, configurar, bloquear e excluir mesas. O jogo e o número de lugares são escolhidos ao criar e não mudam depois.
- No Pife: de 2 a 6 lugares e de 1 a 10 vitórias para ganhar (o padrão é 3; uma mudança vale a partir da próxima partida).
- No Pife: **com ou sem habilidades** (o padrão é com). A mudança também vale a partir da próxima partida.
- Definir modalidade 1v1/2v2, privacidade com senha, máximo de humanos, tempo por jogada e variante de regras.
- Adicionar, remover e trocar bots e ajustar a dificuldade de cada um (Fácil, Normal, Difícil, Profissional). Repetir um bot é permitido (ex.: "Brena II"), o que possibilita mesas de 4 bots.
- **Assumir** um bot: o Mestre passa a ver a mesa do assento dele e joga cartas, pede truco e responde. A IA não age enquanto isso. **Devolver à IA** retoma o automático, sincronizado no servidor.
- Assistir qualquer mesa, sempre com as cartas abertas, pela mesa inteira ou pela perspectiva de cada jogador. Iniciar, pausar, retomar, reiniciar e encerrar partidas.
- Ligar ou desligar as **cartas abertas para espectadores** em cada mesa.
- Mover jogadores entre assentos antes da partida e colocar um espectador num assento.
- Expulsar, silenciar e apagar mensagens.
- Substituir por bot um jogador ausente. O lugar continua dele e, quando ele volta, retoma o controle.
- Ver histórico da mesa, mão a mão, e resultados.

### Conexões e reconexão
- Cada navegador recebe um token aleatório, guardado localmente. O servidor guarda só o hash.
- Quem cai mantém o lugar. Ao voltar, recebe o estado completo e continua jogando.
- Se o tempo por jogada estiver ligado, a IA joga no lugar de quem demorar ou estiver desconectado, e a partida nunca trava. Com "sem limite", a mesa espera o jogador ou a decisão do Mestre.
- Quem entra numa partida em andamento vira espectador, a menos que o Mestre o coloque num assento.
- Após um reinício do servidor, as mesas voltam pausadas e retomam sozinhas quando os jogadores reconectam.

---

## 6. Regras implementadas (convenção documentada)

O padrão é **"Paulista — Taverna"**, definido em `server/truco/rules.js`:

- 40 cartas, da mais fraca para a mais forte: 4, 5, 6, 7, Q, J, K, A, 2, 3.
- A manilha é o valor seguinte ao da vira (depois do 3 vem o 4). Ordem: Zap (♣) > Copas (♥) > Espadilha (♠) > Pica-fumo (♦). Cartas comuns de mesmo valor empatam.
- A mão vale 1 ponto. TRUCO vale 3, SEIS 6, NOVE 9 e DOZE 12.
  - Só quem está na vez pede.
  - Quem fez o último aumento aceito espera o adversário.
  - Aumentar implica aceitar.
  - Correr entrega o valor anterior.
  - Em 2v2, qualquer membro da dupla desafiada responde, e vale a primeira resposta.
- Empates ("cangar"):
  - 1ª empatada: a 2ª decide; se a 2ª também empatar, a 3ª decide.
  - Quem venceu a 1ª leva se a 2ª ou a 3ª empatar.
  - Empate entre parceiros conta para a dupla.
  - Três empates: ninguém pontua.
  - Após um empate, começa a próxima vaza quem cangou.
- Carta coberta é permitida a partir da 2ª vaza e não vale nada.
- **Mão de Onze:** só a dupla com 11 decide, vendo as cartas do parceiro. Jogar vale 3, sem truco; correr dá 1 ponto ao adversário.
- **Mão de Ferro:** as duas duplas com 11. Todos jogam às cegas, sem truco nem carta coberta, e quem vencer a mão vence.
- A partida vai até 12 pontos.

Variantes selecionáveis por mesa (valem só a partir da próxima partida, nunca se misturam):
- três empates: vence o "mão"
- sem cartas cobertas
- após empate, torna quem abriu a vaza

### Pife clássico (1.24)
Definido em `server/pife/`:

- Dois baralhos completos, sem curinga: 104 cartas, com duas cópias de cada. Nove cartas para cada jogador.
- Na vez, compra-se a carta de cima do monte ou do lixo e descarta-se uma. A carta pega do lixo não volta na mesma vez.
- **Bater:** três jogos de três cartas.
  - Trinca: mesmo valor em três naipes diferentes (duas cópias iguais não entram na mesma trinca).
  - Sequência: três cartas seguidas do mesmo naipe. O ás vale antes do 2 ou depois do rei; rei, ás e 2 não formam sequência.
- **Bater fora da vez:** só com a carta que acabou de ser descartada, até alguém pegá-la ou descartar outra. Se dois puderem, vale o primeiro pedido que chegar ao servidor.
- Quem bate ganha 1 ponto e a rodada acaba. A partida vai até 3 vitórias, ou quantas o Mestre definir.
- Se o monte acabar, o lixo é embaralhado e vira o novo monte; só a carta de cima fica.

### Habilidades no Pife (1.25)
As regras ficam em `server/pife/abilities.js`, e os textos da tela vêm de lá.

- Só na própria vez, **1 uso por rodada** cada uma, sem recarga. Moldar Sombras e Falsificação, 1 uso por partida.
- **Compras especiais** (Carta na Manga e Extração Sombria) valem no lugar da compra. Pancada, Martelada e Troca Rápida vêm antes dela.
- A mão volta sempre a ter 9 cartas no fim da vez.
- **Um ataque por volta:** quem acabou de ser atacado não pode ser alvo de novo até a mesa dar uma volta.
- **Honestidade:** com a Leni na mesa, ninguém usa habilidades.
- "Por uma volta" acaba quando chega de novo a vez de quem usou.
- A Substituição Total não existe no Pife.

| Personagem | Habilidade | Efeito no Pife |
|---|---|---|
| Meia Noite | **Sentinela Espectral** | Até o fim da rodada, um espírito grita quando a carta que você levantou daria a batida a alguém. |
| Meia Noite | **Marca da Reverberação** | O próximo descarte do marcado fica reservado: só você pode pegá-lo, na sua próxima compra, mesmo que já esteja coberto. Não vale em mesa de 2. |
| Meia Noite | **Espelho das Preces Negadas** | Até o fim da rodada, um espelho devolve 1 ataque a quem o lançou. |
| Seirios | **Reflexão** | Ofusca um rival: até o fim da próxima vez dele, não pega do lixo nem bate com o descarte dos outros. |
| Seirios | **Ordem do General** | Na próxima vez dele, o rival obedece: compra do monte, pega do lixo ou devolve a carta que comprar. |
| Luci | **Pancada** | Bate na mesa: cada um escolhe 2 cartas e passa para o próximo. |
| Luci | **Comer o Lixo** | Come a pilha inteira do lixo, e o seu descarte desta vez vai junto: ninguém pega nem bate com ele. |
| Kennay e Tovin (bot) | **Carta na Manga** | Em vez de comprar, olha 3 cartas do monte e fica com 1. |
| Kennay | **Mãos Fantasmas** | Rouba uma carta ao acaso de um rival e deixa no lugar uma sua, à sua escolha. |
| Misumi Makoto | **Moldar Sombras** | Uma vez por partida, transforma uma carta sua em qualquer outra, menos na que deixaria a batida pronta. |
| Misumi Makoto | **Extração Sombria** | Em vez de comprar, as sombras trazem 3 cartas cobertas do lixo, ao acaso, e você fica com 1. |
| Elsa Sylwood | **Gota de Fogo** | Queima uma carta ao acaso de um rival, que repõe com uma do monte. |
| Elsa Sylwood | **Relâmpago** | Mostra a todos 2 cartas de um rival, enquanto elas estiverem na mão dele. |
| Elsa Sylwood | **Fluxo de Gelo** | Congela o lixo por uma volta: ninguém pega carta dele nem bate com o descarte dos outros. |
| Reina Kurasaki | **Jogada Dupla** | Depois de descartar, compra do monte e descarta de novo, antes de passar a vez. |
| Reina Kurasaki | **Troca Rápida** | Troca a carta de cima do lixo por uma do monte. Depois você compra normalmente. |
| Dara (bot) | **Martelada** | Racha a mesa com o martelo: cada um escolhe 1 carta e passa para o próximo. |
| Oren (bot) | **Persuasão** | Convence um rival: na próxima vez, ele compra do monte, pega do lixo ou devolve a carta que comprar. |
| Oren (bot) | **Falsificação** | Uma vez por partida, falsifica uma carta sua como qualquer outra, menos a que deixaria a batida pronta. |
| Brena (bot) | **Jogar Cerveja** | Molha uma carta ao acaso de um rival: por 2 voltas ele não pode descartá-la. |
| Brena (bot) | **Molhar o Lixo** | Encharca o lixo por uma volta: ninguém pega carta dele, mas ainda dá para bater com o descarte. |
| Dália (bot) | **Telepatia** | Lê a mente de um rival e vê a mão dele até o fim da rodada. |
| Dália (bot) | **Substituição** | Troca uma carta sua, à sua escolha, por uma ao acaso de um rival. |

---

## 7. Inteligência artificial

`server/ai/bot.js` recebe **somente a visão do próprio assento**: as próprias cartas, as cartas abertas na mesa, a vira, o placar e os pedidos. Na Mão de Onze, recebe também as cartas do parceiro, como a regra permite.

- **Estimativa por Monte Carlo:** sorteia as cartas desconhecidas entre os outros jogadores e simula o resto da mão.
- **Fatores considerados:** força da mão, manilhas, cartas já saídas, vaza atual, parceiro (não desperdiça carta forte quando o parceiro já ganha), placar e risco de entregar a partida.
- **Blefe:** cada bot blefa conforme a personalidade.
- **Fácil:** decide com poucas amostras e muito ruído, e acredita em blefes.
- **Normal:** usa heurísticas sólidas.
- **Difícil:** simula muitas amostras e escolhe cada carta por simulação. Também modela o adversário pelo histórico de blefes observados, usando só as cartas que foram abertas.
- **Profissional:** a dificuldade mais alta. Simula ainda mais, não tem ruído (não erra por distração) e leva em conta **todas** as habilidades que os adversários ainda podem usar. Além dos blefes, lê o que significa o adversário **aceitar** um pedido e acompanha com que frequência cada um corre, para blefar na medida certa (só contra quem costuma correr). Às vezes segura uma mão monstruosa para o adversário pedir e então aumentar, só aumenta com a mão bem segura e guarda as habilidades de uso limitado para quando a mão vale mais ou a partida aperta. Entre bots, a vantagem sobre o Difícil é pequena (ganha 51 a 54% das partidas, porque o truco tem muita sorte e o Difícil já joga bem). Ela aparece mais contra quem blefa ou usa habilidades.
- **Habilidades dos adversários:** a mesa informa à IA quais habilidades cada adversário ainda pode usar na mão. Isso é informação pública, porque recargas e usos aparecem nas plaquinhas. Nas simulações, o bot supõe que o adversário vai usá-las do jeito que mais o favorece. O Makoto com o Moldar Sombras pronto pode transformar a pior carta num Zap, o Kennay pode roubar cartas nossas com as Mãos Fantasmas, o próprio Makoto pode copiar cartas já jogadas com a Extração Sombria, a Luci pode comer a vira quando a mão sem manilha a favorece, a Elsa pode destruir cartas nossas ao acaso (até duas por simulação, conforme os usos que restam), a Reina pode trocar a vira por uma que favoreça a mão dela ou embaralhar tudo, a Brena pode derramar cerveja na nossa melhor carta, o Oren pode persuadir, e assim por diante. Por isso a Dália, mesmo lendo a mente do Makoto, não pede truco até 12 contando com uma vitória que ainda pode escapar. Numa simulação de 300 partidas em que o Makoto só usava o Moldar depois de a aposta subir, a Dália chegava a 103 mãos valendo 6 ou mais e perdia 86% delas. Com a IA nova, ela chega a 24 dessas mãos e vence 76% das partidas, contra 57% antes. Quanto mais alta a dificuldade, mais o bot desconfia (Fácil quase nada, Profissional sempre).
- **Sem medo de tudo:** contar sempre com o pior caso (o adversário gastando todas as habilidades justo naquela mão) fazia os bots Difícil e Profissional correrem de quase todo truco contra quem tem magias ou roubos, e um jogador que pedia truco em toda mão chegava a 10 × 0 só com os bots correndo. Agora, em cada simulação, o bot sorteia **quantas** habilidades de uso limitado o adversário de fato gasta naquela mão, pela frequência com que ele as usou até ali (quem guarda os usos ameaça menos a cada mão; a Sentinela continua contando com o pior caso, porque ela é um aviso de "sem saída"). E o bot passa a **ler o pedidor compulsivo**: se o adversário pede truco em quase toda mão, boa parte desses pedidos é blefe, e ele aceita mais. Contra quem pede em toda mão (testado em `test/ia-truco.test.js`), o Difícil e o Profissional correm de cerca de 40 a 55% dos pedidos e vencem a grande maioria das partidas, com ou sem as habilidades da Elsa, do Kennay ou do Makoto do outro lado.
- **Marca e Espelhos:** a IA não lança ataque com alvo em quem está protegido por espelhos nem usa habilidade de mesa com a mesa protegida (só o Fácil, às vezes, esquece), prefere atacar o adversário que a própria dupla marcou, e o Meia Noite bot invoca os espelhos quando há ataques prontos do outro lado: protege a mesa se o perigo maior vem das habilidades de mesa e, senão, ele mesmo ou o parceiro.
- **Ordem do General:** o Seirios bot manda o adversário atacar o próprio parceiro quando ele tem ataque pronto; manda ajudar quando a própria mão tem carta fraca; com mão forte manda aceitar o próximo truco e pede em seguida; com mão fraca e o truco na mão, manda correr e pede (pontos certos); proíbe as habilidades de quem tem ataque pronto; ou manda jogar virada a carta forte. Os bots que recebem ordem não precisam fazer nada: o servidor cumpre. Pedido feito por ordem não conta como blefe na memória dos bots.
- **Sentinela Espectral e os bots:** a análise da sentinela fica em `server/ai/sentinel.js`. Ela usa todas as cartas da mesa (é o poder da habilidade) e resolve o resto da mão por minimax; para cada habilidade que os adversários ainda podem usar, sorteia o que aconteceria e mede em quantos casos a mão fica perdida (grita a partir de 80% e só se acalma abaixo de 60%). O bot que é parceiro de quem invocou recebe o mesmo aviso que um parceiro humano: com o grito, não pede truco e quase sempre corre de um pedido. E nenhum bot blefa contra uma equipe que tem uma sentinela vigiando.
- **Personalidades:**
  - **Brena** (a Taverneira): ousada, blefa e provoca.
  - **Tovin** (o Garçom): imprevisível, brincalhão.
  - **Oren** (o Taverneiro): paciente e calculista; lê os blefes dos adversários mesmo no Normal.
  - **Leni** (a Escrivã): metódica, anota tudo; também lê os blefes dos adversários. A única honesta: não usa habilidades e nenhuma funciona com ela.
  - **Dália** (a Ilusionista): charmosa, blefa muito; lê mentes e troca cartas.
  - **Dara** (a Ferreira): a mais agressiva da casa; pede truco como quem bate na bigorna.
- **Habilidades:** a IA escolhe entre as habilidades prontas por prioridade (Telepatia antes de tudo; Substituição Total só com vantagem clara ou em desespero; Persuasão em quem ainda vai jogar; Cerveja cedo ou com a mão valendo mais; Falsificação da pior carta; Carta na Manga e Pancada com mão fraca). No Difícil e no Profissional ela usa com mais critério e guarda os usos limitados de Pancada e Carta na Manga para mãos valendo mais ou para o fim da partida; no Fácil, mais ao acaso.
- Todos podem ser colocados em qualquer mesa e assumidos pelo Mestre pelo painel. No painel, a lista de bots tem dois grupos: os **NPCs da taverna** e os **Personagens** jogáveis (Meia Noite, Seirios, Luci, Kennay, Misumi Makoto, Elsa Sylwood e Reina Kurasaki), que sentam como bots com as mesmas habilidades, o mesmo baralho e falas próprias.
- **Mestre sentado à mesa:** se o Mestre está jogando e assume um bot, o próprio lugar dele passa para a IA enquanto isso; na barra do Mestre dá para **trocar direto para outro bot** ou **voltar ao próprio lugar** (antes ele ficava preso ao personagem original).
- Cada bot tem falas próprias, sem repetições seguidas.

**No Pife** (`server/pife/bot.js`), a IA também recebe só a visão do próprio assento: as cartas dela, o lixo e o que os outros pegaram dele à vista de todos.
- Ela calcula quantas cartas faltam para bater e escolhe a compra e o descarte que mais aproximam a mão.
- **Fácil** erra em 30% dos descartes e não bate fora da vez. **Normal** erra em 6%. **Difícil** não erra e conta as cartas que ainda podem sair. **Profissional** também evita descartar o que serve para os outros.
- **Habilidades:** ela usa no máximo uma por decisão, só quando ajuda a mão dela ou atrapalha quem parece mais perto de bater, e espera um instante antes de mexer no lixo, para dar tempo de alguém bater. O Fácil usa às vezes e sem mirar.
- Se há um humano na mesa, o bot que vai pegar a carta do lixo espera cerca de 3 segundos, para dar tempo de alguém bater com ela.

---

## 8. Organização do código

```
server/
  index.js          HTTP (arquivos estáticos, /healthz) + WebSocket
  ws.js             WebSocket RFC 6455 sem dependências (ping/pong, limites)
  game-server.js    sessões, protocolo, permissões, sincronização, painel do Mestre
  tables.js         mesas: assentos, espectadores, ciclo da partida, bots, cronômetro, falas
  table-factory.js  cria a mesa certa (Truco ou Pife)
  pife/cards.js     as 104 cartas          pife/melds.js   trincas, sequências e a batida
  pife/engine.js    motor de regras do Pife (estado serializável, visões sem cartas ocultas)
  pife/table.js     mesa de Pife (2 a 6 lugares) sobre a mesa comum
  pife/abilities.js as 23 habilidades do Pife (quando, em quem, efeito, texto)
  pife/bot.js       decisões da IA         pife/bot-abilities.js quando o bot usa cada habilidade
  pife/phrases.js   falas dos bots no Pife
  truco/cards.js    baralho, manilhas, força das cartas, embaralhamento seguro
  truco/rules.js    convenção e variantes de regras
  truco/engine.js   motor de regras (estado serializável, visões sem cartas ocultas)
  truco/abilities.js habilidades especiais (recarga, alvos, efeitos no estado)
  ai/sentinel.js     análise da Sentinela Espectral (minimax com todas as cartas)
  ai/bot.js         decisões da IA          ai/personalities.js  bots, dificuldades, falas
  auth.js           scrypt, sessões do Mestre, limite de tentativas
  chat.js           limpeza de texto, anti-spam, mensagens rápidas
  persistence.js    gravação atômica em DATA_DIR
  config.js         variáveis de ambiente / .env
public/
  index.html, css/style.css, css/pife.css (escolha do jogo e mesa de Pife)
  js/main.js        orquestra telas, rede, cena e som
  js/games.js       os jogos da taverna e os textos de cada um no lobby e no painel
  js/pife-hand.js   ordem e lugar das cartas na mão do Pife
  js/scene/pife.js  assentos, monte, lixo e animações do Pife; js/scene/pife-fx.js as das habilidades
  js/ui/pife.js     HUD da mesa de Pife; js/ui/pife-abilities.js habilidades; js/ui/pife-text.js textos
  js/net.js         conexão com reconexão automática e indicador
  js/scene/         câmera 3D, taverna, mesa, personagens, efeitos
  js/ui/            telas, HUD da mesa, painel do Mestre
  js/audio.js       música e sons procedurais
  js/cards-art.js   dados dos baralhos e API das cartas (cardCanvas, cardDataURL)
  js/cards-hd.js    desenho das cartas em alta resolução; js/card-glyphs.js contornos da Cinzel
  js/text-hd.js     letreiros (TRUCO!, nomes das habilidades) com a Cinzel
  js/pixel-hd.js    amplia pixel art pequena (ícones, espírito, mãos fantasmas) com Scale2x
  js/abilities-art.js ícones e textos das habilidades
  assets/           sprites dos personagens, fontes, cenário (assets/scene), ícone
scripts/
  prepare_sprites.py  recorta as artes dos personagens (remove fundo, acabamento HD, gera sentado/retrato)
  build_font.py       gera a fonte "Taverna Pixel"
  hash-password.js    gera o hash da senha do Mestre
tools/chars/        filtros em C do acabamento HD dos personagens (prepare_sprites.py compila sozinho)
  kuwahara.c          Kuwahara anisotrópico: junta o pontilhado da pixel art em pinceladas
  flowsmooth.c        suaviza ao longo do contorno: tira os degraus do traço e da silhueta
tools/hd/           cenário em alta resolução (só para quem quiser refazer as imagens)
  textures.py         placa, escudo, estandartes e janelas (Pillow, numpy, OpenCV)
  render_room.c       traçador de raios da taverna (mesma câmera e medidas do jogo)
  post.py             revela a imagem: brilho, curva fílmica, profundidade de campo e os dois recortes
  table_texture.py    textura da madeira da mesa
test/               testes (node:test)
```

Para refazer o cenário (depois de mudar algo em `tools/hd`):

```bash
cd tools/hd
python3 textures.py /tmp/tex ../caminho/das/fontes/ttf        # Cinzel em .ttf
gcc -O3 -march=native -ffast-math -fopenmp render_room.c -o /tmp/render_room -lm
/tmp/render_room /tmp/tex /tmp/room.raw 1000 3 -1.45 1.45 -0.9 1.2   # cerca de 2–3 min em 2 núcleos
python3 post.py /tmp/room.raw ../../public/assets/scene/ 1.0 84
python3 table_texture.py ../../public/assets/scene/table_wood.webp
```

Fontes: Cinzel, Cinzel Decorative e Alegreya, todas na licença SIL Open Font License (os textos das licenças estão em `public/assets/fonts`).

Para trocar as artes dos personagens, coloque as imagens novas como `1.png` a `13.png`, na ordem Brena (Taverneira), Tovin (Garçom), Oren (Taverneiro), Meia Noite, Seirios, Luci, Kennay, Leni (Escrivã), Dália (Ilusionista), Dara (Ferreira), Misumi Makoto (Andarilho), Elsa Sylwood (Maga) e Reina Kurasaki (Berserk). Dá para mandar só algumas (o script pula os números que faltam). Artes com fundo branco ou já transparente funcionam. Depois rode `python3 scripts/prepare_sprites.py <pasta>`, o que requer Pillow (com WebP), numpy, scipy e gcc. Leva uns 2 minutos para os 13 em 2 núcleos. As imagens que faltarem são puladas, então dá para refazer só um personagem.

Como o recorte tira o fundo branco (versão 1.20):
- **Fundo em volta:** o branco ligado à borda da imagem.
- **Buracos de fundo dentro da figura:** entre mechas de cabelo, nas voltas do cipó do cajado, na capa rasgada do Seirios. Conta como buraco o branco neutro, quase todo puro, cercado pelo contorno escuro do desenho, sem nada desenhado dentro e com pelo menos 2 px de espessura. Assim o branco dos olhos, os dentes, as cartas do Kennay e os brilhos finos do metal e do cabelo continuam no lugar.
- **Lascas finas revisadas à mão:** algumas lascas entre mechas não se distinguem de um brilho fino. Elas ficam listadas em `EXTRA_HOLES`, como pontos da arte original.
- **Franja do contorno:** o antisserrilhado que mistura o contorno com o branco vira a cor do contorno, com a transparência certa, para não deixar halo claro sobre a taverna escura.
- **Caixa de recorte:** continua a mesma de antes (no Makoto, a caixa antiga com todo alfa > 0, em `LOOSE_BOX`), para o rosto, as mãos e as cartas dos personagens não mudarem de lugar no jogo.
- **Artes que já vêm sem fundo** (Tovin, Makoto, Elsa e Reina): usam o alfa delas; o branco que há nelas é desenho.

Acabamento HD dos personagens (versão 1.21). As artes são "pixel art" feita por IA, com degraus e pontilhado, que destoavam do salão em alta resolução. A arte continua a mesma, sem redesenho:
- **Pontilhado vira pincelada:** filtro de Kuwahara anisotrópico (`tools/chars/kuwahara.c`), com a força pelo tamanho do "pixel" de cada arte (`BLOCK`: 2 na maioria, 3 no Tovin e na Reina, 5 no Makoto).
- **Degraus somem:** média ao longo da direção do contorno (`tools/chars/flowsmooth.c`), na cor e na transparência. Perto da silhueta, mais duas passadas, com a direção medida numa área maior (segue o contorno inteiro, não cada degrau). Assim o traço de fora fica liso sem amolecer o rosto.
- **Olhos preservados:** em volta de cada olho (as posições de `eyes` em `public/js/characters.js`) vale uma passada leve, para a pupila e o brilho não se perderem.
- **Tamanhos:** sentado com 800 px de altura (antes 400), corpo inteiro com 960 (antes 640), retrato com 256 de largura (antes 160), em WebP com transparência. São 3,5 MB no total, contra 8,9 MB dos PNG antigos. As proporções e a caixa de recorte são as mesmas, então cabeça, olhos, mãos e cartas continuam no lugar.
- **No jogo** (`litSprite` em `public/js/scene/actors.js`): o sprite é desenhado liso (nunca ampliado com pixels duros). Ele também recebe a luz da taverna: tom quente, o lado longe da vela na penumbra, o contorno do lado da vela aceso e a parte de baixo esfumada nas laterais. Isso é feito uma vez por personagem e lugar, sem custo por quadro. A piscada desenha uma pálpebra oval da cor da pele do rosto, já iluminada.

Cartas jogadas na mesa (versão 1.21.1, `drawCardFlat` com `readable` em `public/js/scene/scene.js`). Da cadeira, o tampo achatava a carta a menos da metade da altura e entortava as das laterais; o índice ficava ilegível, ainda mais em tela HiDPI.
- **De frente:** a carta jogada fica quase de frente para a câmera. A largura vem da perspectiva, a altura é `PLAY_SQUASH` (0,74) da proporção real e ela segue só 30% da inclinação do tampo (`PLAY_PERSP`). O giro aleatório caiu de ±7° para ±1,4°. As do fundo ficam um pouco maiores (`PLAY_SCALE`).
- **Nítida:** a carta da mesa usa o tamanho `md` (256×350, o mesmo desenho simplificado da `sm`, com o dobro de pixels). Antes de desenhar, ela é reduzida para o tamanho exato da tela em cada eixo (`scaledCard`). Reduzir direto no `drawImage` com a carta achatada e girada fazia o navegador borrar a imagem. A vira e o monte também passam por isso.
- **Voo:** a carta em voo termina com o mesmo tamanho e a mesma altura da carta pousada.
- **Figuras (1.21.2):** na carta da mesa, Valete, Dama e Rei mostram o naipe grande embaixo, como as cartas de número (é o naipe que decide a manilha), e o emblema da figura (coroa, tiara, boina com pena) fica pequeno no canto de cima. O gancho do J desce abaixo da linha e cobria o naipe pequeno; agora o naipe do J e o da Q ficam mais abaixo (`SM_SUIT_Y`).

---

## 9. Segurança

- Toda jogada, pedido, resposta e permissão é validada no servidor. O navegador nunca decide cartas, pontos ou acesso de Mestre.
- Cada jogador recebe apenas a própria mão. As cartas cobertas e as mãos alheias nunca saem do servidor para quem está jogando. Os bots também não as veem.
- **Espectadores:** as mãos de todos só são enviadas a quem **não está sentado** naquela mesa, e só se a mesa estiver com as cartas abertas (ou se for o Mestre). Quem decide é o servidor, pelo assento do jogador; pedir outra perspectiva estando sentado é recusado. Isso não impede que um jogador abra o jogo em outro navegador e assista à própria mesa como se fosse outra pessoa. Para partidas a sério, desligue **Espectadores veem as cartas** na mesa (ou deixe a mesa privada e bloqueie a entrada).
- Os versos das cartas são públicos (todos veem as costas das cartas na mão dos outros): a visão de cada jogador traz só de quem era cada carta, nunca qual é. Quais cartas são continua secreto.
- Habilidades são decididas e aplicadas no servidor. Só Meia Noite e, em dupla, o parceiro dele recebem as cartas que a Sentinela Espectral revela (nunca os adversários nem quem assiste com as cartas fechadas), e o grito ou a comemoração dela também só chegam aos dois; a Marca, os Espelhos (inclusive os da mesa) e as ordens do General são aplicados, devolvidos e cumpridos no servidor (o cliente só escolhe a ordem e o servidor confere se ela é possível), e um ataque refletido ou ecoado não revela a ninguém cartas que a regra não mostraria, só Kennay e a vítima sabem qual carta as Mãos Fantasmas levaram, só Kennay recebe a carta que saiu da manga, só Makoto conhece a carta que moldou e de qual carta jogada extraiu a sombra, e na Substituição e na Substituição Total só a Dália (ou o Mestre que a controla) e o alvo conhecem as cartas trocadas, só o dono sabe qual carta a Brena encharcou, e só o Oren conhece a carta falsificada. Na Persuasão, quem escolhe a carta é o servidor. A Honestidade da Leni também é aplicada no servidor: com ela na mesa, qualquer pedido de habilidade é recusado, mesmo forjado fora da interface. A IA dos bots decide sem acesso a cartas alheias (a Telepatia só entrega à Dália o que a regra permite). Os eventos enviados a todos dizem apenas quem usou o quê. O ofuscado deixa de receber a própria mão até jogar.
- **No Pife**, as 3 cartas da Carta na Manga e da Extração Sombria, a mão lida pela Telepatia, o aviso da Sentinela e a carta que a cerveja molhou só vão para quem pode vê-los. Quem é atacado sabe o que perdeu; o resto da mesa, só que houve o ataque.
- Ações duplicadas (reenvio após queda) são descartadas pelo identificador da ação.
- Há limite de mensagens por conexão, anti-spam no chat, sanitização de nomes e textos e CSP sem scripts inline.
- As senhas do Mestre e das mesas são guardadas só como hash scrypt.
