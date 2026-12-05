"""
Sharing image and app icons for Northfold, drawn from the site's own fonts and colours.

  public/og.jpg                 1200 x 630 link preview (Open Graph, X/Twitter, WhatsApp)
  public/apple-touch-icon.png   180 x 180
  public/icon-192.png, icon-512.png, icon-maskable-512.png   for the web app manifest

Run: python3 tools/brandart.py   (needs Pillow, numpy and fonttools; uses the fonts in node_modules)
"""
import json
import os

from PIL import Image, ImageDraw

from standins import F, glow, gradient

ROOT = os.path.join(os.path.dirname(__file__), '..')
PUB = os.path.join(ROOT, 'public')
CONTENT = json.load(open(os.path.join(ROOT, 'content', 'en.json'), encoding='utf8'))

INK = (22, 17, 14)
IVORY = (246, 242, 234)
ORANGE = (255, 90, 15)
ORANGE2 = (255, 106, 31)


def mark(size: int, pad: float = 0.0) -> Image.Image:
    """The N mark: an orange rounded square with the ink N, drawn at 4x and scaled down."""
    s = size * 4
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    p = int(s * pad)
    d.rounded_rectangle([p, p, s - p, s - p], radius=int((s - 2 * p) * 0.25), fill=ORANGE)
    k = (s - 2 * p) / 28
    pts = [(8.5, 19.5), (8.5, 8.5), (19.5, 19.5), (19.5, 8.5)]
    pts = [(p + x * k, p + y * k) for x, y in pts]
    d.line(pts, fill=INK, width=int(2.6 * k), joint='curve')
    for x, y in (pts[0], pts[-1]):
        r = 1.3 * k
        d.ellipse([x - r, y - r, x + r, y + r], fill=INK)
    return img.resize((size, size), Image.LANCZOS)


def og() -> None:
    W, H = 1200, 630
    img = gradient(W, H, (32, 22, 15), (14, 10, 8), 0.35).convert('RGBA')
    glow(img, W * 0.86, H * 0.08, 360, ORANGE2, 70)
    glow(img, W * 0.08, H * 0.98, 300, (255, 150, 80), 26)
    d = ImageDraw.Draw(img)
    m = mark(64)
    img.paste(m, (72, 64), m)
    d.text((152, 70), CONTENT['brand']['name'], font=F('sans', 36, 600), fill=IVORY)
    w = d.textlength(CONTENT['brand']['name'], font=F('sans', 36, 600))
    d.text((152 + w + 12, 70), CONTENT['brand']['tag'], font=F('sans', 36, 400), fill=(246, 242, 234, 150))
    lines = [s.replace('*', '') for s in CONTENT['hero']['title']]
    d.text((72, 228), lines[0], font=F('serif', 96), fill=(255, 250, 242))
    d.text((72, 330), lines[1], font=F('sans', 92, 600), fill=ORANGE2)
    d.text(
        (74, 492),
        'BRAND  ·  CONTENT AND VIDEO  ·  WEB AND APP  ·  PRINT',
        font=F('sans', 22, 500),
        fill=(246, 242, 234, 190),
    )
    d.line([(74, 470), (130, 470)], fill=ORANGE, width=3)
    img.convert('RGB').save(os.path.join(PUB, 'og.jpg'), quality=88, optimize=True, progressive=True)


def icons() -> None:
    for name, size, pad, bg in (
        ('apple-touch-icon.png', 180, 0.0, INK),
        ('icon-192.png', 192, 0.0, None),
        ('icon-512.png', 512, 0.0, None),
        ('icon-maskable-512.png', 512, 0.16, INK),
    ):
        base = Image.new('RGBA', (size, size), (*bg, 255) if bg else (0, 0, 0, 0))
        m = mark(size, pad)
        if name == 'apple-touch-icon.png':  # iOS rounds the corners itself: fill the square
            m = mark(int(size * 1.0), 0.0)
            base = Image.new('RGBA', (size, size), (*ORANGE, 255))
            d = ImageDraw.Draw(base)
            k = size / 28
            pts = [(8.5 * k, 19.5 * k), (8.5 * k, 8.5 * k), (19.5 * k, 19.5 * k), (19.5 * k, 8.5 * k)]
            d.line(pts, fill=INK, width=int(2.6 * k), joint='curve')
        else:
            base.paste(m, (0, 0), m)
        base.save(os.path.join(PUB, name), optimize=True)


if __name__ == '__main__':
    og()
    icons()
    for n in ('og.jpg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'):
        print(n, os.path.getsize(os.path.join(PUB, n)) // 1024, 'KB')
