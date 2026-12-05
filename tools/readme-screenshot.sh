#!/bin/bash
# Makes docs/screenshot.png: the cards on a generated wallpaper, staged in a headless GNOME Shell with demo
# values and a made-up song, so the picture shows nothing from your own machine.
# Usage: bash tools/readme-screenshot.sh
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d "${TMPDIR:-/tmp}/glassdesk-shot.XXXXXX")
trap 'rm -rf "$out"' EXIT
python3 - "$out" <<'PY'
import sys
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]

def glow(size, blobs, base):
    img = Image.new('RGB', size, base)
    layer = Image.new('RGB', size, base)
    d = ImageDraw.Draw(layer)
    for (x, y, r, c) in blobs:
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return Image.blend(img, layer.filter(ImageFilter.GaussianBlur(size[0] // 9)), 0.9)

glow((1920, 1080), [(380, 820, 420, (24, 74, 92)), (1500, 260, 380, (78, 36, 96)),
                    (1080, 900, 300, (20, 40, 80)), (760, 200, 220, (36, 64, 70))],
     (8, 10, 16)).save(f'{out}/wall.jpg', quality=94)
glow((300, 300), [(80, 220, 140, (230, 120, 60)), (230, 70, 130, (140, 40, 110))],
     (30, 16, 40)).save(f'{out}/cover.png')
PY
GD_TEST_SHOTS="$out" bash tests/shell/run-check.sh tests/shell/scene-readme.js
mkdir -p docs
cp "$out/readme.png" docs/screenshot.png
echo "wrote docs/screenshot.png"
