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
  // cartas da mesa: o mesmo desenho da pequena, com o dobro de pixels
  const [mw, mh] = hd.HD_SIZES.md;
  assert.ok(mw >= 2 * sw && Math.abs(mw / mh - sw / sh) < 0.005, 'carta da mesa');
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

test('cartas jogadas na mesa: nítidas e legíveis (quase de frente, sem a redução anisotrópica que borrava)', () => {
  const src = fs.readFileSync(path.join(PUB, 'js/scene/scene.js'), 'utf8');
  const m = src.match(/export const PLAY_SQUASH = ([\d.]+), PLAY_PERSP = ([\d.]+);/);
  assert.ok(m, 'constantes da carta jogada');
  assert.ok(+m[1] >= 0.65 && +m[1] <= 1, 'altura suficiente para ler o índice');
  assert.ok(+m[2] <= 0.5, 'só um pouco da inclinação do tampo (não fica torta)');
  const body = src.slice(src.indexOf('  drawTableCards(now) {'), src.indexOf('  drawEatenVira('));
  assert.ok(/cardCanvas\(p\.covered \? null : p\.card, \{ size: 'md'/.test(body), 'carta jogada desenhada do tamanho md');
  assert.ok(/readable: true/.test(body), 'carta jogada no modo legível');
  const rot = body.match(/rot: \(hashRot\(key\) - 0\.5\) \* ([\d.]+)/);
  assert.ok(rot && +rot[1] <= 0.06, 'giro aleatório pequeno');
  assert.ok(/img = scaledCard\(img, /.test(src), 'imagem reduzida para o tamanho da tela antes de desenhar');
});

// maior y dos pontos de um caminho SVG absoluto (os pontos de controle limitam a curva)
function pathMaxY(d) {
  const tok = d.match(/[MLHVQCZ]|-?\d*\.?\d+/g);
  let cmd = 'M', x = 0, y = 0, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  const pt = (px, py) => { x = px; y = py; maxY = Math.max(maxY, py); minX = Math.min(minX, px); maxX = Math.max(maxX, px); };
  for (let i = 0; i < tok.length;) {
    if (/[A-Z]/.test(tok[i])) { cmd = tok[i++]; if (cmd === 'Z') continue; }
    const n = () => Number(tok[i++]);
    if (cmd === 'M' || cmd === 'L') pt(n(), n());
    else if (cmd === 'H') pt(n(), y);
    else if (cmd === 'V') pt(x, n());
    else if (cmd === 'Q') { pt(n(), n()); pt(n(), n()); }
    else if (cmd === 'C') { pt(n(), n()); pt(n(), n()); pt(n(), n()); }
    else i++;
  }
  return { maxY, minX, maxX };
}

test('cartas da mesa: o naipe do Valete não gruda no gancho do J e as figuras mostram o naipe grande', async () => {
  const { CARD_GLYPHS } = await mod('js/card-glyphs.js');
  const src = fs.readFileSync(path.join(PUB, 'js/cards-hd.js'), 'utf8');
  const cap = Number(src.match(/const CAP = (\d+);/)[1]);
  const block = src.slice(src.indexOf("  if (size !== 'lg') {"), src.indexOf('  // índices nos dois cantos'));
  // índice: letra com base em 44 e altura 34; naipe pequeno de 22 (unidades de uma carta de 120 de largura)
  assert.match(block, /rankText\(ctx, r, 22 \* ks, 44 \* ks, 34 \* ks\)/);
  assert.match(block, /suit\(ctx, s, 22 \* ks, \(SM_SUIT_Y\[r\] \|\| 64\) \* ks, 22 \* ks\)/);
  const jY = Number(src.match(/const SM_SUIT_Y = \{ J: (\d+)/)[1]);
  const j = pathMaxY(CARD_GLYPHS.bold.glyphs.J.d);
  const hookBottom = 44 + (j.maxY * 34) / cap;
  assert.ok(hookBottom > 50, 'o J desce abaixo da linha (é por isso que o naipe precisa descer)');
  assert.ok(jY - 11 >= hookBottom + 2, `naipe do J (topo ${jY - 11}) abaixo do gancho (${hookBottom.toFixed(1)})`);
  // naipe grande embaixo em todas as cartas da mesa, figuras incluídas (é o naipe que decide a manilha)
  assert.match(block, /\n    \}\n    suit\(ctx, s, 74 \* ks, 112 \* ks, 60 \* ks\);\n    return;/);
});
