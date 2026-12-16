"""Crop a screenshot to the sidebar width and trim empty background off the bottom.
Usage: python trim.py <in.png> <out.png> <width px>"""
import sys
from PIL import Image

src, dst, w = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src).convert("RGB")
h = im.size[1]
bg = im.getpixel((w - 1, h - 1))
px = im.load()

bottom = 0
for y in range(h - 1, -1, -1):
    if any(abs(c - b) > 6 for x in range(0, w, 2) for c, b in zip(px[x, y], bg)):
        bottom = y
        break

margin = 32  # 16 css px at 2x
im.crop((0, 0, w, min(h, bottom + margin))).save(dst, optimize=True)
print(f"{dst}: {w}x{min(h, bottom + margin)}")
