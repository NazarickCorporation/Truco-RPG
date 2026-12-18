// Letreiros em alta resolução (TRUCO!, SEIS!, nomes das habilidades...) com a fonte Cinzel:
// preenchimento em degradê, contorno grosso e sombra. O canvas guarda em `k` quantos pixels
// equivalem a um "pixel" da arte antiga, para a faixa manter o mesmo tamanho na tela.
const K = 12;
const cache = new Map();

export function textSpriteHD(str, { color = '#ffd36b', outline = '#2a1206', shadow = 'rgba(0,0,0,0.65)', inner = null } = {}) {
  const key = [str, color, outline, shadow, inner].join('|');
  if (cache.has(key)) return cache.get(key);
  const font = `900 ${Math.round(K * 9.8)}px Cinzel, "Cinzel Decorative", Georgia, serif`;
  const m = document.createElement('canvas').getContext('2d');
  m.font = font;
  const tw = Math.ceil(m.measureText(str).width);
  const pad = Math.round(K * 2.2);
  const c = document.createElement('canvas');
  c.width = tw + pad * 2;
  c.height = K * 16;
  const ctx = c.getContext('2d');
  ctx.font = font;
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const x = pad, y = K * 11.2;
  // sombra projetada
  if (shadow) {
    ctx.save();
    ctx.fillStyle = shadow; ctx.strokeStyle = shadow; ctx.lineWidth = K * 2.2;
    ctx.filter = `blur(${Math.round(K * 0.5)}px)`;
    ctx.strokeText(str, x, y + K * 1.8);
    ctx.fillText(str, x, y + K * 1.8);
    ctx.restore();
  }
  // contorno
  if (outline) {
    ctx.strokeStyle = outline; ctx.lineWidth = K * 2.2;
    ctx.strokeText(str, x, y);
  }
  // preenchimento: brilho em cima, cor no meio, um tom mais fundo embaixo
  const g = ctx.createLinearGradient(0, y - K * 7.2, 0, y + K * 0.5);
  g.addColorStop(0, inner || lighten(color, 0.55));
  g.addColorStop(0.42, color);
  g.addColorStop(1, darken(color, 0.62));
  ctx.fillStyle = g;
  ctx.fillText(str, x, y);
  // filete claro por dentro do contorno
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = K * 0.35;
  ctx.translate(0, -K * 0.35);
  ctx.strokeText(str, x, y);
  ctx.restore();
  c.k = K;
  cache.set(key, c);
  return c;
}

function parse(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lighten(hex, t) {
  if (!hex.startsWith('#')) return hex;
  const c = parse(hex);
  return `rgb(${c.map((v) => Math.round(v + (255 - v) * t)).join(',')})`;
}
function darken(hex, k) {
  if (!hex.startsWith('#')) return hex;
  const c = parse(hex);
  return `rgb(${c.map((v) => Math.round(v * k)).join(',')})`;
}
