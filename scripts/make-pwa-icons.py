#!/usr/bin/env python3
"""PWA icons from the extension's source icon: python3 scripts/make-pwa-icons.py
Writes pwa/icons/icon-192.png, icon-512.png (purpose "any") and icon-maskable-512.png (full-bleed, glyph inside the safe zone)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
src = Image.open(root / "assets/source/icon512.png").convert("RGBA")  # 512x512, square
BG = (0, 10, 123, 255)  # the icon's navy
out = root / "pwa/icons"
out.mkdir(parents=True, exist_ok=True)

src.save(out / "icon-512.png")
src.resize((192, 192), Image.LANCZOS).save(out / "icon-192.png")

# maskable: navy fills the whole canvas, the icon sits in the central 70% (Android may crop a circle)
m = Image.new("RGBA", (512, 512), BG)
inner = src.resize((358, 358), Image.LANCZOS)
m.alpha_composite(inner, ((512 - 358) // 2, (512 - 358) // 2))
m.save(out / "icon-maskable-512.png")
