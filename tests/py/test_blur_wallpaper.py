"""Tests for extension/tools/blur-wallpaper.py (run: python3 -m unittest discover -s tests/py -t .)."""
import os
import random
import subprocess
import sys
import tempfile
import unittest

from PIL import Image, ImageStat

SCRIPT = os.path.join(os.path.dirname(__file__), '..', '..', 'extension', 'tools', 'blur-wallpaper.py')


def run(*args):
    return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True)


def noisy(path, size):
    rnd = random.Random(1)
    im = Image.new('RGB', size)
    im.putdata([(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256)) for _ in range(size[0] * size[1])])
    im.save(path)


class BlurWallpaperTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_blurs_and_upscales_landscape(self):
        src, out = os.path.join(self.dir, 'in.png'), os.path.join(self.dir, 'out.jpg')
        noisy(src, (1920, 1080))
        r = run(src, out)
        self.assertEqual(r.returncode, 0, r.stderr)
        with Image.open(out) as im:
            self.assertEqual(im.size, (2560, 1440))
            out_std = sum(ImageStat.Stat(im.convert('L')).stddev)
        with Image.open(src) as im:
            in_std = sum(ImageStat.Stat(im.convert('L')).stddev)
        self.assertLess(out_std, in_std / 4)
        self.assertFalse(os.path.exists(out + '.tmp'))

    def test_portrait_keeps_long_side(self):
        src, out = os.path.join(self.dir, 'in.png'), os.path.join(self.dir, 'out.jpg')
        noisy(src, (300, 600))
        self.assertEqual(run(src, out).returncode, 0)
        with Image.open(out) as im:
            self.assertEqual(im.size, (1280, 2560))

    def test_not_an_image_exits_2_and_keeps_out(self):
        src, out = os.path.join(self.dir, 'in.png'), os.path.join(self.dir, 'out.jpg')
        with open(src, 'w') as f:
            f.write('not an image')
        with open(out, 'w') as f:
            f.write('previous')
        r = run(src, out)
        self.assertEqual(r.returncode, 2)
        with open(out) as f:
            self.assertEqual(f.read(), 'previous')

    def test_missing_source_exits_2(self):
        self.assertEqual(run(os.path.join(self.dir, 'nope.png'), os.path.join(self.dir, 'o.jpg')).returncode, 2)


if __name__ == '__main__':
    unittest.main()
