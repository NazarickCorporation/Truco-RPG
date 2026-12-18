#!/usr/bin/env python3
"""Revelação da imagem HDR da taverna: exposição, brilho (bloom), curva fílmica e cor.

Uso: python3 post.py <entrada.raw> <saida.png|.webp> [exposicao] [qualidade_webp]
O .raw tem cabeçalho int32 largura, altura e depois float32 RGBA (A = profundidade).
"""
import sys
import numpy as np
import cv2

src, dst = sys.argv[1], sys.argv[2]
exposure = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
quality = int(sys.argv[4]) if len(sys.argv) > 4 else 88

with open(src, 'rb') as f:
    w, h = np.frombuffer(f.read(8), np.int32)
    data = np.frombuffer(f.read(), np.float32).reshape(h, w, 4)
rgb = np.ascontiguousarray(data[..., :3] * exposure)
depth = np.ascontiguousarray(data[..., 3])

# profundidade de campo suave: o salão ao fundo fica levemente desfocado,
# como nas ilustrações (os personagens e a mesa ficam nítidos por cima)
k = np.clip((depth - 2.2) / 2.6, 0, 1)[..., None]
b1 = cv2.GaussianBlur(rgb, (0, 0), 1.1)
b2 = cv2.GaussianBlur(rgb, (0, 0), 2.2)
rgb = np.where(k < 0.5, rgb * (1 - 2 * k) + b1 * (2 * k), b1 * (2 - 2 * k) + b2 * (2 * k - 1)).astype(np.float32)

# brilho: só o que passa do branco, desfocado em escala reduzida
bright = np.clip(rgb - 0.85, 0, None)
small = cv2.resize(bright, (max(1, w // 4), max(1, h // 4)), interpolation=cv2.INTER_AREA)
bloom = np.zeros_like(small)
for sigma, wgt in ((2, 0.55), (6, 0.35), (16, 0.25)):
    bloom += cv2.GaussianBlur(small, (0, 0), sigma) * wgt
bloom = cv2.resize(bloom, (w, h), interpolation=cv2.INTER_LINEAR)
rgb = rgb + bloom * 0.9

# névoa quente do salão (fumaça de cachimbo e lareira), mais densa ao longe
haze = 1 - np.exp(-np.clip(depth, 0, 20) * 0.035)
rgb = rgb * (1 - haze[..., None] * 0.35) + np.array([0.05, 0.03, 0.02], np.float32) * haze[..., None]

# curva fílmica (ACES aproximada)
a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
x = rgb
tm = np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
# γ=2 de volta (o renderizador usa γ=2 nas cores) e um leve ajuste de cor quente nas sombras
out = np.sqrt(tm)
lum = out.mean(axis=2, keepdims=True)
out = out + (1 - lum) * np.array([0.012, 0.004, -0.006], np.float32) * 1.0
sat = 1.08
out = lum + (out - lum) * sat
out = np.clip(out * 255 + np.random.default_rng(1).uniform(-0.5, 0.5, out.shape), 0, 255).astype(np.uint8)
bgr = cv2.cvtColor(out, cv2.COLOR_RGB2BGR)
if dst.endswith('/'):
    # recortes usados pelo jogo (f = 1000 px por unidade; janela renderizada: x -1.45..1.45, y -0.9..1.2)
    f = 1000
    X0, Y0 = -1.45, -0.9
    crops = {'room_land': (-1.45, 1.45, -0.82, 0.75), 'room_port': (-0.52, 0.52, -0.9, 1.2)}
    for name, (x0, x1, y0, y1) in crops.items():
        c0, c1 = int(round((x0 - X0) * f)), int(round((x1 - X0) * f))
        r0, r1 = int(round((y0 - Y0) * f)), int(round((y1 - Y0) * f))
        cv2.imwrite(dst + name + '.webp', bgr[r0:r1, c0:c1], [cv2.IMWRITE_WEBP_QUALITY, quality])
        print(name, c1 - c0, r1 - r0, (x0, y0))
else:
    if dst.endswith('.webp'):
        cv2.imwrite(dst, bgr, [cv2.IMWRITE_WEBP_QUALITY, quality])
    else:
        cv2.imwrite(dst, bgr)
    print(dst, w, h)
