// Truco da Taverna — cliente.
import { Net } from './net.js';
import { Settings } from './settings.js';
import { AudioEngine } from './audio.js';
import { Scene } from './scene/scene.js';
import { loadCharacterImages } from './characters.js';
import { renderTitle, renderGames, countGames, renderSelect, renderLobby, renderLobbyList } from './ui/screens.js';
import { GameUI } from './ui/game.js';
import { PifeUI, pifeSounds } from './ui/pife.js';
import { gameOf } from './games.js';
import { AdminPanel } from './ui/admin.js';
import { toast } from './ui/dom.js';
import { APP_VERSION } from './version.js';

const settings = new Settings();
const audio = new AudioEngine(settings);
settings.on(() => audio.apply());

const app = {
  net: new Net(),
  settings,
  audio,
  scene: null,
  screen: 'loading',
  profile: { name: null, avatar: null },
  isMaster: false,
  playerId: null,
  catalog: null,
  lobby: [],
  gameChoice: null, // jogo escolhido na entrada: 'truco' ou 'pife'
  table: null,
  admin: null,
  expected: null,
  screenEl: document.getElementById('screen'),
  hudEl: document.getElementById('hud-root'),
  sfx(name, opt) { audio.play(name, opt); },

  go(screen) {
    if (screen !== 'table' && this.screen === 'table') {
      this.game.unmount();
      this.scene.setTitleCast();
      this.table = null;
    }
    this.screen = screen;
    document.body.dataset.screen = screen;
    this.screenEl.classList.toggle('hidden', screen === 'table');
    if (screen === 'title') renderTitle(this);
    else if (screen === 'games') renderGames(this);
    else if (screen === 'select') renderSelect(this);
    else if (screen === 'lobby') {
      if (!this.gameChoice) { this.go('games'); return; }
      if (!this.profile.name || !this.profile.avatar) { this.go('select'); return; }
      renderLobby(this);
    } else if (screen === 'table') {
      this.screenEl.innerHTML = '';
      this.game.mount();
      this.replayChat();
      if (this.table) { this.scene.setTable(this.table); this.game.update(this.table); }
    }
  },

  enterTavern() { this.go('games'); },

  chooseGame(id) {
    this.gameChoice = id;
    if (this.profile.name && this.profile.avatar && this.profile.name !== 'Mestre') this.go('lobby');
    else this.go('select');
  },

  /** Mostra a mesa recebida do servidor, com a interface do jogo dela. */
  showTable(view) {
    this.table = view;
    this.expected = null;
    this.gameChoice = gameOf(view);
    const ui = this.uis[this.gameChoice];
    if (this.screen === 'table' && this.game !== ui) { this.game.unmount(); ui.mount(); }
    this.game = ui;
    if (this.screen !== 'table') { this.go('table'); return; }
    this.replayChat();
    this.scene.setTable(view);
    ui.update(view);
  },

  /** Conversa que chegou antes da mesa dela (o servidor manda a conversa primeiro). */
  replayChat() {
    const m = this.pendingChat;
    if (!m || (this.table && this.table.id !== m.tableId)) return;
    this.pendingChat = null;
    this.game.onChatHistory(m.messages);
  },

  expectTable(id) {
    this.expected = id;
    if (this.table && this.table.id === id && this.screen !== 'table') this.go('table');
  },

  openAdmin() { this.adminPanel.show(); },

  onMasterChange() {
    if (this.screen === 'title') renderTitle(this);
    else if (this.screen === 'lobby') renderLobby(this);
    else if (this.screen === 'table' && this.table) this.game.update(this.table);
  },
};
window.taverna = app; // útil para depuração no console
app.uis = { truco: new GameUI(app), pife: new PifeUI(app) };
app.game = app.uis.truco;
app.adminPanel = new AdminPanel(app);

// ------------------------------------------------------------------ conexão
const connEl = document.getElementById('conn');
app.net.on('status', (s) => {
  connEl.className = 'conn ' + s;
  connEl.querySelector('span').textContent = s === 'online' ? 'Conectado' : s === 'connecting' ? 'Conectando...' : 'Reconectando...';
});

app.net.on('welcome', (m) => {
  if (m.version && m.version !== APP_VERSION) {
    // arquivos antigos guardados pelo navegador: recarrega uma vez para pegar a versão nova
    let tried = null;
    try { tried = sessionStorage.getItem('tdt-reload'); } catch { /* modo privado */ }
    if (tried !== m.version) {
      try { sessionStorage.setItem('tdt-reload', m.version); } catch { /* */ }
      toast('Atualizando para a versão nova da taverna...');
      setTimeout(() => location.reload(), 600);
      return;
    }
  }
  app.playerId = m.playerId;
  app.profile = m.profile || app.profile;
  app.catalog = m.catalog;
  const wasMaster = app.isMaster;
  app.isMaster = !!m.isMaster;
  if (!m.isMaster && app.net.masterToken) app.net.masterToken = null;
  if (wasMaster !== app.isMaster) app.onMasterChange();
  if (m.tableId) app.expected = m.tableId;
  if (app.screen === 'loading') app.go('title');
  if (app.screen === 'table' && !m.tableId) { toast('Você não está mais na mesa.'); app.go('lobby'); }
});

app.net.on('lobby', (m) => {
  app.lobby = m.tables;
  if (app.screen === 'lobby') renderLobbyList(app);
  else if (app.screen === 'games') countGames(app);
});

app.net.on('table', (m) => {
  const v = m.view;
  const mine = v.you.seat !== null || v.you.controlledSeat !== null;
  if (app.screen !== 'table' && !(app.expected === v.id || mine)) return;
  app.showTable(v);
});

app.net.on('events', (m) => {
  if (app.screen !== 'table' || !app.table || m.tableId !== app.table.id) return;
  app.scene.onEvents(m.events);
  app.game.onEvents(m.events);
  eventSounds(m.events);
});

app.net.on('chat', (m) => { if (app.screen === 'table' && app.table && m.tableId === app.table.id) app.game.onChat(m.message); });
app.net.on('chatHistory', (m) => { if (app.screen === 'table' && app.table && app.table.id === m.tableId) app.game.onChatHistory(m.messages); else app.pendingChat = m; });
app.net.on('chatDelete', (m) => app.game.onChatDelete(m.messageId));
app.net.on('admin', (m) => { app.admin = m; app.adminPanel.update(m); });
app.net.on('kicked', (m) => { toast(m.reason, 'error', 5000); if (app.screen === 'table') app.go('lobby'); });
app.net.on('tableClosed', (m) => { toast(m.reason, 'warn', 5000); if (app.screen === 'table') app.go('lobby'); });
app.net.on('error', (m) => { toast(m.error, 'error'); app.sfx('error'); });

function eventSounds(events) {
  const view = app.table;
  if (gameOf(view) === 'pife') {
    pifeSounds(app, events);
    for (const ev of events) if (ev.type === 'ability') abilitySound(ev);
    return;
  }
  const myTeam = view && !view.you.spectating && view.you.viewSeat !== null && view.you.viewSeat !== undefined ? view.you.viewSeat % 2 : null;
  for (const ev of events) {
    switch (ev.type) {
      case 'deal': app.sfx('deal', { n: view ? view.n * 3 : 6 }); if (ev.special === 'iron') app.sfx('iron'); break;
      case 'play': app.sfx('slide'); break;
      case 'trick': if (ev.winnerTeam !== 'tie' && ev.winnerTeam === myTeam) app.sfx('coin', { n: 1 }); break;
      case 'respond': if (ev.answer === 'accept') { app.sfx('pop'); app.audio.clink && app.audio.ctx && app.audio.clink(0.08, app.audio.sfxBus); } else if (ev.answer === 'run') app.sfx('run'); break;
      case 'handEnd': if (ev.winnerTeam === myTeam) app.sfx('coin', { n: Math.min(6, ev.points + 1) }); break;
      case 'matchEnd': if (myTeam === null || ev.winnerTeam === myTeam) { app.sfx('win'); app.sfx('cheer'); } else app.sfx('lose'); break;
      case 'timeout': app.sfx('error'); break;
      case 'ability':
        // o que alguém fez por Ordem do General soa depois da ordem
        if (ev.ordered) setTimeout(() => abilitySound(ev), 1100);
        else abilitySound(ev);
        break;
      default: break;
    }
  }
}

/** Som de uma habilidade (a Pancada e a Martelada soam no impacto, pelo gancho da cena). */
function abilitySound(ev) {
  // a Pancada soa no impacto (gancho da cena); as outras, na hora
  // ataque devolvido pelo espelho e eco da marca têm som próprio por cima
  if (ev.reflected) app.sfx('ab_reflexo');
  if (ev.echo) { setTimeout(() => app.sfx('ab_eco'), 450); return; }
  // a mesa protegida pelos espelhos: a habilidade não aconteceu
  if (ev.negated || (ev.reflected && ev.reflected.table)) return;
  if (ev.ability === 'ordem') app.sfx('ab_ordem');
  else if (ev.ability === 'reflexao') app.sfx('ab_reflexao');
  else if (ev.ability === 'marca') app.sfx('ab_marca');
  else if (ev.ability === 'espelho') app.sfx('ab_espelho');
  else if (ev.ability === 'molhar_vira') app.sfx('ab_molhar');
  else if (ev.ability === 'manga') app.sfx('ab_manga');
  else if (ev.ability === 'moldar') app.sfx('ab_moldar');
  else if (ev.ability === 'extracao') app.sfx('ab_extracao');
  else if (ev.ability === 'substituicao') app.sfx(ev.swapped ? 'ab_substituicao' : 'ab_subst_fail');
  else if (ev.ability === 'telepatia') app.sfx('ab_telepatia');
  else if (ev.ability === 'substituicao_total') app.sfx('ab_subst_total');
  else if (ev.ability === 'persuasao') app.sfx('ab_persuasao');
  else if (ev.ability === 'falsificacao') app.sfx('ab_falsificacao');
  else if (ev.ability === 'cerveja') app.sfx('ab_cerveja');
  else if (ev.ability === 'sentinela') app.sfx('ab_sentinela');
  else if (ev.ability === 'maos_fantasmas') app.sfx('ab_fantasmas');
  else if (ev.ability === 'comer_vira') app.sfx('slide');
  else if (ev.ability === 'gota_fogo') app.sfx('ab_fogo');
  else if (ev.ability === 'relampago') app.sfx('ab_raio');
  else if (ev.ability === 'fluxo_gelo') app.sfx('ab_gelo');
  else if (ev.ability === 'troca_rapida') app.sfx('ab_troca');
}

// ------------------------------------------------------------------ início
async function boot() {
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  const loading = document.getElementById('loading');
  // fontes da interface e dos letreiros (com limite de tempo: em rede lenta, segue com as reservas)
  try {
    await Promise.race([
      Promise.all(['700 20px Cinzel', '900 40px Cinzel', '900 40px "Cinzel Decorative"', '400 20px Alegreya', '700 20px Alegreya', '20px "Taverna Pixel"'].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* segue com a fonte reserva */ }
  await loadCharacterImages();
  app.scene = new Scene(document.getElementById('scene'), {
    onImpact: (value) => { app.sfx('slam', { intensity: value >= 9 ? 1.4 : 1 }); app.sfx('truco', { level: { 3: 1, 6: 2, 9: 3, 12: 4 }[value] || 1 }); },
    onCardLand: () => app.sfx('place'),
    onPancada: (fast, damage) => (damage ? app.sfx('ab_martelada', { damage }) : app.sfx(fast ? 'ab_pancada_rapida' : 'ab_pancada')),
    onChomp: () => app.sfx('ab_comer'),
    onBlinded: () => app.sfx('ab_blinded'),
  });
  const s = settings.get();
  app.scene.reducedMotion = !!s.reducedMotion;
  if (!s.quality) app.scene.setQuality(0);
  loading.classList.add('done');
  setTimeout(() => loading.remove(), 600);
  app.net.connect();
  setTimeout(() => { if (app.screen === 'loading') app.go('title'); }, 2500);
}

boot();
