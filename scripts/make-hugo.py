"""Build Hugo's images from the source art (dev time only; outputs are committed).

    python scripts/make-hugo.py

Needs Pillow (pip install pillow). Reads art/hugo-source.png and writes:
  public/hugo/hugo.png         256 px, full body: side panel, on-page bubble
  public/icons/icon16/32/48    head and shoulders, so he still reads at toolbar size
  public/icons/icon128         full body: chrome://extensions, notifications
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "hugo-source.png"


def square(im: Image.Image, box, pad: float) -> Image.Image:
    """Crop to box, then pad to a transparent square with `pad` margin on each side."""
    part = im.crop(box)
    w, h = part.size
    side = int(max(w, h) * (1 + 2 * pad))
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(part, ((side - w) // 2, (side - h) // 2), part)
    return out


def main() -> None:
    im = Image.open(SRC).convert("RGBA")
    full_box = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
    x0, y0, x1, y1 = full_box
    full = square(im, full_box, 0.03)
    # Head and shoulders: the top ~68% of the body, which keeps the face big at 16 px.
    head = square(im, (x0, y0, x1, y0 + int((y1 - y0) * 0.68)), 0.02)

    (ROOT / "public" / "hugo").mkdir(parents=True, exist_ok=True)
    full.resize((256, 256), Image.LANCZOS).save(ROOT / "public" / "hugo" / "hugo.png", optimize=True)
    for size in (16, 32, 48):
        head.resize((size, size), Image.LANCZOS).save(ROOT / "public" / "icons" / f"icon{size}.png", optimize=True)
    full.resize((128, 128), Image.LANCZOS).save(ROOT / "public" / "icons" / "icon128.png", optimize=True)
    print("Hugo images written.")


if __name__ == "__main__":
    main()
