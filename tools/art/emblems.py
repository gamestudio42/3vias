"""Cuts the six makers' badges out of the owner's picture into public/marcas.webp (3 by 2, 128 px each).

python tools/art/emblems.py    (needs Pillow and numpy)
"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

CELL = 512
OUT = 128
source = Image.open('docs/referencias/marcas/marcas-original.png').convert('RGBA')
sheet = Image.new('RGBA', (3 * OUT, 2 * OUT))
for k in range(6):
    cell = source.crop((k % 3 * CELL, k // 3 * CELL, k % 3 * CELL + CELL, k // 3 * CELL + CELL))
    # The badge is what is solid and joined to the middle; the glow round it is left out.
    mask = cell.getchannel('A').point(lambda a: 255 if a >= 200 else 0)
    ImageDraw.floodfill(mask, (CELL // 2, CELL // 2), 128)
    joined = mask.point(lambda v: 255 if v == 128 else 0)
    outside = Image.new('L', (CELL + 2, CELL + 2))
    outside.paste(joined, (1, 1))
    ImageDraw.floodfill(outside, (0, 0), 64)
    whole = outside.crop((1, 1, CELL + 1, CELL + 1)).point(lambda v: 0 if v == 64 else 255).filter(ImageFilter.MinFilter(5))
    cell.putalpha(whole)
    box = whole.getbbox()
    badge = cell.crop(box)
    side = max(badge.size)
    square = Image.new('RGBA', (side, side))
    square.paste(badge, ((side - badge.width) // 2, (side - badge.height) // 2))
    # Shrunk with the colours weighed by the alpha, so no dark fringe creeps in.
    data = np.array(square).astype('float32')
    data[:, :, :3] *= data[:, :, 3:] / 255
    small = np.stack([np.array(Image.fromarray(data[:, :, c]).resize((OUT - 6, OUT - 6), Image.LANCZOS)) for c in range(4)], 2)
    small[:, :, :3] /= np.clip(small[:, :, 3:] / 255, 1e-3, 1)
    sheet.paste(Image.fromarray(np.clip(small, 0, 255).astype('uint8')), (k % 3 * OUT + 3, k // 3 * OUT + 3))
    print(k, box)
sheet.save('apps/game/public/marcas.webp', lossless=True)
