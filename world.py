"""Sets (painted backgrounds) and props for the storybook renderer."""

import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from style import INK, WARM, add_glow, hex_rgb, mix, shade, value_noise, wobbly_line

# ====================================================================== props
# Each prop draw fn: (d, x, y, s, t, color, spec, part) -> lights
#   x, y: anchor in px (floor props: bottom-centre; others: centre)
#   s: size in px (prop height), part: "static" or "dynamic"
# Lights: (x, y, radius, rgb, intensity)

def _ow(s):
    return max(2, int(s * 0.018))


def p_big_clock(d, x, y, s, t, c, spec, part):
    r = s / 2
    face = c or (232, 196, 128)
    if part == "static":
        d.ellipse([x - r * 1.06, y - r * 1.06, x + r * 1.06, y + r * 1.06], fill=shade(face, 0.45))
        d.ellipse([x - r, y - r, x + r, y + r], fill=face, outline=INK, width=_ow(s) + 1)
        for rr in (0.62, 0.3):
            d.ellipse([x - r * rr, y - r * rr, x + r * rr, y + r * rr], outline=shade(face, 0.55), width=max(1, _ow(s) // 2))
        for i in range(60):
            a = i / 60 * 2 * math.pi
            r0 = r * (0.86 if i % 5 == 0 else 0.92)
            d.line([x + math.cos(a) * r0, y + math.sin(a) * r0, x + math.cos(a) * r * 0.97, y + math.sin(a) * r * 0.97],
                   fill=shade(face, 0.4), width=max(1, _ow(s) // (1 if i % 5 == 0 else 2)))
        for i in range(12):
            a = i / 12 * 2 * math.pi
            d.line([x + math.cos(a) * r * 0.3, y + math.sin(a) * r * 0.3, x + math.cos(a) * r * 0.86,
                    y + math.sin(a) * r * 0.86], fill=shade(face, 0.6), width=max(1, _ow(s) // 2))
        return [(x, y, r * 1.25, (255, 190, 110), 0.5), (x, y, r * 2.2, (255, 170, 90), 0.18)]
    speed = float(spec.get("speed", 1.0))
    base = float(spec.get("hour", 10.1))
    m = (base % 1) * 2 * math.pi + t * 0.5 * speed
    h = base / 12 * 2 * math.pi + t * 0.5 * speed / 12
    for ang, ln, w in ((h, 0.45, 2.2), (m, 0.72, 1.4)):
        a = ang - math.pi / 2
        d.line([x, y, x + math.cos(a) * r * ln, y + math.sin(a) * r * ln], fill=(90, 70, 60), width=int(_ow(s) * w))
    d.ellipse([x - r * 0.04, y - r * 0.04, x + r * 0.04, y + r * 0.04], fill=(90, 70, 60))
    return []


def p_wall_clock(d, x, y, s, t, c, spec, part):
    return p_big_clock(d, x, y, s, t, c or (240, 232, 210), dict(spec, speed=spec.get("speed", 4)), part)


def p_pendulum(d, x, y, s, t, c, spec, part):
    if part == "static":
        d.rectangle([x - s * 0.04, y - s * 0.02, x + s * 0.04, y + s * 0.03], fill=(80, 65, 50), outline=INK)
        return []
    period = float(spec.get("period", 2.0))
    a = 0.22 * math.sin(t * 2 * math.pi / period)
    bx, by = x + math.sin(a) * s, y + math.cos(a) * s
    d.line([x, y, bx, by], fill=(110, 90, 60), width=max(3, int(s * 0.022)))
    d.line([x, y, bx, by], fill=INK, width=1)
    r = s * 0.11
    d.ellipse([bx - r, by - r, bx + r, by + r], fill=c or (150, 130, 70), outline=INK, width=_ow(s))
    d.ellipse([bx - r * 0.45, by - r * 0.55, bx + r * 0.05, by - r * 0.05], outline=(200, 185, 120), width=max(1, _ow(s) // 2))
    return []


def p_gear(d, x, y, s, t, c, spec, part):
    if part == "static":
        return []
    col = c or (128, 112, 80)
    r = s / 2
    teeth = max(8, int(s / 18))
    rot = t * float(spec.get("speed", 0.4)) * (1 if int(x) % 2 else -1)
    pts = []
    for i in range(teeth * 4):
        a = rot + i / (teeth * 4) * 2 * math.pi
        rr = r if (i % 4) in (1, 2) else r * 0.84
        pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr))
    d.polygon(pts, fill=col, outline=INK)
    d.ellipse([x - r * 0.62, y - r * 0.62, x + r * 0.62, y + r * 0.62], outline=shade(col, 0.6), width=_ow(s))
    for k in range(4):
        a = rot + k * math.pi / 2
        d.line([x, y, x + math.cos(a) * r * 0.62, y + math.sin(a) * r * 0.62], fill=shade(col, 0.6), width=_ow(s))
    d.ellipse([x - r * 0.12, y - r * 0.12, x + r * 0.12, y + r * 0.12], fill=shade(col, 0.5))
    return []


def p_table(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (112, 82, 58)
    w = s * 2.2
    d.rectangle([x - w / 2, y - s, x + w / 2, y - s * 0.9], fill=col, outline=INK, width=_ow(s))
    for lx in (x - w / 2 + s * 0.08, x + w / 2 - s * 0.14):
        d.rectangle([lx, y - s * 0.9, lx + s * 0.06, y], fill=shade(col, 0.8), outline=INK, width=max(1, _ow(s) // 2))
    return []


def p_stool(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (112, 82, 58)
    d.rectangle([x - s * 0.5, y - s, x + s * 0.5, y - s * 0.86], fill=col, outline=INK, width=_ow(s))
    for lx in (-0.42, 0.32):
        d.rectangle([x + lx * s, y - s * 0.86, x + (lx + 0.1) * s, y], fill=shade(col, 0.8), outline=INK, width=1)
    return []


def p_chair(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (112, 82, 58)
    d.rectangle([x - s * 0.25, y - s * 0.5, x + s * 0.25, y - s * 0.44], fill=col, outline=INK, width=_ow(s))
    d.rectangle([x + s * 0.2, y - s, x + s * 0.26, y - s * 0.44], fill=col, outline=INK, width=1)
    for lx in (-0.22, 0.18):
        d.rectangle([x + lx * s, y - s * 0.44, x + (lx + 0.05) * s, y], fill=shade(col, 0.8), outline=INK, width=1)
    return []


def p_lantern(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    w = s * 0.32
    d.rectangle([x - w, y - s * 0.8, x + w, y - s * 0.1], fill=(255, 228, 160), outline=INK, width=_ow(s))
    d.rectangle([x - w * 1.2, y - s * 0.1, x + w * 1.2, y], fill=(70, 60, 50), outline=INK, width=1)
    d.rectangle([x - w * 1.1, y - s * 0.9, x + w * 1.1, y - s * 0.8], fill=(70, 60, 50), outline=INK, width=1)
    d.arc([x - w * 0.7, y - s * 1.15, x + w * 0.7, y - s * 0.75], 180, 360, fill=INK, width=max(1, _ow(s)))
    flick = 0.85 + 0.15 * math.sin(t * 13 + x) * math.sin(t * 4.1)
    return [(x, y - s * 0.45, s * 5.5, WARM, 0.6 * flick)]


def p_candle(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    w = s * 0.16
    d.rectangle([x - w, y - s * 0.7, x + w, y], fill=(240, 230, 205), outline=INK, width=1)
    fl = 1 + 0.15 * math.sin(t * 19 + x)
    d.ellipse([x - w * 0.6, y - s * (0.7 + 0.3 * fl), x + w * 0.6, y - s * 0.7], fill=(255, 210, 110))
    return [(x, y - s * 0.85, s * 6, WARM, 0.5 * (0.85 + 0.15 * math.sin(t * 11 + x)))]


def p_lamp(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    d.rectangle([x - s * 0.2, y - s * 0.05, x + s * 0.2, y], fill=(60, 50, 45))
    d.line([x, y, x, y - s * 0.7], fill=(60, 50, 45), width=max(2, int(s * 0.04)))
    d.polygon([(x - s * 0.3, y - s * 0.6), (x - s * 0.15, y - s), (x + s * 0.15, y - s), (x + s * 0.3, y - s * 0.6)],
              fill=c or (240, 200, 130), outline=INK)
    return [(x, y - s * 0.7, s * 4.5, WARM, 0.6)]


def p_window(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (190, 205, 240)
    w = s * 0.28
    d.rectangle([x - w, y - s * 0.3, x + w, y + s * 0.5], fill=col, outline=INK, width=_ow(s))
    d.pieslice([x - w, y - s * 0.3 - w, x + w, y - s * 0.3 + w], 180, 360, fill=col, outline=INK, width=_ow(s))
    d.rectangle([x - w + 2, y - s * 0.31, x + w - 2, y - s * 0.28], fill=col)
    return [(x, y, s * 2.2, col, 0.35)]


def p_door(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (100, 70, 50)
    w = s * 0.25
    d.rectangle([x - w, y - s, x + w, y], fill=col, outline=INK, width=_ow(s))
    d.rectangle([x - w * 0.75, y - s * 0.9, x + w * 0.75, y - s * 0.55], outline=shade(col, 0.7), width=_ow(s))
    d.rectangle([x - w * 0.75, y - s * 0.45, x + w * 0.75, y - s * 0.1], outline=shade(col, 0.7), width=_ow(s))
    d.ellipse([x + w * 0.55, y - s * 0.52, x + w * 0.75, y - s * 0.46], fill=(220, 180, 90))
    return []


def p_bookshelf(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (100, 72, 52)
    w = s * 0.4
    d.rectangle([x - w, y - s, x + w, y], fill=shade(col, 0.6), outline=INK, width=_ow(s))
    rng = random.Random(int(x))
    for k in range(4):
        sy = y - s + s * 0.04 + k * s * 0.24
        bx = x - w + s * 0.04
        while bx < x + w - s * 0.08:
            bw = s * rng.uniform(0.04, 0.07)
            bh = s * rng.uniform(0.14, 0.19)
            d.rectangle([bx, sy + s * 0.2 - bh, bx + bw, sy + s * 0.2],
                        fill=rng.choice([(150, 70, 60), (70, 100, 120), (180, 150, 90), (90, 120, 80), (120, 90, 140)]))
            bx += bw + 1
        d.rectangle([x - w, sy + s * 0.2, x + w, sy + s * 0.225], fill=col)
    return []


def p_books(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    cols = [(150, 70, 60), (70, 110, 130), (190, 160, 100)]
    for i, col in enumerate(cols):
        h = s / 3
        d.rectangle([x - s * 0.6 + i * s * 0.05, y - h * (i + 1), x + s * 0.6 - i * s * 0.08, y - h * i], fill=col, outline=INK, width=1)
    return []


def p_plant(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    d.polygon([(x - s * 0.22, y - s * 0.35), (x + s * 0.22, y - s * 0.35), (x + s * 0.17, y), (x - s * 0.17, y)],
              fill=(170, 90, 60), outline=INK)
    col = c or (80, 130, 80)
    for k in range(6):
        a = -math.pi / 2 + (k - 2.5) * 0.35 + 0.04 * math.sin(t * 1.3 + k)
        ex, ey = x + math.cos(a) * s * 0.65, y - s * 0.35 + math.sin(a) * s * 0.65
        d.line([x, y - s * 0.35, ex, ey], fill=shade(col, 0.8), width=max(2, int(s * 0.03)))
        d.ellipse([ex - s * 0.09, ey - s * 0.05, ex + s * 0.09, ey + s * 0.05], fill=col)
    return []


def p_box(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (170, 130, 85)
    d.rectangle([x - s * 0.55, y - s, x + s * 0.55, y], fill=col, outline=INK, width=_ow(s))
    d.line([x - s * 0.55, y - s * 0.75, x + s * 0.55, y - s * 0.75], fill=shade(col, 0.7), width=_ow(s))
    return []


def p_bed(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (120, 140, 190)
    d.rectangle([x - s * 1.2, y - s * 0.55, x + s * 1.2, y - s * 0.15], fill=col, outline=INK, width=_ow(s))
    d.rectangle([x - s * 1.25, y - s, x - s * 1.1, y], fill=(110, 80, 55), outline=INK, width=1)
    d.rectangle([x + s * 1.1, y - s * 0.75, x + s * 1.25, y], fill=(110, 80, 55), outline=INK, width=1)
    d.ellipse([x - s * 1.08, y - s * 0.75, x - s * 0.55, y - s * 0.5], fill=(235, 230, 220), outline=INK)
    return []


def p_sign(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    from style import font
    col = c or (190, 160, 110)
    d.rectangle([x - s * 0.04, y - s * 0.6, x + s * 0.04, y], fill=(100, 75, 55))
    d.rectangle([x - s * 0.55, y - s, x + s * 0.55, y - s * 0.55], fill=col, outline=INK, width=_ow(s))
    txt = str(spec.get("text", ""))[:18]
    if txt:
        f = font(s * 0.22, "bold")
        bw = d.textlength(txt, font=f)
        d.text((x - bw / 2, y - s * 0.95), txt, font=f, fill=INK)
    return []


def p_fence(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (120, 95, 70)
    for k in range(-3, 4):
        px = x + k * s * 0.4
        d.polygon([(px - s * 0.08, y), (px - s * 0.08, y - s * 0.85), (px, y - s), (px + s * 0.08, y - s * 0.85), (px + s * 0.08, y)],
                  fill=col, outline=INK)
    d.rectangle([x - s * 1.3, y - s * 0.7, x + s * 1.3, y - s * 0.6], fill=shade(col, 0.85))
    return []


def p_tree(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    col = c or (58, 92, 78)
    d.polygon([(x - s * 0.05, y), (x - s * 0.035, y - s * 0.5), (x + s * 0.035, y - s * 0.5), (x + s * 0.05, y)],
              fill=(80, 60, 50), outline=INK)
    sway = math.sin(t * 0.9 + x) * s * 0.012
    for ox, oy, r, f in ((0, -0.72, 0.24, 1.0), (-0.17, -0.55, 0.19, 0.9), (0.17, -0.56, 0.2, 0.95), (0.02, -0.5, 0.18, 0.85)):
        cx, cy = x + ox * s + sway, y + oy * s
        d.ellipse([cx - r * s, cy - r * s, cx + r * s, cy + r * s], fill=shade(col, f), outline=shade(col, 0.6))
    return []


def p_bush(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (60, 95, 75)
    for ox, r in ((-0.35, 0.35), (0, 0.5), (0.35, 0.38)):
        d.ellipse([x + ox * s - r * s, y - r * s * 1.6, x + ox * s + r * s, y], fill=col, outline=shade(col, 0.6))
    return []


def p_house(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (120, 105, 130)
    w = s * 0.45
    d.rectangle([x - w, y - s * 0.6, x + w, y], fill=col, outline=INK, width=_ow(s))
    d.polygon([(x - w * 1.15, y - s * 0.58), (x, y - s), (x + w * 1.15, y - s * 0.58)], fill=shade(col, 0.7), outline=INK)
    lights = []
    for wx in (-0.5, 0.5):
        cx, cy = x + wx * w, y - s * 0.35
        d.rectangle([cx - s * 0.08, cy - s * 0.08, cx + s * 0.08, cy + s * 0.08], fill=(255, 205, 120), outline=INK)
        lights.append((cx, cy, s * 0.5, WARM, 0.4))
    d.rectangle([x - s * 0.07, y - s * 0.22, x + s * 0.07, y], fill=(80, 60, 50), outline=INK)
    return lights


def p_tower(d, x, y, s, t, c, spec, part):
    col = c or (130, 120, 110)
    w = s * 0.075
    cy = y - s * 0.72
    cr = w * 0.85
    if part == "static":
        d.rectangle([x - w, y - s * 0.8, x + w, y], fill=col, outline=INK, width=_ow(s) // 2 + 1)
        for k in range(10):
            ly = y - s * 0.05 - k * s * 0.07
            d.line([x - w, ly, x + w, ly], fill=shade(col, 0.8), width=1)
        d.rectangle([x - w * 1.15, y - s * 0.84, x + w * 1.15, y - s * 0.6], fill=shade(col, 1.05), outline=INK, width=_ow(s) // 2 + 1)
        d.polygon([(x - w * 1.1, y - s * 0.84), (x, y - s), (x + w * 1.1, y - s * 0.84)], fill=shade(col, 0.75), outline=INK)
        d.rectangle([x - w * 0.9, y - s * 0.89, x + w * 0.9, y - s * 0.85], fill=shade(col, 0.6))
        d.ellipse([x - cr, cy - cr, x + cr, cy + cr], fill=(250, 228, 170), outline=INK, width=max(1, _ow(s) // 2))
        d.rectangle([x - w * 0.22, y - s * 0.07, x + w * 0.22, y], fill=(60, 50, 50))
        return [(x, cy, cr * 4.5, (255, 205, 130), 0.55)]
    m = t * 0.4
    for ang, ln in ((m / 12 + 5, 0.5), (m, 0.8)):
        d.line([x, cy, x + math.sin(ang) * cr * ln, cy - math.cos(ang) * cr * ln], fill=(80, 60, 50), width=max(1, int(cr * 0.1)))
    return []


def p_mountain(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (50, 54, 104)
    d.polygon([(x - s * 1.4, y), (x - s * 0.3, y - s * 0.9), (x, y - s), (x + s * 0.4, y - s * 0.75), (x + s * 1.5, y)], fill=col)
    return []


def p_moon(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    r = s / 2
    col = c or (238, 236, 220)
    d.ellipse([x - r, y - r, x + r, y + r], fill=col)
    return [(x, y, r * 6, (180, 190, 240), 0.35)]


def p_sun(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    r = s / 2
    d.ellipse([x - r, y - r, x + r, y + r], fill=c or (255, 220, 140))
    return [(x, y, r * 7, (255, 200, 120), 0.5)]


def p_stars(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    rng = random.Random(7)
    for _ in range(40):
        sx, sy = x + rng.uniform(-1, 1) * s * 2, y + rng.uniform(-1, 1) * s * 0.6
        b = 0.5 + 0.5 * math.sin(t * rng.uniform(1, 3) + rng.uniform(0, 6))
        r = s * 0.008 * (1 + b)
        v = int(170 + 85 * b)
        d.ellipse([sx - r, sy - r, sx + r, sy + r], fill=(v, v, min(255, v + 10)))
    return []


def p_cloud(d, x, y, s, t, c, spec, part):
    if part != "dynamic":
        return []
    col = c or (90, 92, 150)
    x = x + t * s * 0.05
    for ox, oy, r in ((-0.35, 0.05, 0.22), (-0.1, -0.08, 0.3), (0.2, -0.04, 0.26), (0.42, 0.06, 0.18)):
        d.ellipse([x + (ox - r) * s, y + (oy - r * 0.8) * s, x + (ox + r) * s, y + (oy + r * 0.8) * s], fill=col)
    return []


def p_streetlamp(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    d.rectangle([x - s * 0.02, y - s, x + s * 0.02, y], fill=(50, 48, 60))
    d.polygon([(x - s * 0.08, y - s), (x + s * 0.08, y - s), (x + s * 0.05, y - s * 1.1), (x - s * 0.05, y - s * 1.1)],
              fill=(255, 220, 150), outline=INK)
    return [(x, y - s * 1.02, s * 0.9, WARM, 0.55)]


def p_coins(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (200, 120, 70)
    n = int(spec.get("count", 6))
    h = s / max(1, n)
    for k in range(n):
        cy = y - k * h
        d.ellipse([x - s * 0.5, cy - h * 1.2, x + s * 0.5, cy], fill=shade(col, 0.9 + 0.1 * (k % 2)), outline=shade(col, 0.55))
    return []


def p_cup(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    col = c or (90, 150, 160)
    d.rectangle([x - s * 0.4, y - s, x + s * 0.4, y], fill=col, outline=INK, width=_ow(s))
    d.arc([x + s * 0.25, y - s * 0.8, x + s * 0.7, y - s * 0.3], 270, 90, fill=INK, width=_ow(s))
    return []


def p_laptop(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    d.polygon([(x - s * 0.6, y), (x + s * 0.6, y), (x + s * 0.5, y - s * 0.08), (x - s * 0.5, y - s * 0.08)], fill=(90, 90, 100), outline=INK)
    d.rectangle([x - s * 0.45, y - s * 0.75, x + s * 0.45, y - s * 0.1], fill=(170, 210, 240), outline=INK, width=_ow(s))
    return [(x, y - s * 0.4, s * 2.0, (150, 200, 255), 0.4)]


def p_picture(d, x, y, s, t, c, spec, part):
    if part != "static":
        return []
    d.rectangle([x - s * 0.6, y - s / 2, x + s * 0.6, y + s / 2], fill=(150, 110, 70), outline=INK, width=_ow(s))
    d.rectangle([x - s * 0.5, y - s * 0.4, x + s * 0.5, y + s * 0.4], fill=c or (120, 150, 170))
    d.polygon([(x - s * 0.5, y + s * 0.4), (x - s * 0.1, y - s * 0.1), (x + s * 0.2, y + s * 0.2), (x + s * 0.5, y - s * 0.05), (x + s * 0.5, y + s * 0.4)], fill=(90, 120, 90))
    return []


# ---------------------------------------------------------------- game-ish props

def _rotpts(pts, cx, cy, ang):
    c, s_ = math.cos(ang), math.sin(ang)
    return [(cx + (x - cx) * c - (y - cy) * s_, cy + (x - cx) * s_ + (y - cy) * c) for x, y in pts]


def p_zipline(d, x, y, s, t, c, spec, part):
    """Cable from (x, y) to (to_x, to_y); characters can launch onto it and ride it."""
    if part != "static":
        return []
    sc = spec["_scene"]
    x0, x1 = sc.cable_ends(spec)
    pts = [(u * sc.W, sc.cable_y(u) * sc.H) for u in np.linspace(min(x0, x1), max(x0, x1), 40)]
    w = max(2, int(sc.U * 0.007))
    d.line(pts, fill=(30, 26, 40), width=w + 2)
    d.line(pts, fill=(150, 160, 190), width=max(1, w // 2))
    for ex in (x0, x1):
        if 0.03 < ex < 0.97:
            px, py = ex * sc.W, sc.cable_y(ex) * sc.H
            fy = sc.floor_y(ex) * sc.H
            d.rectangle([px - w * 2, py - w * 3, px + w * 2, fy], fill=(60, 54, 70), outline=INK)
    return [(pts[len(pts) // 2][0], pts[len(pts) // 2][1], sc.U * 0.2, (140, 170, 255), 0.12)]


def p_walker(d, x, y, s, t, c, spec, part):
    """A giant stone-and-brass guardian colossus. collapse_at (s) topples it."""
    if part != "dynamic":
        return []
    stone = c or (92, 88, 112)
    trim = (140, 112, 78)
    ca = spec.get("collapse_at")
    k = 0.0 if ca is None or ca < 0 else min(1.0, max(0.0, (t - ca) / 1.3))
    k = k * k * (3 - 2 * k)
    ang = 0.75 * k
    sink = s * 0.12 * k
    bob = math.sin(t * 1.2) * s * 0.006 * (1 - k)
    cx, base = x, y + sink

    def P(pts):
        return _rotpts([(cx + px * s, base + py * s + bob) for px, py in pts], cx, base, ang)

    shapes = [
        ([(-0.2, 0), (-0.2, -0.38), (-0.07, -0.38), (-0.07, 0)], shade(stone, 0.8)),   # legs
        ([(0.07, 0), (0.07, -0.38), (0.2, -0.38), (0.2, 0)], shade(stone, 0.8)),
        ([(-0.3, -0.36), (-0.34, -0.78), (0.34, -0.78), (0.3, -0.36)], stone),         # torso
        ([(-0.45, -0.8), (-0.3, -0.86), (-0.28, -0.7), (-0.44, -0.66)], trim),          # shoulders
        ([(0.45, -0.8), (0.3, -0.86), (0.28, -0.7), (0.44, -0.66)], trim),
        ([(-0.44, -0.68), (-0.48, -0.32), (-0.36, -0.3), (-0.33, -0.68)], shade(stone, 0.9)),  # arms
        ([(0.44, -0.68), (0.48, -0.32), (0.36, -0.3), (0.33, -0.68)], shade(stone, 0.9)),
        ([(-0.13, -0.78), (-0.12, -0.98), (0.12, -0.98), (0.13, -0.78)], shade(stone, 1.1)),   # head
        ([(-0.32, -0.5), (0.32, -0.5), (0.3, -0.46), (-0.3, -0.46)], trim),             # belt
    ]
    for pts, col in shapes:
        d.polygon(P(pts), fill=col, outline=INK)
    pulse = (0.75 + 0.25 * math.sin(t * 3)) * (1 - k)
    core = P([(0, -0.62)])[0]
    eye = P([(0, -0.88)])[0]
    r = s * 0.06
    glow_col = (255, 170, 80)
    d.ellipse([core[0] - r, core[1] - r, core[0] + r, core[1] + r], fill=mix((60, 50, 50), glow_col, pulse), outline=INK)
    d.rectangle([eye[0] - s * 0.07, eye[1] - s * 0.015, eye[0] + s * 0.07, eye[1] + s * 0.015], fill=mix((50, 40, 40), glow_col, pulse))
    lights = [(core[0], core[1], s * 0.5, glow_col, 0.5 * pulse), (eye[0], eye[1], s * 0.25, glow_col, 0.3 * pulse)]
    if 0 < k < 1:  # dust as it falls
        for i in range(8):
            a = i / 8 * math.pi
            rr = s * (0.2 + 0.5 * k)
            px, py = cx + math.cos(a) * rr * (1 if i % 2 else -1), y - math.sin(a) * rr * 0.25
            dr = s * 0.08 * (1 - k * 0.5)
            d.ellipse([px - dr, py - dr, px + dr, py + dr], fill=(120, 110, 130, int(160 * (1 - k))))
    return lights


def p_troopers(d, x, y, s, t, c, spec, part):
    """A squad of small lane soldiers marching (speed in widths/s); die_at knocks them over."""
    if part != "dynamic":
        return []
    sc = spec["_scene"]
    col = c or (90, 120, 170)
    n = int(spec.get("count") or 3)
    speed = float(spec.get("speed") or -0.04)
    die = spec.get("die_at")
    lights = []
    for i in range(n):
        xn = x / sc.W + i * 0.09 * (1 if speed < 0 else -1) * sc.U / sc.W + speed * min(t, die if die is not None and die >= 0 else t)
        px, py = xn * sc.W, sc.floor_y(xn) * sc.H
        dead = die is not None and die >= 0 and t >= die + i * 0.05
        k = min(1.0, (t - die - i * 0.05) / 0.35) if dead else 0.0
        step = math.sin(t * 9 + i) * (1 - k)
        h = s
        pts_body = [(px - h * 0.12, py - h * 0.35), (px + h * 0.12, py - h * 0.35), (px + h * 0.1, py - h * 0.75), (px - h * 0.1, py - h * 0.75)]
        legs = [[(px - h * 0.05, py - h * 0.36), (px - h * 0.05 + step * h * 0.08, py)],
                [(px + h * 0.05, py - h * 0.36), (px + h * 0.05 - step * h * 0.08, py)]]
        head = (px, py - h * 0.86)
        ang = (-1 if speed < 0 else 1) * -1.45 * k
        rot = lambda P: _rotpts(P, px, py, ang)
        alpha = int(255 * (1 - 0.5 * k))
        for lg in legs:
            d.line(rot(lg), fill=shade(col, 0.6) + (alpha,), width=max(2, int(h * 0.07)))
        d.polygon(rot(pts_body), fill=col + (alpha,), outline=INK)
        hx, hy = rot([head])[0]
        r = h * 0.12
        d.ellipse([hx - r, hy - r, hx + r, hy + r], fill=shade(col, 0.8) + (alpha,), outline=INK)
        vis = (120, 230, 255) if not dead else (60, 60, 70)
        d.rectangle([hx - r * 0.8, hy - r * 0.2, hx + r * 0.8, hy + r * 0.25], fill=vis + (alpha,))
        if not dead:
            lights.append((hx, hy, h * 0.3, vis, 0.25))
    return lights


def p_urn(d, x, y, s, t, c, spec, part):
    """The glowing soul urn on a pedestal, with souls drifting up."""
    if part != "dynamic":
        return []
    soul = c or (110, 230, 255)
    w = s * 0.32
    d.rectangle([x - w * 0.9, y - s * 0.25, x + w * 0.9, y], fill=(80, 74, 92), outline=INK)
    d.rectangle([x - w * 1.05, y - s * 0.29, x + w * 1.05, y - s * 0.25], fill=(100, 92, 110), outline=INK)
    by = y - s * 0.29
    body = [(x - w * 0.35, by), (x - w * 0.75, by - s * 0.25), (x - w * 0.6, by - s * 0.5), (x - w * 0.3, by - s * 0.6),
            (x + w * 0.3, by - s * 0.6), (x + w * 0.6, by - s * 0.5), (x + w * 0.75, by - s * 0.25), (x + w * 0.35, by)]
    d.polygon(body, fill=(70, 120, 140), outline=INK)
    d.line([(x - w * 0.7, by - s * 0.3), (x + w * 0.7, by - s * 0.3)], fill=(200, 170, 90), width=max(2, int(s * 0.03)))
    d.ellipse([x - w * 0.32, by - s * 0.66, x + w * 0.32, by - s * 0.56], fill=soul, outline=INK)
    rng = random.Random(3)
    for i in range(7):
        ph = (t * 0.35 + rng.random()) % 1
        px = x + math.sin(t * 2 + i * 1.7) * w * 0.4
        py = by - s * 0.62 - ph * s * 0.7
        r = s * 0.035 * (1 - ph * 0.5)
        d.ellipse([px - r, py - r, px + r, py + r], fill=soul + (int(220 * (1 - ph)),))
    return [(x, by - s * 0.6, s * 1.4, soul, 0.45 + 0.1 * math.sin(t * 3))]


PROPS = {
    # kind: (fn, anchor, default size as fraction of world height)
    "big_clock": (p_big_clock, "center", 0.55), "wall_clock": (p_wall_clock, "center", 0.12),
    "pendulum": (p_pendulum, "top", 0.6), "gear": (p_gear, "center", 0.14),
    "table": (p_table, "floor", 0.13), "stool": (p_stool, "floor", 0.08), "chair": (p_chair, "floor", 0.25),
    "lantern": (p_lantern, "floor", 0.06), "candle": (p_candle, "floor", 0.05), "lamp": (p_lamp, "floor", 0.1),
    "window": (p_window, "center", 0.2), "door": (p_door, "floor", 0.42), "bookshelf": (p_bookshelf, "floor", 0.45),
    "books": (p_books, "floor", 0.05), "plant": (p_plant, "floor", 0.18), "box": (p_box, "floor", 0.1),
    "bed": (p_bed, "floor", 0.18), "sign": (p_sign, "floor", 0.2), "fence": (p_fence, "floor", 0.12),
    "tree": (p_tree, "floor", 0.5), "bush": (p_bush, "floor", 0.1), "house": (p_house, "floor", 0.4),
    "tower": (p_tower, "floor", 0.85), "mountain": (p_mountain, "floor", 0.35), "moon": (p_moon, "center", 0.06),
    "sun": (p_sun, "center", 0.1), "stars": (p_stars, "center", 0.5), "cloud": (p_cloud, "center", 0.15),
    "streetlamp": (p_streetlamp, "floor", 0.45), "coins": (p_coins, "floor", 0.06), "cup": (p_cup, "floor", 0.04),
    "laptop": (p_laptop, "floor", 0.07), "picture": (p_picture, "center", 0.14),
    "zipline": (p_zipline, "center", 0.0), "walker": (p_walker, "floor", 0.8),
    "troopers": (p_troopers, "floor", 0.13), "urn": (p_urn, "floor", 0.22),
}


# ====================================================================== sets

def gradient(W, H, stops):
    """stops: [(pos, rgb)...] vertical gradient."""
    ys = np.linspace(0, 1, H, dtype=np.float32)
    out = np.zeros((H, 3), np.float32)
    for c in range(3):
        out[:, c] = np.interp(ys, [p for p, _ in stops], [col[c] for _, col in stops])
    return Image.fromarray(np.repeat(out[:, None, :], W, axis=1).astype(np.uint8))


def skyline(d, W, H, base_y, col, win_col, seed, height=0.18, lit=0.25, lights=None, scale=1.0):
    rng = random.Random(seed)
    x = -20
    while x < W:
        U = min(W, H)
        bw = rng.uniform(0.07, 0.16) * U * scale
        bh = rng.uniform(0.3, 1.0) * height * H
        top = base_y - bh
        d.rectangle([x, top, x + bw, base_y], fill=col)
        if rng.random() < 0.3:
            d.polygon([(x, top), (x + bw / 2, top - bh * 0.15), (x + bw, top)], fill=col)
        ww = max(3, U * 0.0107 * scale)
        for wy in np.arange(top + ww * 2, base_y - ww * 2, ww * 3):
            for wx in np.arange(x + ww, x + bw - ww * 1.5, ww * 2.6):
                if rng.random() < lit:
                    d.rectangle([wx, wy, wx + ww, wy + ww * 1.3], fill=win_col)
                    if lights is not None and rng.random() < 0.3:
                        lights.append((wx, wy, ww * 5, (255, 190, 110), 0.25))
        x += bw + rng.uniform(0, 0.018) * U


class Scene:
    """Static background + props + floor for one scene, at world resolution."""

    def __init__(self, spec, W, H, seed=0):
        self.spec = spec
        self.W, self.H = W, H
        self.U = min(W, H)  # sizes scale with the short side, so layouts work in 9:16 too
        self.set = spec.get("set", "interior")
        self.seed = seed
        self.floor = 0.82
        self.stairs = None
        self.fog = 0.0
        self.dust = False
        self.lights = []           # static lights (baked)
        self.dynamic_props = []
        self.front_props = []
        self.bg = self._paint_set()
        for i, p in enumerate(spec.get("props", [])):
            self._place_prop(p, i)
        self.bg = self._bake_lights(self.bg, self.lights)

    def has_cable(self):
        return any(p.get("kind") == "zipline" for p in self.spec.get("props", []))

    @staticmethod
    def cable_ends(z):
        return float(z.get("x", 0)), float(z["to_x"] if z.get("to_x") is not None else 1.0)

    def cable_y(self, x):
        z = next((p for p in self.spec.get("props", []) if p.get("kind") == "zipline"), None)
        if not z:
            return self.floor_y(x) - 0.3
        x0, x1 = self.cable_ends(z)
        y0 = float(z["y"] if z.get("y") is not None else 0.35)
        y1 = float(z.get("to_y") if z.get("to_y") is not None and z.get("to_y") >= 0 else y0)
        u = min(1, max(0, (x - x0) / (x1 - x0))) if x1 != x0 else 0
        return y0 + (y1 - y0) * u + 0.025 * 4 * u * (1 - u)

    def floor_y(self, x):
        if self.stairs:
            (x0, y0), (x1, y1) = self.stairs
            u = min(1, max(0, (x - x0) / (x1 - x0)))
            return y0 + (y1 - y0) * u
        return self.floor

    # ---------------------------------------------------------------- sets
    def _paint_set(self):
        W, H, s = self.W, self.H, self.set
        rng = random.Random(self.seed)
        if s in ("night_city", "dusk_city"):
            stops = ([(0, (22, 26, 66)), (0.6, (48, 52, 112)), (0.85, (70, 66, 130))] if s == "night_city" else
                     [(0, (34, 36, 96)), (0.45, (96, 78, 150)), (0.75, (196, 128, 150)), (0.86, (232, 168, 150))])
            img = gradient(W, H, stops)
            d = ImageDraw.Draw(img)
            self.floor = 0.88
            gy = H * self.floor
            hill = (40, 44, 96) if s == "night_city" else (88, 70, 120)
            pts = [(0, gy)] + [(x, gy - H * (0.12 + 0.06 * math.sin(x / W * 5 + self.seed))) for x in range(0, W + 40, 40)] + [(W, gy)]
            d.polygon(pts, fill=hill)
            skyline(d, W, H, gy, (44, 46, 94) if s == "night_city" else (80, 62, 112), (150, 130, 110), self.seed, 0.22, 0.12, scale=0.8)
            skyline(d, W, H, gy, (32, 32, 68) if s == "night_city" else (52, 40, 80), (255, 200, 110), self.seed + 1, 0.15, 0.3, self.lights)
            d.rectangle([0, gy, W, H], fill=(26, 26, 52))
            d.line([0, gy, W, gy], fill=(120, 120, 170), width=max(1, H // 400))
            self.fog = 0.25
        elif s in ("interior", "workshop", "interior_warm"):
            warm = s == "interior_warm"
            top, bot = ((150, 110, 90), (110, 78, 70)) if warm else ((62, 66, 134), (44, 46, 104))
            img = gradient(W, H, [(0, top), (0.82, bot), (1, shade(bot, 0.7))])
            d = ImageDraw.Draw(img, "RGBA")
            stain = shade(bot, 0.85) + (150,)
            pts = [(0, H * 0.75)] + [(x, H * (0.45 + 0.12 * math.sin(x / W * 4 + self.seed) + 0.05 * math.sin(x / W * 11)))
                                      for x in range(0, W + 40, 40)] + [(W, H * 0.82), (0, H * 0.82)]
            d.polygon(pts, fill=stain)
            for k in range(5):
                y = H * (0.5 + k * 0.065)
                d.line([W * 0.35, y, W, y], fill=shade(top, 1.15) + (60,), width=max(1, H // 500))
            self.floor = 0.82
            gy = H * self.floor
            d.rectangle([0, gy, W, H], fill=shade(bot, 0.75))
            d.line([0, gy, W, gy], fill=(170, 165, 190, 200), width=max(1, H // 350))
            if s == "workshop":
                d.rectangle([W * 0.42, 0, W, H * 0.055], fill=(70, 58, 52), outline=INK)
            self.fog, self.dust = 0.55, True
        elif s == "lane":
            # a night street lane between old buildings, occult-noir city
            img = gradient(W, H, [(0, (26, 20, 54)), (0.5, (62, 44, 96)), (0.8, (96, 62, 110))])
            d = ImageDraw.Draw(img)
            self.floor = 0.82
            gy = H * self.floor
            skyline(d, W, H, gy, (46, 36, 78), (170, 130, 120), self.seed, 0.42, 0.10, scale=1.0)
            skyline(d, W, H, gy, (36, 28, 58), (255, 196, 120), self.seed + 5, 0.26, 0.28, self.lights, scale=1.3)
            d.rectangle([0, gy, W, H], fill=(44, 36, 56))
            d.rectangle([0, gy, W, gy + max(3, H * 0.008)], fill=(90, 80, 104))
            for k in range(14):
                yy = gy + (H - gy) * (k / 14) ** 1.4
                d.line([0, yy, W, yy], fill=(54, 46, 66), width=1)
            for k in range(int(W / (self.U * 0.08)) + 1):
                xx = k * self.U * 0.08
                d.line([xx, gy, xx + (xx - W / 2) * 0.6, H], fill=(52, 44, 64), width=1)
            self.fog = 0.4
        elif s == "stairwell":
            img = gradient(W, H, [(0, (70, 64, 92)), (1, (88, 80, 104))])
            d = ImageDraw.Draw(img)
            bh = min(W, H) * 0.045
            for row in range(int(H / bh) + 1):
                y = row * bh
                d.line([0, y, W, y], fill=(60, 55, 80), width=max(1, H // 500))
                off = (row % 2) * bh
                for x in np.arange(-off, W, bh * 2):
                    d.line([x, y, x, y + bh], fill=(60, 55, 80), width=max(1, H // 500))
            rise = min(0.66, 0.37 * W / H)  # ~0.37 px of rise per px of run
            self.stairs = ((0.0, 1.0), (1.0, 1.0 - rise))
            xstep = min(W, H) * 0.066 / W
            pts = [(0, H)]
            x, y = 0.0, 1.0
            while x < 1.05:
                pts += [(x * W, y * H), ((x + xstep) * W, y * H)]
                x += xstep
                y -= rise * xstep
                pts.append((x * W, y * H))
            pts += [(W, H)]
            d.polygon(pts, fill=(118, 108, 128))
            d.line(pts[1:-1], fill=(80, 72, 96), width=max(1, H // 300))
            wy0, wy1 = (0.36, 0.44) if H > W else (0.16, 0.28)  # keep clear of phone captions
            wx0, wx1 = (0.1, 0.14) if H > W else (0.11, 0.13)
            self.lights.append((W * (wx0 + wx1) / 2, H * (wy0 + wy1) / 2, self.U * 0.25, (170, 180, 230), 0.3))
            d.rounded_rectangle([W * wx0, H * wy0, W * wx1, H * wy1], radius=W * 0.01, fill=(170, 185, 230), outline=INK)
            self.fog = 0.15
        elif s == "notebook":
            img = gradient(W, H, [(0, (40, 42, 96)), (1, (30, 30, 70))])
            d = ImageDraw.Draw(img)
            portrait = H > W
            if portrait:  # a single tall page on a phone
                x0, x1, y0, y1 = W * 0.06, W * 0.94, H * 0.2, H * 0.8
                mid = x1
            else:
                x0, x1, y0, y1 = W * 0.04, W * 0.92, H * 0.1, H * 0.95
                mid = (x0 + x1) / 2
            for side in ((0,) if portrait else (0, 1)):
                a, b = (x0, mid) if side == 0 else (mid, x1)
                pts = [(a, y0 + H * 0.01), (b, y0)]
                pts += [(b + (rng.uniform(-3, 3) if side else 0), y) for y in np.linspace(y0, y1, 30)]
                pts += [(b, y1), (a, y1 + H * 0.01)]
                d.polygon(pts, fill=(222, 210, 184), outline=(150, 135, 110))
                for ly in np.arange(y0 + self.U * 0.2, y1 - self.U * 0.04, self.U * 0.075):
                    d.line([a + W * 0.02, ly, b - W * 0.02, ly], fill=(205, 192, 168), width=1)
            if not portrait:
                d.line([mid, y0, mid, y1], fill=(120, 105, 85), width=max(2, W // 400))
            self.notebook_rect = (x0, y0, x1, y1)
        elif s in ("night_field", "day_field", "forest_night"):
            day = s == "day_field"
            stops = [(0, (128, 162, 200)), (0.7, (214, 210, 196))] if day else [(0, (22, 26, 66)), (0.75, (58, 60, 120))]
            img = gradient(W, H, stops)
            d = ImageDraw.Draw(img)
            self.floor = 0.84
            gy = H * self.floor
            layers = [(0.16, (100, 130, 96) if day else (40, 46, 90)), (0.08, (84, 120, 80) if day else (32, 40, 74))]
            for li, (amp, col) in enumerate(layers):
                pts = [(0, H)] + [(x, gy - H * amp * (0.5 + 0.5 * math.sin(x / W * (3 + li * 2) + self.seed + li)))
                                   for x in range(0, W + 40, 40)] + [(W, H)]
                d.polygon(pts, fill=col)
            if s == "forest_night":
                for k in range(26):
                    tx = rng.uniform(0, W)
                    th = H * rng.uniform(0.3, 0.6)
                    d.polygon([(tx - th * 0.18, gy), (tx, gy - th), (tx + th * 0.18, gy)], fill=(26, 34, 58))
            d.rectangle([0, gy, W, H], fill=(70, 104, 66) if day else (26, 34, 52))
            self.fog = 0.2 if day else 0.35
        elif s == "title":
            img = gradient(W, H, [(0, (26, 28, 78)), (1, (20, 22, 60))])
            blob = Image.new("L", (W, H), 0)
            bd = ImageDraw.Draw(blob)
            for k in range(7):
                cx, cy = W * rng.uniform(0.2, 0.8), H * rng.uniform(0.3, 0.7)
                r = min(W, H) * rng.uniform(0.25, 0.45)
                bd.ellipse([cx - r * 1.4, cy - r, cx + r * 1.4, cy + r], fill=110)
            blob = blob.filter(ImageFilter.GaussianBlur(H * 0.04))
            img = Image.composite(Image.new("RGB", (W, H), (46, 50, 128)), img, blob)
        else:  # "dark" / anything else
            img = gradient(W, H, [(0, (40, 42, 96)), (1, (28, 28, 66))])
        return img

    # ---------------------------------------------------------------- props
    def _place_prop(self, p, i):
        kind = p.get("kind")
        if kind not in PROPS:
            return
        fn, anchor, dsize = PROPS[kind]
        s = max(0.01, min(1.2, float(p.get("size") or dsize))) * self.U
        xn = float(p.get("x", 0.5))
        x = xn * self.W
        if anchor == "floor" and p.get("y") is None:
            y = self.floor_y(xn) * self.H
        else:
            y = float(p["y"] if p.get("y") is not None else 0.4) * self.H
        if p.get("on_table"):
            tables = [q for q in self.spec.get("props", []) if q.get("kind") == "table"]
            if tables:  # sit on the nearest table's actual top
                tb = min(tables, key=lambda q: abs(float(q.get("x", 0.5)) - xn))
                th = float(tb.get("size") or PROPS["table"][2])
                y = self.floor_y(float(tb.get("x", 0.5))) * self.H - th * self.U * 0.9
            else:
                y -= 0.13 * self.U * 0.9
        col = hex_rgb(p["color"]) if p.get("color") else None
        p = dict(p, _scene=self)
        entry = (fn, x, y, s, col, p)
        target = Image.new("RGBA", (2, 2)) if p.get("front") else self.bg
        self.lights += fn(ImageDraw.Draw(target, "RGBA"), x, y, s, 0.0, col, p, "static") or []
        if p.get("front"):
            self.front_props.append(entry)
        else:
            self.dynamic_props.append(entry)

    def _bake_lights(self, img, lights):
        if not lights:
            return img
        a = np.asarray(img, np.float32).copy()
        for (x, y, r, col, inten) in lights:
            add_glow(a, x, y, r, col, inten)
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

    def draw_dynamic(self, world, t, front=False):
        d = ImageDraw.Draw(world, "RGBA")
        lights = []
        for fn, x, y, s, col, p in (self.front_props if front else self.dynamic_props):
            if front:
                fn(d, x, y, s, t, col, p, "static")
            lights += fn(d, x, y, s, t, col, p, "dynamic") or []
        return lights
