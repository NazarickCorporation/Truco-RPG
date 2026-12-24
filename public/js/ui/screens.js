// Telas fora da mesa: início, seleção de personagem, lobby, configurações,
// regras e acesso do Mestre.
import { h, clear, modal, toast, button } from './dom.js';
import { CHARACTERS, AVATAR_IDS, BOT_IDS, portraitURL, fullURL } from '../characters.js';
import { cardDataURL, DECKS, DECK_BY_AVATAR, isSmoothDeck } from '../cards-art.js';
import { ABILITIES_BY_AVATAR, ABILITY_INFO, abilityInfo, abilityIconURL, usesOf } from '../abilities-art.js';
import { APP_VERSION } from '../version.js';
import { GAMES, gameOf, modeLabel, scoreLabel } from '../games.js';
import { abilitiesOf, abilityLimit } from './pife-text.js';

export function renderTitle(app) {
  const root = clear(app.screenEl);
  root.className = 'screen title-screen';
  root.append(
    h('div.title-wrap',
      h('div.logo', h('div.logo-small', '— Bem-vindo ao —'), h('h1.logo-main', 'TRUCO DA TAVERNA'), h('div.logo-sub', '♣ Truco e Pife ♥ Taverna do Javali Dourado ♠')),
      h('div.menu',
        button('Entrar na Taverna', () => { app.sfx('click'); app.enterTavern(); }, 'gold big'),
        button('Como Jogar', () => { app.sfx('click'); openRules(app); }, 'big'),
        button('Configurações', () => { app.sfx('click'); openSettings(app); }, 'big'),
      ),
      h('button.btn.small.master-access', { onclick: () => { app.sfx('click'); openMasterLogin(app); } }, app.isMaster ? '⚙ Painel do Mestre' : 'Acesso do Mestre'),
      h('div.footnote', 'Toque ou clique para ouvir a taverna • Arraste para olhar ao redor'),
      h('div.footnote.version', `versão ${APP_VERSION}`),
    ),
  );
}

const GAME_CARDS = { truco: ['4p', '7c', 'Ae'], pife: ['8c', '9c', 'Tc'] };

/** Depois de "Entrar na Taverna": a que jogo a pessoa veio jogar. */
export function renderGames(app) {
  const root = clear(app.screenEl);
  root.className = 'screen games-screen';
  root.append(h('div.panel.games-panel',
    h('div.panel-title', 'O que vamos jogar?'),
    h('div.game-grid', Object.values(GAMES).map((g) => h('button.game-card', { 'data-game': g.id, onclick: () => { app.sfx('click'); app.chooseGame(g.id); } },
      h('div.game-fan', GAME_CARDS[g.id].map((c) => h('img', { src: cardDataURL(c, { size: 'lg' }), alt: '' }))),
      h('div.game-name', g.name),
      h('div.game-desc', g.desc),
      h('div.game-info')))),
    h('div.row-end', button('◀ Voltar', () => app.go('title'), 'small'))));
  countGames(app);
}

/** Quantas mesas cada jogo tem agora (muda enquanto a pessoa escolhe). */
export function countGames(app) {
  for (const el of app.screenEl.querySelectorAll('.game-card')) {
    const open = app.lobby.filter((t) => gameOf(t) === el.dataset.game).length;
    el.querySelector('.game-info').textContent = `${GAMES[el.dataset.game].seats} • ${open ? `${open} mesa${open > 1 ? 's' : ''}` : 'nenhuma mesa ainda'}`;
  }
}

export function renderSelect(app) {
  const root = clear(app.screenEl);
  root.className = 'screen select-screen';
  let chosen = app.profile.avatar || null;
  const pife = app.gameChoice === 'pife';
  const nameInput = h('input.input#player-name', { maxLength: 16, placeholder: 'Seu nome de aventureiro', value: app.profile.name && app.profile.name !== 'Mestre' ? app.profile.name : '', autocomplete: 'off' });
  const go = button('Sentar na Taverna', null, 'gold big');
  const err = h('div.form-error');
  const refresh = () => {
    const ok = chosen && nameInput.value.trim().length >= 2;
    go.disabled = !ok;
    for (const el of root.querySelectorAll('.char-card')) el.classList.toggle('selected', el.dataset.id === chosen);
  };
  const cards = AVATAR_IDS.map((id) => {
    const c = CHARACTERS[id];
    return h('button.char-card', { 'data-id': id, onclick: () => { chosen = id; app.sfx('pop'); refresh(); } },
      h('div.char-art', h('img', { src: fullURL(id), alt: c.name, draggable: false })),
      h('div.char-name', c.name),
      h('div.char-title', c.title),
      h('div.char-desc', c.desc),
      pife ? pifePreview(app, id) : abilityPreview(app, ABILITIES_BY_AVATAR[id], id),
      deckPreview(DECK_BY_AVATAR[id] || 'normal'));
  });
  go.onclick = async () => {
    const name = nameInput.value.trim();
    if (!chosen || name.length < 2) { err.textContent = 'Escolha um personagem e digite um nome.'; return; }
    go.disabled = true;
    const r = await app.net.request({ t: 'profile', name, avatar: chosen });
    if (!r.ok) { err.textContent = r.error; app.sfx('error'); refresh(); return; }
    app.profile = { name: r.data.name, avatar: r.data.avatar };
    app.sfx('click');
    app.go('lobby');
  };
  nameInput.addEventListener('input', () => { err.textContent = ''; refresh(); });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !go.disabled) go.onclick(); });
  root.append(h('div.panel.select-panel',
    h('div.panel-title', 'Escolha seu aventureiro'),
    pife ? h('div.small.select-note', 'No Pife os efeitos das habilidades são outros, feitos para um jogo mais longo. O baralho de cada um continua o mesmo.') : null,
    h('div.char-grid', cards),
    h('div.name-row', h('label', { for: 'player-name' }, 'Nome:'), nameInput, go),
    err,
    h('div.row-end', button('◀ Voltar', () => app.go('games'), 'small'))));
  refresh();
}

/** As mesmas linhas, com os efeitos do Pife (os textos vêm do servidor). */
function pifePreview(app, avatarId) {
  const list = abilitiesOf(app.catalog && app.catalog.pifeAbilities, avatarId);
  return abilityRows(list.map((a) => ({ id: a.id, name: a.name, limit: `1 por ${a.per}`, short: a.text, long: a.text })));
}

/** Habilidades do aventureiro na tela de escolha (uma ou várias), com a recarga ou os usos por partida. */
function abilityPreview(app, list, avatarId) {
  const limit = (a) => (a.uses ? `${usesOf(a, avatarId)} usos` : `recarga ${a.cooldown} mãos`);
  return abilityRows((list || []).map((base) => abilityInfo(app, base.id)).map((a) => ({ id: a.id, name: a.name, limit: limit(a), short: a.short, long: a.long })));
}

function abilityRows(list) {
  if (!list.length) return null;
  return h('div.char-abilities' + (list.length > 1 ? '.multi' : ''), list.map((a) => {
    return h('div.char-ability', { title: a.long },
      h('img', { src: abilityIconURL(a.id, { size: 32 }), alt: '' }),
      h('div',
        h('div.ca-name', a.name, h('span.ca-cd', ` • ${a.limit}`)),
        h('div.ca-desc', a.short)));
  }));
}

function deckPreview(deck) {
  const d = DECKS[deck];
  const cls = isSmoothDeck(deck) ? 'img.smooth' : 'img';
  return h('div.char-deck', { title: d.desc },
    h('div.deck-cards',
      h(cls, { src: cardDataURL(null, { size: 'lg', deck }), alt: 'Verso', draggable: false }),
      h(cls, { src: cardDataURL('Ac', { size: 'lg', deck }), alt: 'Ás de Copas', draggable: false }),
      h(cls, { src: cardDataURL('Kp', { size: 'lg', deck }), alt: 'Rei de Paus', draggable: false })),
    h('div.deck-name', 'Baralho: ' + d.name));
}

const STATUS_LABEL = { waiting: 'Aguardando', playing: 'Em jogo', paused: 'Pausada', finished: 'Finalizada' };

export function renderLobby(app) {
  const root = clear(app.screenEl);
  root.className = 'screen lobby-screen';
  const list = h('div.table-list');
  const me = app.profile;
  root.append(h('div.panel.lobby-panel',
    h('div.lobby-head',
      h('div.me-chip', me.avatar ? h('img.portrait', { src: portraitURL(me.avatar), alt: '' }) : null,
        h('div', h('div.me-name', me.name || '—'), h('div.me-sub', me.avatar ? CHARACTERS[me.avatar].name : ''))),
      h('div.lobby-actions',
        button('Trocar personagem', () => app.go('select'), 'small'),
        app.isMaster ? button('⚙ Painel do Mestre', () => app.openAdmin(), 'small gold') : null,
        button('⚙ Ajustes', () => openSettings(app), 'small'),
        button('◀ Sair', () => app.go('title'), 'small'))),
    h('div.panel-title', 'Mesas da Taverna'),
    (app.gameTabsEl = h('div.game-tabs', { role: 'group', 'aria-label': 'Jogo' }, Object.values(GAMES).map((g) => h('button.game-tab', {
      'data-game': g.id, onclick: () => { app.sfx('click'); app.gameChoice = g.id; renderLobbyList(app); },
    })))),
    list));
  app.lobbyListEl = list;
  renderLobbyList(app);
}

export function renderLobbyList(app) {
  const list = app.lobbyListEl;
  if (!list || !list.isConnected) return;
  // o servidor avisa a cada jogada de cada mesa: só refaz a lista se algo nela mudou, senão o clique num botão se perderia
  const key = JSON.stringify([app.gameChoice, app.lobby]);
  if (list.shown === key) return;
  list.shown = key;
  clear(list);
  // as abas não são recriadas: as mesas mudam a toda hora e o clique se perderia
  for (const tab of app.gameTabsEl.children) {
    const { game } = tab.dataset, on = game === app.gameChoice;
    tab.classList.toggle('on', on);
    tab.setAttribute('aria-pressed', String(on));
    tab.textContent = `${GAMES[game].name} (${app.lobby.filter((t) => gameOf(t) === game).length})`;
  }
  const tables = app.lobby.filter((t) => gameOf(t) === app.gameChoice);
  if (!tables.length) {
    list.append(h('div.empty-lobby', h('div.empty-icon', '🕯'), `Os aventureiros aguardam o Mestre preparar uma mesa de ${GAMES[app.gameChoice].name}.`));
    return;
  }
  for (const t of tables) {
    const seats = t.seats.map((s) => h('div.seat-mini.team' + s.team,
      s.kind === 'empty' ? h('div.empty-chair', '·') : h('img', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: s.name, title: s.name }),
      h('span', s.kind === 'empty' ? 'Vago' : s.name)));
    const join = async () => {
      let password = '';
      if (t.isPrivate && !app.isMaster) {
        password = await askPassword(t.name);
        if (password === null) return;
      }
      const r = await app.net.request({ t: 'join', tableId: t.id, password });
      if (!r.ok) { toast(r.error, 'error'); app.sfx('error'); return; }
      if (r.data.message) toast(r.data.message);
      app.expectTable(t.id);
    };
    const watch = async () => {
      let password = '';
      if (t.isPrivate && !app.isMaster) {
        password = await askPassword(t.name);
        if (password === null) return;
      }
      const r = app.isMaster
        ? await app.net.request({ t: 'admin', op: 'watch', tableId: t.id })
        : await app.net.request({ t: 'watch', tableId: t.id, password });
      if (!r.ok) { toast(r.error, 'error'); app.sfx('error'); return; }
      app.expectTable(t.id);
    };
    list.append(h('div.table-card',
      h('div.tc-head',
        h('div.tc-name', t.isPrivate ? '🔒 ' : '', t.name),
        h('div.badges', h('span.badge.mode', modeLabel(t)), h('span.badge.st-' + t.status, STATUS_LABEL[t.status] || t.status), t.locked ? h('span.badge.locked', 'Bloqueada') : null)),
      h('div.tc-seats', seats),
      h('div.tc-foot',
        h('div.tc-info', `Vagas: ${t.free} • Humanos ${t.humans}/${t.maxHumans}`, t.status !== 'waiting' ? ` • ${scoreLabel(t)}` : '', t.spectators ? ` • 👁 ${t.spectators}` : ''),
        h('div.tc-btns',
          t.canJoin || app.isMaster ? button('Entrar', join, 'gold') : null,
          t.canWatch || app.isMaster ? h('span', { title: t.openCards === false && !app.isMaster ? 'Assistir (nesta mesa, sem ver as cartas dos jogadores)' : 'Assistir vendo a mesa inteira e as cartas de todos, ou pela perspectiva de um jogador' }, button('Assistir', watch)) : null))));
  }
}

function askPassword(name) {
  return new Promise((resolve) => {
    const input = h('input.input', { type: 'password', placeholder: 'Senha da mesa', maxLength: 64 });
    let done = false;
    const m = modal({
      title: `Mesa privada: ${name}`,
      body: h('div', h('p', 'Esta mesa é privada. Digite a senha combinada com o Mestre.'), input),
      actions: [button('Cancelar', () => { done = true; m.close(); resolve(null); }), button('Entrar', () => { done = true; m.close(); resolve(input.value); }, 'gold')],
      onClose: () => { if (!done) resolve(null); },
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; m.close(); resolve(input.value); } });
    setTimeout(() => input.focus(), 50);
  });
}

export function openSettings(app) {
  const s = app.settings.get();
  const slider = (key, label) => {
    const val = h('span.slider-val', Math.round(s[key] * 100) + '%');
    const input = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s[key] * 100), 'aria-label': label, oninput: (e) => {
      app.settings.set({ [key]: e.target.value / 100 });
      val.textContent = e.target.value + '%';
    } });
    return h('div.setting-row', h('label', label), input, val);
  };
  const toggle = (key, label, onchange) => h('label.setting-toggle',
    h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => { app.settings.set({ [key]: e.target.checked }); if (onchange) onchange(e.target.checked); } }),
    h('span', label));
  modal({
    title: 'Configurações',
    body: h('div.settings',
      h('div.settings-group', h('div.group-title', 'Som'),
        toggle('muted', 'Silenciar tudo'),
        slider('master', 'Volume geral'), slider('music', 'Música'), slider('ambient', 'Taverna (ambiente)'), slider('sfx', 'Efeitos')),
      h('div.settings-group', h('div.group-title', 'Jogo'),
        toggle('confirmPlay', 'Confirmar jogada com segundo toque'),
        toggle('reducedMotion', 'Reduzir movimentos de câmera e tremores', (v) => { app.scene.reducedMotion = v; }),
        toggle('quality', 'Efeitos completos (desligue em aparelhos lentos)', (v) => app.scene.setQuality(v ? 1 : 0)))),
    actions: [button('Pronto', (e) => e.target.closest('.modal-wrap').remove(), 'gold')],
  });
}

/** Regras do jogo da mesa (ou do escolhido na entrada), com um botão para ver as do outro. */
export function openRules(app, game = app.table ? gameOf(app.table) : app.gameChoice || 'truco') {
  const m = game === 'pife' ? pifeRules(app) : trucoRules(app);
  const other = GAMES[game === 'pife' ? 'truco' : 'pife'];
  m.el.querySelector('.modal-actions').prepend(button(`Regras do ${other.name}`, () => { m.close(); openRules(app, other.id); }));
}

const ruleCards = (ids) => h('div.rule-cards', ids.map((id) => h('img.mini-card', { src: cardDataURL(id, { size: 'lg' }), alt: id })));

function pifeRules(app) {
  const here = app.table && gameOf(app.table) === 'pife' ? app.table : null;
  const target = here ? here.target : 3, off = here && here.abilitiesLive === false;
  const set = (label, ids) => h('div.rule-set', ruleCards(ids), h('div.small', label));
  return modal({
    title: 'Como jogar Pife',
    wide: true,
    body: h('div.rules',
      h('h3', 'Objetivo'),
      h('p', 'De 2 a 6 jogadores, cada um por si. Você tem 9 cartas e precisa formar três jogos de três cartas antes dos outros. Quem consegue, bate e ganha 1 ponto. ' + (target > 1 ? `A partida vai até ${target} vitórias.` : 'Quem bater primeiro ganha a partida.')),
      h('h3', 'Os jogos'),
      h('div.rule-sets',
        set('Trinca: mesmo valor, três naipes diferentes', ['7c', '7e', '7o']),
        set('Sequência: três cartas seguidas do mesmo naipe', ['8p', '9p', 'Tp']),
        set('O ás vale antes do 2 ou depois do rei', ['Qo', 'Ko', 'Ao'])),
      h('p', 'São dois baralhos completos, sem curinga (104 cartas). Existem duas cópias de cada carta, mas duas cartas iguais não entram na mesma trinca. Rei, ás e 2 não formam sequência.'),
      h('h3', 'Sua vez'),
      h('p', 'Compre uma carta do monte ou pegue a de cima do lixo. Depois descarte uma. A carta que você acabou de pegar do lixo não pode voltar para ele na mesma vez.'),
      h('p', 'Para comprar, toque no monte, no lixo ou nos botões. Para descartar, toque na carta e depois toque nela de novo (ou em "Descartar").'),
      h('h3', 'Bater'),
      h('p', 'Quando os três jogos estiverem prontos, o botão BATER aparece. A carta que sobrar vai para o lixo.'),
      h('p', 'Também dá para bater fora da vez: se a carta que alguém acabou de descartar completar a sua mão, bata antes que alguém pegue essa carta ou descarte outra. Se dois puderem bater, leva quem tocar primeiro.'),
      h('h3', 'Arrumar a mão'),
      h('p', 'Arraste as cartas para a ordem que quiser ou toque em "Organizar". As cartas com um risco dourado já formam um jogo.'),
      h('h3', 'Fim do monte'),
      h('p', 'Se o monte acabar, o lixo é embaralhado e vira o novo monte. Só a carta de cima fica.'),
      h('h3', 'Baralhos'),
      h('p', 'A carta que você compra do monte ganha o estilo do seu personagem. A que vem do lixo continua com o estilo de quem a tinha.'),
      h('h3', 'Habilidades'),
      off ? h('p', 'Nesta mesa o Mestre desligou as habilidades: ninguém usa.') : null,
      h('p', 'Cada personagem usa as dele na própria vez, 1 vez por rodada cada uma. Moldar Sombras e Falsificação, só 1 vez por partida. Ao tocar no botão, uma janela explica o efeito, e nada acontece até você confirmar.'),
      h('p', 'Ninguém é atacado duas vezes na mesma volta da mesa, e a mão sempre volta a ter 9 cartas. O Espelho devolve o ataque a quem lançou. Com a Leni, a única honesta da casa, ninguém usa habilidades.'),
      h('div.rules-abilities', ((app.catalog && app.catalog.pifeAbilities) || []).map((a) => h('div.rules-ability',
        h('img', { src: abilityIconURL(a.id, { size: 32 }), alt: '' }),
        h('div', h('b', `${a.name} (${a.who.map((id) => (CHARACTERS[id].kind === 'bot' ? `${CHARACTERS[id].name}, bot` : CHARACTERS[id].name)).join(' e ')}) — ${abilityLimit(a)}. `), a.text))))),
    actions: [button('Entendi!', (e) => e.target.closest('.modal-wrap').remove(), 'gold')],
  });
}

function trucoRules(app) {
  const order = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
  const cardRow = ruleCards;
  return modal({
    title: 'Como jogar Truco Paulista',
    wide: true,
    body: h('div.rules',
      h('h3', 'Objetivo'),
      h('p', 'Duas equipes (1 contra 1 ou 2 contra 2, com parceiros sentados frente a frente). Vence quem chegar primeiro a 12 pontos.'),
      h('h3', 'Cartas e manilhas'),
      h('p', 'Baralho de 40 cartas (sem 8, 9 e 10). Da mais fraca para a mais forte:'),
      cardRow(order.map((r) => r + 'o')),
      h('p', 'Cada mão tem uma VIRA virada na mesa. A MANILHA é o valor seguinte ao da vira (depois do 3 volta ao 4). As quatro manilhas vencem tudo, nesta ordem:'),
      cardRow(['5p', '5c', '5e', '5o']),
      h('p.small', 'Exemplo com vira 4: Zap (5 de Paus) > 5 de Copas > Espadilha (5 de Espadas) > Pica-fumo (5 de Ouros). Cartas comuns de mesmo valor empatam, seja qual for o naipe.'),
      h('h3', 'Vazas e empates'),
      h('p', 'Cada um recebe 3 cartas e a mão tem até 3 vazas. Ganha a mão quem fizer 2 vazas. Se a 1ª vaza empatar ("cangar"), quem vencer a 2ª leva. Se você venceu a 1ª e a 2ª ou 3ª empatar, a mão é sua. Empate entre parceiros conta para a dupla. Três empates: ninguém pontua (nesta taverna).'),
      h('h3', 'TRUCO, SEIS, NOVE e DOZE'),
      h('p', 'A mão vale 1 ponto. Na sua vez você pode pedir TRUCO (3). O adversário pode aceitar, correr (você leva o valor anterior) ou aumentar para SEIS, NOVE e DOZE. A equipe que fez o último aumento aceito precisa esperar o adversário aumentar de novo.'),
      h('h3', 'Carta coberta'),
      h('p', 'A partir da 2ª vaza você pode jogar uma carta virada para baixo (botão "Coberta"). Ela não vale nada, mas esconde sua mão.'),
      h('h3', 'Mão de Onze'),
      h('p', 'Quando só uma equipe tem 11 pontos, ela vê as próprias cartas (e as do parceiro) e decide: jogar valendo 3 pontos ou correr, dando 1 ponto ao adversário. Não se pede truco na Mão de Onze.'),
      h('h3', 'Mão de Ferro'),
      h('p', 'Se as duas equipes tiverem 11, ninguém vê as próprias cartas: todos jogam às cegas e quem vencer a mão vence a partida.'),
      h('h3', 'Habilidades especiais'),
      h('p', 'Cada aventureiro tem uma ou mais habilidades (Meia Noite e Elsa têm três; Seirios, Luci, Kennay, Makoto e Reina têm duas). Use-as na sua vez, antes de jogar a carta (não vale com pedido de truco pendente nem na Mão de Ferro). Algumas recarregam por algumas mãos depois de usadas; outras não têm recarga e sim um número de usos por partida. Os bots da casa também têm habilidades (a Dália tem três; o Oren e a Brena, duas): eles decidem sozinhos quando usar, e o Mestre pode usá-las quando controla um bot. O Mestre também pode sentar os próprios aventureiros como bots, com as mesmas habilidades. Na sua vez, quem tem mais de uma habilidade pode usar várias (a Dália lê a mente e em seguida faz a Substituição). As de recarga, uma vez; as de usos por partida (Pancada, Martelada, Carta na Manga, Mãos Fantasmas, Extração Sombria, as magias da Elsa, Pancada Rápida e Troca Rápida), quantas vezes quiser, até acabarem os usos. Cartas que mudam de mão (Pancada, Martelada, Substituições) levam o verso de quem era a dona. Carta destruída por magia sai do jogo sem ser revelada, e quem fica sem cartas passa a vez sem jogar. A Sentinela Espectral do Meia Noite mostra a ele e ao parceiro as cartas de todos os adversários; ela grita quando não há como ganhar a mão e comemora quando a vitória é certa. A Marca da Reverberação fica no adversário até ele levar um golpe da dupla do Meia Noite, que então acontece em dobro; os quatro Espelhos das Preces Negadas protegem quem ele escolher (ele, o parceiro ou a mesa) e devolvem os ataques a quem os lançou — protegendo a mesa, Pancada, viras, manga e sombras do outro lado voltam contra quem usar, e a carta dele fica mais fraca. A Ordem do General do Seirios manda um adversário jogar virada a carta mais forte, aceitar ou correr do próximo truco, pedir truco, atacar o próprio parceiro, ajudar o Seirios ou guardar as habilidades; o servidor cumpre a ordem sozinho na hora certa. Da Carta na Manga pode sair até o Zap (se estiver com alguém, sai uma cópia, que empata), e a Troca Rápida sempre muda a manilha. A carta roubada pelas Mãos Fantasmas do Kennay é uma carta extra, que continua com ele nas mãos seguintes até ser jogada. Quando a Luci come a vira, ou a Brena a molha de cerveja, a mão segue sem manilha. Cada Martelada da Dara deixa a mesa mais rachada. A sombra que o Makoto extrai de uma carta jogada é uma carta extra só para aquela mão. Com a Leni, a única honesta da casa, sentada à mesa, nenhuma habilidade funciona.'),
      h('div.rules-abilities', Object.values(ABILITY_INFO).map((base) => {
        const a = abilityInfo(app, base.id);
        const owners = [...(a.avatar ? [a.avatar] : []), ...(a.bots || [])].map((id) => CHARACTERS[id] ? (CHARACTERS[id].kind === 'bot' ? `${CHARACTERS[id].name}, bot` : CHARACTERS[id].name) : id);
        const who = owners.join(' e ');
        // alguns personagens têm um número próprio de usos (a Pancada da Luci, a Carta na Manga do Kennay)
        const ids = [...(a.avatar ? [a.avatar] : []), ...(a.bots || [])];
        const per = a.uses && a.usesFor ? ids.map((id) => `${usesOf(a, id)} com ${CHARACTERS[id] ? CHARACTERS[id].name : id}`).join(', ') : null;
        const limit = a.passive ? 'passiva' : a.uses ? (per ? `usos por partida: ${per}` : `${a.uses} usos por partida`) : `recarga ${a.cooldown} mãos`;
        return h('div.rules-ability',
          h('img', { src: abilityIconURL(a.id, { size: 32 }), alt: '' }),
          h('div', h('b', `${a.name} (${who}) — ${limit}. `), a.long));
      })),
      h('h3', 'Na mesa'),
      h('p', 'Toque/clique numa carta da sua mão para jogá-la (ative a confirmação nas Configurações, se preferir). Arraste na cena ou mova o mouse para olhar ao redor. Abra o chat pelo balão no canto.'),
      app.table && gameOf(app.table) === 'truco' && app.table.rulesName ? h('p.small', 'Variante desta mesa: ' + app.table.rulesName) : null),
    actions: [button('Entendi!', (e) => e.target.closest('.modal-wrap').remove(), 'gold')],
  });
}

export function openMasterLogin(app) {
  if (app.isMaster) { app.openAdmin(); return; }
  const input = h('input.input', { type: 'password', placeholder: 'Senha do Mestre', maxLength: 128, autocomplete: 'current-password' });
  const err = h('div.form-error');
  const submit = async () => {
    btn.disabled = true;
    const r = await app.net.request({ t: 'masterLogin', password: input.value });
    btn.disabled = false;
    if (!r.ok) { err.textContent = r.error; app.sfx('error'); input.select(); return; }
    app.net.masterToken = r.data.masterToken;
    app.isMaster = true;
    m.close();
    app.sfx('coin');
    toast('Saudações, Mestre! O painel da taverna está aberto.', 'success');
    if (r.data.defaultPassword) toast('Você está usando a senha inicial. Troque-a no painel.', 'warn', 6000);
    app.onMasterChange();
    app.openAdmin();
  };
  const btn = button('Entrar', submit, 'gold');
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  const m = modal({
    title: 'Acesso do Mestre',
    body: h('div', h('p', 'Somente o Mestre da taverna pode criar e organizar mesas.'), input, err),
    actions: [button('Cancelar', () => m.close()), btn],
  });
  setTimeout(() => input.focus(), 50);
}

export { BOT_IDS };
