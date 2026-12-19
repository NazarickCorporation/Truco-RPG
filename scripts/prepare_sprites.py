"""Gera os sprites do jogo a partir das artes originais (fundo branco).

Recorte: fundo branco ligado à borda, buracos de fundo dentro da figura (find_holes) e a franja
do contorno separada do branco (matte_edges), para não sobrar branco visível na taverna.

Acabamento HD (hd_finish): as artes são "pixel art" feitas por IA, com degraus e pontilhado.
Um filtro de Kuwahara anisotrópico (tools/chars/kuwahara.c) junta o pontilhado em pinceladas e
uma suavização ao longo do contorno (tools/chars/flowsmooth.c) desfaz os degraus, inclusive os
da silhueta. Os olhos (posições de CHARACTERS em public/js/characters.js) recebem uma passada
mais leve, para não perderem a pupila. É a mesma arte, sem redesenho.

Uso: python3 scripts/prepare_sprites.py <pasta_com_imagens_originais>
As imagens devem se chamar 1.png ... 13.png na ordem de ORDER (as que
faltarem são puladas, então dá para refazer só um personagem).
Gera em public/assets/characters/: <id>_full.webp, <id>_seated.webp, <id>_portrait.webp
Precisa de gcc (compila os dois filtros em C na primeira vez).
"""
import sys, os, json, re, subprocess, tempfile
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ORDER = ["brena", "tovin", "oren", "elfo", "guerreiro", "lupina", "cartomante",
         "leni", "dalia", "dara", "andarilho", "maga", "berserk"]
# fração da altura (após recorte) onde fica a linha da cintura / corte do meio-corpo
SEATED_CUT = {"brena": 0.47, "tovin": 0.47, "oren": 0.48, "elfo": 0.44,
              "guerreiro": 0.47, "lupina": 0.43, "cartomante": 0.44,
              "leni": 0.80, "dalia": 0.88, "dara": 0.45, "andarilho": 0.55,
              "maga": 0.40, "berserk": 0.415}
# caixa do retrato (x0,y0,x1,y1) em frações do sprite recortado
PORTRAIT = {"brena": (0.30, 0.0, 0.80, 0.27), "tovin": (0.30, 0.0, 0.83, 0.19),
            "oren": (0.22, 0.0, 0.78, 0.22), "elfo": (0.38, 0.0, 0.82, 0.21),
            "guerreiro": (0.30, 0.0, 0.75, 0.23), "lupina": (0.30, 0.0, 0.72, 0.21),
            "cartomante": (0.33, 0.0, 0.72, 0.21),
            "leni": (0.30, 0.0, 0.85, 0.42), "dalia": (0.30, 0.0, 0.82, 0.44),
            "dara": (0.28, 0.0, 0.62, 0.17), "andarilho": (0.42, 0.0, 0.8, 0.2),
            "maga": (0.33, 0.0, 0.70, 0.215), "berserk": (0.29, 0.0, 0.67, 0.245)}
# só a maior figura (remove objetos soltos, como a lanterna e os livros da Leni)
MAIN_ONLY = {"leni"}

# brilhos brancos da armadura não são fundo: aqui a regra antiga (branco puro e grande) não vale,
# só a nova, que exige o contorno escuro em volta
NO_HOLES = {"guerreiro"}

# caixa medida com qualquer alfa > 0, como quando o sprite foi feito (mantém posições e tamanho)
LOOSE_BOX = {"andarilho"}

# lascas finas de fundo entre mechas que a regra automática não separa de um brilho fino:
# pontos (x, y) na arte original, revisados um a um
EXTRA_HOLES = {
    "brena": [(576, 13), (401, 161), (393, 512)],
    "oren": [(567, 159)],
    "elfo": [(575, 43), (242, 862), (243, 1021)],
    "guerreiro": [(173, 1205)],
    "leni": [(917, 468), (71, 786)],
    "dalia": [(924, 243)],
    "dara": [(657, 62), (453, 171), (616, 189)],
}

LUM = np.array([0.299, 0.587, 0.114])


def find_holes(a, bg):
    """Buracos de fundo dentro da figura (entre mechas, no cipó do cajado, na capa rasgada...).

    Um buraco é branco neutro, quase todo puro, cercado pelo contorno escuro do desenho, sem nada
    desenhado dentro e com "corpo" (pelo menos 2 px de espessura). Brilhos de metal são traços
    finos ou têm vizinhos claros; o branco dos olhos é pequeno; cartas têm desenho dentro.
    Abaixo de 40 px a exigência é maior.
    """
    mn, mx = a.min(axis=2), a.max(axis=2)
    lum = a @ LUM
    white = (mn >= 226) & ((mx - mn) <= 22) & ~bg
    lab, n = ndimage.label(white, structure=np.ones((3, 3)))
    out = np.zeros_like(bg)
    for k, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        y0, y1 = max(0, sl[0].start - 3), min(a.shape[0], sl[0].stop + 3)
        x0, x1 = max(0, sl[1].start - 3), min(a.shape[1], sl[1].stop + 3)
        m = lab[y0:y1, x0:x1] == k
        area = int(m.sum())
        if area < 6:
            continue
        ring = ndimage.binary_dilation(m, iterations=2) & ~m & ~bg[y0:y1, x0:x1]
        if not ring.any():
            continue
        dark = float((lum[y0:y1, x0:x1][ring] < 115).mean())
        cmin = mn[y0:y1, x0:x1][m]
        bright, flat = float(cmin.mean()), float(cmin.std())
        pure = float((cmin >= 246).mean())
        sat = float((mx - mn)[y0:y1, x0:x1][m].mean())
        islands = int(ndimage.binary_fill_holes(m).sum()) - area
        if islands > max(4, area * 0.02):
            continue
        if ndimage.distance_transform_edt(m).max() < 2.0:  # traço fino: brilho, não fundo
            continue
        smooth = flat <= 6 and ((area >= 40 and bright >= 243 and dark >= 0.45) or (bright >= 248 and dark >= 0.6))
        neutral = sat <= 6 and ((area >= 40 and pure >= 0.55 and dark >= 0.45) or (pure >= 0.8 and dark >= 0.6))
        if smooth or neutral:
            out[y0:y1, x0:x1] |= m
    return out


def matte_edges(a, bg):
    """Franja de antisserrilhado entre o contorno e o fundo branco.

    Em vez de deixar o pixel claro semitransparente (o que vira um halo branco sobre a taverna
    escura), separa a mistura: a cor vira a do contorno mais próximo e o alfa é a parte dele
    que havia no pixel. Bordas de objetos claros (cabelo prateado, cartas) seguem a regra antiga.
    """
    lum = a @ LUM
    mn, mx = a.min(axis=2), a.max(axis=2)
    near = ndimage.binary_dilation(bg, iterations=3) & ~bg
    lightish = near & (lum >= 120)
    fringe = ndimage.binary_dilation(bg, iterations=1) & lightish
    for _ in range(2):  # até 3 px de franja, sempre ligada ao fundo
        fringe |= ndimage.binary_dilation(fringe, iterations=1) & lightish
    solid = ~bg & ~fringe
    dist, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
    F = a[iy, ix].astype(np.float32)
    lf = F @ LUM
    alpha = np.full(bg.shape, 255.0, np.float32)
    rgb = a.astype(np.float32).copy()
    unmix = fringe & (lf < 200) & (dist <= 4)
    al = np.clip((255.0 - lum) / np.maximum(255.0 - lf, 1.0), 0, 1)
    alpha[unmix] = al[unmix] * 255
    rgb[unmix] = F[unmix]
    soft = fringe & ~unmix & (mn >= 200) & ((mx - mn) <= 30)
    alpha[soft] = np.clip((255 - mn[soft]) * 4, 0, 255)
    alpha[bg] = 0
    return rgb.round().astype(np.uint8), alpha.round().astype(np.uint8)


def seed_holes(a, bg, seeds):
    """Branco ligado a cada ponto marcado (só se for uma área pequena e fechada)."""
    mn, mx = a.min(axis=2), a.max(axis=2)
    light = (mn >= 215) & ((mx - mn) <= 30) & ~bg
    lab, _ = ndimage.label(light, structure=np.ones((3, 3)))
    out = np.zeros_like(bg)
    for x, y in seeds:
        k = lab[y, x] if 0 <= y < lab.shape[0] and 0 <= x < lab.shape[1] else 0
        if k == 0:
            print(f"  aviso: ponto ({x}, {y}) não está num branco")
            continue
        m = lab == k
        if m.sum() > 3000:
            print(f"  aviso: ponto ({x}, {y}) cai numa área grande demais; ignorado")
            continue
        out |= m
    return out


def remove_bg(im, holes=True, loose_box=False, extra=()):
    # arte que já vem com fundo transparente: usa o alfa original
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        rgba = im.convert("RGBA")
        arr = np.asarray(rgba).copy()
        al = arr[:, :, 3]
        if (al == 0).mean() > 0.05:
            loose = rgba.getbbox() if loose_box else None
            # alfa quase zero espalhado pelo fundo (ruído do recorte) alargaria a caixa do sprite
            # (nos de caixa antiga ele fica, invisível, para o recorte do meio-corpo não mudar)
            if not loose_box:
                arr[al <= 8] = 0
            box = loose or Image.fromarray(arr, "RGBA").getbbox()
            # (essas artes já vêm sem fundo: o branco que sobra nelas é desenho, como brilhos de metal)
            rgba = Image.fromarray(arr, "RGBA")
            return rgba.crop(box)
    a = np.asarray(im.convert("RGB")).astype(np.int16)
    mn = a.min(axis=2); mx = a.max(axis=2)
    nearwhite = (mn >= 232) & ((mx - mn) <= 18)
    lab, n = ndimage.label(nearwhite)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    border.discard(0)
    bg = np.isin(lab, list(border))
    # a caixa do sprite é a de sempre (as posições do rosto e das mãos no jogo dependem dela)
    ys, xs = np.where(~bg)
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    # buracos internos de fundo: brancos neutros e grandes (regra antiga)...
    for k, sl in enumerate(ndimage.find_objects(lab) if holes else [], start=1):
        if sl is None or k in border:
            continue
        m = lab[sl] == k
        area = int(m.sum())
        hh, ww = m.shape
        if area < 150 or hh < 8 or ww < 8:
            continue
        mean = a[sl][m].mean(axis=0)
        if mean.min() >= 249 and abs(mean[0] - mean[2]) <= 3 and abs(mean[1] - mean[2]) <= 3:
            bg[sl] |= m
    # ...e os que a regra antiga deixava passar (menores, levemente acinzentados, no Seirios)
    bg |= find_holes(a, bg)
    if extra:
        bg |= seed_holes(a, bg, extra)
    rgb, alpha = matte_edges(a, bg)
    out = Image.fromarray(np.dstack([rgb, alpha]), "RGBA")
    return out.crop(box)

# tamanho do "pixel" de cada arte (força do acabamento HD): a maioria tem pontilhado fino;
# Tovin, Reina e principalmente Makoto têm blocos maiores
BLOCK = {"brena": 2, "tovin": 3, "oren": 2, "elfo": 2, "guerreiro": 2.5, "lupina": 2,
         "cartomante": 2, "leni": 2, "dalia": 2, "dara": 2, "andarilho": 5, "maga": 2, "berserk": 3}

# tamanhos finais (px): o sentado à mesa chega a ~650 px de altura na tela em Full HD
SIZE_FULL, SIZE_SEATED, SIZE_PORTRAIT = 960, 800, 256

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
TOOLS = os.path.join(ROOT, "tools", "chars")
BIN = os.path.join(tempfile.gettempdir(), "truco-chars-bin")

def _tool(name):
    """Compila o filtro em C (uma vez) e devolve o caminho do executável."""
    os.makedirs(BIN, exist_ok=True)
    exe = os.path.join(BIN, name)
    src = os.path.join(TOOLS, name + ".c")
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        subprocess.run(["gcc", "-O3", "-ffast-math", "-fopenmp", src, "-o", exe, "-lm"], check=True)
    return exe

def _run_filters(rgb, alpha, kr, st, fs):
    """Kuwahara anisotrópico (raio kr) e depois suavização no fluxo (sigma st do tensor, fs do traço)."""
    h, w = alpha.shape
    with tempfile.TemporaryDirectory() as tmp:
        p = lambda n: os.path.join(tmp, n)
        (rgb.astype(np.float32) / 255).tofile(p("a.rgb"))
        subprocess.run([_tool("kuwahara"), p("a.rgb"), p("b.rgb"), str(w), str(h), str(kr), "8"], check=True)
        k = np.fromfile(p("b.rgb"), np.float32).reshape(h, w, 3)
        np.dstack([k, alpha.astype(np.float32) / 255]).astype(np.float32).tofile(p("c.rgba"))
        subprocess.run([_tool("flowsmooth"), p("c.rgba"), p("d.rgba"), str(w), str(h), str(st), str(fs)], check=True)
        o = np.fromfile(p("d.rgba"), np.float32).reshape(h, w, 4)
    return np.clip(o[..., :3] * 255, 0, 255), o[..., 3]

def _run_filters_flow_only(rgb, alpha01, st, fs):
    """Mais uma passada só da suavização no fluxo (rgb 0..255, alfa 0..1)."""
    h, w = alpha01.shape
    with tempfile.TemporaryDirectory() as tmp:
        p = lambda n: os.path.join(tmp, n)
        np.dstack([rgb / 255, alpha01]).astype(np.float32).tofile(p("c.rgba"))
        subprocess.run([_tool("flowsmooth"), p("c.rgba"), p("d.rgba"), str(w), str(h), str(st), str(fs)], check=True)
        o = np.fromfile(p("d.rgba"), np.float32).reshape(h, w, 4)
    return np.clip(o[..., :3] * 255, 0, 255), o[..., 3]

def _bleed(rgb, alpha):
    """Estende as cores da figura para o fundo transparente (o filtro não puxa a cor do fundo)."""
    solid = alpha > 200
    if solid.all() or not solid.any():
        return rgb
    _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
    out = rgb.copy()
    out[~solid] = rgb[iy[~solid], ix[~solid]]
    return out

def eye_anchors():
    """Olhos de cada personagem (frações do sprite sentado), lidos de public/js/characters.js."""
    src = open(os.path.join(ROOT, "public", "js", "characters.js"), encoding="utf8").read()
    out = {}
    for m in re.finditer(r"(\w+): \{\s*id: '\w+'.*?eyes: \[(.*?)\], color", src, re.S):
        out[m.group(1)] = [tuple(map(float, e)) for e in re.findall(r"\[([\d.]+), ([\d.]+), ([\d.]+)\]", m.group(2))]
    return out

def hd_finish(spr, cid, seated_box, eyes):
    """Acabamento HD do sprite recortado (mesmo tamanho, mesma silhueta, sem degraus)."""
    a = np.asarray(spr).astype(np.float32)
    rgb, alpha = _bleed(a[..., :3], a[..., 3]), a[..., 3]
    b = BLOCK.get(cid, 2)
    col, al = _run_filters(rgb, alpha, max(2.5, 1.1 * b), 1.0 * b, 1.6 * b)
    # perto da silhueta, mais duas passadas no fluxo com o tensor largo (segue o contorno
    # inteiro, não cada degrau): some o serrilhado do traço de fora sem amolecer o rosto
    st, fs = max(4.0, 2.0 * b), 2.0 * b
    col2, al2 = _run_filters_flow_only(col, al, st, fs)
    col2, al2 = _run_filters_flow_only(col2, al2, st, fs)
    inside = alpha > 127
    dist = np.where(inside, ndimage.distance_transform_edt(inside), ndimage.distance_transform_edt(~inside))
    wgt = np.clip(1 - (dist - 1.5 * b) / (1.5 * b), 0, 1)[..., None]
    col = col * (1 - wgt) + col2 * wgt
    al = al2
    if eyes:
        # olhos: passada leve, misturada numa elipse suave em volta de cada olho
        soft, _ = _run_filters(rgb, alpha, 1.6, 1.0, 1.4)
        h, w = alpha.shape
        bx0, by0, bx1, by1 = seated_box
        yy, xx = np.mgrid[0:h, 0:w]
        m = np.zeros((h, w), np.float32)
        for ex, ey, ew in eyes:
            cx, cy, r = bx0 + ex * (bx1 - bx0), by0 + ey * (by1 - by0), ew * (bx1 - bx0)
            d = ((xx - cx) / r) ** 2 + ((yy - cy) / (r * 0.75)) ** 2
            m = np.maximum(m, np.clip(1.6 - d, 0, 1))
        col = col * (1 - m[..., None]) + soft * m[..., None]
    t = np.clip((al - 0.3) / 0.4, 0, 1)  # contorno firme e liso (sem o degrau da pixel art)
    al = t * t * (3 - 2 * t) * 255
    return Image.fromarray(np.dstack([col, al]).round().astype(np.uint8), "RGBA")

def save_webp(im, path):
    im.save(path, "WEBP", quality=90, method=6, alpha_quality=100)

def main_figure(im):
    """Mantém só o maior bloco opaco (a pessoa) e o que encosta nele."""
    a = np.asarray(im).copy()
    solid = a[:, :, 3] > 40
    lab, n = ndimage.label(solid)
    if n <= 1:
        return im
    sizes = ndimage.sum(solid, lab, range(1, n + 1))
    keep = int(np.argmax(sizes)) + 1
    mask = ndimage.binary_dilation(lab == keep, iterations=2)
    a[~mask, 3] = 0
    return Image.fromarray(a, "RGBA")

def main(src):
    dst = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "characters")
    os.makedirs(dst, exist_ok=True)
    meta = {}
    meta_path = os.path.join(dst, "meta.json")
    if os.path.exists(meta_path):  # refazendo só alguns: mantém os dados dos outros
        with open(meta_path) as f:
            meta = json.load(f)
    eyes = eye_anchors()
    for i, cid in enumerate(ORDER, start=1):
        path = os.path.join(src, f"{i}.png")
        if not os.path.exists(path):
            continue
        im = Image.open(path)
        spr = remove_bg(im, holes=cid not in NO_HOLES, loose_box=cid in LOOSE_BOX, extra=EXTRA_HOLES.get(cid, ()))
        w, h = spr.size
        # caixa do meio corpo medida no recorte (antes do acabamento): as frações de
        # characters.js (cabeça, olhos, mãos) continuam valendo
        cut = int(h * SEATED_CUT[cid])
        seated = spr.crop((0, 0, w, cut))
        keep = None
        if cid in MAIN_ONLY:
            seated = main_figure(seated)
            keep = ndimage.binary_dilation(np.asarray(seated)[..., 3] > 0, iterations=3)
        box = seated.getbbox()
        hd = hd_finish(spr, cid, box, eyes.get(cid))
        for old in ("full", "seated", "portrait"):  # sprites antigos (PNG pixelado)
            p = os.path.join(dst, f"{cid}_{old}.png")
            if os.path.exists(p):
                os.remove(p)
        # corpo inteiro (seleção / tela inicial)
        fh = SIZE_FULL
        full = hd.resize((round(w * fh / h), fh), Image.LANCZOS)
        save_webp(full, os.path.join(dst, f"{cid}_full.webp"))
        # meio corpo (sentado à mesa)
        seated = hd.crop((0, 0, w, cut))
        if keep is not None:  # mesmos objetos soltos removidos do recorte original
            arr = np.asarray(seated).copy()
            arr[~keep, 3] = 0
            seated = Image.fromarray(arr, "RGBA")
        seated = seated.crop(box)
        sh = SIZE_SEATED
        sw = round(seated.width * sh / seated.height)
        seated = seated.resize((sw, sh), Image.LANCZOS)
        save_webp(seated, os.path.join(dst, f"{cid}_seated.webp"))
        # retrato
        x0, y0, x1, y1 = PORTRAIT[cid]
        por = hd.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
        ps = SIZE_PORTRAIT
        por = por.resize((ps, round(por.height * ps / por.width)), Image.LANCZOS)
        save_webp(por, os.path.join(dst, f"{cid}_portrait.webp"))
        meta[cid] = {"full": list(full.size), "seated": list(seated.size), "portrait": list(por.size)}
        print(cid, meta[cid])
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=1)

if __name__ == "__main__":
    main(sys.argv[1])
