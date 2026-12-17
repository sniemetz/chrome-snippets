#!/usr/bin/env python3
"""PWA icons from the extension's source icon: python3 scripts/make-pwa-icons.py
Writes pwa/icons/icon-192.png, icon-512.png (purpose "any") and icon-maskable-512.png (full-bleed, glyph inside the safe zone)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
src = Image.open(root / "assets/source/icon.png").convert("RGBA")
BG = (0, 10, 123, 255)  # the icon's navy
out = root / "pwa/icons"
out.mkdir(parents=True, exist_ok=True)

def square(img):
    s = max(img.size)
    canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    canvas.paste(img, ((s - img.width) // 2, (s - img.height) // 2))
    return canvas

sq = square(src)
for n in (192, 512):
    sq.resize((n, n), Image.LANCZOS).save(out / f"icon-{n}.png")

# maskable: navy fills the whole canvas, the icon sits in the central 70% (Android may crop a circle)
m = Image.new("RGBA", (512, 512), BG)
inner = sq.resize((358, 358), Image.LANCZOS)
m.alpha_composite(inner, ((512 - 358) // 2, (512 - 358) // 2))
m.save(out / "icon-maskable-512.png")
