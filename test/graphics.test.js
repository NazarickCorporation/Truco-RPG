'use strict';
// Gráficos em alta resolução (1.19): imagens do cenário, fontes e cartas.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const baseConfig = require('../server/config');
const { createServer } = require('../server/index');

const PUB = path.join(__dirname, '..', 'public');
const mod = (rel) => import(pathToFileURL(path.join(PUB, rel)).href);

/** Largura e altura de um .webp (VP8, VP8L ou VP8X). */
function webpSize(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
  return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
}

test('o salão renderizado cobre exatamente a janela que a cena espera', async () => {
  const { ROOM_PANOS } = await mod('js/scene/room-hd.js');
  // janelas usadas no recorte (tools/hd/post.py): tangentes do plano da imagem
  const expect = { land: [-1.45, 1.45, -0.82, 0.75], port: [-0.52, 0.52, -0.9, 1.2] };
  for (const [kind, p] of Object.entries(ROOM_PANOS)) {
    const file = path.join(PUB, p.src);
    assert.ok(fs.existsSync(file), `${p.src} existe`);
    const { w, h } = webpSize(fs.readFileSync(file));
    const [x0, x1, y0, y1] = expect[kind];
    assert.equal(p.x0, x0); assert.equal(p.y0, y0);
    assert.equal(w, Math.round((x1 - x0) * p.f), `${kind}: largura`);
    assert.equal(h, Math.round((y1 - y0) * p.f), `${kind}: altura`);
  }
  // paisagem: cobre telas de 4:3 até 21:9 com folga para o parallax
  const land = ROOM_PANOS.land;
  const fx = (Math.min(0.72 * 2, 0.62 * 2 * (16 / 9)) / 2); // meia largura (tangente) numa tela 16:9
  assert.ok(-land.x0 > fx + 0.02, 'margem lateral');
  const tex = webpSize(fs.readFileSync(path.join(PUB, 'assets/scene/table_wood.webp')));
  assert.deepEqual(tex, { w: 2048, h: 1152 });
});

test('imagens do cenário e fontes são servidas com o tipo certo', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taverna-gfx-'));
  const { server, game, wss } = createServer({ ...baseConfig, dataDir, persist: false, masterPasswordHash: '', masterPasswordPlain: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [p, type] of [
      ['/assets/scene/room_land.webp', 'image/webp'], ['/assets/scene/room_port.webp', 'image/webp'], ['/assets/scene/table_wood.webp', 'image/webp'],
      ['/assets/fonts/cinzel-700.woff2', 'font/woff2'], ['/assets/fonts/cinzel-900.woff2', 'font/woff2'], ['/assets/fonts/cinzel-deco-900.woff2', 'font/woff2'],
      ['/assets/fonts/alegreya-400.woff2', 'font/woff2'], ['/assets/fonts/alegreya-700.woff2', 'font/woff2'],
    ]) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers.get('content-type'), type, p);
      assert.ok((await r.arrayBuffer()).byteLength > 1000, p);
    }
    const css = await (await fetch(base + '/css/style.css')).text();
    for (const f of ['cinzel-700.woff2', 'cinzel-900.woff2', 'cinzel-deco-900.woff2', 'alegreya-400.woff2', 'alegreya-700.woff2']) assert.ok(css.includes(f), `@font-face ${f}`);
    assert.ok(!css.includes('image-rendering: pixelated'), 'nada mais é exibido como pixel art');
  } finally { game.shutdown(); wss.close(); await new Promise((r) => server.close(r)); }
});

test('cartas em alta resolução: todo baralho tem tema, e os índices usam os contornos da Cinzel', async () => {
  const art = await mod('js/cards-art.js');
  const hd = await mod('js/cards-hd.js');
  const { CARD_GLYPHS } = await mod('js/card-glyphs.js');
  for (const d of Object.keys(art.DECKS)) assert.ok(hd.hasThemeHD(d), `tema HD para ${d}`);
  for (const r of art.RANKS) assert.ok(CARD_GLYPHS.bold.glyphs[r] && CARD_GLYPHS.bold.glyphs[r].d.length > 20, `contorno do ${r}`);
  // mesmas proporções da arte antiga (44×62 e 22×30), só que muito maiores
  const [lw, lh] = hd.HD_SIZES.lg, [sw, sh] = hd.HD_SIZES.sm;
  assert.ok(lw >= 264 && Math.abs(lw / lh - 44 / 62) < 0.01, 'carta grande');
  assert.ok(sw >= 120 && Math.abs(sw / sh - 22 / 30) < 0.01, 'carta pequena');
  assert.equal(art.isSmoothDeck('normal'), true);
});

test('sprites dos personagens: WebP HD com transparência e as proporções de sempre (as posições no jogo dependem disso)', () => {
  const dir = path.join(PUB, 'assets/characters');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  // largura do sprite sentado quando ele tinha 400 px de altura (cabeça, olhos e mãos são frações dele)
  const OLD_SEATED_W = { brena: 436, tovin: 334, oren: 328, elfo: 421, guerreiro: 479, lupina: 569, cartomante: 519, leni: 462, dalia: 419, dara: 472, andarilho: 343, maga: 382, berserk: 454 };
  for (const id of Object.keys(OLD_SEATED_W)) {
    assert.ok(meta[id], `meta de ${id}`);
    for (const kind of ['full', 'seated', 'portrait']) {
      assert.ok(!fs.existsSync(path.join(dir, `${id}_${kind}.png`)), `${id}_${kind}.png antigo removido`);
      const buf = fs.readFileSync(path.join(dir, `${id}_${kind}.webp`));
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
      assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
      assert.equal(buf.toString('ascii', 12, 16), 'VP8X', `${id}_${kind}: formato estendido`);
      assert.ok(buf[20] & 0x10, `${id}_${kind}: tem canal alfa`);
      const w = 1 + buf.readUIntLE(24, 3), h = 1 + buf.readUIntLE(27, 3);
      assert.deepEqual([w, h], meta[id][kind], `${id}_${kind}: tamanho`);
    }
    assert.equal(meta[id].full[1], 960);
    assert.equal(meta[id].seated[1], 800);
    assert.equal(meta[id].portrait[0], 256);
    const [sw, sh] = meta[id].seated;
    assert.ok(Math.abs(sw / sh - OLD_SEATED_W[id] / 400) < 0.004, `${id}: proporção do sprite sentado`);
  }
  // o jogo carrega os WebP
  const chars = fs.readFileSync(path.join(PUB, 'js/characters.js'), 'utf8');
  assert.ok(!/_(seated|full|portrait)\.png/.test(chars), 'characters.js sem os PNG antigos');
});
