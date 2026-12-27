"""Splits art/hugo-chair.webp into the layers the landing page slouches: chair (with his body), arm and head.
Run at dev time: python scripts/make-hugo-layers.py  (needs Pillow and numpy)"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "web"
src = Image.open(ROOT / "art" / "hugo-chair.webp").convert("RGBA")
W, H = src.size
px = np.asarray(src).astype(float)


def curve(points, steps=12):
    """A smooth (Catmull-Rom) line through the points."""
    p = np.array([points[0], *points, points[-1]], float)
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, steps, endpoint=False):
            a, b, c, d = p[i - 1 : i + 3]
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)))
    return [*out, tuple(p[-1])]


def mask(poly):
    big = Image.new("L", (W * 4, H * 4))
    ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in poly], fill=255)
    return np.asarray(big.resize((W, H), Image.LANCZOS)).astype(float) / 255


def save(name, rgba):
    Image.fromarray(np.clip(rgba, 0, 255).astype("uint8")).save(OUT / f"{name}.webp", quality=88, method=6)


def cut(m):
    out = px.copy()
    out[..., 3] *= m
    return out


# Where the head meets the chair, the body and the arm. Everywhere else its edge is the picture's own.
left = curve([(80, 100), (84, 122), (97, 146), (111, 158), (104, 180), (99, 208), (97, 240), (99, 265), (105, 290), (115, 315), (132, 342), (152, 365), (171, 381)])
chin = curve([(171, 381), (200, 388), (235, 396), (270, 400), (310, 400), (350, 398), (390, 392), (430, 383), (460, 373), (474, 366), (491, 353)])
head = mask([(60, 0), (60, 90), *left, *chin, (530, 320), (560, 290), (560, 0)])
arm = mask([(491, 353), (474, 366), *curve([(471, 370), (481, 388), (489, 412), (494, 438), (497, 472)]), (560, 474), (645, 460), (645, 290), (548, 290), (530, 322)])

# The chair, with what his head was hiding: headrest and post carried on to the right, mesh mirrored, shoulder rounded off.
chair = px.copy()
edge = np.interp(np.arange(H), [y for _, y in left], [x for x, _ in left])
grown = Image.fromarray((head * 255).astype("uint8")).filter(ImageFilter.MaxFilter(9))  # a little wider, to catch the head's soft edge
hidden = np.asarray(grown) > 5
chair[:118][hidden[:118], 3] = 0
for y in range(118, 398):
    for x in range(60, 300):
        if not hidden[y, x]:
            continue
        if y < 238:
            chair[y, x] = px[y, 68:80].mean(axis=0)
        elif y < 297:
            chair[y, x] = px[max(y, 242), 84 + (x % 6)]
        else:
            b = edge[y] - 7
            off = (x - b) % 90
            chair[y, x] = px[y, int(b - (off if off < 45 else 90 - off))]
gone = hidden & (np.indices((H, W))[1] >= 300)
chair[gone, 3] = 0
chin_y = np.interp(np.arange(W), [x for x, _ in chin], [y for _, y in chin])
for x in range(172, 480):
    top = chin_y[x] - min(14, (x - 171) * 0.6)
    for y in range(int(top), int(chin_y[x]) + 8):
        chair[y, x] = px[int(chin_y[x]) + 14, x]
chair[..., 3] *= 1 - arm

save("hugo-seat", chair)
save("hugo-arm", cut(arm))
save("hugo-head", cut(head))
