#!/usr/bin/env python3
"""Generate labelled stand-in frame sequences for every scene.

They let the scroll engine be built and tested before the real renders exist.
Each scene fakes a slow camera push into a simple room so scrubbing shows motion.

Output: public/rooms/<scene>/<tier>/NNN.webp, public/rooms/manifest.json and
        public/rooms/quads.json (the corners of every screen in every frame, so interface pieces
        can be pinned onto the screens in the room; real renders get theirs from tools/corners.html)
Tiers:  d = 1920x1080 (desktop), v = 1080x1920 (phone and tablet), s = 640x360 preview (14 frames)

Usage:  python3 tools/placeholders.py [--out public/rooms]
"""
from __future__ import annotations

import argparse
import json
import math
import os
from dataclasses import dataclass

from PIL import Image, ImageDraw, ImageFont


@dataclass(frozen=True)
class Scene:
    key: str
    label: str
    frames: int
    top: tuple[int, int, int]
    bottom: tuple[int, int, int]
    kind: str


SCENES = [
    Scene('arrival', 'ARRIVAL', 90, (58, 44, 34), (24, 18, 14), 'portal'),
    Scene('brand', 'BRAND IDENTITY', 72, (64, 52, 42), (26, 20, 16), 'boards'),
    Scene('video', 'CONTENT, MOTION, VIDEO', 72, (70, 84, 96), (30, 26, 22), 'terrace'),
    Scene('web', 'WEB AND APP', 72, (60, 50, 42), (22, 17, 14), 'desk'),
    Scene('print', 'PRINT AND PACKAGING', 72, (66, 50, 38), (24, 18, 13), 'shelves'),
]

TIERS = {'d': (1920, 1080), 'v': (1080, 1920)}

# Screens in the rooms, in room units: centre x, y, z, width, height, yaw in degrees (positive
# turns the screen to face left). Separate placements for landscape (d) and portrait (v) frames.
SCREENS: dict[str, dict[str, dict[str, tuple[float, float, float, float, float, float]]]] = {
    'brand': {
        'screen': {'d': (0.42, -0.08, 6.0, 1.3, 0.74, 12), 'v': (0.0, -0.3, 6.0, 1.3, 0.74, 8)},
    },
    'web': {
        'laptop': {'d': (0.78, 0.26, 4.4, 0.8, 0.5, 18), 'v': (-0.14, 0.24, 4.4, 0.8, 0.5, 12)},
        'phone': {'d': (1.38, 0.36, 4.3, 0.19, 0.38, 10), 'v': (0.5, 0.34, 4.3, 0.19, 0.38, 8)},
    },
    'print': {
        'screen': {'d': (0.26, -0.56, 6.2, 1.4, 0.8, 0), 'v': (0.0, -0.56, 6.2, 1.4, 0.8, 0)},
    },
}
PREVIEW = (640, 360)
PREVIEW_FRAMES = 14
ORANGE = (255, 90, 15)
IVORY = (246, 242, 234)


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # very old Pillow
        return ImageFont.load_default()


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def gradient(w: int, h: int, top, bottom) -> Image.Image:
    col = Image.new('RGB', (1, h))
    px = col.load()
    for y in range(h):
        t = y / max(h - 1, 1)
        px[0, y] = tuple(int(lerp(top[i], bottom[i], t)) for i in range(3))
    return col.resize((w, h))


def screen_corners(spec, project) -> list[tuple[float, float]]:
    """The 4 projected corners (top-left, top-right, bottom-right, bottom-left) of a screen."""
    cx, cy, cz, sw, sh, yaw = spec
    a = math.radians(yaw)
    out = []
    for lx, ly in ((-sw / 2, -sh / 2), (sw / 2, -sh / 2), (sw / 2, sh / 2), (-sw / 2, sh / 2)):
        out.append(project(cx + lx * math.cos(a), cy + ly, cz + lx * math.sin(a)))
    return out


def render(scene: Scene, t: float, w: int, h: int, index: int, tier: str = 'd') -> tuple[Image.Image, dict]:
    """t in [0, 1]: progress of the fake camera move. Returns the frame and its screen corners."""
    img = gradient(w, h, scene.top, scene.bottom)
    d = ImageDraw.Draw(img, 'RGBA')
    ease = 1 - (1 - t) ** 2  # slows into the end, like the real moves should
    vx = w * (0.5 + 0.06 * math.sin(ease * math.pi * 0.9))
    vy = h * 0.46
    focal = min(w, h) * 0.9
    push = ease * 2.2  # how far the camera travels into the room
    line = (*IVORY, 46)
    line_strong = (*IVORY, 90)

    def project(x: float, y: float, z: float) -> tuple[float, float]:
        z = max(z - push, 0.25)
        return vx + x * focal / z, vy + y * focal / z

    # Floor and ceiling rails converging on the vanishing point.
    room_w, room_h = 2.4, 1.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            a = project(sx * room_w, sy * room_h, 0.6)
            b = project(sx * room_w, sy * room_h, 14)
            d.line([a, b], fill=line, width=2)

    # Portal frames receding into depth.
    depths = [1.6, 3.2, 4.8, 6.4, 8.0, 9.6, 11.2] if scene.kind == 'portal' else [3.0, 6.0, 9.0, 12.0]
    for z in depths:
        p0 = project(-room_w, -room_h, z)
        p1 = project(room_w, room_h, z)
        if p1[0] - p0[0] < 4:
            continue
        d.rectangle([p0, p1], outline=line_strong if z == depths[-1] else line, width=2)

    back = 12.0
    if scene.kind == 'boards':
        for i, (bx, by, bw, bh) in enumerate([(-1.8, -0.9, 1.0, 0.7), (-0.5, -1.0, 0.8, 1.0), (0.6, -0.8, 1.1, 0.6)]):
            p0 = project(bx, by, back - 0.5)
            p1 = project(bx + bw, by + bh, back - 0.5)
            d.rectangle([p0, p1], fill=(*IVORY, 30 + i * 8), outline=line)
    elif scene.kind == 'terrace':
        hy = project(0, 0.05, back)[1]
        d.rectangle([0, 0, w, hy], fill=(150, 170, 190, 60))
        pts = [(x, hy - (math.sin(x / w * 7 + 1) * 0.5 + 0.6) * h * 0.08) for x in range(0, w + 40, 40)]
        d.polygon([(0, hy), *pts, (w, hy)], fill=(40, 48, 56, 160))
        for i in range(9):  # balustrade
            x = -2.2 + i * 0.55
            d.line([project(x, 0.3, 5.5), project(x, 1.0, 5.5)], fill=line_strong, width=3)
    elif scene.kind == 'desk':
        p0 = project(-1.0 if tier == 'd' else -1.4, 0.55, 4.2)
        p1 = project(2.4 if tier == 'd' else 1.4, 0.62, 4.2)
        d.rectangle([p0, p1], fill=(120, 90, 60, 150))
    elif scene.kind == 'shelves':
        for i in range(5):
            y = -1.2 + i * 0.55
            d.line([project(-2.3, y, 7.0), project(2.3, y, 7.0)], fill=line_strong, width=3)
            for j in range(6):
                bx = -2.0 + j * 0.7 + (i % 2) * 0.2
                q0 = project(bx, y - 0.35, 7.0)
                q1 = project(bx + 0.35, y, 7.0)
                d.rectangle([q0, q1], fill=(*IVORY, 26 + (i * j) % 5 * 8))

    # Screens: a dark bezel, a cool face, and for the laptop a keyboard deck.
    quads: dict[str, list[list[float]]] = {}
    for name, specs in SCREENS.get(scene.key, {}).items():
        spec = specs[tier]
        cx, cy, cz, sw, sh, yaw = spec
        bez = 0.05 if name != 'phone' else 0.025
        outer = screen_corners((cx, cy, cz, sw + bez * 2, sh + bez * 2, yaw), project)
        face = screen_corners(spec, project)
        if name == 'laptop':
            a = math.radians(yaw)
            deck = []
            for lx, dz in ((-sw / 2 - bez, 0.0), (sw / 2 + bez, 0.0), (sw / 2 + bez, -0.42), (-sw / 2 - bez, -0.42)):
                deck.append(project(cx + lx * math.cos(a), cy + sh / 2 + bez, cz + lx * math.sin(a) + dz))
            d.polygon(deck, fill=(48, 50, 54, 235), outline=line_strong)
        if name == 'screen' and scene.key == 'brand':
            # a slim stand under the studio screen
            foot = project(cx, cy + sh / 2 + bez, cz)
            base = project(cx, 0.62, cz)
            d.line([foot, base], fill=(40, 40, 44, 255), width=max(3, int(w * 0.004)))
        d.polygon(outer, fill=(18, 19, 22, 255))
        d.polygon(face, fill=(44, 52, 62, 255), outline=(*IVORY, 70))
        quads[name] = [[round(x, 1), round(y, 1)] for x, y in face]

    # The one orange object every room should have (kept low and to the left, under the panel).
    o0 = project(-2.0, 0.7, 5.2 if scene.kind != 'portal' else 9.0)
    o1 = project(-1.6, 1.25, 5.2 if scene.kind != 'portal' else 9.0)
    d.rectangle([o0, o1], fill=(*ORANGE, 220))

    # Labels.
    # Labels sit inside the safe area so they survive cover-cropping on any screen shape.
    s = min(w, h) / 1080
    pad = int(w * 0.12) if w > h else int(w * 0.08)
    base = h - int(h * 0.1)
    d.text((pad, base - int(32 * s)), f'STAND-IN  ·  {scene.label}', font=font(int(22 * s)), fill=(*IVORY, 150))
    d.text((pad, base), f'{index:03d} / {scene.frames - 1:03d}', font=font(int(18 * s)), fill=(*IVORY, 110))
    bar_w = int((w - 2 * pad) * t)
    d.rectangle([pad, base + int(30 * s), pad + bar_w, base + int(32 * s)], fill=(*ORANGE, 200))
    return img, quads


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'rooms'))
    ap.add_argument('--quality', type=int, default=72)
    args = ap.parse_args()
    out = os.path.abspath(args.out)
    manifest: dict[str, dict] = {'version': 1, 'standIn': True, 'scenes': {}}
    quads: dict[str, dict] = {'version': 1, 'standIn': True, 'scenes': {}}
    for scene in SCENES:
        for tier, (w, h) in TIERS.items():
            folder = os.path.join(out, scene.key, tier)
            os.makedirs(folder, exist_ok=True)
            for i in range(scene.frames):
                t = i / (scene.frames - 1)
                img, q = render(scene, t, w, h, i, tier)
                img.save(os.path.join(folder, f'{i:03d}.webp'), quality=args.quality, method=4)
                for name, pts in q.items():
                    quads['scenes'].setdefault(scene.key, {}).setdefault(name, {}).setdefault(tier, []).append(pts)
        folder = os.path.join(out, scene.key, 's')
        os.makedirs(folder, exist_ok=True)
        for k in range(PREVIEW_FRAMES):
            i = round(k * (scene.frames - 1) / (PREVIEW_FRAMES - 1))
            render(scene, i / (scene.frames - 1), *PREVIEW, i)[0].save(os.path.join(folder, f'{k:03d}.webp'), quality=args.quality, method=4)
        manifest['scenes'][scene.key] = {
            'label': scene.label,
            'tiers': {
                'd': {'count': scene.frames, 'w': TIERS['d'][0], 'h': TIERS['d'][1]},
                'v': {'count': scene.frames, 'w': TIERS['v'][0], 'h': TIERS['v'][1]},
                's': {'count': PREVIEW_FRAMES, 'w': PREVIEW[0], 'h': PREVIEW[1]},
            },
        }
        print(f'{scene.key}: {scene.frames} frames x 2 tiers + {PREVIEW_FRAMES} previews')
    with open(os.path.join(out, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=2)
    with open(os.path.join(out, 'quads.json'), 'w') as f:
        json.dump(quads, f, separators=(',', ':'))
    print('manifest and quads written')


if __name__ == '__main__':
    main()
