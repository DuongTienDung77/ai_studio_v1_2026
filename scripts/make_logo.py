#!/usr/bin/env python3
"""Tạo logo + favicon cho Hàn Phong AI từ ảnh upload."""
from PIL import Image

SRC = "/home/z/my-project/upload/Screenshot_20261215_091846_Chrome.jpg"
ASSETS = "/home/z/my-project/assets"
PUBLIC = "/home/z/my-project/public"

img = Image.open(SRC).convert("RGB")
w, h = img.size
print("source:", img.size)

# 1) Center-crop về hình vuông
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
square = img.crop((left, top, left + side, top + side))
print("square:", square.size)

# 2) Logo chính 512x512 -> assets/
logo512 = square.resize((512, 512), Image.LANCZOS)
logo512.save(f"{ASSETS}/han-phong-ai-logo.png", "PNG", optimize=True)

# 3) Favicon PNG -> public/
for size, name in [(32, "favicon-32.png"), (16, "favicon-16.png"), (180, "apple-touch-icon.png")]:
    square.resize((size, size), Image.LANCZOS).save(f"{PUBLIC}/{name}", "PNG", optimize=True)

# 4) favicon.ico đa kích thước -> public/
square.resize((48, 48), Image.LANCZOS).save(
    f"{PUBLIC}/favicon.ico",
    format="ICO",
    sizes=[(16, 16), (32, 32), (48, 48)],
)

import os
for f in ["assets/han-phong-ai-logo.png", "public/favicon-32.png", "public/favicon-16.png",
          "public/apple-touch-icon.png", "public/favicon.ico"]:
    p = f"/home/z/my-project/{f}"
    print(f, os.path.getsize(p), "bytes")
print("DONE")
