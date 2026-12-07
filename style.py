"""Look & feel: palette, fonts, paper/grain textures, glows, fog, post-processing."""

import math
import os
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_BOLD = os.path.join(HERE, "assets/fonts/Kalam-Bold.ttf")
FONT_REG = os.path.join(HERE, "assets/fonts/Kalam-Regular.ttf")
FONT_CAVEAT = os.path.join(HERE, "assets/fonts/Caveat.ttf")

INK = (62, 44, 40)          # outline colour for props
CREAM = (246, 236, 214)     # text colour
WARM = (255, 196, 110)      # lamp glow
GOLD = (240, 170, 70)


def hex_rgb(value, default=(232, 166, 90)):
    try:
        v = str(value).strip().lstrip("#")
        if len(v) == 3:
            v = "".join(c * 2 for c in v)
        return tuple(int(v[i:i + 2], 16) for i in (0, 2, 4))
    except (ValueError, AttributeError):
        return default


def shade(rgb, f):
    if f >= 1:
        return tuple(int(c + (255 - c) * (f - 1)) for c in rgb[:3])
    return tuple(int(c * f) for c in rgb[:3])


def mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


@lru_cache(maxsize=64)
def font(size, kind="bold"):
    path = {"bold": FONT_BOLD, "reg": FONT_REG, "caveat": FONT_CAVEAT}[kind]
    return ImageFont.truetype(path, max(8, int(size)))


# ------------------------------------------------------------------ noise

def value_noise(w, h, scale, seed, octaves=4):
    """Smooth fractal noise in [0,1], shape (h, w)."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cw = max(2, int(w / scale * 2 ** o))
        ch = max(2, int(h / scale * 2 ** o))
        small = Image.fromarray((rng.random((ch, cw)) * 255).astype(np.uint8))
        big = np.asarray(small.resize((w, h), Image.BICUBIC), np.float32) / 255
        out += big * amp
        total += amp
        amp *= 0.5
    return out / total


@lru_cache(maxsize=4)
def paper_texture(w, h, seed=7):
    """Watercolour blotches + paper fibre; multiplier around 1.0, shape (h,w,1)."""
    blotch = value_noise(w, h, 260, seed, 4)
    fibre = value_noise(w, h, 6, seed + 1, 2)
    tex = 0.86 + 0.22 * blotch + 0.06 * (fibre - 0.5)
    return tex[..., None].astype(np.float32)


@lru_cache(maxsize=2)
def grain_bank(w, h, n=6, seed=3):
    rng = np.random.default_rng(seed)
    return [(rng.standard_normal((h, w, 1)) * 5.5).astype(np.float32) for _ in range(n)]


@lru_cache(maxsize=2)
def vignette(w, h, strength=0.55):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = (x / w - 0.5) * 2, (y / h - 0.5) * 2
    d = np.sqrt(nx ** 2 * 0.8 + ny ** 2)
    v = 1 - strength * np.clip(d - 0.45, 0, None) ** 1.6
    return np.clip(v, 0, 1)[..., None].astype(np.float32)


@lru_cache(maxsize=4)
def fog_texture(w, h, seed=11):
    """Wide soft fog band (h,2w) alpha in [0,1]."""
    n = value_noise(w * 2, h, 180, seed, 3)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    band = np.exp(-((y - 0.85) / 0.12) ** 2)
    return np.clip((n * 1.6 - 0.35) * band, 0, 1).astype(np.float32)


@lru_cache(maxsize=32)
def speckle_tile(size, seed=5):
    """Grainy speckle for the character fill, (size,size,1) around 1.0."""
    rng = np.random.default_rng(seed)
    fine = rng.random((size, size)).astype(np.float32)
    soft = value_noise(size, size, max(8, size / 6), seed + 9, 2)
    s = 0.88 + 0.16 * soft + 0.12 * (fine - 0.5)
    return s[..., None]


# ------------------------------------------------------------------ glows

@lru_cache(maxsize=64)
def glow_sprite(radius, color, intensity=1.0):
    """RGB sprite of a soft radial light (black = no light), for additive blending."""
    r = max(4, int(radius))
    y, x = np.mgrid[-r:r, -r:r].astype(np.float32)
    d = np.sqrt(x ** 2 + y ** 2) / r
    a = np.clip(1 - d, 0, 1) ** 2.2 * intensity
    rgb = (np.array(color, np.float32)[None, None, :] * a[..., None])
    return np.clip(rgb, 0, 255)


def add_glow(arr, cx, cy, radius, color, intensity=1.0):
    """Additively blend a glow into float array arr (H,W,3) in place."""
    spr = glow_sprite(int(radius), tuple(color), round(float(intensity), 2))
    r = spr.shape[0] // 2
    H, W = arr.shape[:2]
    x0, y0 = int(cx) - r, int(cy) - r
    sx0, sy0 = max(0, -x0), max(0, -y0)
    x0c, y0c = max(0, x0), max(0, y0)
    x1c, y1c = min(W, x0 + 2 * r), min(H, y0 + 2 * r)
    if x1c <= x0c or y1c <= y0c:
        return
    arr[y0c:y1c, x0c:x1c] += spr[sy0:sy0 + (y1c - y0c), sx0:sx0 + (x1c - x0c)]


def soft_shadow(w, h):
    img = Image.new("L", (int(w * 2), int(h * 4)), 0)
    ImageDraw.Draw(img).ellipse([w * 0.5, h * 1.5, w * 1.5, h * 2.5], fill=120)
    return img.filter(ImageFilter.GaussianBlur(h * 0.6))


# ------------------------------------------------------------------ post

def post_process(frame, t, frame_idx, letterbox=True, fog=0.0):
    """frame: PIL RGB at output size -> PIL RGB with paper, grain, fog, vignette, bars."""
    W, H = frame.size
    a = np.asarray(frame, np.float32)
    if fog > 0:
        ft = fog_texture(W, H)
        off = int((t * W * 0.015) % W)
        f = ft[:, off:off + W][..., None] * fog
        fog_col = np.array([150, 140, 170], np.float32)
        a = a * (1 - f * 0.55) + fog_col * f * 0.55
    a *= paper_texture(W, H)
    a *= vignette(W, H)
    a += grain_bank(W, H)[(frame_idx // 2) % 6]
    if letterbox:
        bar = int(H * 0.055)
        a[:bar] = 0
        a[H - bar:] = 0
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def wobbly_line(draw, pts, fill, width, seed=0, amp=1.0):
    """Hand-drawn looking polyline with tiny per-vertex jitter."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        n = max(2, int(math.hypot(x1 - x0, y1 - y0) / 30))
        for k in range(n):
            u = k / n
            out.append((x0 + (x1 - x0) * u + rng.normal(0, amp * 0.5),
                        y0 + (y1 - y0) * u + rng.normal(0, amp * 0.5)))
    out.append(pts[-1])
    draw.line(out, fill=fill, width=int(width), joint="curve")
