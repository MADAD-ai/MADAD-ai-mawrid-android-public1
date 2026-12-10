#!/usr/bin/env python3
"""Generate an Android adaptive-icon foreground with safe-zone padding."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png"
target = root / "android/app/src/main/res/drawable-nodpi/mawrid_launcher_foreground.png"

image = Image.open(source).convert("RGBA")
pixels = image.load()
w, h = image.size

# Estimate the solid background from the image corners, then extract the
# white MAWRID mark as alpha while preserving antialiased edge pixels.
corners = [pixels[0, 0], pixels[w - 1, 0], pixels[0, h - 1], pixels[w - 1, h - 1]]
bg = tuple(round(sum(p[i] for p in corners) / len(corners)) for i in range(3))
white = (255, 255, 255)
vec = tuple(white[i] - bg[i] for i in range(3))
denom = sum(v * v for v in vec)

mask = Image.new("L", (w, h), 0)
mp = mask.load()
for y in range(h):
    for x in range(w):
        p = pixels[x, y]
        delta = tuple(p[i] - bg[i] for i in range(3))
        alpha = max(0.0, min(1.0, sum(delta[i] * vec[i] for i in range(3)) / denom))
        mp[x, y] = round(alpha * 255)

bbox = mask.getbbox()
if not bbox:
    raise RuntimeError("Could not extract the MAWRID logo from launcher source")
logo = mask.crop(bbox)

# Keep the mark comfortably inside Android's adaptive-icon safe zone.
target_width = round(w * 0.49)
target_height = round(logo.height * target_width / logo.width)
logo = logo.resize((target_width, target_height), Image.Resampling.LANCZOS)

canvas = Image.new("RGBA", (w, h), (255, 255, 255, 0))
mark = Image.new("RGBA", logo.size, (255, 255, 255, 0))
mark.putalpha(logo)
canvas.alpha_composite(mark, ((w - target_width) // 2, (h - target_height) // 2))

target.parent.mkdir(parents=True, exist_ok=True)
canvas.save(target, optimize=True)
print(f"Generated {target}")
