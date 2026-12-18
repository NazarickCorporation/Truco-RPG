#!/usr/bin/env python3
"""Texturas pintadas da taverna (placa, escudo, estandartes e janelas) para o renderizador.

Gera arquivos .tex (cabeçalho int32 largura, int32 altura + RGBA) que o render_room.c lê.
Uso: python3 textures.py <pasta_saida> <pasta_das_fontes_ttf>
1 pixel da textura = 1 mm do objeto no mundo.
"""
import sys
import os
import math
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = sys.argv[1]
FONTS = sys.argv[2]
rng = np.random.default_rng(7)


def noise(h, w, scale, seed=0, octaves=4):
    """Ruído suave (soma de oitavas de grades aleatórias ampliadas), valores ~0..1."""
    r = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    s = scale
    for _ in range(octaves):
        gh, gw = max(2, int(h / s) + 2), max(2, int(w / s) + 2)
        g = r.random((gh, gw)).astype(np.float32)
        acc += amp * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
        tot += amp
        amp *= 0.5
        s /= 2
    return np.clip(acc / tot, 0, 1)


def save(name, rgba):
    rgba = np.ascontiguousarray(rgba.astype(np.uint8))
    h, w = rgba.shape[:2]
    with open(os.path.join(OUT, name + '.tex'), 'wb') as f:
        f.write(np.array([w, h], np.int32).tobytes())
        f.write(rgba.tobytes())
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.png'))


def wood(h, w, base, seed, along='x', plank=None):
    """Madeira com veios ao longo de `along`; tábuas de largura `plank` (px) separadas por frestas."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (xx, yy) if along == 'x' else (yy, xx)
    warp = noise(h, w, 160, seed) * 40
    stripes = np.sin((v + warp) * 0.22 + noise(h, w, 60, seed + 1) * 6) * 0.5 + 0.5
    fine = noise(h, w, 6, seed + 2, 2)
    g = 0.78 + 0.16 * stripes + 0.12 * (fine - 0.5)
    col = np.stack([g * base[0], g * base[1], g * base[2]], -1)
    if plank:
        idx = (v // plank).astype(int)
        tint = np.random.default_rng(seed + 3).uniform(0.85, 1.12, idx.max() + 2)[idx]
        col *= tint[..., None]
        edge = (v % plank)
        col[edge < 3] *= 0.35
        col[(edge >= 3) & (edge < 6)] *= 1.12
    return np.clip(col, 0, 255)


def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size)


# ------------------------------------------------------------------ placa "JAVALI DOURADO"
def sign():
    W, H = 2100, 320
    col = wood(H, W, (128, 80, 44), 11, along='x', plank=107)
    img = np.dstack([col, np.full((H, W), 255, np.float32)])
    # moldura escura chanfrada
    fr = 26
    m = np.zeros((H, W), np.float32)
    m[:fr, :] = 1; m[-fr:, :] = 1; m[:, :fr] = 1; m[:, -fr:] = 1
    frame = wood(H, W, (70, 40, 20), 12, along='x')
    img[..., :3] = np.where(m[..., None] > 0, frame, img[..., :3])
    img[fr:fr + 4, fr:W - fr, :3] *= 0.45          # sombra da moldura no tampo
    img[fr:H - fr, fr:fr + 4, :3] *= 0.5
    img[:4, :, :3] = img[:4, :, :3] * 0.6 + 80     # aresta clara de cima
    # pregos nos cantos
    pil = Image.fromarray(img.astype(np.uint8), 'RGBA')
    d = ImageDraw.Draw(pil)
    for cx, cy in [(13, 13), (W - 13, 13), (13, H - 13), (W - 13, H - 13), (W // 2, 13), (W // 2, H - 13)]:
        d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=(40, 36, 34, 255))
        d.ellipse([cx - 4, cy - 5, cx + 1, cy], fill=(150, 140, 130, 255))
    # letras entalhadas e douradas
    f = font('cinzel-deco-900.ttf', 170)
    text = 'JAVALI DOURADO'
    mask = Image.new('L', (W, H), 0)
    md = ImageDraw.Draw(mask)
    bb = md.textbbox((0, 0), text, font=f)
    tx = (W - (bb[2] - bb[0])) // 2 - bb[0]
    ty = (H - (bb[3] - bb[1])) // 2 - bb[1] + 4
    md.text((tx, ty), text, font=f, fill=255)
    mk = np.asarray(mask).astype(np.float32) / 255
    # entalhe: sombra escura deslocada + realce claro
    sh = cv2.GaussianBlur(np.roll(np.roll(mk, 6, 0), 5, 1), (0, 0), 4)
    base = np.asarray(pil).astype(np.float32)
    base[..., :3] *= (1 - 0.55 * sh)[..., None]
    yy = np.linspace(0, 1, H)[:, None]
    gold = np.stack([255 - 40 * yy, 214 - 90 * yy, 110 - 80 * yy], -1) * np.ones((1, W, 1))
    shine = cv2.GaussianBlur(np.clip(mk - np.roll(np.roll(mk, 3, 0), 3, 1), 0, 1), (0, 0), 1.2)
    grit = noise(H, W, 5, 13, 2)[..., None]
    gold = gold * (0.85 + 0.25 * grit) + 120 * shine[..., None]
    edge = cv2.GaussianBlur(mk, (0, 0), 1.0)
    dark = np.clip(cv2.dilate(mk, np.ones((5, 5))) - mk, 0, 1)
    base[..., :3] = base[..., :3] * (1 - dark[..., None] * 0.8) + 0 * dark[..., None]
    base[..., :3] = base[..., :3] * (1 - edge[..., None]) + gold * edge[..., None]
    # rosetas douradas nas pontas
    p2 = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGBA')
    d2 = ImageDraw.Draw(p2)
    for cx in [95, W - 95]:
        cy = H // 2
        for k in range(8):
            a = k * math.pi / 4
            d2.polygon([(cx, cy), (cx + 46 * math.cos(a - 0.22), cy + 46 * math.sin(a - 0.22)), (cx + 60 * math.cos(a), cy + 60 * math.sin(a)), (cx + 46 * math.cos(a + 0.22), cy + 46 * math.sin(a + 0.22))], fill=(214, 160, 64, 255))
        d2.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=(240, 196, 92, 255), outline=(90, 56, 20, 255), width=4)
    save('sign', np.asarray(p2))


# ------------------------------------------------------------------ escudo redondo
def shield():
    S = 620
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    c = (S - 1) / 2
    dx, dy = xx - c, yy - c
    r = np.sqrt(dx * dx + dy * dy) / c
    col = wood(S, S, (120, 76, 40), 21, along='y', plank=124)
    # pintura esquartelada vermelha e azul, gasta
    red = np.array([150, 34, 30], np.float32); blue = np.array([40, 60, 120], np.float32)
    q = ((dx > 0) == (dy > 0))
    paint = np.where(q[..., None], red, blue)
    wear = noise(S, S, 18, 22, 4)
    alpha = np.clip((wear - 0.28) * 4, 0, 1)[..., None]
    col = col * (1 - alpha * 0.85) + paint * alpha * 0.85
    # cruz dourada
    cross = (np.abs(dx) < 26) | (np.abs(dy) < 26)
    gold = np.array([214, 168, 70], np.float32) * (0.85 + 0.3 * noise(S, S, 8, 23, 2))[..., None]
    col = np.where(cross[..., None], gold, col)
    # aro de ferro e rebites
    rim = r > 0.88
    iron = np.array([70, 66, 64], np.float32) * (0.8 + 0.4 * noise(S, S, 10, 24, 3))[..., None]
    col = np.where(rim[..., None], iron, col)
    hl = np.clip(1 - np.abs(r - 0.94) / 0.05, 0, 1) * np.clip(-(dx + dy) / (S * 0.7), 0, 1)
    col += hl[..., None] * 110
    col[(r > 0.86) & (r < 0.88)] *= 0.4
    # bossa central (meia esfera de metal)
    rb = r / 0.17
    boss = rb < 1
    nz = np.sqrt(np.clip(1 - rb * rb, 0, 1))
    lit = np.clip((-dx * 0.5 - dy * 0.6) / (S * 0.17) * 0.5 + nz * 0.7, 0, 1.4)
    bcol = np.stack([90 + 120 * lit, 84 + 110 * lit, 76 + 100 * lit], -1)
    col = np.where(boss[..., None], bcol, col)
    pil = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    d = ImageDraw.Draw(pil)
    for k in range(16):
        a = k * math.pi / 8
        x, y = c + c * 0.94 * math.cos(a), c + c * 0.94 * math.sin(a)
        d.ellipse([x - 8, y - 8, x + 8, y + 8], fill=(46, 42, 40, 255))
        d.ellipse([x - 5, y - 6, x + 1, y], fill=(170, 160, 150, 255))
    a = np.asarray(pil).copy()
    a[..., 3] = (np.clip((1 - r) * c, 0, 1) * 255).astype(np.uint8)
    save('shield', a)


# ------------------------------------------------------------------ estandartes
def emblem(d, kind, cx, cy, s, fill, line):
    if kind == 'tree':
        d.rectangle([cx - 0.07 * s, cy + 0.1 * s, cx + 0.07 * s, cy + 0.55 * s], fill=fill, outline=line, width=6)
        for ox, oy, rr in [(0, -0.2, 0.32), (-0.26, 0.02, 0.24), (0.26, 0.02, 0.24), (-0.14, -0.36, 0.2), (0.14, -0.36, 0.2)]:
            d.ellipse([cx + (ox - rr) * s, cy + (oy - rr) * s, cx + (ox + rr) * s, cy + (oy + rr) * s], fill=fill, outline=line, width=6)
        d.polygon([(cx - 0.3 * s, cy + 0.58 * s), (cx + 0.3 * s, cy + 0.58 * s), (cx + 0.16 * s, cy + 0.5 * s), (cx - 0.16 * s, cy + 0.5 * s)], fill=fill, outline=line)
    elif kind == 'pine':
        for k, (w, y) in enumerate([(0.22, -0.5), (0.32, -0.25), (0.42, 0.0), (0.52, 0.25)]):
            d.polygon([(cx, cy + (y - 0.28) * s), (cx + w * s, cy + (y + 0.12) * s), (cx - w * s, cy + (y + 0.12) * s)], fill=fill, outline=line, width=6)
        d.rectangle([cx - 0.06 * s, cy + 0.37 * s, cx + 0.06 * s, cy + 0.6 * s], fill=fill, outline=line, width=6)
    else:  # cervo: cabeça de frente com galhada
        head = [(cx - 0.17 * s, cy - 0.05 * s), (cx + 0.17 * s, cy - 0.05 * s), (cx + 0.12 * s, cy + 0.3 * s), (cx + 0.05 * s, cy + 0.52 * s),
                (cx - 0.05 * s, cy + 0.52 * s), (cx - 0.12 * s, cy + 0.3 * s)]
        d.polygon(head, fill=fill, outline=line, width=6)
        for sgn in (-1, 1):
            d.polygon([(cx + sgn * 0.17 * s, cy - 0.02 * s), (cx + sgn * 0.36 * s, cy - 0.12 * s), (cx + sgn * 0.33 * s, cy - 0.02 * s)], fill=fill, outline=line, width=5)
            pts = [(0.1, -0.08), (0.16, -0.36), (0.3, -0.62)]
            d.line([(cx + sgn * x * s, cy + y * s) for x, y in pts], fill=fill, width=int(0.06 * s))
            for (x0, y0), (x1, y1) in [((0.15, -0.3), (0.34, -0.36)), ((0.22, -0.46), (0.12, -0.66)), ((0.27, -0.55), (0.46, -0.58))]:
                d.line([(cx + sgn * x0 * s, cy + y0 * s), (cx + sgn * x1 * s, cy + y1 * s)], fill=fill, width=int(0.045 * s))
        d.ellipse([cx - 0.1 * s, cy + 0.08 * s, cx - 0.05 * s, cy + 0.13 * s], fill=line)
        d.ellipse([cx + 0.05 * s, cy + 0.08 * s, cx + 0.1 * s, cy + 0.13 * s], fill=line)


def banner(name, color, kind, seed):
    W, H = 480, 940
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    folds = np.sin(xx / W * math.pi * 5.0 + noise(H, W, 300, seed) * 1.5) * 0.5 + 0.5
    weave = noise(H, W, 3, seed + 1, 2)
    shade = 0.62 + 0.38 * folds + 0.08 * (weave - 0.5)
    shade *= 1 - 0.25 * (yy / H)
    col = np.stack([shade * color[0], shade * color[1], shade * color[2]], -1)
    pil = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    d = ImageDraw.Draw(pil)
    gold, goldD = (222, 172, 72, 255), (120, 80, 24, 255)
    # barras douradas
    d.rectangle([0, 0, W, 34], fill=gold); d.rectangle([0, 34, W, 42], fill=goldD)
    for x in range(14, W, 36):
        d.ellipse([x - 5, 12, x + 5, 22], fill=goldD)
    # borda dourada lateral
    d.rectangle([14, 42, 26, H - 160], fill=gold); d.rectangle([W - 27, 42, W - 15, H - 160], fill=gold)
    emblem(d, kind, W // 2, 420, 300, (236, 206, 140, 255), (110, 70, 26, 255))
    a = np.asarray(pil).astype(np.float32)
    # silhueta: ponta embaixo, com franja dourada
    mask = Image.new('L', (W, H), 0)
    md = ImageDraw.Draw(mask)
    md.polygon([(0, 0), (W, 0), (W, H - 160), (W // 2, H - 10), (0, H - 160)], fill=255)
    m = np.asarray(mask).astype(np.float32) / 255
    inner = np.asarray(mask.filter(ImageFilter.MinFilter(41))).astype(np.float32) / 255
    trim = np.clip(m - inner, 0, 1)
    a[..., :3] = a[..., :3] * (1 - trim[..., None]) + np.array([214, 160, 60]) * trim[..., None] * (0.8 + 0.4 * weave[..., None])
    a[..., :3] *= (0.75 + 0.25 * cv2.GaussianBlur(inner, (0, 0), 10))[..., None]
    a[..., 3] = m * 255
    save(name, a)


# ------------------------------------------------------------------ janelas (céu noturno)
def window(name, moon, seed):
    W, H = 750, 1050
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    t = 1 - yy / H  # 0 embaixo, 1 em cima
    # céu: brasa do entardecer no horizonte até o azul-noite
    stops = [(0.0, (232, 120, 60)), (0.18, (200, 92, 78)), (0.34, (112, 62, 104)), (0.55, (52, 44, 96)), (1.0, (16, 18, 46))]
    sky = np.zeros((H, W, 3), np.float32)
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        k = np.clip((t - t0) / (t1 - t0), 0, 1)[..., None]
        sel = ((t >= t0) & (t <= t1))[..., None]
        sky = np.where(sel, np.array(c0) * (1 - k) + np.array(c1) * k, sky)
    sky += (noise(H, W, 90, seed, 3)[..., None] - 0.5) * 18
    r = np.random.default_rng(seed)
    for _ in range(90):
        sx, sy = r.uniform(0, W), r.uniform(0, H * 0.55)
        b = r.uniform(0.4, 1)
        rr = r.uniform(0.8, 2.2)
        m = np.exp(-((xx - sx) ** 2 + (yy - sy) ** 2) / (2 * rr * rr))
        sky += m[..., None] * np.array([255, 245, 220]) * b
    if moon:
        mx, my, mr = W * 0.68, H * 0.3, 62
        dd = np.sqrt((xx - mx) ** 2 + (yy - my) ** 2)
        glow = np.exp(-np.clip(dd - mr, 0, None) / 70)
        sky += glow[..., None] * np.array([90, 90, 110]) * 0.8
        disc = np.clip(mr - dd, 0, 1)
        crater = noise(H, W, 14, seed + 3, 3)
        mc = np.array([240, 232, 205]) * (0.82 + 0.25 * crater[..., None])
        sky = sky * (1 - disc[..., None]) + mc * disc[..., None]
    # colinas e vila em silhueta, com janelinhas acesas
    pil = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    d = ImageDraw.Draw(pil)
    hill = [(x, H * 0.86 - 50 * math.sin(x / W * 3 + seed) - 26 * math.sin(x / 47.0)) for x in range(0, W + 10, 10)]
    d.polygon(hill + [(W, H), (0, H)], fill=(34, 26, 44, 255))
    x = -20
    while x < W:
        w = r.uniform(70, 140); h = r.uniform(110, 230)
        base = H * 0.86
        top = base - h
        d.rectangle([x, top, x + w, H], fill=(22, 18, 30, 255))
        d.polygon([(x - 8, top), (x + w / 2, top - r.uniform(40, 80)), (x + w + 8, top)], fill=(26, 20, 34, 255))
        if r.random() < 0.5:
            d.rectangle([x + w * 0.65, top - 70, x + w * 0.65 + 16, top - 10], fill=(22, 18, 30, 255))
        for _ in range(int(r.integers(1, 4))):
            wx, wy = x + r.uniform(10, w - 26), top + r.uniform(20, h - 30)
            d.rectangle([wx, wy, wx + 14, wy + 18], fill=(255, 196, 92, 255))
        x += w + r.uniform(4, 30)
    glass = np.asarray(pil).astype(np.float32)
    # vitral com chumbo em losangos
    lead = ((np.abs(((xx + yy) % 95) - 47.5) > 45.5) | (np.abs(((xx - yy) % 95) - 47.5) > 45.5))
    glass[..., :3] = np.where(lead[..., None], np.array([30, 26, 24]), glass[..., :3] * 0.92 + 8)
    # moldura com arco e travessas
    shape = Image.new('L', (W, H), 0)
    sd = ImageDraw.Draw(shape)
    arc_h = int(H * 0.2)
    sd.rectangle([0, arc_h, W, H], fill=255)
    sd.ellipse([0, 0, W, arc_h * 2], fill=255)
    inner = Image.new('L', (W, H), 0)
    idr = ImageDraw.Draw(inner)
    fr = 44
    idr.rectangle([fr, arc_h, W - fr, H - fr], fill=255)
    idr.ellipse([fr, fr, W - fr, arc_h * 2 - fr], fill=255)
    m = np.asarray(shape).astype(np.float32) / 255
    g = np.asarray(inner).astype(np.float32) / 255
    bars = (np.abs(xx - W / 2) < 13) | (np.abs(yy - H * 0.58) < 12) | (np.abs(yy - H * 0.27) < 11)
    g = np.where(bars, 0, g)
    frame_col = wood(H, W, (92, 56, 30), seed + 7, along='y')
    out = np.zeros((H, W, 4), np.float32)
    out[..., :3] = np.where(g[..., None] > 0.5, glass[..., :3], frame_col)
    # chanfro: borda interna da moldura mais escura
    bev = np.clip(cv2.GaussianBlur(g, (0, 0), 6) - g, 0, 1)
    out[..., :3] *= (1 - 0.6 * bev)[..., None]
    # alfa: 0 fora; 255 moldura (opaca); 150 vidro (emite luz do céu)
    out[..., 3] = np.where(m < 0.5, 0, np.where(g > 0.5, np.where(lead, 255, 150), 255))
    save(name, out)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    sign()
    shield()
    banner('banner_green', (52, 96, 56), 'tree', 31)
    banner('banner_red', (138, 34, 30), 'deer', 32)
    banner('banner_blue', (40, 54, 104), 'pine', 33)
    window('window_moon', True, 41)
    window('window', False, 42)
    print('ok')
