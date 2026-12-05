#!/usr/bin/env python3
"""Generate labelled stand-in media for the room interactions, until the real work arrives.

  public/media/reels/<id>.webp + .mp4   540 x 960 posters and 4 s loops for the video room ring
  public/media/sites/<id>.webp          1440 x 900 desktop page for the web room
  public/media/sites/<id>-m.webp        390 x 844 phone page
  public/media/brand/page-1.webp ...    1280 x 720 brand book pages for the brand room window
  public/media/cases/<id>-<n>.webp      1600 x 1000 case study images (one per tab)
  content/media.json                    the list of media files the rooms load (real work replaces it)

Every image says STAND-IN, so none can be mistaken for finished work.
Needs Pillow, numpy, fonttools and brotli (pip install numpy fonttools brotli) and ffmpeg on the PATH.

Usage:  python3 tools/standins.py
"""
from __future__ import annotations

import json
import math
import os
import subprocess
import tempfile

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'media')
CONTENT = json.load(open(os.path.join(ROOT, 'content', 'en.json'), encoding='utf-8'))

ORANGE = (255, 90, 15)
INK = (22, 17, 14)
IVORY = (246, 242, 234)

# Warm palette, one per piece.
TONES = [
    ((92, 58, 36), (28, 18, 12)),
    ((54, 70, 84), (18, 20, 24)),
    ((120, 96, 82), (34, 26, 22)),
    ((70, 84, 60), (20, 24, 18)),
    ((110, 52, 40), (30, 14, 12)),
    ((60, 52, 78), (18, 16, 26)),
]

_fonts: dict[str, str] = {}


def font_file(key: str) -> str:
    """The site's own fonts, converted from the installed WOFF2 files once per run."""
    if key in _fonts:
        return _fonts[key]
    src = {
        'serif': '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
        'serif-i': '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
        'sans': '@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2',
        'mono': '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2',
    }[key]
    f = TTFont(os.path.join(ROOT, 'node_modules', src))
    f.flavor = None
    path = os.path.join(tempfile.gettempdir(), f'northfold-{key}.ttf')
    f.save(path)
    _fonts[key] = path
    return path


def F(key: str, size: int, weight: int | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(font_file(key), size)
    if weight is not None:
        try:
            f.set_variation_by_axes([weight])
        except Exception:  # not a variable font
            pass
    return f


def gradient(w: int, h: int, top, bottom, angle: float = 0.0) -> Image.Image:
    """Linear gradient from top to bottom colour, turned by angle (radians)."""
    xs = np.linspace(-0.5, 0.5, w)[None, :]
    ys = np.linspace(-0.5, 0.5, h)[:, None]
    t = np.clip(xs * math.sin(angle) + ys * math.cos(angle) + 0.5, 0, 1)[..., None]
    a = np.array(top, dtype=np.float32)
    b = np.array(bottom, dtype=np.float32)
    return Image.fromarray((a + (b - a) * t).astype(np.uint8), 'RGB')


def glow(img: Image.Image, cx: float, cy: float, r: float, color, alpha: int) -> None:
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*color, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(r * 0.45))
    img.paste(layer, (0, 0), layer)


def stand_in_tag(d: ImageDraw.ImageDraw, x: int, y: int, text: str, scale: float = 1.0) -> None:
    f = F('mono', int(15 * scale), 500)
    tw = d.textlength(text, font=f)
    pad = int(10 * scale)
    h = int(30 * scale)
    d.rounded_rectangle([x, y, x + tw + pad * 2, y + h], radius=h // 2, fill=(14, 10, 8, 200))
    d.text((x + pad, y + h / 2), text, font=f, fill=(*IVORY, 230), anchor='lm')


# ---------------------------------------------------------------- reels


def reel_frame(i: int, item: dict, t: float) -> Image.Image:
    """One frame of a stand-in reel; t in [0, 1) loops."""
    w, h = 540, 960
    top, bottom = TONES[i % len(TONES)]
    img = gradient(w, h, top, bottom, 0.3)
    # a slow light drifting across, so the loop reads as video
    glow(img, w * (0.2 + 0.6 * (0.5 + 0.5 * math.sin(t * math.tau))), h * 0.32, w * 0.55, (255, 170, 110), 70)
    glow(img, w * 0.8, h * (0.75 + 0.05 * math.cos(t * math.tau)), w * 0.4, ORANGE, 40)
    d = ImageDraw.Draw(img, 'RGBA')
    # a simple "subject": a rounded shape breathing in the middle
    s = 1 + 0.03 * math.sin(t * math.tau * 2)
    r = w * 0.26 * s
    d.rounded_rectangle([w / 2 - r, h * 0.44 - r * 1.2, w / 2 + r, h * 0.44 + r * 1.2], radius=int(r * 0.35), fill=(*IVORY, 26), outline=(*IVORY, 70), width=2)
    stand_in_tag(d, 28, 32, f'STAND-IN · REEL {i + 1:02d}')
    d.text((32, h - 236), item['client'], font=F('serif', 64), fill=IVORY)
    d.text((32, h - 158), item['title'], font=F('sans', 30, 600), fill=(*ORANGE, 255))
    d.text((32, h - 108), item['kicker'].upper(), font=F('mono', 16, 500), fill=(*IVORY, 170))
    # progress line
    d.rectangle([32, h - 60, 32 + (w - 64) * t, h - 57], fill=(*ORANGE, 230))
    d.rectangle([32 + (w - 64) * t, h - 60, w - 32, h - 57], fill=(*IVORY, 50))
    return img


def make_reels() -> list[dict]:
    folder = os.path.join(OUT, 'reels')
    os.makedirs(folder, exist_ok=True)
    out = []
    for i, item in enumerate(CONTENT['work']['reels']):
        poster = reel_frame(i, item, 0.0)
        poster.save(os.path.join(folder, f"{item['id']}.webp"), quality=80, method=5)
        fps, secs = 24, 4
        mp4 = os.path.join(folder, f"{item['id']}.mp4")
        cmd = [
            'ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '540x960',
            '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30',
            '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4,
        ]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        assert p.stdin
        for k in range(fps * secs):
            p.stdin.write(reel_frame(i, item, k / (fps * secs)).tobytes())
        p.stdin.close()
        p.wait()
        out.append({'id': item['id'], 'poster': f"/media/reels/{item['id']}.webp", 'src': f"/media/reels/{item['id']}.mp4"})
        print('reel', item['id'], os.path.getsize(mp4) // 1024, 'KB')
    return out


# ---------------------------------------------------------------- sites


def site_page(i: int, item: dict, w: int, h: int, phone: bool) -> Image.Image:
    top, bottom = TONES[i % len(TONES)]
    light = (246, 242, 234)
    img = Image.new('RGB', (w, h), light)
    d = ImageDraw.Draw(img, 'RGBA')
    k = w / 1440 if not phone else w / 390
    pad = int((64 if not phone else 22) * (k if not phone else 1))
    # nav
    nav_h = int(72 * (k if not phone else 1))
    brand = item.get('brand', item['name'])
    d.text((pad, nav_h / 2), brand, font=F('serif', int(30 if not phone else 24)), fill=INK, anchor='lm')
    if not phone:
        x = w - pad
        for label in ['Contact', 'About', 'Work', 'Menu'][: 4]:
            f = F('sans', 15, 500)
            x -= d.textlength(label, font=f)
            d.text((x, nav_h / 2), label, font=f, fill=(*INK, 200), anchor='lm')
            x -= 34
    else:
        for j in range(2):
            d.rectangle([w - pad - 22, nav_h / 2 - 5 + j * 9, w - pad, nav_h / 2 - 3 + j * 9], fill=INK)
    # hero image block
    if not phone:
        hx0, hy0, hx1, hy1 = pad, nav_h + 10, w - pad, int(h * 0.92)
    else:
        hx0, hy0, hx1, hy1 = 14, nav_h, w - 14, int(h * 0.62)
    hero = gradient(hx1 - hx0, hy1 - hy0, top, bottom, 0.6)
    glow(hero, (hx1 - hx0) * 0.72, (hy1 - hy0) * 0.3, (hx1 - hx0) * 0.3, (255, 180, 120), 90)
    mask = Image.new('L', hero.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, hero.size[0] - 1, hero.size[1] - 1], radius=int(18 * (1 if phone else k)), fill=255)
    img.paste(hero, (hx0, hy0), mask)
    # headline over the hero
    hd = F('serif', int((76 * k) if not phone else 40))
    words = item['quote'].rstrip('.').split(' ')
    lines, cur = [], ''
    limit = (hx1 - hx0) * (0.55 if not phone else 0.86)
    for wd in words:
        trial = (cur + ' ' + wd).strip()
        if d.textlength(trial, font=hd) > limit and cur:
            lines.append(cur)
            cur = wd
        else:
            cur = trial
    lines.append(cur)
    ty = hy1 - (len(lines) * hd.size * 1.02) - (130 * k if not phone else 30)
    for ln in lines:
        d.text((hx0 + (40 if not phone else 18) * (k if not phone else 1), ty), ln, font=hd, fill=IVORY)
        ty += hd.size * 1.02
    stand_in_tag(d, int(hx0 + (24 if not phone else 12)), int(hy0 + (22 if not phone else 12)), 'STAND-IN · ' + item['kind'].upper(), 1.0 if not phone else 0.8)
    if phone:
        # content below the hero
        y = hy1 + 22
        d.text((22, y), item['kind'], font=F('mono', 12, 500), fill=(*INK, 150))
        y += 26
        f = F('sans', 17, 500)
        body = item['body']
        words, cur, out = body.split(' '), '', []
        for wd in words:
            trial = (cur + ' ' + wd).strip()
            if d.textlength(trial, font=f) > w - 44 and cur:
                out.append(cur)
                cur = wd
            else:
                cur = trial
        out.append(cur)
        for ln in out:
            d.text((22, y), ln, font=f, fill=INK)
            y += 24
        y += 14
        d.rounded_rectangle([22, y, 22 + 170, y + 46], radius=23, fill=ORANGE)
        d.text((22 + 85, y + 23), 'Get started', font=F('sans', 16, 600), fill=INK, anchor='mm')
    else:
        bx = hx0 + 40 * k
        by = hy1 - 50 * k
        d.rounded_rectangle([bx, by - 20 * k, bx + 200 * k, by + 24 * k], radius=int(22 * k), fill=ORANGE)
        d.text((bx + 100 * k, by + 2 * k), 'Get started', font=F('sans', int(17 * k), 600), fill=INK, anchor='mm')
    return img


def make_sites() -> list[dict]:
    folder = os.path.join(OUT, 'sites')
    os.makedirs(folder, exist_ok=True)
    out = []
    for i, item in enumerate(CONTENT['work']['sites']):
        site_page(i, item, 1440, 900, False).save(os.path.join(folder, f"{item['id']}.webp"), quality=82, method=5)
        site_page(i, item, 390, 844, True).save(os.path.join(folder, f"{item['id']}-m.webp"), quality=82, method=5)
        out.append({'id': item['id'], 'poster': f"/media/sites/{item['id']}.webp", 'mobile': f"/media/sites/{item['id']}-m.webp"})
        print('site', item['id'])
    return out


# ---------------------------------------------------------------- brand book


def make_brand() -> list[str]:
    folder = os.path.join(OUT, 'brand')
    os.makedirs(folder, exist_ok=True)
    name = CONTENT['brandRoom']['sample']
    pages = []
    # page 1: cover
    w, h = 1280, 720
    img = Image.new('RGB', (w, h), (240, 233, 222))
    d = ImageDraw.Draw(img, 'RGBA')
    d.rectangle([0, 0, w * 0.42, h], fill=(48, 30, 20))
    d.ellipse([w * 0.21 - 70, h / 2 - 70, w * 0.21 + 70, h / 2 + 70], fill=ORANGE)
    d.text((w * 0.21, h / 2), name[0], font=F('serif', 120), fill=(48, 30, 20), anchor='mm')
    d.text((w * 0.5, h * 0.38), name, font=F('serif', 84), fill=INK)
    d.text((w * 0.5, h * 0.52), 'Brand book', font=F('sans', 30, 500), fill=(*INK, 170))
    d.text((w * 0.5, h * 0.84), 'VERSION 1.0', font=F('mono', 15, 500), fill=(*INK, 140))
    stand_in_tag(d, 24, 22, 'STAND-IN · BRAND BOOK', 1.0)
    p1 = os.path.join(folder, 'page-1.webp')
    img.save(p1, quality=84, method=5)
    pages.append('/media/brand/page-1.webp')
    # page 2: colour and type
    img = Image.new('RGB', (w, h), (246, 242, 234))
    d = ImageDraw.Draw(img, 'RGBA')
    d.text((64, 70), 'Colour', font=F('serif', 64), fill=INK)
    sw = [((48, 30, 20), 'Roast', '#301E14'), (ORANGE, 'Ember', '#FF5A0F'), ((240, 233, 222), 'Steam', '#F0E9DE'), ((122, 140, 110), 'Leaf', '#7A8C6E')]
    for j, (c, label, hexv) in enumerate(sw):
        x = 64 + j * 200
        d.rounded_rectangle([x, 180, x + 180, 400], radius=18, fill=c, outline=(*INK, 40))
        d.text((x + 4, 420), label, font=F('sans', 22, 600), fill=INK)
        d.text((x + 4, 452), hexv, font=F('mono', 16, 500), fill=(*INK, 150))
    d.text((900, 70), 'Type', font=F('serif', 64), fill=INK)
    d.text((900, 180), 'Aa', font=F('serif', 150), fill=INK)
    d.text((900, 380), 'Instrument Serif', font=F('sans', 22, 600), fill=INK)
    d.text((900, 412), 'Inter Tight', font=F('sans', 22, 400), fill=(*INK, 170))
    stand_in_tag(d, 24, 640, 'STAND-IN · BRAND BOOK', 1.0)
    img.save(os.path.join(folder, 'page-2.webp'), quality=84, method=5)
    pages.append('/media/brand/page-2.webp')
    print('brand pages', len(pages))
    return pages


CASE_TONES = {
    'halden': ((236, 226, 212), (176, 112, 70), (48, 30, 20)),
    'saffa': ((24, 86, 92), (8, 40, 48), (232, 244, 240)),
    'monsoon': ((255, 196, 170), (214, 74, 92), (40, 16, 22)),
}


def make_cases() -> list[dict]:
    folder = os.path.join(OUT, 'cases')
    os.makedirs(folder, exist_ok=True)
    out = []
    for item in CONTENT['cases']['items']:
        top, bottom, ink = CASE_TONES.get(item['id'], ((60, 50, 40), (20, 16, 12), IVORY))
        files = []
        for n, tab in enumerate(item['tabs']):
            w, h = 1600, 1000
            img = gradient(w, h, top, bottom, 0.5 + n * 0.4)
            glow(img, w * (0.25 + 0.25 * n), h * 0.3, w * 0.35, (255, 220, 190), 60)
            d = ImageDraw.Draw(img, 'RGBA')
            d.rounded_rectangle([w * 0.56, h * 0.18, w * 0.9, h * 0.82], radius=28, fill=(*ink, 30), outline=(*ink, 90), width=3)
            d.text((80, h - 300), item['name'], font=F('serif', 120), fill=ink)
            d.text((84, h - 160), tab, font=F('sans', 56, 600), fill=(*ORANGE, 255))
            stand_in_tag(d, 60, 54, f'STAND-IN · {item["name"].upper()} · {tab.upper()}', 1.6)
            name = f"{item['id']}-{n + 1}.webp"
            img.save(os.path.join(folder, name), quality=80, method=5)
            files.append(f'/media/cases/{name}')
        out.append({'id': item['id'], 'images': files})
        print('case', item['id'])
    return out


def main() -> None:
    media = {
        'standIn': True,
        'reels': make_reels(),
        'sites': make_sites(),
        'brand': make_brand(),
        'cases': make_cases(),
    }
    with open(os.path.join(ROOT, 'content', 'media.json'), 'w') as f:
        json.dump(media, f, indent=2)
        f.write('\n')
    print('content/media.json written')


if __name__ == '__main__':
    main()
