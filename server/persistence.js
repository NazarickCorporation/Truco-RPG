'use strict';
/**
 * Persistência simples em arquivos JSON (gravação atômica).
 *   data/state.json  — mesas, partidas, jogadores (hash do token), sessões do Mestre
 *   data/master.json — hash da senha do Mestre alterada pelo painel
 */
const fs = require('fs');
const path = require('path');

class Store {
  constructor(dir, enabled = true) {
    this.dir = dir;
    this.enabled = enabled;
    this.timer = null;
    this.getSnapshot = null;
    if (enabled) fs.mkdirSync(dir, { recursive: true });
  }

  file(name) {
    return path.join(this.dir, name);
  }

  readJSON(name) {
    if (!this.enabled) return null;
    try {
      return JSON.parse(fs.readFileSync(this.file(name), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn(`[persistência] não foi possível ler ${name}:`, e.message);
      return null;
    }
  }

  writeJSON(name, data) {
    if (!this.enabled) return;
    const tmp = this.file(`${name}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, this.file(name));
  }

  load() {
    return this.readJSON('state.json');
  }

  loadMasterHash() {
    const d = this.readJSON('master.json');
    return d && typeof d.hash === 'string' ? d.hash : null;
  }

  saveMasterHash(hash) {
    this.writeJSON('master.json', { hash, changedAt: new Date().toISOString() });
  }

  /** Agenda uma gravação (agrupa várias mudanças seguidas). */
  scheduleSave(getSnapshot) {
    if (!this.enabled) return;
    this.getSnapshot = getSnapshot;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.saveNow();
    }, 800);
    if (this.timer.unref) this.timer.unref();
  }

  saveNow() {
    if (!this.enabled || !this.getSnapshot) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    try {
      this.writeJSON('state.json', this.getSnapshot());
    } catch (e) {
      console.error('[persistência] falha ao salvar:', e.message);
    }
  }
}

module.exports = { Store };
