"""Scene effects: bombs, bouncing bombs, mines, explosions, flashes.

A scene may carry "effects": [{type, start, end, x, y, to_x, to_y, size, bounces, count, explode}].
Coordinates are 0..1 of the world; y < 0 means "on the floor". size is a fraction of U.
draw_effects() paints them onto the world and returns (lights, flash, shake).
"""

import math
import random

from style import INK

FIRE = [(255, 248, 210), (255, 214, 110), (255, 150, 60), (220, 80, 40)]


def _ease(u):
    return u * u * (3 - 2 * u)


def _bomb(d, x, y, r, t, spin=0.0):
    d.ellipse([x - r, y - r, x + r, y + r], fill=(200, 50, 50), outline=INK, width=max(1, int(r * 0.12)))
    a = spin
    bx, by = math.cos(a + 1.2), math.sin(a + 1.2)
    d.line([(x - by * r * 0.95, y + bx * r * 0.95), (x + by * r * 0.95, y - bx * r * 0.95)],
           fill=(240, 200, 90), width=max(1, int(r * 0.25)))
    d.ellipse([x - r * 0.55, y - r * 0.6, x - r * 0.15, y - r * 0.25], fill=(255, 140, 130))
    fx, fy = x + math.cos(a - 1.3) * r * 1.15, y + math.sin(a - 1.3) * r * 1.15
    d.line([(x + math.cos(a - 1.3) * r * 0.8, y + math.sin(a - 1.3) * r * 0.8), (fx, fy)], fill=(80, 60, 50),
           width=max(1, int(r * 0.15)))
    sr = r * (0.3 + 0.15 * math.sin(t * 40))
    d.ellipse([fx - sr, fy - sr, fx + sr, fy + sr], fill=(255, 230, 120))
    return [(fx, fy, r * 2.5, (255, 200, 100), 0.45), (x, y, r * 3, (255, 120, 90), 0.15)]


def _explosion(d, x, y, R, age, seed):
    """age in seconds since detonation; lasts ~0.9 s. Returns lights."""
    life = 0.9
    if age < 0 or age > life * 1.6:
        return []
    u = min(1.0, age / life)
    rng = random.Random(seed)
    lights = []
    # smoke puffs drifting up
    for i in range(9):
        a = rng.uniform(0, 2 * math.pi)
        dist = R * (0.3 + 0.9 * _ease(min(1, age / 1.2))) * rng.uniform(0.5, 1.0)
        px = x + math.cos(a) * dist
        py = y + math.sin(a) * dist * 0.6 - R * 0.6 * age
        pr = R * (0.25 + 0.35 * min(1, age / 0.8)) * rng.uniform(0.7, 1.2)
        al = int(200 * max(0, 1 - age / (life * 1.6)))
        if al > 0:
            d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=(70, 60, 80, al))
    if u < 1:
        # fireball layers
        for k, col in enumerate(reversed(FIRE)):
            rr = R * (0.25 + 0.9 * _ease(min(1, u * 2.2))) * (1 - 0.18 * k) * (1 - 0.6 * max(0, u - 0.5))
            al = int(255 * (1 - u) ** (0.6 + 0.2 * k))
            wob = [(x + math.cos(j / 14 * 2 * math.pi) * rr * (1 + 0.12 * math.sin(j * 2.7 + seed + k)),
                    y + math.sin(j / 14 * 2 * math.pi) * rr * (1 + 0.12 * math.cos(j * 3.1 + seed))) for j in range(14)]
            d.polygon(wob, fill=col + (al,))
        # shock ring
        rr = R * (0.3 + 1.6 * _ease(u))
        d.ellipse([x - rr, y - rr * 0.55, x + rr, y + rr * 0.55], outline=(255, 230, 170, int(200 * (1 - u))),
                  width=max(1, int(R * 0.06 * (1 - u))))
        # sparks
        for i in range(12):
            a = rng.uniform(0, 2 * math.pi)
            sp = rng.uniform(0.8, 1.8) * R
            px = x + math.cos(a) * sp * _ease(u) * 1.4
            py = y + math.sin(a) * sp * _ease(u) * 1.1 + R * 0.8 * u * u
            sr = R * 0.04 * (1 - u)
            d.ellipse([px - sr, py - sr, px + sr, py + sr], fill=(255, 230, 150, int(255 * (1 - u))))
        lights.append((x, y, R * 3.2 * (1 - 0.4 * u), (255, 170, 80), 1.1 * (1 - u)))
    return lights


def _arc(x0, y0, x1, y1, u, hop):
    return x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - hop * 4 * u * (1 - u)


def _resolve(e, scene, key_x="x", key_y="y"):
    x = float(e.get(key_x) if e.get(key_x) is not None else 0.5)
    y = e.get(key_y)
    if y is None or y < 0:
        y = scene.floor_y(x) - 0.012
    return x, float(y)


def effect_events(effects):
    """(time, kind, size) list for the soundtrack."""
    ev = []
    for e in effects or []:
        ty, s0, s1 = e.get("type"), float(e.get("start", 0)), float(e.get("end", 0))
        size = float(e.get("size") or 0.2)
        if ty == "explosion":
            ev.append((s0, "boom", size))
        elif ty == "bomb":
            ev.append((s0, "throw", size))
            if e.get("explode", True):
                ev.append((s1, "boom", size))
        elif ty == "bounce_bomb":
            n = int(e.get("bounces") or 3)
            for k in range(1, n):
                ev.append((s0 + (s1 - s0) * k / n, "bounce", size))
            ev.append((s1, "boom", size))
        elif ty == "mines":
            n = int(e.get("count") or 11)
            for k in range(n):
                ev.append((s0 + 0.06 * k, "bounce", 0.05))
            for k in range(int(max(0, s1 - s0 - 0.8) / 0.5)):
                ev.append((s0 + 0.8 + k * 0.5, "beep", 0.1))
            if e.get("explode"):
                for k in range(n):
                    ev.append((s1 + 0.05 * k, "boom", 0.08))
        elif ty == "mega_bomb":
            land = s0 + (s1 - s0) * 0.55
            ev.append((s0, "throw", size))
            ev.append((land, "mega", size))
            for k in range(6):
                ev.append((land + 0.25 + 0.16 * k, "boom", size * 0.4))
    return ev


def draw_effects(d, scene, effects, t):
    W, H, U = scene.W, scene.H, scene.U
    lights, flash, shake = [], 0.0, 0.0
    for ei, e in enumerate(effects or []):
        ty = e.get("type")
        s0, s1 = float(e.get("start", 0)), float(e.get("end", 0))
        size = float(e.get("size") or 0.2)
        R = size * U
        seed = ei * 31 + 7

        def boom(x, y, at, R_=R, sd=seed):
            nonlocal shake
            age = t - at
            if 0 <= age < 0.45:
                shake = max(shake, (R_ / U) * 0.06 * (1 - age / 0.45))
            return _explosion(d, x * W, y * H, R_, age, sd)

        if ty == "flash":
            if s0 <= t <= s1:
                flash = max(flash, 1 - (t - s0) / max(0.05, s1 - s0))
        elif ty == "explosion":
            x, y = _resolve(e, scene)
            lights += boom(x, y - size * U / H * 0.3, s0)
        elif ty == "bomb":
            x0, y0 = _resolve(e, scene)
            x1, y1 = _resolve(e, scene, "to_x", "to_y")
            if s0 <= t < s1:
                u = (t - s0) / max(0.05, s1 - s0)
                bx, by = _arc(x0, y0, x1, y1, u, 0.12 + abs(x1 - x0) * 0.3)
                lights += _bomb(d, bx * W, by * H, U * 0.03, t, t * 12)
            if e.get("explode", True):
                lights += boom(x1, y1 - size * U / H * 0.3, s1)
        elif ty == "bounce_bomb":
            x0, y0 = _resolve(e, scene)
            x1, y1 = _resolve(e, scene, "to_x", "to_y")
            n = max(1, int(e.get("bounces") or 3))
            if s0 <= t < s1:
                u = (t - s0) / max(0.05, s1 - s0)
                k = min(n - 1, int(u * n))
                lu = u * n - k
                xa, xb = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
                ya = y0 if k == 0 else y1
                hop = (0.14 if k == 0 else 0.09) * (0.7 ** k)
                bx, by = _arc(xa, ya, xb, y1, lu, hop)
                lights += _bomb(d, bx * W, by * H, U * 0.03, t, t * 14)
            for k in range(1, n):  # dust puff on each bounce
                bt = s0 + (s1 - s0) * k / n
                if 0 <= t - bt < 0.3:
                    px = (x0 + (x1 - x0) * k / n) * W
                    a = int(160 * (1 - (t - bt) / 0.3))
                    pr = U * 0.03 * (1 + (t - bt) * 4)
                    d.ellipse([px - pr, y1 * H - pr * 0.4, px + pr, y1 * H + pr * 0.2], fill=(120, 110, 130, a))
            lights += boom(x1, y1 - size * U / H * 0.3, s1)
        elif ty == "mines":
            x0, y0 = _resolve(e, scene)
            x1 = float(e.get("to_x") if e.get("to_x") is not None else x0 + 0.4)
            n = int(e.get("count") or 11)
            rng = random.Random(seed)
            for k in range(n):
                tx = x0 + (x1 - x0) * (k + rng.uniform(-0.3, 0.3)) / max(1, n - 1)
                ty_ = scene.floor_y(tx) - 0.006 - rng.uniform(0, 0.04)
                st = s0 + 0.06 * k
                if t < st:
                    continue
                gone = e.get("explode") and t >= s1 + 0.05 * k
                if gone:
                    lights += boom(tx, ty_, s1 + 0.05 * k, U * 0.09, seed + k)
                    continue
                u = min(1, (t - st) / 0.35)
                mx, my = _arc(x0, y0, tx, ty_, u, 0.1)
                r = U * 0.018
                px, py = mx * W, my * H
                d.ellipse([px - r * 1.3, py - r * 0.6, px + r * 1.3, py + r * 0.6], fill=(60, 50, 70), outline=INK)
                d.ellipse([px - r * 0.8, py - r * 0.9, px + r * 0.8, py + r * 0.3], fill=(150, 50, 50), outline=INK)
                on = u >= 1 and math.sin((t - st) * 8 + k) > 0.2
                lc = (255, 70, 60) if on else (110, 40, 40)
                d.ellipse([px - r * 0.3, py - r * 0.75, px + r * 0.3, py - r * 0.15], fill=lc)
                if on:
                    lights.append((px, py - r * 0.4, r * 4, (255, 80, 60), 0.35))
        elif ty == "mega_bomb":
            x0, y0 = _resolve(e, scene)
            x1, y1 = _resolve(e, scene, "to_x", "to_y")
            land = s0 + (s1 - s0) * 0.55
            if s0 <= t < land:
                u = (t - s0) / max(0.05, land - s0)
                bx, by = _arc(x0, y0, x1, y1, u, 0.22)
                r = U * (0.05 + 0.03 * u)
                lights += _bomb(d, bx * W, by * H, r, t, t * 6)
            age = t - land
            if 0 <= age < 0.12:
                flash = max(flash, 1.0)
            elif 0.12 <= age < 0.5:
                flash = max(flash, 1 - (age - 0.12) / 0.38)
            lights += boom(x1, y1 - size * U / H * 0.3, land, R * 1.6, seed)
            if 0 <= age < 0.9:
                shake = max(shake, 0.05 * (1 - age / 0.9))
            for k in range(6):  # chained blasts across the lane
                cx = x1 + (k - 1.5) * 0.15
                cy = scene.floor_y(cx) - 0.03
                lights += boom(cx, cy, land + 0.25 + 0.16 * k, R * 0.55, seed + 11 * k)
    return lights, flash, shake
