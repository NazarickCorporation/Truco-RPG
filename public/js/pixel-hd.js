// Navegadores antigos (iOS 15) não têm roundRect no canvas: versão simples com arcTo.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function roundRect(x, y, w, h, r = 0) {
    const rr = Math.max(0, Math.min(typeof r === 'number' ? r : (r && r[0]) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
  };
}

// Amplia pixel art com Scale2x (EPX) repetido: as diagonais viram curvas suaves e, exibida
// com suavização, a arte de 16×16 (ícones, espírito, mãos fantasmas) fica limpa em alta resolução.
// O canvas devolvido guarda em `k` o fator de ampliação.
export function upscalePixelArt(src, passes = 2) {
  let w = src.width, h = src.height;
  let data = new Uint32Array(src.getContext('2d').getImageData(0, 0, w, h).data.buffer.slice(0));
  for (let p = 0; p < passes; p++) {
    const W2 = w * 2, out = new Uint32Array(W2 * h * 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const P = data[y * w + x];
        const A = y > 0 ? data[(y - 1) * w + x] : P;
        const B = x < w - 1 ? data[y * w + x + 1] : P;
        const C = x > 0 ? data[y * w + x - 1] : P;
        const D = y < h - 1 ? data[(y + 1) * w + x] : P;
        const o = y * 2 * W2 + x * 2;
        out[o] = C === A && C !== D && A !== B ? A : P;
        out[o + 1] = A === B && A !== C && B !== D ? B : P;
        out[o + W2] = D === C && D !== B && C !== A ? C : P;
        out[o + W2 + 1] = B === D && B !== A && D !== C ? D : P;
      }
    }
    data = out; w = W2; h *= 2;
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), w, h), 0, 0);
  c.k = 2 ** passes;
  return c;
}
