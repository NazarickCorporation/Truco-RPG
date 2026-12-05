'use strict';
/**
 * Configuração do servidor. Lê variáveis de ambiente e, se existir, o arquivo .env
 * na raiz do projeto (formato CHAVE=valor, sem expansão de variáveis).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function loadDotEnv(file = path.join(ROOT, '.env')) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadDotEnv();

// Hash scrypt da senha inicial do Mestre ("TavernA!M3stre#9K4v27P").
// Usado apenas se nenhuma senha tiver sido configurada. Troque-a pelo painel
// do Mestre ou definindo MASTER_PASSWORD_HASH (veja o README).
const DEFAULT_MASTER_HASH =
  'scrypt$16384$8$1$gV98bf+2FRXlJ+my8bmimQ==$VVyQGRMvj9Ox/PZeBRzSbhON4ymS8iKa9oF+baAj2Rs8Qbd0S5rhjHaCt622Sf6+55gUr6E97RA9FBX5uZXSvg==';

const config = {
  root: ROOT,
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || 'data'),
  publicDir: path.join(ROOT, 'public'),
  masterPasswordHash: process.env.MASTER_PASSWORD_HASH || '',
  masterPasswordPlain: process.env.MASTER_PASSWORD || '',
  defaultMasterHash: DEFAULT_MASTER_HASH,
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || 'true'),
  persist: !/^(0|false|no)$/i.test(process.env.PERSIST || 'true'),
  botDelayMs: parseInt(process.env.BOT_DELAY_MS || '1100', 10),
  handPauseMs: parseInt(process.env.HAND_PAUSE_MS || '3200', 10),
  reconnectGraceMs: parseInt(process.env.RECONNECT_GRACE_MS || '180000', 10),
};

module.exports = config;
