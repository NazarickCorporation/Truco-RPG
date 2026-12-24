'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const C = require('../server/pife/cards');

const mod = (rel) => import(pathToFileURL(path.join(__dirname, '..', 'public', rel)).href);

test('toda carta do Pife tem contorno, nome e desenho dos naipes; o Truco continua com 40 cartas', async () => {
  const art = await mod('js/cards-art.js');
  const hd = await mod('js/cards-hd.js');
  const { CARD_GLYPHS } = await mod('js/card-glyphs.js');
  assert.deepEqual(art.RANKS, ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'], 'o Moldar Sombras lista estas cartas');
  assert.deepEqual([...art.RANKS_52].sort(), [...C.RANKS].sort());
  for (const r of art.RANKS_52) {
    const g = CARD_GLYPHS.bold.glyphs[r];
    assert.ok(g && g.d.length > 20 && g.w > 0, `contorno do ${r}`);
    assert.ok(!/NaN|undefined/.test(g.d));
    if (/\d|T/.test(r)) assert.equal(hd.PIPS[r].length, r === 'T' ? 10 : +r, `naipes no ${r}`);
  }
  // o "10" começa na mesma margem dos outros números (não encosta na moldura) e não invade a carta
  const left = (r) => 24 + hd.rankShift(r) * 30 - (hd.rankWidth(r) * 30) / 2;
  assert.ok(Math.abs(left('T') - left('8')) < 0.1, `margem do 10: ${left('T').toFixed(1)}, do 8: ${left('8').toFixed(1)}`);
  assert.ok(left('T') + hd.rankWidth('T') * 30 <= 46, 'o 10 termina antes dos naipes do meio');
  assert.equal(art.cardName('Tca'), '10 de Copas');
  assert.equal(art.cardName('Tc'), '10 de Copas');
  assert.equal(art.cardName('7pb'), '7 de Paus');
});

test('os naipes do 8, 9 e 10 não se encostam e ficam simétricos', async () => {
  const hd = await mod('js/cards-hd.js');
  const [W, H] = hd.HD_SIZES.lg;
  const k = W / 240, aw = W - 92 * k, ah = H - 68 * k;
  for (const r of ['8', '9', 'T']) {
    const size = hd.pipSize(r) * k;
    const pips = hd.PIPS[r];
    for (let i = 0; i < pips.length; i++) {
      for (let j = i + 1; j < pips.length; j++) {
        const d = Math.hypot((pips[i][0] - pips[j][0]) * aw, (pips[i][1] - pips[j][1]) * ah);
        assert.ok(d >= size * 1.05, `${r}: naipes ${i} e ${j} a ${d.toFixed(0)} px`);
      }
    }
    const key = (p) => p.map((v) => v.toFixed(3)).join();
    const all = new Set(pips.map(key));
    for (const [x, y] of pips) assert.ok(all.has(key([1 - x, y])), `${r}: simetria lateral`);
    for (const [x, y] of pips) assert.ok(all.has(key([1 - x, 1 - y])), `${r}: simetria ao girar`);
  }
});
