#!/usr/bin/env python3
"""Makes the blurred overview background from a wallpaper.

Usage: blur-wallpaper.py SRC OUT

Blurring once here, instead of live in the shell, keeps the overview animation smooth: a live blur
recomputes every frame while things move. Exits 2 (leaving OUT untouched) if SRC is not an image.
"""
import os
import sys

try:
    from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError
except ImportError:
    print('blur-wallpaper: python3-pil is not installed (sudo apt install python3-pil)', file=sys.stderr)
    sys.exit(3)

WORK_LONG_SIDE = 1280
OUT_LONG_SIDE = 2560
RADIUS_PER_WIDTH = 0.0167


def scale_long_side(im, long_side):
    w, h = im.size
    f = long_side / max(w, h)
    return im.resize((max(1, round(w * f)), max(1, round(h * f))), Image.LANCZOS)


def main(argv):
    if len(argv) != 3:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    src, out = argv[1], argv[2]
    try:
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert('RGB')
    except (OSError, UnidentifiedImageError) as e:
        print(f'blur-wallpaper: cannot read {src}: {e}', file=sys.stderr)
        return 2
    small = scale_long_side(im, WORK_LONG_SIDE)
    blur = ImageFilter.GaussianBlur(radius=round(RADIUS_PER_WIDTH * small.size[0]))
    small = small.filter(blur).filter(blur)
    tmp = out + '.tmp'
    scale_long_side(small, OUT_LONG_SIDE).save(tmp, 'JPEG', quality=92)
    os.replace(tmp, out)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
