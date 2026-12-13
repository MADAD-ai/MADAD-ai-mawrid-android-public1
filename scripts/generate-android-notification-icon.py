#!/usr/bin/env python3
"""Generate the white MAWRID status-bar notification icon (ic_stat_mawrid) for each density."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
res = root / "android/app/src/main/res"
source = res / "mipmap-xxxhdpi/ic_launcher.png"

image = Image.open(source).convert("RGBA")
px = image.load()
w, h = image.size
corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
bg = tuple(round(sum(p[i] for p in corners) / 4) for i in range(3))
vec = tuple(255 - bg[i] for i in range(3))
den = sum(v * v for v in vec)
mask = Image.new("L", (w, h), 0)
mp = mask.load()
for y in range(h):
    for x in range(w):
        p = px[x, y]
        a = sum((p[i] - bg[i]) * vec[i] for i in range(3)) / den
        mp[x, y] = round(max(0.0, min(1.0, a)) * 255)
bbox = mask.getbbox()
if not bbox:
    raise RuntimeError("Could not extract the MAWRID mark")
logo = mask.crop(bbox)

# Status-bar icons: 24dp canvas, ~20dp live area, white on transparent.
for folder, size in {"mdpi": 24, "hdpi": 36, "xhdpi": 48, "xxhdpi": 72, "xxxhdpi": 96}.items():
    live = round(size * 20 / 24)
    scale = min(live / logo.width, live / logo.height)
    lw, lh = max(1, round(logo.width * scale)), max(1, round(logo.height * scale))
    m = logo.resize((lw, lh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    mark = Image.new("RGBA", (lw, lh), (255, 255, 255, 255))
    mark.putalpha(m)
    canvas.alpha_composite(mark, ((size - lw) // 2, (size - lh) // 2))
    out = res / f"drawable-{folder}/ic_stat_mawrid.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, optimize=True)
    print("Generated", out)
