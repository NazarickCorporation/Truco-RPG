#!/usr/bin/env python3
"""Textura do tampo da mesa (madeira de lei, tábuas no sentido do comprimento).

Saída: table_wood.webp (RGB = cor; A = relevo, 255 = alto). Cobre x de -0.8 a 0.8 m
(2048 px) e z de -0.5 a 1.4 m (1152 px), as tábuas correm ao longo de z.
Uso: python3 table_texture.py <saida.webp>
"""
import sys
import math
import numpy as np
import cv2

W, H = 2048, 1152
X0, X1, Z0, Z1 = -0.8, 0.8, -0.5, 1.4
PXM_X = W / (X1 - X0)   # px por metro em x
PXM_Z = H / (Z1 - Z0)   # px por metro em z
rng = np.random.default_rng(20261218)


def noise(h, w, sy, sx, seed, octaves=4):
    """Ruído suave com escalas (em px) diferentes em y e x."""
    r = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for _ in range(octaves):
        gh, gw = max(2, int(h / sy) + 3), max(2, int(w / sx) + 3)
        g = r.random((gh, gw)).astype(np.float32)
        acc += amp * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
        tot += amp
        amp *= 0.5
        sy /= 2
        sx /= 2
    return np.clip(acc / tot, 0, 1)


zz, xx = np.mgrid[0:H, 0:W].astype(np.float32)
xm = X0 + (xx + 0.5) / PXM_X           # metros
zm = Z0 + (zz + 0.5) / PXM_Z

PW = 0.15                               # largura da tábua (como no jogo)
plank = np.floor((xm + 5) / PW).astype(np.int32)
fu = (xm + 5) / PW - plank              # 0..1 através da tábua
pid = plank - plank.min()
n_pl = pid.max() + 1
pr = np.random.default_rng(7)
p_tone = pr.uniform(0.86, 1.12, n_pl)[pid]
p_hue = pr.uniform(-1, 1, n_pl)[pid]
p_z0 = pr.uniform(-0.6, 1.6, n_pl)[pid]
p_k = pr.uniform(1.0, 4.5, n_pl)[pid]
p_off = pr.uniform(0, 1, n_pl)[pid]

# veio: anéis em "catedral" (parábolas) + ondulação
warp = (noise(H, W, 700, 260, 1, 3) - 0.5) * 0.03 + (noise(H, W, 160, 120, 2, 2) - 0.5) * 0.004
xl = (fu - 0.5) * PW + warp
arch = xl + p_k * 0.012 * np.square(zm - p_z0) * np.sign(np.sin(p_off * 9 + pid))
ring = arch * 62 + p_off * 20 + (noise(H, W, 300, 200, 9, 2) - 0.5) * 1.5
rf = ring - np.floor(ring)
late = np.clip(1 - np.abs(rf - 0.62) / 0.11, 0, 1) ** 1.4     # lenho tardio (faixa escura)
early = np.clip(1 - np.abs(rf - 0.2) / 0.3, 0, 1)
pores = noise(H, W, 26, 2.2, 3, 3)                           # poros alongados em z
fibers = noise(H, W, 140, 3.5, 4, 2)

tone = 0.88 + 0.08 * early - 0.2 * late - 0.2 * (pores - 0.5) - 0.1 * (fibers - 0.5)
tone *= p_tone
big = noise(H, W, 400, 300, 5, 3)
tone *= 0.9 + 0.2 * big

base = np.array([150, 94, 54], np.float32)
col = np.stack([tone * base[0] * (1 + 0.05 * p_hue), tone * base[1] * (1 - 0.01 * p_hue), tone * base[2] * (1 - 0.07 * p_hue)], -1)

height = 0.6 + 0.12 * late - 0.08 * (pores - 0.5)

# nós
for i in range(9):
    kx = rng.uniform(X0 + 0.1, X1 - 0.1)
    kz = rng.uniform(Z0 + 0.2, Z1 - 0.1)
    kr = rng.uniform(0.008, 0.018)
    dx = (xm - kx) / kr
    dz = (zm - kz) / (kr * 2.6)
    d = np.sqrt(dx * dx + dz * dz)
    m = np.clip(1.6 - d, 0, 1)
    rings = 0.5 + 0.5 * np.sin(d * 7)
    col *= (1 - 0.55 * np.clip(1.1 - d, 0, 1) * (0.7 + 0.3 * rings))[..., None]
    col *= (1 - 0.18 * m * rings)[..., None]
    height -= 0.15 * np.clip(1 - d, 0, 1)

# desgaste mais claro no centro (mãos e cartas), encardido perto das frestas
wear = np.exp(-(np.square(xm / 0.45) + np.square((zm - 0.75) / 0.55)))
col *= (1 + 0.1 * wear)[..., None]
seam_d = np.minimum(fu, 1 - fu) * PW                             # m até a fresta
grime = np.exp(-seam_d / 0.006)
col *= (1 - 0.35 * grime)[..., None]

# frestas entre tábuas
gap = seam_d < 0.0022
col[gap] = col[gap] * 0.3
height = np.where(gap, 0.0, height)
bev = np.clip(1 - (seam_d - 0.0022) / 0.004, 0, 1)
height -= 0.35 * bev

# marcas de canecas e manchas (círculos no mundo; elipses na textura)
for (sx, sz, sr) in [(-0.2, 1.05, 0.055), (0.38, 0.5, 0.05), (-0.55, 1.25, 0.045), (0.15, 0.36, 0.06), (0.62, 1.12, 0.048), (-0.42, 0.62, 0.05)]:
    d = np.sqrt(np.square(xm - sx) + np.square(zm - sz))
    ringm = np.exp(-np.square((d - sr) / 0.0035)) * (0.6 + 0.4 * noise(H, W, 30, 30, int(abs(sx) * 100 + sz * 37) + 50, 2))
    col *= (1 - 0.32 * ringm)[..., None]
    inner = np.clip((sr - d) / sr, 0, 1)
    col *= (1 - 0.06 * inner)[..., None]
# mancha de vinho
d = np.sqrt(np.square(xm - 0.5) + np.square(zm - 0.85))
blot = np.clip((0.04 + 0.03 * (noise(H, W, 30, 60, 77, 3) - 0.5) - d) / 0.012, 0, 1) * 0.6
col = col * (1 - 0.3 * blot[..., None]) + np.array([70, 24, 26], np.float32) * 0.3 * blot[..., None]

img = np.clip(col, 0, 255).astype(np.uint8)
hmap = np.clip(height * 255, 0, 255).astype(np.uint8)

# arranhões e um entalhe (linhas finas mais claras, relevo baixo)
sc = np.zeros((H, W), np.uint8)
for i in range(70):
    x = rng.uniform(X0, X1); z = rng.uniform(Z0 + 0.3, Z1)
    a = rng.uniform(0, math.pi)
    L = rng.uniform(0.02, 0.12)
    x2, z2 = x + math.cos(a) * L, z + math.sin(a) * L
    p1 = (int((x - X0) * PXM_X), int((z - Z0) * PXM_Z)); p2 = (int((x2 - X0) * PXM_X), int((z2 - Z0) * PXM_Z))
    cv2.line(sc, p1, p2, int(rng.uniform(90, 200)), 1, cv2.LINE_AA)
# coração entalhado com iniciais perto da borda direita
cx, cz = 0.58, 1.27
pts = []
for k in range(64):
    t = k / 64 * 2 * math.pi
    hx = 16 * math.sin(t) ** 3
    hz = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
    pts.append((int((cx + hx * 0.0018 - X0) * PXM_X), int((cz + hz * 0.0018 * 1.0 - Z0) * PXM_Z)))
cv2.polylines(sc, [np.array(pts, np.int32)], True, 230, 2, cv2.LINE_AA)
scf = sc.astype(np.float32) / 255
img = np.clip(img.astype(np.float32) * (1 + 0.28 * scf[..., None]), 0, 255).astype(np.uint8)
hmap = np.clip(hmap.astype(np.float32) - 120 * scf, 0, 255).astype(np.uint8)

out = img[..., ::-1]  # BGR (o relevo é tirado da luminância no jogo)
cv2.imwrite(sys.argv[1], out, [cv2.IMWRITE_WEBP_QUALITY, 80])
print(sys.argv[1], out.shape)
