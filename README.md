# 🍺 Truco da Taverna

Truco Paulista multiplayer em tempo real, jogado **em primeira pessoa** numa taverna medieval em pixel art.
Você está sentado à mesa de madeira, com suas três cartas na mão, olhando para os adversários do outro lado.
Os outros jogadores e os seis bots da casa (Brena, Tovin, Oren, Leni, Dália e Dara) aparecem sentados à mesa.

- Servidor **Node.js puro, sem dependências**: não há nada para baixar além do próprio Node.
- WebSocket próprio (RFC 6455) para o tempo real; os navegadores usam o WebSocket nativo.
- Todas as regras, cartas, pontos, turnos, bots e permissões são decididos **no servidor**.
- Cada aventureiro tem **habilidades especiais** com animação e som próprios (Clarividência e Sentinela Espectral, Reflexão, Pancada e Comer Vira, Carta na Manga e Mãos Fantasmas, Moldar Sombras e Extração Sombria, as três magias da Elsa Sylwood e as duas habilidades da Reina). Os bots também têm habilidades: Dara (Pancada), Tovin (Carta na Manga), Oren (Persuasão e Falsificação), Brena (Jogar Cerveja) e Dália (Substituição, Telepatia e Substituição Total). A Leni, a única honesta, não usa truques, mas tem a passiva **Honestidade**: com ela na mesa, nenhuma habilidade funciona. Pancada e Carta na Manga, que dependem da sorte, têm **usos por partida** em vez de recarga.
- Arte: os sete personagens enviados (recortados automaticamente), cenário e cartas gerados em pixel art, fonte pixel própria com acentos do português.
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
2. No **Painel do Mestre**, clique em **+ Criar mesa**: nome, 1v1 ou 2v2, pública ou privada, máximo de humanos, tempo por jogada, variante de regras e bots em cada assento.
3. Outros aparelhos abrem o mesmo endereço, tocam em **Entrar na Taverna**, escolhem nome e personagem e entram na mesa pelo lobby.
4. Com todos os lugares ocupados, a partida começa sozinha se o "início automático" estiver ligado. Se não estiver, o Mestre clica em **Iniciar**.

**Troque a senha inicial** em *Painel do Mestre → Alterar senha*, ou defina `MASTER_PASSWORD_HASH` (seção 3).

### Atualizando para uma versão nova

1. Pare o servidor antigo: no terminal onde ele está rodando, aperte **Ctrl+C**. Se o servidor antigo continuar rodando, ele segue mostrando a versão antiga.
2. Substitua a pasta pelos arquivos novos. Para manter mesas e senha, copie antes a pasta `data/`.
3. Rode `npm start` de novo e abra o jogo. A versão aparece no rodapé da tela inicial (por exemplo, `versão 1.16.0`).
4. Se o servidor estiver hospedado (Render etc.), envie os arquivos novos e faça um novo deploy.

A partir da versão 1.5.0, o navegador sempre confere se há arquivos novos, e a página se recarrega sozinha quando percebe que o servidor foi atualizado. Se algum aparelho ainda mostrar a versão anterior à 1.5.0, faça uma vez um recarregamento forçado: **Ctrl+F5** no computador, ou feche a aba e abra de novo no celular.

---

## 2. Testes

```bash
npm test        # requer Node 22+ (os testes de integração usam o WebSocket nativo do Node)
```

São 149 testes. Eles cobrem:

| Área | Arquivo |
|---|---|
| Força das cartas, manilhas, vira, sequência circular, embaralhamento | `test/cards.test.js` |
| Distribuição sem duplicatas, vitória das mãos, todos os empates, pontuação, TRUCO/SEIS/NOVE/DOZE, correr, aumentos ilegais, Mão de Onze, Mão de Ferro, cartas cobertas, 1v1 e 2v2, sigilo das cartas, centenas de partidas aleatórias | `test/engine.test.js` |
| IA: só ações legais, sem acesso a cartas ocultas, decisões coerentes, Difícil vence Fácil | `test/ai.test.js` |
| Habilidades: recarga, uso só na própria vez, alvo em dupla, sigilo da Clarividência, jogada às cegas da Reflexão (inclusive na mão seguinte), Pancada preservando quantidades, Carta na Manga sempre mais forte e vinda do monte, bot ofuscado, Substituição (troca certa, sem troca quando não há carta melhor, alvo em dupla, IA da Dália decidindo só com a própria visão), Moldar Sombras (qualquer carta, validações, cópia que empata com a verdadeira, aura só em jogada aberta, carta forjada acompanhando a Substituição) | `test/abilities.test.js` |
| Habilidades dos bots: quais habilidades cada bot tem, recargas independentes, várias habilidades diferentes na mesma vez (as de recarga uma vez; Pancada e Carta na Manga repetidas na mesma vaza até acabarem os usos), a IA da Dália encadeando Telepatia e Substituição só quando compensa, Persuasão (carta mais forte sai coberta, inclusive na mão seguinte), Jogar Cerveja (carta some sem ser revelada e não volta pelo monte), passe automático de quem fica sem cartas, Telepatia (visão marcada e usada pela IA), Substituição Total (troca completa e bloqueio com quantidades diferentes), Falsificação (cópia dourada), escolhas válidas da IA para cada habilidade e 12 partidas completas com todas as habilidades | `test/bot-abilities.test.js` |
| Honestidade da Leni: com ela na mesa nenhuma habilidade funciona para ninguém (adversários, parceiro e habilidades que só mexem nas próprias cartas), com o motivo certo, efeitos em andamento apagados quando ela chega no meio da mão, habilidades de volta quando ela sai, e partidas inteiras sem nenhuma habilidade | `test/honestidade.test.js` |
| Versos das cartas: cada carta tem o verso de quem a recebeu na distribuição e o leva junto na Pancada (inclusive em Pancadas seguidas), na Substituição e na Substituição Total, até a mesa; Moldar mantém o verso, Carta na Manga traz o do dono, Cerveja tira a carta com o verso; eventos só com versos (nunca cartas); partidas salvas antes disso continuam funcionando | `test/origens.test.js` |
| IA e habilidades alheias: a Dália que lê a mente do Makoto deixa de confiar na vitória com o Moldar Sombras pronto e nunca aumenta nesse caso, quais ameaças a mesa aponta (recarga, usos, vaza, Mão de Ferro, Leni), Cerveja, Persuasão, Falsificação e Substituição baixando a confiança, bots que guardam Pancada e Carta na Manga para a hora certa, e a dificuldade Profissional jogando partidas inteiras | `test/ai-threats.test.js` |
| Elsa Sylwood e Reina Kurasaki: catálogo e usos por partida, cada magia destrói **uma** carta sorteada do alvo sem revelá-la a ninguém, as três magias duas vezes na mesma vez, quem fica sem cartas passa a vez, cópia forjada destruída perde a marca, bloqueio pela Honestidade e pela Mão de Ferro, Pancada Rápida com as mesmas regras da Pancada, Troca Rápida tirando a vira nova do monte (a manilha acompanha, muda o vencedor da vaza em andamento e a carta presa pela Persuasão), estimativas da IA contra essas ameaças e partidas inteiras de estresse | `test/novas-personagens.test.js` |
| Clarividência em dupla: quem usou e o parceiro veem a mão do alvo (e só ela), os adversários e quem assiste não recebem nenhuma carta, a visão acompanha as jogadas e acaba no fim da mão, nada muda no 1 contra 1, a Telepatia não é compartilhada, parceiro ofuscado não vê, Mão de Ferro e Honestidade apagam tudo, duas visões na mesma dupla sem repetir, e o bot parceiro usando só as cartas mostradas | `test/clarividencia-dupla.test.js` |
| Sentinela Espectral, Mãos Fantasmas e Comer Vira: catálogo e usos por personagem (Pancada 6 com a Luci e 10 com a Dara, Carta na Manga 4 com o Kennay e 6 com o Tovin), o alerta da sentinela só para quem invocou e o parceiro, análise exata por minimax (inclusive empates e mãos vazias), habilidades dos adversários na conta, duração e recarga, o bot parceiro confiando no grito e ninguém blefando contra a sentinela; roubo de carta sorteada sem revelá-la, 4 usos de uma vez, carta extra que passa de mão sem repetir carta no baralho, até 4 extras, carta que deixa de ser extra, IA jogando com 4 a 7 cartas; mão sem manilha na hora, empates, recarga, vira nova na mão seguinte, as outras habilidades sem manilha, e partidas inteiras de estresse | `test/sentinela-fantasmas-vira.test.js` |
| Extração Sombria: catálogo (6 usos, sem recarga), carta extra copiada de uma carta jogada sem revelar qual, marca de sombra só para quem criou, sorteio primeiro da força e depois da carta (medido em 600 sorteios), cartas viradas e cópias repetidas fora do sorteio, várias extrações na mesma vez e cartas de vazas anteriores, sombra que se desfaz no fim da mão, bloqueios (Leni, Mão de Ferro, pedido pendente), convivência com Mãos Fantasmas, Pancada e Comer Vira, IA e Sentinela contando a ameaça, e partidas inteiras de estresse | `test/extracao-sombria.test.js` |
| Servidor real via WebSocket: só o Mestre cria mesas, bloqueio de ações administrativas, limite de tentativas de senha, entrada nos assentos (inclusive disputa simultânea), espectadores, senha de mesa, partidas 1v1 e 2v2, cartas ocultas na rede, ações duplicadas, reconexão, controle manual de bot pelo Mestre, chat/anti-spam/silenciar, recuperação após reinício, habilidades pela rede sem vazar cartas, Dália usando a Substituição sozinha e pelo Mestre (com várias habilidades na mão do Mestre), mesa só de bots com habilidades indo até o fim, Honestidade da Leni pela rede (inclusive o Mestre trocando um bot por ela no meio da mão), mesa só de bots com a Leni sem nenhuma habilidade, Misumi Makoto moldando uma carta sem vazar para o adversário, modo espectador (mesa inteira com as cartas de todos, perspectiva de cada jogador, nada disso para quem está sentado, mesa de cartas fechadas, Mestre sempre vendo, Mestre que assume um bot vendo só aquele assento), plateia entrando e saindo no meio da vez de um bot sem travar a mesa nem cancelar o relógio do jogador | `test/integration.test.js` |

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
- **Seleção:** nome (obrigatório) e um dos sete avatares: Meia Noite (Mago Élfico), Seirios (Guerreiro Blindado), Luci (Guerreira Lupina), Kennay (Mago das Cartas), Misumi Makoto (Andarilho das Sombras), Elsa Sylwood (Maga da Destruição) e Reina Kurasaki (Berserk Velocista). Cada cartão mostra as habilidades (com a recarga ou os usos por partida) e uma prévia do baralho do avatar.

### Baralhos personalizados
Cada avatar humano joga com um baralho próprio, e dois bots também têm o seu (Dália e Oren). Todos na mesa veem as cartas e os versos de cada jogador no estilo dele. Os outros bots e a vira usam o baralho clássico da taverna.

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

Toda a arte é gerada no navegador, em `public/js/cards-art.js`.

### Habilidades especiais
Cada aventureiro tem uma ou mais habilidades (a Elsa tem três e a Reina tem duas). O botão de cada uma fica ao lado do TRUCO, com o ícone em pixel art e uma barrinha que mostra a recarga (ou, nas habilidades de usos por partida, quantos usos restam). No celular, os botões se arrumam em fileiras ao lado da vira. As plaquinhas dos outros jogadores também mostram o ícone e quantas mãos faltam (ou `×2`, `×1`... para os usos).

| Aventureiro | Habilidade | Recarga | Efeito |
|---|---|---|---|
| Meia Noite | **Clarividência** | 3 mãos | Os olhos dele brilham em verde e ele vê as cartas de um adversário até o fim da mão. As cartas aparecem viradas para ele na mão do alvo e na plaquinha do alvo, e acompanham as jogadas. Em dupla, ele escolhe **um** dos dois adversários, e **o parceiro dele também vê as cartas desse adversário** (na plaquinha do alvo, com o aviso "◉ Meia Noite mostra", e no leque do alvo na cena). O alvo é avisado de quem está vendo ("Meia Noite está vendo as suas cartas, e Fulano também!") e todos veem o olho verde sobre ele. |
| Meia Noite | **Sentinela Espectral** | 2 mãos | Ele diz no chat "Sentinela Espectral, vigie!" e invoca um pequeno espírito encapuzado, de corpo translúcido e olhos azulados, que flutua ao redor dele até o fim da mão (todos veem o espírito). A sentinela enxerga as cartas de todos e analisa a mão com lógica: resolve o resto da mão supondo que os dois lados joguem o melhor possível. Se concluir que a equipe dele **não tem como ganhar aquela mão** (os adversários têm cartas boas demais, ou uma habilidade pronta capaz de virar a mão), solta um **grito espectral**. Enquanto houver um caminho para ganhar, fica quieta. Ela reavalia a cada jogada e a cada habilidade usada, e pode gritar no meio da mão. O grito e o estado dela ("quieta" ou "SEM SAÍDA!", presos ao quadro da vira) só aparecem para Meia Noite e, em dupla, para o parceiro; os adversários veem o espírito, mas nunca sabem o que ele disse. Ela não mostra carta nenhuma. |
| Seirios | **Reflexão** | 3 mãos | Ele reflete a luz no escudo e ofusca um adversário (em dupla, escolhe qual). Na **próxima jogada** do alvo, ele não vê as próprias cartas (inclusive para decidir truco), não pode jogar coberta e escolhe uma das cartas viradas às cegas, pela posição. A ordem das cartas dele é embaralhada no servidor. Se a mão acabar antes, o clarão vale para a mão seguinte. Depois da jogada, a vista volta. |
| Luci | **Pancada** | 6 usos por partida | Ela soca a mesa: tudo pula, as cartas de todas as mãos voam para o centro, giram em velocidades diferentes, se cruzam no ar e voam para mãos diferentes. Cada jogador fica com a mesma quantidade de cartas, sorteadas entre todas as que estavam nas mãos (pode até voltar alguma que já era dele). **Cada carta leva o verso de quem a recebeu na distribuição:** se o 3 de espadas do Kennay cair na sua mão, ele continua com o verso de aço, na sua mão e na mesa quando for jogado. Os versos são visíveis para todos, como numa mesa de verdade, então dá para ver de quem eram as cartas que foram parar em cada mão (mas não quais são). |
| Luci | **Comer Vira** | 3 mãos | Ela abocanha a carta virada do monte. Sem vira não há manilha: até o fim daquela mão **nenhuma carta é manilha** (nem o Zap, o gato) e todas valem pela ordem comum, do 3 ao 4; cartas de mesmo valor empatam. Vale na hora, inclusive para as cartas já jogadas na vaza em andamento. A vira comida sai do jogo, e na mão seguinte há uma vira nova. Sem vira, a Troca Rápida da Reina não tem o que trocar. |
| Kennay | **Carta na Manga** | 4 usos por partida | Ele escolhe uma carta da mão e a troca por uma do monte (nunca uma que esteja em outra mão, na mesa ou seja a vira). A força da nova é sorteada (primeiro o nível de força, depois a carta), mas é **sempre maior** que a trocada. O Zap não tem como melhorar. Só ele fica sabendo qual carta entrou; os outros veem a carta saindo da manga. |
| Kennay | **Mãos Fantasmas** | 4 usos por partida | Duas mãos espectrais atravessam a mesa e trazem uma carta **sorteada** de um adversário (em dupla, ele escolhe de qual). O adversário fica com uma carta a menos e Kennay com uma a mais, com o verso de quem era a dona. Só ele e a vítima sabem qual carta foi. A carta roubada é uma **carta extra**, marcada com "EXTRA" na mão dele: se ele não a jogar, ela **continua com ele nas mãos seguintes** (fica fora do baralho, então nunca aparece repetida), e dá para guardar até quatro ao mesmo tempo (sete cartas na mão). Jogada, deixa de ser extra. Se a carta sair da mão dele por outra habilidade (uma Pancada, por exemplo), também deixa de ser extra. Os quatro usos podem ser gastos de uma vez. |
| Misumi Makoto | **Moldar Sombras** | 6 mãos | Ele escolhe uma das suas cartas e, num painel com as 40 cartas em ordem de força (manilhas primeiro), escolhe em qual ela se transforma, inclusive o Zap. A carta se desfaz em fumaça e se refaz na nova forma. A carta de sombra é uma **cópia**: pode existir ao mesmo tempo que a verdadeira na mão de outro jogador, e se as duas caírem na mesma vaza, elas empatam. Assim, escolher uma carta nunca revela nada sobre as mãos alheias. Ao ser jogada aberta, a carta moldada aparece na mesa envolta numa aura de sombra. Só ele fica sabendo qual carta criou. A recarga é a mais longa do jogo porque ele escolhe exatamente a carta que quer. |
| Misumi Makoto | **Extração Sombria** | 6 usos por partida | Ele puxa a sombra de uma carta que **já foi jogada aberta na mesa nesta mão**, por ele ou por qualquer outro jogador (vale carta de vaza anterior), e ela vira uma **carta de sombras extra** na mão dele: uma cópia da original, com a mesma força. Ele não escolhe: sorteia-se primeiro a **força** (fraca: 4 a 7; média: Q, J, K; forte: A, 2, 3 e manilhas) entre as que existem na mesa, e depois a carta. Só ele sabe de qual carta veio a sombra; os outros veem apenas que ele ficou com uma carta a mais, e a cópia aparece como sombra quando é jogada. Cartas viradas não deixam sombra, e ele não pode ter duas cópias da mesma carta. A sombra que não for jogada **se desfaz no fim da mão**. Sem recarga: os 6 usos podem ser gastos quando e quantas vezes ele quiser, até vários na mesma vez (dá para chegar a oito cartas na mão). |
| Elsa Sylwood | **Gota de Fogo** | 2 usos por partida | Uma pequena bola de fogo sai do orbe do cajado, cai na mão de um adversário (em dupla, ela escolhe qual) e **destrói uma carta sorteada**. A carta sai do jogo e só o dono fica sabendo qual era. |
| Elsa Sylwood | **Relâmpago** | 2 usos por partida | Um raio roxo-azulado fulmina uma carta sorteada de um adversário. Mesmo efeito da Gota de Fogo. |
| Elsa Sylwood | **Fluxo de Gelo** | 2 usos por partida | Uma rajada constante de ar azulado e branco congela uma carta sorteada de um adversário, que estilhaça. Mesmo efeito da Gota de Fogo. |
| Reina Kurasaki | **Pancada Rápida** | 6 usos por partida | A Pancada da Luci em supervelocidade: a loba vira um vulto, a mesa estala e as cartas de todas as mãos já voltaram embaralhadas em menos de um segundo, cada uma com o verso de quem era a dona. As regras são as mesmas da Pancada (cada um continua com a mesma quantidade de cartas). |
| Reina Kurasaki | **Troca Rápida** | 4 usos por partida | Ela troca a carta da **vira** por outra sorteada do monte (nunca uma que esteja numa mão, na mesa ou destruída). A **manilha muda na hora**, inclusive para as cartas já jogadas na vaza em andamento; vazas já decididas não mudam. A carta é totalmente aleatória: se sair uma do mesmo valor, a manilha continua a mesma. A vira antiga volta para o monte. |

Como usar:

- A habilidade só pode ser usada **na sua vez, antes de jogar a carta**. Usar a habilidade não gasta a vez.
- Não vale com pedido de truco aguardando resposta nem na Mão de Ferro.
- Quem está ofuscado não consegue usar a própria habilidade e perde a Clarividência enquanto durar o clarão. Isso vale por pessoa: se o parceiro do Meia Noite for ofuscado, só ele deixa de ver as cartas mostradas; se o ofuscado for o Meia Noite, o parceiro continua vendo.
- A Clarividência compartilhada vale para parceiro humano ou bot (o bot parceiro passa a jogar sabendo a mão do alvo). A Telepatia da Dália continua só dela.
- A recarga é contada em **mãos** a partir da mão em que a habilidade foi usada. Todas começam prontas, e um toque de sino avisa quando voltam.
- **As habilidades da Elsa e da Reina não têm recarga:** cada uma tem um número de usos por partida (2 para cada magia, 6 para a Pancada Rápida, 4 para a Troca Rápida), gastos quando e quantas vezes a jogadora quiser, até todos na mesma vez. Somando as três magias, a Elsa destrói até 6 cartas por partida e pode zerar a mão de um adversário numa só vez: **quem fica sem cartas passa a vez sem jogar** (a vaza é decidida entre as cartas que foram à mesa). Com a Leni na mesa, nada disso funciona.
- **Pancada e Carta na Manga dependem da sorte**, por isso não têm recarga: cada uma tem um número de **usos por partida** (Pancada: 6 com a Luci e 10 com a Dara; Carta na Manga: 4 com o Kennay e 6 com o Tovin), que o jogador gasta quando e **quantas vezes quiser**, até várias vezes seguidas na mesma vaza (por exemplo, puxar três cartas da manga de uma vez). Os usos voltam na partida seguinte.
- Os bots reagem às habilidades com falas próprias. O piloto automático não usa habilidades.

#### Habilidades dos bots
| Bot | Habilidade | Recarga | Efeito |
|---|---|---|---|
| Dara | **Pancada** | 10 usos por partida | Igual à da Luci: ela bate na mesa (com o braço de ferreira) e todas as cartas das mãos são embaralhadas entre os jogadores. |
| Tovin | **Carta na Manga** | 6 usos por partida | Igual à do Kennay: troca a carta mais fraca por uma do monte, sempre mais forte. Só ele sabe qual entrou. |
| Oren | **Persuasão** | 4 mãos | Com voz mansa e uma espiral dourada, ele convence um adversário: na **próxima jogada** dele, a **carta mais forte** que tiver sai **virada**, sem valer nada, seja qual for a carta clicada. O alvo vê a carta presa em destaque e as outras apagadas, e notas douradas giram sobre a cabeça dele. Se a mão acabar antes, a persuasão vale para a mão seguinte. Persuadido não pode jogar coberta por conta própria (já vai sair coberta). |
| Oren | **Falsificação** | 6 mãos | Pena, tinta e carimbo: ele transforma uma das cartas dele em **qualquer carta do baralho**, como o Moldar Sombras do Makoto. É uma cópia (pode coexistir com a verdadeira, e as duas empatam na mesma vaza). Jogada aberta, aparece na mesa com um **selo dourado**. |
| Brena | **Jogar Cerveja** | 4 mãos | Ela "tropeça" com a caneca e derrama cerveja na **melhor carta** de um adversário (em dupla, escolhe qual). A carta encharcada sai do jogo: o dono vê qual era (ela escorre e some da mão), os outros só sabem que ele ficou com uma carta a menos. A carta não volta pelo monte (nem pela Carta na Manga). |
| Dália | **Substituição** | 4 mãos | Troca a **pior carta dela** pela **melhor carta** de um adversário. As duas cartas cruzam a mesa e mudam de mão com o verso de quem era a dona (a sua carta na mão da Dália continua com o seu verso; a dela, na sua mão, com o violeta). Se ele não tiver nenhuma carta mais forte que a pior dela, nada muda, mas a recarga é gasta do mesmo jeito. |
| Dália | **Telepatia** | 3 mãos | Os olhos dela brilham em violeta e ondas mentais chegam à cabeça do alvo: ela vê as cartas dele até o fim da mão, como a Clarividência do Meia Noite. O alvo é avisado e todos veem um olho violeta sobre ele. |
| Leni | **Honestidade** (passiva) | — | A única honesta da taverna. **Com a Leni na mesa, nenhuma habilidade funciona**, para ninguém: nem as dos adversários, nem as do parceiro dela, nem as que só mexem nas próprias cartas (Carta na Manga, Moldar Sombras, Falsificação). Os botões ficam apagados com o motivo, e os bots jogam só no truco. Se o Mestre colocar a Leni na mesa no meio de uma mão, quem estava ofuscado, persuadido ou vendo as cartas de alguém volta ao normal na hora (cartas já transformadas continuam como estão). Quando ela sai, as habilidades voltam. Não tem botão nem recarga, e a plaquinha dela mostra o escudo dourado. |
| Dália | **Substituição Total** | 6 mãos | Um redemoinho de cartas cruza a mesa: ela troca **todas** as cartas dela com as de um adversário, que fica com as dela. Cada carta mantém o verso de quem era a dona. Só funciona se os dois tiverem o **mesmo número de cartas**. |

Regras comuns às habilidades dos bots (e às dos aventureiros):

- Na sua vez, quem tem **mais de uma habilidade pode usar várias**, uma depois da outra, antes de jogar a carta: a Dália pode ler a mente com a Telepatia e, sabendo as cartas do alvo, fazer a Substituição. As de recarga, naturalmente, só uma vez; as de usos por partida podem se repetir. Cada habilidade tem a **sua própria recarga** (ou os seus usos). A IA dos bots faz o mesmo: depois de cada habilidade, dá tempo de a animação terminar e decide de novo. Para não torrar os usos, os bots Normal, Difícil e Profissional só repetem a Pancada ou a Carta na Manga na mesma vaza quando a mão vale mais (truco aceito) ou a partida está no fim. A Dália, com a mente do alvo lida, só faz a Substituição quando o alvo tem uma carta melhor que a pior dela.
- **Cartas que mudam de mão levam o verso de quem era a dona** (Pancada, Substituição e Substituição Total). A carta moldada ou falsificada mantém o verso que tinha, e a que sai da manga vem com o verso de quem a puxou.
- Quem fica **sem cartas** (por causa da cerveja) passa a vez automaticamente nas vazas que faltarem; a jogada vazia não vale nada e não aparece na mesa.
- A IA dos bots decide sozinha, na vez dela e antes de jogar, usando só a própria visão: as cartas dela, a mesa e, no caso da Dália, as cartas que ela leu com a Telepatia (é por isso que ela costuma ler a mente primeiro e só faz a Substituição Total quando a mão do alvo é claramente melhor). Ninguém consulta cartas alheias por fora das regras. A preferência de alvo é quem ainda vai jogar na vaza.
- Quando o Mestre assume um bot pelo painel, aparece **um botão para cada habilidade** do bot, com a recarga de cada uma. As plaquinhas dos bots mostram todos os ícones.
- Cada bot tem falas próprias ao usar a habilidade, e quem é alvo reage.

Cada habilidade tem banner, partículas e som sintetizado próprios:

- **Clarividência:** feixe de luzinhas verdes até as cartas do alvo, acorde etéreo e sininhos. Em dupla, um fio de luz liga os olhos do Meia Noite aos do parceiro, que ficam com um brilho verde mais fraco.
- **Reflexão:** clarão girando no escudo, raio de luz e "shiiing" metálico. Para quem é ofuscado, a tela fica branca, sobra um brilho sobre as cartas e se ouve um zumbido no ouvido.
- **Pancada:** soco na madeira com rosnado, lascas, onda de choque, tremor de câmera, canecas tilintando e o som das cartas sendo embaralhadas.
- **Carta na Manga:** a carta some na manga e volta trocada, com brilho arcano roxo e o tinido da lâmina de metal.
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
- A cena é uma projeção 3D de verdade, desenhada em pixel art:
  - taverna renderizada por raios (paredes de pedra, vigas, piso, lareira com fogo animado, janelas para a vila ao anoitecer, estandartes, balcão com garrafas, barris e lanternas)
  - frequentadores ao fundo, poeira iluminada, brasas e fumaça
- Em 1v1, o adversário fica do outro lado da mesa. Em 2v2, o parceiro fica à frente e os adversários nas cabeceiras laterais, do lado de fora da borda da mesa (a largura da mesa se ajusta ao formato da tela). A ordem de jogo é anti-horária, como no truco brasileiro.
- Mexa o mouse ou arraste o dedo na cena para olhar levemente ao redor. A opção "Reduzir movimentos" atenua o efeito.
- Os personagens respiram, piscam, olham as cartas, erguem a caneca e observam a mesa. Eles também reagem:
  - comemoram, se irritam, se surpreendem e caçoam
  - no TRUCO, inclinam-se e batem na mesa
- SEIS, NOVE e DOZE têm efeitos cada vez mais fortes: clarões, raios, brasas e tremor.

### Assistir a uma partida
Quem clica em **Assistir** no lobby (ou entra numa partida em andamento) vira espectador e ganha um painel de perspectiva, no canto inferior direito (no celular, uma fileira de retratos acima das cartas):

- **Mesa inteira** (padrão): o espectador não senta no lugar de ninguém e vê **todos os jogadores** em volta da mesa. Em 1v1, um em cada cabeceira; em 2v2, dois nas cabeceiras e dois ao fundo, com parceiros alternados e a ordem de jogo correndo da direita para a esquerda. As **cartas de cada um** aparecem na plaquinha sobre a cabeça dele e no leque que ele segura, já virado para a câmera. No celular, as mãos ficam num painel 2×2 na parte de baixo da tela, com a vez destacada.
- **Perspectiva de um jogador:** um clique no nome dele e a cena passa para os olhos daquele jogador, com **as cartas dele na mão**, exatamente como ele vê: adversários com as cartas viradas, o que a Clarividência ou a Telepatia mostram a ele, a carta presa pela Persuasão. Dá para trocar de jogador ou voltar para a mesa inteira a qualquer momento, e a troca vale só para quem pediu.
- Quem assiste vê um pouco mais que o jogador em dois casos: se ele estiver **ofuscado** ou na **Mão de Ferro** (não vê as próprias cartas), o espectador vê as cartas com um aviso; e as cartas **moldadas ou falsificadas** aparecem marcadas (`SOMBRA`, `FALSA`).
- As cartas mantêm o verso de quem era a dona, também para o espectador.
- O espectador não joga, não usa habilidades e não aparece para os outros como jogador. Tudo é narrado em terceira pessoa e o placar aparece como Equipe A e Equipe B.
- **Quem está jogando é avisado:** um selo "👁 N assistindo (veem as cartas)" aparece sob o aviso de vez.
- **Cartas abertas ou fechadas:** por padrão, quem assiste vê as cartas. Como um jogador poderia abrir outra janela e espiar a própria mesa como espectador, o Mestre pode desligar isso por mesa, em **Configurar → Espectadores veem as cartas**. Com a opção desligada, o espectador continua podendo ver a mesa inteira e trocar de perspectiva, mas só com os versos das cartas. O Mestre sempre vê as cartas quando assiste (e, quando **assume** um bot, vê só as daquele assento, como qualquer jogador).

### Painel do Mestre
- Criar, nomear, configurar, bloquear e excluir mesas.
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
- **Sentinela Espectral e os bots:** a análise da sentinela fica em `server/ai/sentinel.js`. Ela usa todas as cartas da mesa (é o poder da habilidade) e resolve o resto da mão por minimax; para cada habilidade que os adversários ainda podem usar, sorteia o que aconteceria e mede em quantos casos a mão fica perdida (grita a partir de 80% e só se acalma abaixo de 60%). O bot que é parceiro de quem invocou recebe o mesmo aviso que um parceiro humano: com o grito, não pede truco e quase sempre corre de um pedido. E nenhum bot blefa contra uma equipe que tem uma sentinela vigiando.
- **Personalidades:**
  - **Brena** (a Taverneira): ousada, blefa e provoca.
  - **Tovin** (o Garçom): imprevisível, brincalhão.
  - **Oren** (o Taverneiro): paciente e calculista; lê os blefes dos adversários mesmo no Normal.
  - **Leni** (a Escrivã): metódica, anota tudo; também lê os blefes dos adversários. A única honesta: não usa habilidades e nenhuma funciona com ela.
  - **Dália** (a Ilusionista): charmosa, blefa muito; lê mentes e troca cartas.
  - **Dara** (a Ferreira): a mais agressiva da casa; pede truco como quem bate na bigorna.
- **Habilidades:** a IA escolhe entre as habilidades prontas por prioridade (Telepatia antes de tudo; Substituição Total só com vantagem clara ou em desespero; Persuasão em quem ainda vai jogar; Cerveja cedo ou com a mão valendo mais; Falsificação da pior carta; Carta na Manga e Pancada com mão fraca). No Difícil e no Profissional ela usa com mais critério e guarda os usos limitados de Pancada e Carta na Manga para mãos valendo mais ou para o fim da partida; no Fácil, mais ao acaso.
- Todos podem ser colocados em qualquer mesa e assumidos pelo Mestre pelo painel.
- Cada bot tem falas próprias, sem repetições seguidas.

---

## 8. Organização do código

```
server/
  index.js          HTTP (arquivos estáticos, /healthz) + WebSocket
  ws.js             WebSocket RFC 6455 sem dependências (ping/pong, limites)
  game-server.js    sessões, protocolo, permissões, sincronização, painel do Mestre
  tables.js         mesas: assentos, espectadores, ciclo da partida, bots, cronômetro, falas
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
  index.html, css/style.css
  js/main.js        orquestra telas, rede, cena e som
  js/net.js         conexão com reconexão automática e indicador
  js/scene/         câmera 3D, taverna, mesa, personagens, efeitos
  js/ui/            telas, HUD da mesa, painel do Mestre
  js/audio.js       música e sons procedurais
  js/cards-art.js   arte das cartas
  js/abilities-art.js ícones e textos das habilidades
  assets/           sprites dos personagens, fonte pixel, ícone
scripts/
  prepare_sprites.py  recorta as artes dos personagens (remove fundo, gera sentado/retrato)
  build_font.py       gera a fonte "Taverna Pixel"
  hash-password.js    gera o hash da senha do Mestre
test/               testes (node:test)
```

Para trocar as artes dos personagens, coloque as imagens novas como `1.png` a `13.png`, na ordem Brena (Taverneira), Tovin (Garçom), Oren (Taverneiro), Meia Noite, Seirios, Luci, Kennay, Leni (Escrivã), Dália (Ilusionista), Dara (Ferreira), Misumi Makoto (Andarilho), Elsa Sylwood (Maga) e Reina Kurasaki (Berserk). Dá para mandar só algumas (o script pula os números que faltam). Artes com fundo branco ou já transparente funcionam. Depois rode `python3 scripts/prepare_sprites.py <pasta>`, o que requer Pillow, numpy e scipy. As imagens que faltarem são puladas, então dá para refazer só um personagem.

---

## 9. Segurança

- Toda jogada, pedido, resposta e permissão é validada no servidor. O navegador nunca decide cartas, pontos ou acesso de Mestre.
- Cada jogador recebe apenas a própria mão. As cartas cobertas e as mãos alheias nunca saem do servidor para quem está jogando. Os bots também não as veem.
- **Espectadores:** as mãos de todos só são enviadas a quem **não está sentado** naquela mesa, e só se a mesa estiver com as cartas abertas (ou se for o Mestre). Quem decide é o servidor, pelo assento do jogador; pedir outra perspectiva estando sentado é recusado. Isso não impede que um jogador abra o jogo em outro navegador e assista à própria mesa como se fosse outra pessoa. Para partidas a sério, desligue **Espectadores veem as cartas** na mesa (ou deixe a mesa privada e bloqueie a entrada).
- Os versos das cartas são públicos (todos veem as costas das cartas na mão dos outros): a visão de cada jogador traz só de quem era cada carta, nunca qual é. Quais cartas são continua secreto.
- Habilidades são decididas e aplicadas no servidor. Só quem usou a Clarividência e, em dupla, o parceiro dele recebem as cartas do alvo (nunca os adversários nem quem assiste com as cartas fechadas), a Sentinela Espectral entrega só um aviso (grita ou fica quieta) a quem invocou e ao parceiro, sem nenhuma carta junto, só Kennay e a vítima sabem qual carta as Mãos Fantasmas levaram, só Kennay recebe a carta que saiu da manga, só Makoto conhece a carta que moldou e de qual carta jogada extraiu a sombra, e na Substituição e na Substituição Total só a Dália (ou o Mestre que a controla) e o alvo conhecem as cartas trocadas, só o dono sabe qual carta a Brena encharcou, e só o Oren conhece a carta falsificada. Na Persuasão, quem escolhe a carta é o servidor. A Honestidade da Leni também é aplicada no servidor: com ela na mesa, qualquer pedido de habilidade é recusado, mesmo forjado fora da interface. A IA dos bots decide sem acesso a cartas alheias (a Telepatia só entrega à Dália o que a regra permite). Os eventos enviados a todos dizem apenas quem usou o quê. O ofuscado deixa de receber a própria mão até jogar.
- Ações duplicadas (reenvio após queda) são descartadas pelo identificador da ação.
- Há limite de mensagens por conexão, anti-spam no chat, sanitização de nomes e textos e CSP sem scripts inline.
- As senhas do Mestre e das mesas são guardadas só como hash scrypt.
