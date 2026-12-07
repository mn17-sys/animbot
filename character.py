"""A rigged bean-shaped character with procedural, ground-synced animation.

Everything here is in "character units": 1.0 == the character's height. The origin is
between the feet on the ground; y grows downward like screen space.
"""

import math

import numpy as np
from PIL import Image, ImageDraw

from style import hex_rgb, shade, speckle_tile

# body proportions (character units)
HIP_Y = -0.37
THIGH = 0.19
SHIN = 0.19
LEG_W = 0.036
ARM_W = 0.032
UPPER_ARM = 0.15
FOREARM = 0.14
SHOULDER_Y = -0.61
BODY_C = (0.0, -0.53)
BODY_R = (0.122, 0.175)
HEAD_C = (0.012, -0.80)
HEAD_R = 0.185

EMOTIONS = {
    #             brow inner raise, brow height, mouth
    "neutral":    (0.00, 0.00, "flat"),
    "happy":      (0.10, 0.02, "smile"),
    "joyful":     (0.15, 0.03, "open_smile"),
    "worried":    (0.45, 0.01, "frown"),
    "sad":        (0.55, -0.005, "frown"),
    "determined": (-0.45, -0.005, "flat"),
    "angry":      (-0.7, -0.01, "frown"),
    "surprised":  (0.15, 0.035, "o"),
    "curious":    (0.25, 0.02, "small"),
    "sleepy":     (0.0, -0.01, "flat"),
    "skeptical":  (-0.3, 0.0, "side"),
}

GESTURES = {"idle", "walk", "run", "climb", "reach", "point", "cheer", "jump", "wave",
            "think", "shrug", "write", "talk", "sit", "sleep", "look_around", "surprised",
            "sad", "nod", "dance", "pick_up", "knock"}


FACE_CAMERA = {"cheer", "wave", "shrug", "dance", "surprised"}


def ease_in_out(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def ease_out_back(t, k=1.6):
    t = min(1.0, max(0.0, t)) - 1
    return 1 + (k + 1) * t ** 3 + k * t ** 2


def base_pose():
    return {
        "lean": 0.0, "dy": 0.0, "sq": 1.0, "head_tilt": 0.0,
        "legs": [[0.0, 0.0], [0.0, 0.0]],
        "arms": [[0.15, 0.5], [-0.1, 0.3]],   # [front, back] = [shoulder, elbow]
        "look_y": 0.0, "eyes": "open", "mouth_open": 0.0,
    }


def blend(a, b, w):
    if w <= 0:
        return a
    if w >= 1:
        return b
    out = {}
    for k, va in a.items():
        vb = b[k]
        if isinstance(va, list):
            out[k] = [[x + (y - x) * w for x, y in zip(pa, pb)] for pa, pb in zip(va, vb)]
        elif isinstance(va, (int, float)):
            out[k] = va + (vb - va) * w
        else:
            out[k] = vb if w > 0.5 else va
    return out


# ------------------------------------------------------------------ poses

def idle_pose(t, seed):
    p = base_pose()
    p["sq"] = 1 + 0.012 * math.sin(t * 2.3 + seed)
    p["lean"] = 0.015 * math.sin(t * 0.7 + seed)
    p["head_tilt"] = 0.03 * math.sin(t * 0.9 + seed * 2)
    p["arms"][0][0] += 0.04 * math.sin(t * 1.1 + seed)
    p["arms"][1][0] -= 0.03 * math.sin(t * 1.1 + seed)
    return p


def walk_pose(phase, t, run=False, climb=False):
    p = base_pose()
    amp = 0.62 if run else 0.42
    s = math.sin(phase)
    p["legs"][0] = [amp * s, (1.3 if run else 0.95) * max(0.0, math.cos(phase)) ** 1.4]
    p["legs"][1] = [-amp * s, (1.3 if run else 0.95) * max(0.0, -math.cos(phase)) ** 1.4]
    if climb:  # knees lift higher and the body leans into the slope
        p["legs"][0][0] += 0.35 * max(0.0, math.cos(phase))
        p["legs"][1][0] += 0.35 * max(0.0, -math.cos(phase))
    p["dy"] = -(0.03 if run else 0.016) * math.cos(2 * phase)
    p["lean"] = 0.14 if run else (0.10 if climb else 0.05)
    p["arms"][0] = [-(0.6 if run else 0.32) * s + 0.1, 0.5 + (0.6 if run else 0.2)]
    p["arms"][1] = [(0.6 if run else 0.32) * s - 0.05, 0.4 + (0.6 if run else 0.2)]
    p["head_tilt"] = -0.02 * math.cos(2 * phase)
    return p


def gesture_pose(kind, lt, dur, t):
    """Target pose for a gesture at local time lt (seconds since it began)."""
    p = base_pose()
    if kind == "reach" or kind == "knock":
        p["arms"][0] = [1.45 + 0.05 * math.sin(t * 7), 0.15]
        if kind == "knock":
            p["arms"][0] = [1.35, 0.6 + 0.5 * abs(math.sin(t * 9))]
        p["lean"] = 0.09
        p["dy"] = -0.008
    elif kind == "point":
        p["arms"][0] = [1.75, 0.0]
        p["lean"] = 0.03
    elif kind == "cheer":
        p["arms"][0] = [2.35 + 0.12 * math.sin(t * 9), -0.25]
        p["arms"][1] = [-2.35 - 0.12 * math.sin(t * 9), 0.25]
        p["dy"] = -0.07 * abs(math.sin(t * 6.5))
        p["sq"] = 1 + 0.04 * math.sin(t * 13)
        p["legs"][0] = [0.12, 0.2]
        p["legs"][1] = [-0.12, 0.2]
    elif kind == "jump":
        u = lt / max(dur, 0.01)
        if u < 0.25:      # anticipation
            k = u / 0.25
            p["sq"], p["dy"] = 1 - 0.12 * k, 0.03 * k
            p["legs"][0] = p["legs"][1] = [0.35 * k, 0.7 * k]
            p["arms"][0], p["arms"][1] = [-0.5 * k, 0.3], [-0.6 * k, 0.3]
        elif u < 0.8:     # airborne
            k = (u - 0.25) / 0.55
            p["dy"] = -0.45 * 4 * k * (1 - k)
            p["sq"] = 1.08 - 0.08 * k
            p["arms"][0], p["arms"][1] = [2.4, 0.3], [-2.4, 0.3]
            p["legs"][0] = [0.3, 0.6]
            p["legs"][1] = [-0.1, 0.4]
        else:             # landing squash
            k = (u - 0.8) / 0.2
            p["sq"] = 0.9 + 0.1 * k
            p["dy"] = 0.025 * (1 - k)
            p["legs"][0] = p["legs"][1] = [0.3 * (1 - k), 0.6 * (1 - k)]
    elif kind == "wave":
        p["arms"][0] = [2.3, -0.2 + 0.45 * math.sin(t * 11)]
        p["head_tilt"] = 0.08
    elif kind == "think":
        p["arms"][0] = [0.95, 2.35]
        p["arms"][1] = [0.6, 1.6]
        p["head_tilt"] = -0.12
        p["look_y"] = -0.6
    elif kind == "shrug":
        k = min(1.0, lt / 0.4)
        p["arms"][0] = [0.75, 1.5]
        p["arms"][1] = [-0.75, 1.5]
        p["dy"] = -0.015 * k
        p["head_tilt"] = 0.12
    elif kind == "write":
        p["arms"][0] = [1.15 + 0.07 * math.sin(t * 15), 0.7 + 0.1 * math.sin(t * 11)]
        p["head_tilt"] = 0.18
        p["look_y"] = 0.7
        p["lean"] = 0.08
    elif kind == "talk":
        p["arms"][0] = [0.5 + 0.35 * max(0, math.sin(t * 2.6)), 1.0]
        p["mouth_open"] = abs(math.sin(t * 11)) * (0.6 + 0.4 * math.sin(t * 3.1))
        p["head_tilt"] = 0.04 * math.sin(t * 2.2)
    elif kind == "sit":
        p["legs"][0] = [1.5, 1.45]
        p["legs"][1] = [1.42, 1.38]
        p["dy"] = 0.19
        p["arms"][0] = [0.9, 0.5]
        p["arms"][1] = [0.7, 0.5]
        p["lean"] = -0.03
    elif kind == "sleep":
        p["eyes"] = "closed"
        p["head_tilt"] = 0.25
        p["sq"] = 0.97 + 0.02 * math.sin(t * 1.2)
        p["lean"] = 0.05
    elif kind == "look_around":
        p["look_y"] = 0.2 * math.sin(t * 1.5)
        p["head_tilt"] = 0.06 * math.sin(t * 2)
    elif kind == "surprised":
        k = min(1.0, lt / 0.25)
        p["dy"] = -0.05 * math.sin(math.pi * k)
        p["arms"][0], p["arms"][1] = [0.9, 0.2], [-0.9, 0.2]
        p["sq"] = 1.05
    elif kind == "sad":
        p["lean"] = 0.08
        p["head_tilt"] = 0.22
        p["look_y"] = 0.8
        p["sq"] = 0.97
        p["arms"][0], p["arms"][1] = [0.05, 0.1], [-0.05, 0.1]
    elif kind == "nod":
        p["head_tilt"] = 0.15 * max(0, math.sin(t * 8))
    elif kind == "dance":
        p["dy"] = -0.04 * abs(math.sin(t * 7))
        p["lean"] = 0.12 * math.sin(t * 3.5)
        p["arms"][0] = [2.0 + 0.6 * math.sin(t * 3.5), 0.6]
        p["arms"][1] = [-2.0 + 0.6 * math.sin(t * 3.5), 0.6]
        p["legs"][0] = [0.3 * math.sin(t * 7), 0.4 * max(0, math.sin(t * 7))]
        p["legs"][1] = [-0.3 * math.sin(t * 7), 0.4 * max(0, -math.sin(t * 7))]
    elif kind == "pick_up":
        u = lt / max(dur, 0.01)
        k = math.sin(math.pi * min(1, u * 1.4))
        p["lean"] = 0.55 * k
        p["legs"][0] = p["legs"][1] = [0.5 * k, 0.9 * k]
        p["dy"] = 0.05 * k
        p["arms"][0] = [0.6 + 0.5 * k, 0.1]
    return p


# ------------------------------------------------------------------ actor

class Actor:
    """One character in one scene, driven by a list of timed actions."""

    def __init__(self, spec, scene, world_w, world_h, idx):
        self.idx = idx
        self.color = hex_rgb(spec.get("color", "#e8a65a"))
        self.outline = shade(self.color, 0.55)
        self.size = max(0.08, min(1.2, float(spec.get("size", 0.34)))) * min(world_w, world_h)
        self.holding = spec.get("holding", "none")
        self.W, self.H = world_w, world_h
        self.scene = scene
        self.seed = idx * 1.7 + 0.3
        x0 = float(spec.get("x", 0.5))
        face0 = {"left": -1.0, "right": 1.0, "camera": 0.0}.get(spec.get("face", "right"), 1.0)
        emo0 = spec.get("emotion", "neutral")

        # Build keyframed segments: each has t0, t1, kind, x0, x1, face, emotion.
        acts = sorted(spec.get("actions", []), key=lambda a: float(a.get("start", 0)))
        self.segs = []
        x, face, emo, t = x0, face0, emo0, 0.0
        for a in acts:
            kind = a.get("type", "idle")
            if kind not in GESTURES:
                kind = "idle"
            s = max(t, float(a.get("start", 0)))
            e = max(s + 0.2, float(a.get("end", s + 1)))
            if s > t:
                self.segs.append(dict(t0=t, t1=s, kind="idle", x0=x, x1=x, face=face, emo=emo))
            nx = float(a["to_x"]) if a.get("to_x") is not None and kind in ("walk", "run", "climb") else x
            if kind in ("walk", "run", "climb") and abs(nx - x) > 1e-3:
                face = 1.0 if nx > x else -1.0
            f = a.get("face") or ("camera" if kind in FACE_CAMERA else None)
            if f in ("left", "right", "camera"):
                face = {"left": -1.0, "right": 1.0, "camera": 0.0}[f]
            emo = a.get("emotion") or emo
            self.segs.append(dict(t0=s, t1=e, kind=kind, x0=x, x1=nx, face=face, emo=emo))
            x, t = nx, e
        self.segs.append(dict(t0=t, t1=1e9, kind="idle", x0=x, x1=x, face=face, emo=emo))

    # -- evaluation ------------------------------------------------------------
    def _seg_at(self, t):
        for i, s in enumerate(self.segs):
            if s["t0"] <= t < s["t1"]:
                return i, s
        return len(self.segs) - 1, self.segs[-1]

    def _pose_in(self, seg, t):
        lt = t - seg["t0"]
        dur = seg["t1"] - seg["t0"]
        kind = seg["kind"]
        if kind in ("walk", "run", "climb"):
            u = ease_walk(lt / dur) if dur > 0 else 1
            x = seg["x0"] + (seg["x1"] - seg["x0"]) * u
            dist = abs(x - seg["x0"]) * self.W / self.size
            stride = 1.05 if kind == "run" else 0.75
            phase = dist / stride * 2 * math.pi
            if kind == "climb":
                y0, y1 = self.scene.floor_y(seg["x0"]), self.scene.floor_y(x)
                phase += abs(y1 - y0) * self.H / self.size / stride * 2 * math.pi * 0.8
            pose = walk_pose(phase, t, run=kind == "run", climb=kind == "climb")
            # settle into idle at both ends so starts/stops don't pop
            moving = abs(seg["x1"] - seg["x0"]) > 1e-3
            env = min(1.0, lt / 0.2, (dur - lt) / 0.2) if moving else 0.0
            return blend(idle_pose(t, self.seed), pose, ease_in_out(env)), x
        x = seg["x0"]
        idle = idle_pose(t, self.seed)
        if kind == "idle":
            return idle, x
        g = gesture_pose(kind, lt, dur, t)
        if kind == "jump":
            return g, x
        rise = ease_out_back(lt / 0.35) if lt < 0.35 else 1.0
        fall = ease_in_out((dur - lt) / 0.3) if dur - lt < 0.3 else 1.0
        return blend(idle, g, min(rise, fall) if rise <= 1 else rise * fall), x

    def state(self, t):
        i, seg = self._seg_at(t)
        pose, x = self._pose_in(seg, t)
        # turning: face slides across the head over 0.25s
        prev_face = self.segs[i - 1]["face"] if i > 0 else seg["face"]
        k = ease_in_out((t - seg["t0"]) / 0.25)
        face = prev_face + (seg["face"] - prev_face) * k
        if seg["kind"] == "look_around":
            face = math.sin((t - seg["t0"]) * 1.6) * 0.9
        emo = seg["emo"]
        # blink
        if pose["eyes"] == "open":
            bt = (t + self.seed * 3) % 3.7
            if bt < 0.13 or (int(t / 3.7 + self.seed) % 3 == 0 and 0.25 < bt < 0.36):
                pose["eyes"] = "closed"
            elif emo == "sleepy":
                pose["eyes"] = "half"
        return pose, x, face, emo, seg["kind"]

    # -- drawing -----------------------------------------------------------------
    def draw(self, world, t, frame_idx):
        """Draw onto world (PIL RGB) and return light sources [(x, y, r, color, inten)]."""
        pose, xn, face, emo, kind = self.state(t)
        S = self.size
        fx = xn * self.W
        fy = self.scene.floor_y(xn) * self.H
        tile_w, tile_h = int(S * 1.6), int(S * 1.7)
        ox, oy = tile_w / 2, tile_h * 0.82
        tile = Image.new("RGBA", (tile_w, tile_h), (0, 0, 0, 0))
        lights = draw_figure(ImageDraw.Draw(tile), ox, oy, S, pose, face, emo,
                             self.color, self.outline, self.holding, t,
                             boil=(frame_idx // 3) + self.idx * 97)
        # grainy, hand-made fill
        a = np.asarray(tile, np.float32)
        n = (max(tile_w, tile_h) // 64 + 1) * 64
        a[..., :3] *= speckle_tile(n, 5 + self.idx)[:tile_h, :tile_w]
        tile = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

        # contact shadow
        lift = max(0.0, -pose["dy"]) if kind != "sit" else 0
        sh_w = S * 0.36 * (1 - min(0.6, lift * 2))
        sh = Image.new("L", (int(sh_w * 2), int(S * 0.12)), 0)
        ImageDraw.Draw(sh).ellipse([sh_w * 0.5, S * 0.035, sh_w * 1.5, S * 0.085], fill=int(90 * (1 - min(0.8, lift * 3))))
        from PIL import ImageFilter
        sh = sh.filter(ImageFilter.GaussianBlur(S * 0.02))
        world.paste((15, 12, 30), (int(fx - sh_w), int(fy - S * 0.06)), sh)

        world.paste(tile, (int(fx - ox), int(fy - oy)), tile)
        return [(fx - ox + lx, fy - oy + ly, r, c, i) for lx, ly, r, c, i in lights]


def ease_walk(u):
    """Accelerate briefly, cruise, decelerate briefly (keeps feet synced)."""
    u = min(1.0, max(0.0, u))
    a = 0.12
    if u < a:
        return (u * u / (2 * a)) / (1 - a)
    if u > 1 - a:
        v = 1 - u
        return 1 - (v * v / (2 * a)) / (1 - a)
    return (u - a / 2) / (1 - a)


# ------------------------------------------------------------------ figure

def _rot(px, py, cx, cy, ang):
    c, s = math.cos(ang), math.sin(ang)
    dx, dy = px - cx, py - cy
    return cx + dx * c - dy * s, cy + dx * s + dy * c


def _limb(d, pts, w, fill, outline, ow):
    d.line(pts, fill=outline, width=int(w + 2 * ow), joint="curve")
    for x, y in (pts[0], pts[-1]):
        r = w / 2 + ow
        d.ellipse([x - r, y - r, x + r, y + r], fill=outline)
    d.line(pts, fill=fill, width=int(w), joint="curve")
    for x, y in pts:
        r = w / 2
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def draw_figure(d, ox, oy, S, pose, face, emo, color, outline, holding, t, boil=0):
    rng = np.random.default_rng(boil)
    jit = lambda: rng.normal(0, 0.0025)  # line boil
    side = 1 if face >= 0 else -1
    ow = max(1.5, S * 0.009)
    sq = pose["sq"]

    def P(x, y):  # character units -> tile px (feet origin), with squash
        return ox + x * S, oy + (y * sq + pose["dy"]) * S

    hip = P(0, HIP_Y)
    lean = pose["lean"] * side

    def U(x, y):  # upper body point, rotated around hip by lean
        px, py = P(x, y)
        return _rot(px, py, hip[0], hip[1], lean)

    # legs
    legs_pts = []
    for i, (th, kn) in enumerate(pose["legs"]):
        hx = hip[0] + (0.028 if i == 0 else -0.028) * S * side * 0.5
        a1 = th * side
        kx, ky = hx + math.sin(a1) * THIGH * S, hip[1] + math.cos(a1) * THIGH * S
        a2 = (th - kn) * side
        fx_, fy_ = kx + math.sin(a2) * SHIN * S, ky + math.cos(a2) * SHIN * S
        legs_pts.append([(hx, hip[1]), (kx, ky), (fx_, fy_)])

    # arms
    def arm_pts(i):
        sh, el = pose["arms"][i]
        sx, sy = U(0.035 * side * (1 if i == 0 else -0.6), SHOULDER_Y)
        a1 = sh * side + lean
        ex, ey = sx + math.sin(a1) * UPPER_ARM * S, sy + math.cos(a1) * UPPER_ARM * S
        a2 = (sh + el) * side + lean
        hx, hy = ex + math.sin(a2) * FOREARM * S, ey + math.cos(a2) * FOREARM * S
        return [(sx, sy), (ex, ey), (hx, hy)]

    front_arm, back_arm = arm_pts(0), arm_pts(1)
    back_col = shade(color, 0.85)

    _limb(d, back_arm, ARM_W * S, back_col, outline, ow)
    _limb(d, legs_pts[1], LEG_W * S, back_col, outline, ow)
    _limb(d, legs_pts[0], LEG_W * S, color, outline, ow)

    # body + head silhouette (outline pass, then fill pass)
    bx, by = U(BODY_C[0] + jit(), BODY_C[1])
    neck = U(0, -0.66)
    hcx, hcy = U(HEAD_C[0] * side + jit(), HEAD_C[1])
    hcx, hcy = _rot(hcx, hcy, neck[0], neck[1], pose["head_tilt"] * side)
    brx, bry = BODY_R[0] * S * (1 + jit()), BODY_R[1] * S * sq
    hr = HEAD_R * S * (1 + jit())

    def body_poly(grow):
        pts = []
        for k in range(36):
            a = k / 36 * 2 * math.pi
            # bean: a bit fuller at the bottom and belly side
            rx = brx * (1 + 0.12 * max(0, math.sin(a))) + grow
            ry = bry + grow
            x = math.cos(a) * rx + side * 0.012 * S * max(0, math.sin(a))
            pts.append(_rot(bx + x, by + math.sin(a) * ry, bx, by, lean))
        return pts

    d.polygon(body_poly(ow), fill=outline)
    d.ellipse([hcx - hr - ow, hcy - hr - ow, hcx + hr + ow, hcy + hr + ow], fill=outline)
    d.polygon(body_poly(0), fill=color)
    d.ellipse([hcx - hr, hcy - hr, hcx + hr, hcy + hr], fill=color)
    # soft belly highlight
    d.ellipse([bx - brx * 0.5 - side * brx * 0.2, by - bry * 0.7, bx + brx * 0.1 - side * brx * 0.2, by - bry * 0.1],
              fill=shade(color, 1.06))

    # face
    ink = (48, 30, 26)
    fxo = face * 0.075 * S
    look_y = pose["look_y"] * 0.012 * S
    spacing = 0.042 * S * (1 - 0.35 * abs(face))
    ey = hcy - 0.005 * S + look_y
    er = 0.0165 * S
    brow_in, brow_h, mouth = EMOTIONS.get(emo, EMOTIONS["neutral"])
    eyes = pose["eyes"]
    for k, sgn in enumerate((-1, 1)):
        ex = hcx + fxo + sgn * spacing
        if eyes == "closed" or eyes == "happy" or (mouth in ("open_smile",) and eyes == "open" and False):
            d.arc([ex - er * 1.1, ey - er * 0.6, ex + er * 1.1, ey + er * 1.2], 200, 340, fill=ink, width=int(max(2, er * 0.7)))
        elif eyes == "half":
            d.chord([ex - er, ey - er, ex + er, ey + er], 0, 180, fill=ink)
        else:
            d.ellipse([ex - er, ey - er * 1.1, ex + er, ey + er * 1.1], fill=ink)
        # brow: inner end is toward the other eye
        bh = ey - 0.048 * S - brow_h * S
        inner = ex - sgn * 0.022 * S
        outer = ex + sgn * 0.024 * S
        rise = brow_in * 0.03 * S
        w = int(max(2, S * 0.012))
        d.line([(inner, bh - rise), (outer, bh + rise * 0.3)], fill=ink, width=w)
    mx, my = hcx + fxo * 1.15, hcy + 0.075 * S
    mw = 0.035 * S
    lw = int(max(2, S * 0.01))
    mo = pose["mouth_open"]
    if mo > 0.15:
        d.ellipse([mx - mw * 0.5, my - mw * 0.3 * mo, mx + mw * 0.5, my + mw * 0.6 * mo], fill=ink)
    elif mouth == "smile":
        d.arc([mx - mw, my - mw * 0.9, mx + mw, my + mw * 0.6], 25, 155, fill=ink, width=lw)
    elif mouth == "open_smile":
        d.chord([mx - mw, my - mw * 0.6, mx + mw, my + mw * 0.9], 0, 180, fill=ink)
    elif mouth == "frown":
        d.arc([mx - mw * 0.8, my, mx + mw * 0.8, my + mw * 1.2], 205, 335, fill=ink, width=lw)
    elif mouth == "o":
        d.ellipse([mx - mw * 0.35, my - mw * 0.35, mx + mw * 0.35, my + mw * 0.5], fill=ink)
    elif mouth == "small":
        d.line([(mx - mw * 0.3, my), (mx + mw * 0.3, my)], fill=ink, width=lw)
    elif mouth == "side":
        d.line([(mx - mw * 0.5, my + mw * 0.1), (mx + mw * 0.5, my - mw * 0.15)], fill=ink, width=lw)
    else:
        d.line([(mx - mw * 0.55, my), (mx + mw * 0.55, my)], fill=ink, width=lw)

    _limb(d, front_arm, ARM_W * S, color, outline, ow)

    # held prop
    lights = []
    hx, hy = front_arm[-1]
    if holding == "lantern":
        swing = math.sin(t * 2.7) * 0.15
        lx, ly = hx + math.sin(swing) * S * 0.07, hy + math.cos(swing) * S * 0.07
        d.line([(hx, hy), (lx, ly - S * 0.03)], fill=ink, width=max(1, int(S * 0.006)))
        w, h = S * 0.035, S * 0.055
        d.rectangle([lx - w, ly - S * 0.03, lx + w, ly - S * 0.03 + h], fill=(255, 226, 150), outline=ink, width=max(1, int(ow)))
        flick = 0.85 + 0.15 * math.sin(t * 17) * math.sin(t * 5.3)
        lights.append((lx, ly, S * 0.75, (255, 190, 100), 0.55 * flick))
    elif holding in ("book", "letter", "phone", "coin", "flower", "cup", "pen"):
        cols = {"book": (150, 60, 50), "letter": (240, 230, 210), "phone": (40, 40, 50),
                "coin": (205, 125, 60), "flower": (230, 90, 110), "cup": (230, 230, 225), "pen": (40, 40, 60)}
        c = cols[holding]
        r = S * (0.045 if holding in ("book", "letter") else 0.025)
        d.rounded_rectangle([hx - r, hy - r * 1.2, hx + r, hy + r * 0.6], radius=r * 0.3, fill=c, outline=ink, width=max(1, int(ow)))
    return lights
