# 🍺 Truco da Taverna

Truco Paulista multiplayer em tempo real, jogado **em primeira pessoa** numa taverna medieval em pixel art.
Você está sentado à mesa de madeira, com suas três cartas na mão, olhando para os adversários do outro lado.
Os outros jogadores e os bots (Brena, Oren e Leni) aparecem sentados à mesa.

- Servidor **Node.js puro, sem dependências**: não há nada para baixar além do próprio Node.
- WebSocket próprio (RFC 6455) para o tempo real; os navegadores usam o WebSocket nativo.
- Todas as regras, cartas, pontos, turnos, bots e permissões são decididos **no servidor**.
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

1. Na tela inicial, toque em **Acesso do Mestre** e digite a senha inicial: `TavernA!M3stre#9K4v27P`.
2. No **Painel do Mestre**, clique em **+ Criar mesa**: nome, 1v1 ou 2v2, pública ou privada, máximo de humanos, tempo por jogada, variante de regras e bots em cada assento.
3. Outros aparelhos abrem o mesmo endereço, tocam em **Entrar na Taverna**, escolhem nome e personagem e entram na mesa pelo lobby.
4. Com todos os lugares ocupados, a partida começa sozinha se o "início automático" estiver ligado. Se não estiver, o Mestre clica em **Iniciar**.

**Troque a senha inicial** em *Painel do Mestre → Alterar senha*, ou defina `MASTER_PASSWORD_HASH` (seção 3).

---

## 2. Testes

```bash
npm test        # requer Node 22+ (os testes de integração usam o WebSocket nativo do Node)
```

São 48 testes. Eles cobrem:

| Área | Arquivo |
|---|---|
| Força das cartas, manilhas, vira, sequência circular, embaralhamento | `test/cards.test.js` |
| Distribuição sem duplicatas, vitória das mãos, todos os empates, pontuação, TRUCO/SEIS/NOVE/DOZE, correr, aumentos ilegais, Mão de Onze, Mão de Ferro, cartas cobertas, 1v1 e 2v2, sigilo das cartas, centenas de partidas aleatórias | `test/engine.test.js` |
| IA: só ações legais, sem acesso a cartas ocultas, decisões coerentes, Difícil vence Fácil | `test/ai.test.js` |
| Servidor real via WebSocket: só o Mestre cria mesas, bloqueio de ações administrativas, limite de tentativas de senha, entrada nos assentos (inclusive disputa simultânea), espectadores, senha de mesa, partidas 1v1 e 2v2, cartas ocultas na rede, ações duplicadas, reconexão, controle manual de bot pelo Mestre, chat/anti-spam/silenciar, recuperação após reinício | `test/integration.test.js` |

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
- **Seleção:** nome (obrigatório) e um dos quatro avatares: Meia Noite (Mago Élfico), Seirios (Guerreiro Blindado), Luci (Guerreira Lupina) e Kennay (Mago das Cartas). Cada cartão mostra uma prévia do baralho do avatar.

### Baralhos personalizados
Cada avatar humano joga com um baralho próprio. Todos na mesa veem as cartas e os versos de cada jogador no estilo dele. Os bots e a vira usam o baralho clássico da taverna.

| Avatar | Baralho |
|---|---|
| Meia Noite | **Madeira encantada:** cartas de madeira com as inscrições brilhando como magia da natureza, na cor do naipe (Paus verde, Copas rosa, Ouros dourado, Espadas azul). Na mão, o brilho pulsa. |
| Seirios | **Rústico de campanha:** papel envelhecido, tinta desbotada e falhada, vinco de dobra, arranhões, marca de caneca e bordas lascadas. |
| Luci | **Marcado de sangue:** cartas comuns bem manchadas (encharcado num canto, respingos, escorridos e um arrasto), pintadas em textura suave de alta resolução. Os índices dos cantos ficam por cima, com contorno claro, para a leitura continuar fácil. |
| Kennay | **Lâminas de aço:** cartas de metal escovado com desenhos coloridos gravados, bordas retas afiadas como fio de faca (com bisel) e pontas chanfradas. Na mão, um reflexo percorre a lâmina. |

Toda a arte é gerada no navegador, em `public/js/cards-art.js`.
- **Lobby:** mesas em tempo real, com modalidade, ocupantes, vagas, estado, cadeado de mesa privada e os botões **Entrar** e **Assistir**. Sem mesas, aparece "Os aventureiros aguardam o Mestre preparar as mesas."
- **Mesa:** visão em primeira pessoa com:
  - placar, valor da mão e vazas
  - vira e manilha
  - indicador de vez com cronômetro
  - suas cartas (manilhas destacadas; o Zap tem selo próprio)
  - botões TRUCO/SEIS/NOVE/DOZE e "Jogar coberta"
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

### Painel do Mestre
- Criar, nomear, configurar, bloquear e excluir mesas.
- Definir modalidade 1v1/2v2, privacidade com senha, máximo de humanos, tempo por jogada e variante de regras.
- Adicionar, remover e trocar bots e ajustar a dificuldade de cada um (Fácil, Normal, Difícil). Repetir um bot é permitido (ex.: "Brena II"), o que possibilita mesas de 4 bots.
- **Assumir** um bot: o Mestre passa a ver a mesa do assento dele e joga cartas, pede truco e responde. A IA não age enquanto isso. **Devolver à IA** retoma o automático, sincronizado no servidor.
- Assistir qualquer mesa. Iniciar, pausar, retomar, reiniciar e encerrar partidas.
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
- **Personalidades:**
  - **Brena:** ousada, blefa e provoca.
  - **Oren:** imprevisível, brincalhão.
  - **Leni:** paciente e calculista; lê os blefes dos adversários mesmo no Normal.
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
  assets/           sprites dos personagens, fonte pixel, ícone
scripts/
  prepare_sprites.py  recorta as 7 artes (remove fundo, gera sentado/retrato)
  build_font.py       gera a fonte "Taverna Pixel"
  hash-password.js    gera o hash da senha do Mestre
test/               testes (node:test)
```

Para trocar as artes dos personagens, coloque as imagens novas como `1.png` a `7.png`, na ordem Brena (Taverneira), Oren (Garçom), Leni (Taverneiro), Meia Noite, Seirios, Luci e Kennay. Depois rode `python3 scripts/prepare_sprites.py <pasta>`, o que requer Pillow, numpy e scipy.

---

## 9. Segurança

- Toda jogada, pedido, resposta e permissão é validada no servidor. O navegador nunca decide cartas, pontos ou acesso de Mestre.
- Cada jogador recebe apenas a própria mão. As cartas cobertas e as mãos alheias nunca saem do servidor. Os bots também não as veem.
- Ações duplicadas (reenvio após queda) são descartadas pelo identificador da ação.
- Há limite de mensagens por conexão, anti-spam no chat, sanitização de nomes e textos e CSP sem scripts inline.
- As senhas do Mestre e das mesas são guardadas só como hash scrypt.
