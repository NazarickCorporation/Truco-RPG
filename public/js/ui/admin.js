// Painel do Mestre: criação e administração das mesas.
// Toda permissão é verificada no servidor; esta tela só envia pedidos.
import { h, clear, modal, toast, button } from './dom.js';
import { portraitURL } from '../characters.js';
import { difficultyLabel } from './game.js';
import { GAMES, gameOf, modeLabel, scoreLabel } from '../games.js';
import { abilitiesOf } from './pife-text.js';

const ABILITY_NAMES = { extracao: 'Extração Sombria', sentinela: 'Sentinela Espectral', maos_fantasmas: 'Mãos Fantasmas', comer_vira: 'Comer Vira', gota_fogo: 'Gota de Fogo', relampago: 'Relâmpago', fluxo_gelo: 'Fluxo de Gelo', pancada_rapida: 'Pancada Rápida', troca_rapida: 'Troca Rápida', marca: 'Marca da Reverberação', ordem: 'Ordem do General', espelho: 'Espelho das Preces Negadas', molhar_vira: 'Molhar Vira', martelada: 'Martelada', reflexao: 'Reflexão', pancada: 'Pancada', manga: 'Carta na Manga', substituicao: 'Substituição', moldar: 'Moldar Sombras', telepatia: 'Telepatia', substituicao_total: 'Substituição Total', persuasao: 'Persuasão', falsificacao: 'Falsificação', cerveja: 'Jogar Cerveja', honestidade: 'Honestidade' };

const STATUS = { waiting: 'Aguardando', playing: 'Em jogo', paused: 'Pausada', finished: 'Finalizada' };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, String(a + i)]);
const PIFE_SEATS = range(2, 6);
const PIFE_TARGETS = range(1, 10);
const TURN_OPTIONS = [[0, 'Sem limite'], [15, '15 s'], [20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '60 s'], [90, '90 s'], [120, '2 min']];

/** Lista de opções; um item { group, items } vira um grupo (NPCs da casa / personagens jogáveis). */
function select(options, value, attrs = {}) {
  const opt = ([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label);
  return h('select.select', attrs, options.map((o) => (Array.isArray(o) ? opt(o) : h('optgroup', { label: o.group }, o.items.map(opt)))));
}

/** Bots separados em NPCs da casa e personagens jogáveis (que também podem sentar como bots). */
function groupBots(bots, label) {
  const npcs = bots.filter((b) => !b.character).map((b) => [b.id, label(b)]);
  const chars = bots.filter((b) => b.character).map((b) => [b.id, label(b)]);
  return chars.length ? [{ group: 'NPCs da taverna', items: npcs }, { group: 'Personagens', items: chars }] : npcs;
}

export class AdminPanel {
  constructor(app) {
    this.app = app;
    this.cards = new Map();
    this.m = null;
  }

  get open() { return !!(this.m && this.m.wrap.isConnected); }

  show() {
    if (this.open) return;
    const app = this.app;
    this.cards.clear();
    this.listEl = h('div.admin-tables');
    this.headInfo = h('div.admin-info');
    this.warn = h('div.admin-warn.hidden', '⚠ Você está usando a senha inicial do Mestre. Troque-a agora em "Alterar senha".');
    this.m = modal({
      title: '⚜ Painel do Mestre',
      wide: true,
      className: 'admin',
      body: h('div.admin',
        h('div.admin-top', this.headInfo,
          h('div.admin-top-btns',
            button('+ Criar mesa', () => this.createForm(), 'gold'),
            button('Alterar senha', () => this.changePassword(), 'small'),
            button('Sair do modo Mestre', () => this.logout(), 'small dark'))),
        this.warn,
        this.listEl),
    });
    if (app.admin) this.update(app.admin);
    else app.net.request({ t: 'admin', op: 'overview' });
  }

  close() { if (this.m) this.m.close(); }

  update(data) {
    if (!this.open) return;
    this.headInfo.textContent = `${data.tables.length} mesa(s) • ${data.online} aventureiro(s) conectado(s)`;
    this.warn.classList.toggle('hidden', !data.defaultPassword);
    const seen = new Set();
    if (!data.tables.length) {
      if (!this.emptyEl) this.emptyEl = h('div.empty-lobby', 'Nenhuma mesa ainda. Clique em "+ Criar mesa" para receber os aventureiros.');
      if (!this.emptyEl.isConnected) this.listEl.append(this.emptyEl);
    } else if (this.emptyEl) this.emptyEl.remove();
    for (const t of data.tables) {
      seen.add(t.id);
      const json = JSON.stringify(t);
      const cur = this.cards.get(t.id);
      if (cur && cur.json === json) continue;
      if (cur && cur.el.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') { cur.stale = true; continue; }
      const el = this.tableCard(t);
      if (cur) cur.el.replaceWith(el); else this.listEl.append(el);
      this.cards.set(t.id, { el, json });
    }
    for (const [id, c] of this.cards) if (!seen.has(id)) { c.el.remove(); this.cards.delete(id); }
  }

  req(op, tableId, extra = {}) {
    return this.app.net.request({ t: 'admin', op, tableId, ...extra }).then((r) => {
      if (!r.ok) { toast(r.error, 'error'); this.app.sfx('error'); } else this.app.sfx('click');
      return r;
    });
  }

  tableCard(t) {
    const app = this.app;
    const op = (name, extra) => () => this.req(name, t.id, extra);
    const catalog = app.catalog || { bots: [], difficulties: [] };
    const pife = gameOf(t) === 'pife';
    const botOpts = groupBots(catalog.bots, (b) => {
      const ab = pife ? abilitiesOf(catalog.pifeAbilities, b.id).map((a) => a.name) : (b.abilities || []).map((x) => ABILITY_NAMES[x] || x);
      if (b.passive) ab.push(`${ABILITY_NAMES[b.passive] || b.passive} (passiva)`);
      return `${b.name} — ${b.title}${ab.length ? ` ✦ ${ab.join(', ')}` : ''}`;
    });
    const diffOpts = catalog.difficulties.map((d) => [d.id, d.label]);
    const seatOpts = (except) => t.seats.filter((s) => s.index !== except).map((s) => [s.index, `assento ${s.index + 1}`]);
    const playing = t.status === 'playing' || t.status === 'paused';
    const abilityName = (id) => (pife && (catalog.pifeAbilities || []).find((a) => a.id === id) || { name: ABILITY_NAMES[id] || id }).name;

    const seatRow = (s) => {
      const controls = [];
      if (s.kind === 'empty') {
        const b = select(botOpts, 'oren', { 'aria-label': 'Bot' });
        const d = select(diffOpts, 'normal', { 'aria-label': 'Dificuldade' });
        controls.push(b, d, button('+ Bot', () => this.req('addBot', t.id, { seat: s.index, botId: b.value, difficulty: d.value }), 'small gold'));
        if (t.spectatorList.length) {
          const sp = select([['', 'Sentar espectador...'], ...t.spectatorList.map((p) => [p.playerId, p.name])], '', { 'aria-label': 'Espectador' });
          sp.onchange = () => { if (sp.value) this.req('assignSeat', t.id, { seat: s.index, playerId: sp.value }); };
          controls.push(sp);
        }
      } else if (s.kind === 'bot') {
        const d = select(diffOpts, s.difficulty, { 'aria-label': 'Dificuldade' });
        d.onchange = () => this.req('setDifficulty', t.id, { seat: s.index, difficulty: d.value });
        controls.push(d);
        if (s.controller === 'master') {
          controls.push(button(s.controllerId === app.playerId ? 'Jogar (abrir mesa)' : 'Assumir', async () => { const r = await this.req('takeControl', t.id, { seat: s.index }); if (r.ok) { this.close(); app.expectTable(t.id); } }, 'small'));
          controls.push(button('Devolver à IA', op('releaseControl', { seat: s.index }), 'small gold'));
        } else {
          controls.push(button('Assumir', async () => { const r = await this.req('takeControl', t.id, { seat: s.index }); if (r.ok) { this.close(); app.expectTable(t.id); } }, 'small gold'));
        }
        if (!playing) controls.push(button('Remover', op('removeBot', { seat: s.index }), 'small dark'));
        else {
          const rb = select([['', 'Trocar bot...'], ...botOpts], '', { 'aria-label': 'Trocar por outro bot' });
          rb.onchange = () => { if (rb.value) this.req('addBot', t.id, { seat: s.index, botId: rb.value, difficulty: s.difficulty }); };
          controls.push(rb);
        }
      } else {
        controls.push(button(s.autopilot ? 'Devolver ao jogador' : 'Bot substitui', op('autopilot', { seat: s.index, on: !s.autopilot, difficulty: 'normal' }), 'small' + (s.autopilot ? ' gold' : '')));
        controls.push(button(s.muted ? 'Liberar chat' : 'Silenciar', op('mute', { playerId: s.playerId, muted: !s.muted }), 'small'));
        controls.push(button('Expulsar', () => this.confirm(`Expulsar ${s.name} desta mesa?`, op('kick', { playerId: s.playerId })), 'small dark'));
        if (!playing) {
          const b = select([['', 'Trocar por bot...'], ...botOpts], '', { 'aria-label': 'Trocar por bot' });
          b.onchange = () => { if (b.value) this.req('addBot', t.id, { seat: s.index, botId: b.value, difficulty: 'normal' }); };
          controls.push(b);
        }
      }
      if (!playing && s.kind !== 'empty') {
        const sw = select([['', 'Mover para...'], ...seatOpts(s.index)], '', { 'aria-label': 'Trocar assento' });
        sw.onchange = () => { if (sw.value !== '') this.req('swapSeats', t.id, { a: s.index, b: +sw.value }); };
        controls.push(sw);
      }
      const portrait = s.kind === 'empty' ? h('div.adm-empty', '🪑') : h('img.adm-portrait', { src: portraitURL(s.kind === 'bot' ? s.botId : s.avatar), alt: '' });
      const status = s.kind === 'human'
        ? [s.online ? h('span.dot.on', 'online') : h('span.dot.off', 'offline'), s.autopilot ? ' • IA no lugar' : '', s.muted ? ' • silenciado' : '']
        : s.kind === 'bot' ? [s.controller === 'master' ? h('span.dot.master', 'Mestre controlando') : h('span.dot.ai', 'IA'), ` • ${difficultyLabel(s.difficulty)}`] : 'vago';
      return h('div.adm-seat.team' + s.team,
        h('div.adm-seat-id', `#${s.index + 1}`, pife ? null : h('small', s.team === 0 ? 'Equipe A' : 'Equipe B')),
        portrait,
        h('div.adm-seat-who', h('div.adm-name', s.kind === 'empty' ? 'Lugar vago' : s.name), h('div.adm-status', status)),
        h('div.adm-controls', controls));
    };

    const specs = t.spectatorList.length
      ? h('div.adm-specs', h('div.adm-sub', `Espectadores (${t.spectatorList.length})`),
        t.spectatorList.map((p) => h('div.adm-spec', h('span', p.name, p.online ? '' : ' (offline)', p.muted ? ' 🔇' : ''),
          button(p.muted ? 'Liberar' : 'Silenciar', op('mute', { playerId: p.playerId, muted: !p.muted }), 'mini'),
          button('Expulsar', () => this.confirm(`Expulsar ${p.name}?`, op('kick', { playerId: p.playerId })), 'mini dark'))))
      : null;

    const history = h('details.adm-details', h('summary', pife ? 'Histórico, habilidades e resultados' : 'Histórico, mãos e resultados'),
      h('div.adm-cols',
        h('div', h('div.adm-sub', 'Registro da mesa'), h('ul.adm-log', t.log.slice().reverse().map((l) => h('li', h('time', new Date(l.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })), ' ', l.text)))),
        h('div', pife ? null : [h('div.adm-sub', 'Mãos desta partida'), t.history.length ? h('ul.adm-log', t.history.slice().reverse().map((x) => h('li', `Mão ${x.handNo}: ${x.winnerTeam === 'none' ? 'empate' : `Equipe ${x.winnerTeam === 0 ? 'A' : 'B'} +${x.points}`}${x.reason === 'run' ? ' (correu)' : x.reason === 'elevenRun' ? ' (correu da mão de onze)' : ''} → ${x.score[0]}×${x.score[1]}`))) : h('div.small', '—')],
          h('div.adm-sub', 'Habilidades usadas'), t.abilityLog && t.abilityLog.length ? h('ul.adm-log', t.abilityLog.slice().reverse().map((x) => h('li', `${pife ? 'Rodada' : 'Mão'} ${x.handNo}: ${x.name} — ${abilityName(x.ability)}${x.targetName ? ` em ${x.targetName}` : ''}`))) : h('div.small', '—'),
          h('div.adm-sub', 'Resultados'), t.results.length ? h('ul.adm-log', t.results.slice().reverse().map((r) => h('li', `${new Date(r.ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: ${pife ? `vitória de ${r.teams[r.winnerTeam].join('')} (${r.teams.map((n, i) => `${n.join('')} ${r.score[i]}`).join(', ')})` : `${r.teams[r.winnerTeam].join(' & ')} venceram ${r.score[0]}×${r.score[1]}`}`))) : h('div.small', '—'))));

    return h('div.panel.adm-table',
      h('div.adm-head',
        h('div.adm-title', t.isPrivate ? '🔒 ' : '', t.name),
        h('div.badges', h('span.badge.mode', GAMES[gameOf(t)].name), h('span.badge.mode', modeLabel(t)), h('span.badge.st-' + t.status, STATUS[t.status]), t.locked ? h('span.badge.locked', 'Entrada bloqueada') : null,
          h('span.badge', scoreLabel(t)), t.handNo ? h('span.badge', pife ? `Rodada ${t.handNo}` : `Mão ${t.handNo} • vale ${t.value}`) : null,
          h('span.badge', `⏱ ${t.turnTime ? t.turnTime + 's' : 'livre'}`), h('span.badge', `👤 ${t.humans}/${t.maxHumans}`),
          h('span.badge', { title: t.openCards === false ? 'Quem assiste não vê as cartas (o Mestre sempre vê)' : 'Quem assiste vê as cartas de todos' }, t.openCards === false ? '👁 cartas fechadas' : '👁 cartas abertas'))),
      t.pauseReason && t.status === 'paused' ? h('div.small', t.pauseReason) : null,
      h('div.adm-btns',
        button('👁 Assistir', async () => { const r = await this.req('watch', t.id); if (r.ok) { this.close(); app.expectTable(t.id); } }, 'small'),
        t.status === 'waiting' || t.status === 'finished' ? button('▶ Iniciar', op('start'), 'small gold') : null,
        t.status === 'playing' ? button('⏸ Pausar', op('pause'), 'small') : null,
        t.status === 'paused' ? button('▶ Retomar', op('resume'), 'small gold') : null,
        t.status !== 'waiting' ? button('↻ Reiniciar', () => this.confirm('Reiniciar a partida do zero?', op('restart')), 'small') : null,
        playing ? button('■ Encerrar', () => this.confirm('Encerrar a partida agora?', op('end')), 'small') : null,
        button(t.locked ? '🔓 Desbloquear' : '🔒 Bloquear entrada', op('updateTable', { locked: !t.locked }), 'small'),
        button('⚙ Configurar', () => this.editForm(t), 'small'),
        button('🗑 Excluir', () => this.confirm(`Excluir a mesa "${t.name}"? Todos voltarão ao lobby.`, op('deleteTable')), 'small dark')),
      h('div.adm-seats', t.seats.map(seatRow)),
      specs,
      h('div.small.rules-name', t.rulesName),
      history);
  }

  confirm(text, fn) {
    const m = modal({ title: 'Confirmar', body: h('p', text), actions: [button('Cancelar', () => m.close()), button('Confirmar', () => { m.close(); fn(); }, 'gold')] });
  }

  formFields(t = null) {
    const app = this.app;
    const variants = (app.catalog && app.catalog.variants) || [];
    const f = {
      gameType: select(Object.values(GAMES).map((g) => [g.id, g.name]), t ? gameOf(t) : app.gameChoice || 'truco', { disabled: !!t }),
      seats: select(PIFE_SEATS, t ? t.n : 4, { disabled: !!t }),
      target: select(PIFE_TARGETS, t && t.target ? t.target : 3),
      name: h('input.input', { maxLength: 32, value: t ? t.name : '', placeholder: 'Ex.: Mesa do Dragão' }),
      mode: select([['1v1', '1 contra 1'], ['2v2', '2 contra 2 (duplas)']], t ? t.mode : '2v2', { disabled: !!t }),
      isPrivate: h('input', { type: 'checkbox', checked: t ? t.isPrivate : false }),
      password: h('input.input', { type: 'password', maxLength: 64, placeholder: t && t.isPrivate ? '(manter a atual)' : 'Senha da mesa' }),
      maxHumans: select([]),
      turnTime: select(TURN_OPTIONS, t ? t.turnTime : 30),
      rulesId: select(variants.map((v) => [v.id, v.name]), t ? t.rulesId : 'paulista'),
      autoStart: h('input', { type: 'checkbox', checked: t ? t.autoStart : true }),
      locked: h('input', { type: 'checkbox', checked: t ? t.locked : false }),
      openCards: h('input', { type: 'checkbox', checked: t ? t.openCards !== false : true }),
      abilities: h('input', { type: 'checkbox', checked: t ? t.abilities !== false : true }),
    };
    const row = (label, el, hint) => h('label.form-row', h('span.form-label', label), el, hint ? h('span.form-hint', hint) : null);
    const only = { truco: [row('Modalidade', f.mode), row('Regras', f.rulesId, t ? 'mudanças valem a partir da próxima partida' : 'variantes não se misturam numa partida')], pife: [row('Lugares', f.seats, 'de 2 a 6 jogadores, cada um por si'), row('Vitórias para ganhar', f.target, t ? 'a mudança vale a partir da próxima partida' : null), row('Habilidades', f.abilities, t ? 'a mudança vale a partir da próxima partida' : 'desligue para jogar sem elas')] };
    /** Lugares da mesa com o que está escolhido no formulário. */
    f.count = () => (f.gameType.value === 'pife' ? +f.seats.value : f.mode.value === '2v2' ? 4 : 2);
    /** Mostra só os campos do jogo escolhido e ajusta o máximo de humanos aos lugares. */
    f.sync = () => {
      for (const [game, rows] of Object.entries(only)) for (const r of rows) r.classList.toggle('hidden', f.gameType.value !== game);
      const max = f.gameType.value === 'pife' ? f.count() : 4;
      const last = f.maxHumans.options.length - 1; // estava no máximo: continua no máximo
      const cur = last < 0 ? (t ? t.maxHumans : max) : +f.maxHumans.value === last ? max : Math.min(max, +f.maxHumans.value);
      clear(f.maxHumans).append(...range(0, max).map(([v, label]) => h('option', { value: v, selected: v === cur }, v ? label : '0 (só bots)')));
    };
    f.sync();
    const body = h('div.form',
      row('Jogo', f.gameType),
      row('Nome', f.name),
      only.truco[0], only.pife,
      row('Mesa privada', f.isPrivate, 'exige senha para entrar ou assistir'),
      row('Senha', f.password),
      row('Máx. humanos', f.maxHumans),
      row('Tempo por jogada', f.turnTime, 'ao esgotar, a IA joga pelo jogador'),
      only.truco[1],
      row('Início automático', f.autoStart, 'começa sozinha quando todos os lugares estiverem ocupados'),
      row('Espectadores veem as cartas', f.openCards, 'quem assiste vê as cartas de todos; desligue em partidas a sério, pois um jogador poderia espiar por outra janela (o Mestre sempre vê)'),
      t ? row('Entrada bloqueada', f.locked) : null);
    return { f, body };
  }

  createForm() {
    const app = this.app;
    const { f, body } = this.formFields(null);
    const botsBox = h('div.form-bots');
    const botSel = [];
    const renderBots = () => {
      clear(botsBox);
      botSel.length = 0;
      const n = f.count(), pife = f.gameType.value === 'pife';
      botsBox.append(h('div.form-label', pife ? 'Assentos iniciais' : 'Assentos iniciais (parceiros: 1 e 3 contra 2 e 4)'));
      for (let i = 0; i < n; i++) {
        const b = select([['', 'Livre para humano'], ...groupBots(app.catalog.bots, (x) => x.name)], '');
        const d = select(app.catalog.difficulties.map((x) => [x.id, x.label]), 'normal');
        botSel.push({ b, d, seat: i });
        botsBox.append(h('div.form-bot-row', h('span', pife ? `Assento ${i + 1}` : `Assento ${i + 1} (Equipe ${i % 2 ? 'B' : 'A'})`), b, d));
      }
    };
    f.gameType.onchange = f.mode.onchange = f.seats.onchange = () => { f.sync(); renderBots(); };
    renderBots();
    body.append(botsBox);
    const err = h('div.form-error');
    body.append(err);
    const m = modal({
      title: 'Criar mesa',
      body,
      actions: [button('Cancelar', () => m.close()), button('Criar mesa', async () => {
        const r = await app.net.request({
          t: 'admin', op: 'createTable', gameType: f.gameType.value, seats: +f.seats.value, target: +f.target.value, name: f.name.value, mode: f.mode.value, isPrivate: f.isPrivate.checked, password: f.password.value,
          maxHumans: +f.maxHumans.value, turnTime: +f.turnTime.value, rulesId: f.rulesId.value, autoStart: f.autoStart.checked, openCards: f.openCards.checked, abilities: f.abilities.checked,
          bots: botSel.filter((x) => x.b.value).map((x) => ({ seat: x.seat, botId: x.b.value, difficulty: x.d.value })),
        });
        if (!r.ok) { err.textContent = r.error; app.sfx('error'); return; }
        app.sfx('coin');
        toast('Mesa criada! Os aventureiros já podem vê-la no lobby.', 'success');
        m.close();
      }, 'gold')],
    });
    setTimeout(() => f.name.focus(), 50);
  }

  editForm(t) {
    const { f, body } = this.formFields(t);
    const err = h('div.form-error');
    body.append(err);
    const m = modal({
      title: `Configurar: ${t.name}`,
      body,
      actions: [button('Cancelar', () => m.close()), button('Salvar', async () => {
        const payload = { target: +f.target.value, name: f.name.value, isPrivate: f.isPrivate.checked, maxHumans: +f.maxHumans.value, turnTime: +f.turnTime.value, rulesId: f.rulesId.value, autoStart: f.autoStart.checked, locked: f.locked.checked, openCards: f.openCards.checked, abilities: f.abilities.checked };
        if (f.password.value) payload.password = f.password.value;
        if (payload.isPrivate && !t.isPrivate && !f.password.value) { err.textContent = 'Defina uma senha para a mesa privada.'; return; }
        const r = await this.req('updateTable', t.id, payload);
        if (r.ok) m.close(); else err.textContent = r.error;
      }, 'gold')],
    });
  }

  changePassword() {
    const app = this.app;
    const cur = h('input.input', { type: 'password', placeholder: 'Senha atual', autocomplete: 'current-password' });
    const nw = h('input.input', { type: 'password', placeholder: 'Nova senha (mín. 10 caracteres)', autocomplete: 'new-password' });
    const nw2 = h('input.input', { type: 'password', placeholder: 'Repita a nova senha', autocomplete: 'new-password' });
    const err = h('div.form-error');
    const m = modal({
      title: 'Alterar senha do Mestre',
      body: h('div.form', cur, nw, nw2, err, h('p.small', 'A senha é guardada no servidor apenas como hash (scrypt). Todas as sessões de Mestre serão encerradas.')),
      actions: [button('Cancelar', () => m.close()), button('Alterar', async () => {
        if (nw.value !== nw2.value) { err.textContent = 'As novas senhas não conferem.'; return; }
        const r = await app.net.request({ t: 'admin', op: 'changePassword', current: cur.value, next: nw.value });
        if (!r.ok) { err.textContent = r.error; app.sfx('error'); return; }
        m.close();
        toast('Senha alterada. Entre novamente como Mestre.', 'success', 5000);
        app.net.masterToken = null;
        app.isMaster = false;
        this.close();
        app.onMasterChange();
      }, 'gold')],
    });
  }

  async logout() {
    await this.app.net.request({ t: 'masterLogout' });
    this.app.net.masterToken = null;
    this.app.isMaster = false;
    this.close();
    toast('Você saiu do modo Mestre.');
    this.app.onMasterChange();
  }
}
