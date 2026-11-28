"""Draws the app icon (same mark as the logo in the top bar) into build/icon.ico and build/icon.png.

    .venv\\Scripts\\python.exe -I scripts\\make_icon.py
"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "build")
ACCENT = (177, 140, 255, 255)  # #b18cff
DARK = (11, 10, 16, 255)  # #0b0a10

S = 1024  # draw large, scale down for clean edges
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
u = S / 24  # the logo is designed on a 24-unit grid
d.rounded_rectangle([1 * u, 1 * u, 23 * u, 23 * u], radius=6 * u, fill=ACCENT)
for x, y, h in ((6, 10, 5), (10.8, 6, 12), (15.6, 8.5, 7)):
    d.rounded_rectangle([x * u, y * u, (x + 2.4) * u, (y + h) * u], radius=1.2 * u, fill=DARK)

os.makedirs(OUT, exist_ok=True)
big = img.resize((256, 256), Image.LANCZOS)
big.save(os.path.join(OUT, "icon.png"))
big.save(os.path.join(OUT, "icon.ico"), sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)])
print("wrote", os.path.join(OUT, "icon.ico"))
