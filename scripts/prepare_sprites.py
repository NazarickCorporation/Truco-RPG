"""Gera os sprites do jogo a partir das artes originais (fundo branco).

Uso: python3 scripts/prepare_sprites.py <pasta_com_imagens_originais>
As imagens devem se chamar 1.png ... 13.png na ordem de ORDER (as que
faltarem são puladas, então dá para refazer só um personagem).
Gera em public/assets/characters/: <id>_full.png, <id>_seated.png, <id>_portrait.png
"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage

ORDER = ["brena", "tovin", "oren", "elfo", "guerreiro", "lupina", "cartomante",
         "leni", "dalia", "dara", "andarilho", "maga", "berserk"]
# fração da altura (após recorte) onde fica a linha da cintura / corte do meio-corpo
SEATED_CUT = {"brena": 0.47, "tovin": 0.50, "oren": 0.48, "elfo": 0.44,
              "guerreiro": 0.47, "lupina": 0.43, "cartomante": 0.44,
              "leni": 0.80, "dalia": 0.88, "dara": 0.45, "andarilho": 0.55,
              "maga": 0.40, "berserk": 0.415}
# caixa do retrato (x0,y0,x1,y1) em frações do sprite recortado
PORTRAIT = {"brena": (0.30, 0.0, 0.80, 0.27), "tovin": (0.33, 0.0, 0.70, 0.22),
            "oren": (0.22, 0.0, 0.78, 0.22), "elfo": (0.38, 0.0, 0.82, 0.21),
            "guerreiro": (0.30, 0.0, 0.75, 0.23), "lupina": (0.30, 0.0, 0.72, 0.21),
            "cartomante": (0.33, 0.0, 0.72, 0.21),
            "leni": (0.30, 0.0, 0.85, 0.42), "dalia": (0.30, 0.0, 0.82, 0.44),
            "dara": (0.28, 0.0, 0.62, 0.17), "andarilho": (0.42, 0.0, 0.8, 0.2),
            "maga": (0.33, 0.0, 0.70, 0.215), "berserk": (0.29, 0.0, 0.67, 0.245)}
# só a maior figura (remove objetos soltos, como a lanterna e os livros da Leni)
MAIN_ONLY = {"leni"}

NO_HOLES = {"guerreiro"}  # brilhos brancos da armadura não são fundo

def remove_bg(im, holes=True):
    # arte que já vem com fundo transparente: usa o alfa original
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        rgba = im.convert("RGBA")
        arr = np.asarray(rgba).copy()
        al = arr[:, :, 3]
        if (al == 0).mean() > 0.05:
            # alfa quase zero espalhado pelo fundo (ruído do recorte) alargaria a caixa do sprite
            arr[al <= 8] = 0
            rgba = Image.fromarray(arr, "RGBA")
            return rgba.crop(rgba.getbbox())
    a = np.asarray(im.convert("RGB")).astype(np.int16)
    mn = a.min(axis=2); mx = a.max(axis=2)
    nearwhite = (mn >= 232) & ((mx - mn) <= 18)
    lab, n = ndimage.label(nearwhite)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    border.discard(0)
    bg = np.isin(lab, list(border))
    # buracos internos de fundo (entre braços e corpo, mechas de cabelo...):
    # brancos neutros e grandes. Cartas/espuma (tons quentes) são preservadas.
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
    # franja clara colada ao fundo (antialias) -> transparente parcial
    ring = ndimage.binary_dilation(bg, iterations=2) & ~bg
    light = (mn >= 200) & ((mx - mn) <= 30)
    alpha = np.full(mn.shape, 255, np.uint8)
    alpha[bg] = 0
    fr = ring & light
    alpha[fr] = np.clip((255 - mn[fr]) * 4, 0, 255).astype(np.uint8)
    rgba = np.dstack([a.astype(np.uint8), alpha])
    out = Image.fromarray(rgba, "RGBA")
    return out.crop(out.getbbox())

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
    for i, cid in enumerate(ORDER, start=1):
        path = os.path.join(src, f"{i}.png")
        if not os.path.exists(path):
            continue
        im = Image.open(path)
        spr = remove_bg(im, holes=cid not in NO_HOLES)
        w, h = spr.size
        # corpo inteiro (seleção / tela inicial)
        fh = 640
        full = spr.resize((round(w * fh / h), fh), Image.LANCZOS)
        full.save(os.path.join(dst, f"{cid}_full.png"), optimize=True)
        # meio corpo (sentado à mesa)
        cut = int(h * SEATED_CUT[cid])
        seated = spr.crop((0, 0, w, cut))
        if cid in MAIN_ONLY:
            seated = main_figure(seated)
        seated = seated.crop(seated.getbbox())
        sh = 400
        sw = round(seated.width * sh / seated.height)
        seated = seated.resize((sw, sh), Image.LANCZOS)
        seated.save(os.path.join(dst, f"{cid}_seated.png"), optimize=True)
        # retrato
        x0, y0, x1, y1 = PORTRAIT[cid]
        por = spr.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
        ps = 160
        por = por.resize((ps, round(por.height * ps / por.width)), Image.LANCZOS)
        por.save(os.path.join(dst, f"{cid}_portrait.png"), optimize=True)
        meta[cid] = {"full": list(full.size), "seated": list(seated.size), "portrait": list(por.size)}
        print(cid, meta[cid])
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=1)

if __name__ == "__main__":
    main(sys.argv[1])
