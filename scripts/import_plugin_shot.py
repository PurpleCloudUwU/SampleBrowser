"""Attach a screenshot to a plug-in, the same way pasting it in the app does (large + thumbnail).

    .venv\\Scripts\\python.exe -I scripts\\import_plugin_shot.py <image> <plug-in id> [--crop-top <px>]

--crop-top cuts off a window title bar (e.g. Ableton's "purpl/1-MIDI" bar, about 31 px).
"""
import io
import os
import sys
from urllib.parse import quote

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGES = os.path.join(ROOT, "data", "images")


def save(img: Image.Image, key: str, max_side: int) -> str:
    im = img.convert("RGB")
    scale = min(1.0, max_side / max(im.size))
    if scale < 1:
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    path = os.path.join(IMAGES, quote(key, safe="-_.!~*'()"))  # same as encodeURIComponent in the server
    with open(path, "wb") as f:
        f.write(buf.getvalue())
    return f"{key} -> {im.width}x{im.height}, {len(buf.getvalue()) // 1024} KB"


src, plugin_id = sys.argv[1], sys.argv[2]
os.makedirs(IMAGES, exist_ok=True)
image = Image.open(src)
if "--crop-top" in sys.argv:
    top = int(sys.argv[sys.argv.index("--crop-top") + 1])
    image = image.crop((0, top, image.width, image.height))
print(save(image, f"plugin-shot:{plugin_id}", 1600))
print(save(image, f"plugin:{plugin_id}", 160))
