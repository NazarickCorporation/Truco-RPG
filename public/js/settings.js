// Preferências do jogador (salvas no navegador).
const KEY = 'taverna.settings.v1';
const DEFAULTS = {
  master: 0.8, music: 0.55, ambient: 0.7, sfx: 0.9, muted: false,
  confirmPlay: false, reducedMotion: false, quality: 1,
};

export class Settings {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
    this.v = { ...DEFAULTS, ...saved };
    this.subs = [];
  }
  get() { return this.v; }
  set(patch) {
    Object.assign(this.v, patch);
    try { localStorage.setItem(KEY, JSON.stringify(this.v)); } catch { /* modo privado */ }
    for (const f of this.subs) f(this.v);
  }
  on(f) { this.subs.push(f); }
}
