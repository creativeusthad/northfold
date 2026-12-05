"""
Northfold's sounds, made in code (no samples, nothing to license).

  public/sound/music-01.mp3   72 s seamless ambient loop (played at 12% volume, like the reference;
                              looped in Web Audio from its first sound for exactly 72 s, so the
                              MP3 encoder's lead-in silence never leaves a gap)
  public/sound/fx-ui-tick.mp3      soft click: buttons, chips, sound on
  public/sound/fx-glass-doors.mp3  airy glass sweep: entering, into the brand room
  public/sound/fx-ping.mp3         two-note ping: into the print room
  public/sound/fx-chime.mp3        bell chime: the walk ends, the pick board arrives

Run: python3 tools/sounds.py   (needs numpy, scipy and ffmpeg with libmp3lame)
"""
import os
import subprocess
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sound')
rng = np.random.default_rng(7)


def hz(note: float) -> float:
    """MIDI note number to frequency."""
    return 440.0 * 2 ** ((note - 69) / 12)


def env(n: int, a: float, r: float) -> np.ndarray:
    """Attack and release (in samples, as fractions of n) with a smooth sine shape."""
    e = np.ones(n)
    na, nr = int(n * a), int(n * r)
    if na:
        e[:na] = np.sin(np.linspace(0, np.pi / 2, na)) ** 2
    if nr:
        e[-nr:] = np.cos(np.linspace(0, np.pi / 2, nr)) ** 2
    return e


def lp(x: np.ndarray, f: float, order: int = 2) -> np.ndarray:
    return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x)


def hp(x: np.ndarray, f: float, order: int = 2) -> np.ndarray:
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def bp(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)


def reverb(x: np.ndarray, mix: float = 0.35, size: float = 1.0) -> np.ndarray:
    """A small feedback-delay reverb, enough to give the pads a room."""
    out = np.zeros(len(x) + SR * 3)
    out[: len(x)] += x
    wet = np.zeros_like(out)
    for d, g in ((0.0297, 0.72), (0.0371, 0.7), (0.0411, 0.68), (0.0437, 0.66)):
        n = int(d * size * SR)
        buf = np.concatenate([x, np.zeros(SR * 3)])
        y = np.zeros_like(buf)
        for i in range(0, len(buf), n):
            y[i : i + n] += buf[i : i + n]
            if i + 2 * n <= len(buf):
                buf[i + n : i + 2 * n] += y[i : i + n] * g
        wet += lp(y, 5000)
    wet /= 4
    return (out * (1 - mix) + wet * mix)[: len(x) + SR * 2]


def save(name: str, x: np.ndarray, stereo_width: float = 0.0, kbps: int = 96, trim: bool = True) -> None:
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.89
    if trim:  # drop the silent reverb tail
        loud = np.nonzero(np.abs(x) > 2e-3)[0]
        if len(loud):
            x = x[: min(len(x), loud[-1] + int(0.05 * SR))]
            x[-int(0.04 * SR) :] *= np.linspace(1, 0, int(0.04 * SR))
    if stereo_width:
        d = int(0.011 * SR)
        r = np.concatenate([np.zeros(d), x[:-d]])
        st = np.stack([x, x * (1 - stereo_width) + r * stereo_width], axis=1)
    else:
        st = np.stack([x, x], axis=1)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        wavfile.write(f.name, SR, (st * 32767).astype(np.int16))
        tmp = f.name
    dst = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(
        ['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', dst],
        check=True,
    )
    os.unlink(tmp)
    print(f'{dst}  {os.path.getsize(dst) // 1024} KB')


def pad_voice(freq: float, n: int) -> np.ndarray:
    """A warm pad note: detuned sines and soft harmonics, slow tremolo."""
    t = np.arange(n) / SR
    v = np.zeros(n)
    for det in (-0.12, 0.0, 0.11):
        f = freq * 2 ** (det / 12)
        v += np.sin(2 * np.pi * f * t + rng.uniform(0, 6))
        v += 0.32 * np.sin(2 * np.pi * 2 * f * t + rng.uniform(0, 6))
        v += 0.1 * np.sin(2 * np.pi * 3 * f * t + rng.uniform(0, 6))
    v *= 1 + 0.08 * np.sin(2 * np.pi * rng.uniform(0.07, 0.15) * t)
    return v


def music() -> None:
    """72 s, four chords of 18 s, crossfaded into its own start so it loops without a seam."""
    chords = [
        [50, 57, 62, 64, 69],  # Dadd9
        [47, 54, 59, 62, 66],  # Bm7 (add4)
        [43, 50, 55, 59, 66],  # Gmaj7
        [45, 52, 57, 61, 64],  # A
    ]
    seg = 18 * SR
    total = seg * len(chords)
    over = 4 * SR
    x = np.zeros(total + over)
    for k, ch in enumerate(chords):
        n = seg + over
        part = np.zeros(n)
        for j, m in enumerate(ch):
            part += pad_voice(hz(m), n) * (0.55 if j == 0 else 0.38)
        part = lp(part, 1700)
        part *= env(n, 0.22, 0.22)
        x[k * seg : k * seg + n] += part
    # A slow melody of single soft notes on top.
    mel = [69, 66, 64, 62, 66, 64, 62, 59, 66, 64, 62, 57]
    for i, m in enumerate(mel):
        start = int((i * 6 + 1.5) * SR)
        n = int(5 * SR)
        t = np.arange(n) / SR
        note = np.sin(2 * np.pi * hz(m + 12) * t) * np.exp(-t * 0.9) * 0.16
        note += np.sin(2 * np.pi * hz(m + 24) * t) * np.exp(-t * 2.2) * 0.04
        end = min(start + n, len(x))
        x[start:end] += note[: end - start]
    # Air: band-passed noise, slowly breathing.
    t = np.arange(len(x)) / SR
    air = bp(rng.standard_normal(len(x)), 900, 5200) * 0.025 * (1 + 0.5 * np.sin(2 * np.pi * t / 24))
    x += air
    x = hp(reverb(x, 0.42, 1.6)[: total + over], 45)
    # Seamless loop: the overhang fades into the start.
    fade = np.sin(np.linspace(0, np.pi / 2, over)) ** 2
    loop = x[:total].copy()
    loop[:over] = loop[:over] * fade + x[total : total + over] * (1 - fade)
    save('music-01', loop, stereo_width=0.6, kbps=112, trim=False)


def ui_tick() -> None:
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * 2400 * t) * np.exp(-t * 90) * 0.6
    x += bp(rng.standard_normal(n), 2500, 7000) * np.exp(-t * 160) * 0.5
    x += np.sin(2 * np.pi * 900 * t) * np.exp(-t * 60) * 0.25
    save('fx-ui-tick', x, kbps=64)


def glass_doors() -> None:
    n = int(1.6 * SR)
    t = np.arange(n) / SR
    sweep = bp(rng.standard_normal(n), 400, 9000)
    shape = np.sin(np.pi * np.clip(t / 1.1, 0, 1)) ** 1.5
    whoosh = lp(sweep, 1200 + 4000 * np.clip(t / 0.9, 0, 1).mean()) * shape * 0.5
    glass = np.zeros(n)
    for i, m in enumerate((86, 90, 93, 98)):
        s = int((0.18 + i * 0.07) * SR)
        tt = t[: n - s]
        glass[s:] += np.sin(2 * np.pi * hz(m) * tt) * np.exp(-tt * 3.2) * 0.22
    save('fx-glass-doors', reverb(whoosh + glass, 0.4, 1.2), stereo_width=0.5, kbps=96)


def ping() -> None:
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for s, m in ((0.0, 81), (0.11, 88)):
        k = int(s * SR)
        tt = t[: n - k]
        x[k:] += np.sin(2 * np.pi * hz(m) * tt) * np.exp(-tt * 7) * 0.5
        x[k:] += np.sin(2 * np.pi * hz(m) * 2.01 * tt) * np.exp(-tt * 12) * 0.12
    save('fx-ping', reverb(x, 0.25, 0.8), kbps=96)


def chime() -> None:
    n = int(2.4 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for i, m in enumerate((74, 78, 81, 86)):
        k = int(i * 0.09 * SR)
        tt = t[: n - k]
        for h, g, d in ((1, 0.5, 1.6), (2.76, 0.16, 3.5), (5.4, 0.06, 6)):
            x[k:] += np.sin(2 * np.pi * hz(m) * h * tt) * np.exp(-tt * d) * g
    save('fx-chime', reverb(x, 0.35, 1.3), stereo_width=0.5, kbps=96)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    ui_tick()
    glass_doors()
    ping()
    chime()
    music()
