"""Cuts the twelve models' chrome names out of the owner's picture into public/modelos.webp (3 by 4, 256x96 px each).

python tools/art/signatures.py    (needs Pillow and numpy)
"""
from PIL import Image
import numpy as np

CELL = (512, 256)
OUT = (256, 96)
MARGIN = 3
source = Image.open('docs/referencias/marcas/modelos-original.png').convert('RGBA')
sheet = Image.new('RGBA', (3 * OUT[0], 4 * OUT[1]))
for k in range(12):
    x, y = k % 3 * CELL[0], k // 3 * CELL[1]
    cell = source.crop((x, y, x + CELL[0], y + CELL[1]))
    # Faint specks in the empty part of the picture are not part of the name.
    box = cell.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
    name = cell.crop(box)
    scale = min((OUT[0] - 2 * MARGIN) / name.width, (OUT[1] - 2 * MARGIN) / name.height)
    size = (round(name.width * scale), round(name.height * scale))
    # Shrunk with the colours weighed by the alpha, so no fringe creeps in.
    data = np.array(name).astype('float32')
    data[:, :, :3] *= data[:, :, 3:] / 255
    small = np.stack([np.array(Image.fromarray(data[:, :, c]).resize(size, Image.LANCZOS)) for c in range(4)], 2)
    small[:, :, :3] /= np.clip(small[:, :, 3:] / 255, 1e-3, 1)
    at = (k % 3 * OUT[0] + (OUT[0] - size[0]) // 2, k // 3 * OUT[1] + (OUT[1] - size[1]) // 2)
    sheet.paste(Image.fromarray(np.clip(small, 0, 255).astype('uint8')), at)
    print(k, box, size)
sheet.save('apps/game/public/modelos.webp', quality=90, method=6)
