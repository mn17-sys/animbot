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
            "sad", "nod", "dance", "pick_up", "knock", "throw", "laugh", "launch", "zipline", "fall"}
AIR_MOVES = {"launch", "zipline", "fall"}
ACCESSORIES = ["pointy_ears", "fur_tufts", "helmet", "goggles", "big_grin"]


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
    elif kind == "throw":
        u = lt / max(dur, 0.01)
        if u < 0.4:      # wind up: arm back and up, lean back
            k = ease_in_out(u / 0.4)
            p["arms"][0] = [0.2 - 2.5 * k, 0.4 + 0.6 * k]
            p["lean"] = -0.1 * k
            p["legs"][0] = [0.25 * k, 0.1]
        elif u < 0.55:   # release: whip forward
            k = ease_in_out((u - 0.4) / 0.15)
            p["arms"][0] = [-2.3 + 4.3 * k, 1.0 - 0.9 * k]
            p["lean"] = -0.1 + 0.25 * k
            p["legs"][0] = [0.25 + 0.15 * k, 0.1]
        else:            # follow through
            p["arms"][0] = [2.0, 0.1]
            p["lean"] = 0.15
            p["legs"][0] = [0.4, 0.1]
        p["arms"][1] = [-0.6, 0.6]
        p["hide_held"] = 0.48 < u < 0.92
    elif kind == "laugh":
        p["dy"] = -0.018 * abs(math.sin(t * 13))
        p["sq"] = 1 + 0.03 * math.sin(t * 26)
        p["head_tilt"] = -0.16
        p["eyes"] = "closed"
        p["mouth_open"] = 0.55 + 0.4 * abs(math.sin(t * 13))
        p["arms"][0] = [0.55, 1.7]
        p["arms"][1] = [0.45, 1.7]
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
        self.look = {
            "acc": set(spec.get("accessories") or []),
            "accent": hex_rgb(spec["accent_color"]) if spec.get("accent_color") else (150, 42, 48),
            "lens": hex_rgb(spec["lens_color"]) if spec.get("lens_color") else (90, 230, 130),
            "body": hex_rgb(spec["body_color"]) if spec.get("body_color") else None,
        }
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
        ym = ("floor", None)  # how the feet are held up: floor / cable (zipline) / abs y
        for a in acts:
            kind = a.get("type", "idle")
            if kind not in GESTURES:
                kind = "idle"
            s = max(t, float(a.get("start", 0)))
            e = max(s + 0.2, float(a.get("end", s + 1)))
            if s > t:
                self.segs.append(dict(t0=t, t1=s, kind="idle", x0=x, x1=x, face=face, emo=emo, ym0=ym, ym1=ym))
            moving = kind in ("walk", "run", "climb") or kind in AIR_MOVES
            nx = float(a["to_x"]) if a.get("to_x") is not None and moving else x
            ym0 = ym
            ty = a.get("to_y")
            if kind == "launch":
                if ty is not None and ty >= 0:
                    ym = ("abs", float(ty))
                elif scene.has_cable():
                    ym = ("cable", None)
                else:
                    ym = ("floor", None)
            elif kind == "zipline":
                ym = ("cable", None)
            elif kind == "fall":
                ym = ("floor", None)
            if kind in AIR_MOVES and abs(nx - x) > 1e-3:
                face = 1.0 if nx > x else -1.0
            if kind in ("walk", "run", "climb") and abs(nx - x) > 1e-3:
                face = 1.0 if nx > x else -1.0
            f = a.get("face") or ("camera" if kind in FACE_CAMERA else None)
            if f in ("left", "right", "camera"):
                face = {"left": -1.0, "right": 1.0, "camera": 0.0}[f]
            emo = a.get("emotion") or emo
            self.segs.append(dict(t0=s, t1=e, kind=kind, x0=x, x1=nx, face=face, emo=emo, ym0=ym0, ym1=ym))
            x, t = nx, e
        self.segs.append(dict(t0=t, t1=1e9, kind="idle", x0=x, x1=x, face=face, emo=emo, ym0=ym, ym1=ym))

    def foot_y(self, xn, ym):
        mode, v = ym
        if mode == "abs":
            return v
        if mode == "cable":
            return self.scene.cable_y(xn) + 0.9 * self.size / self.H
        return self.scene.floor_y(xn)

    def air_pose(self, kind, u, t):
        p = base_pose()
        if kind == "launch":
            p["legs"] = [[1.0, 1.7], [0.8, 1.5]]
            p["arms"] = [[2.6, 0.3], [-2.6, 0.3]]
            p["spin"] = -2 * math.pi * ease_in_out(min(1, u * 1.15))
            p["sq"] = 0.95
        elif kind == "zipline":
            p["arms"] = [[3.08, 0.0], [3.0, 0.0]]
            sw = math.sin(t * 4)
            p["legs"] = [[0.35 + 0.25 * sw, 0.35], [0.15 + 0.25 * sw, 0.2]]
            p["lean"] = -0.08 + 0.05 * sw
            p["pulley"] = True
        else:  # fall
            p["arms"] = [[2.5 + 0.4 * math.sin(t * 20), 0.4], [-2.5 - 0.4 * math.sin(t * 20), 0.4]]
            p["legs"] = [[0.3, 0.5], [-0.2, 0.3]]
        return p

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
        if kind in AIR_MOVES:
            u = min(1.0, max(0.0, lt / dur)) if dur > 0 else 1.0
            ux = ease_in_out(u) if kind == "zipline" else u
            x = seg["x0"] + (seg["x1"] - seg["x0"]) * ux
            return self.air_pose(kind, u, t), x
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

    def position_y(self, seg, t, x):
        """Feet height (0..1 of world) for this segment at time t."""
        y0 = self.foot_y(seg["x0"], seg["ym0"])
        y1 = self.foot_y(x, seg["ym1"])
        dur = seg["t1"] - seg["t0"]
        u = min(1.0, max(0.0, (t - seg["t0"]) / dur)) if 0 < dur < 1e8 else 1.0
        if seg["kind"] == "launch":
            hop = 0.18 + max(0.0, y0 - y1) * 0.4
            return y0 + (y1 - y0) * u - hop * 4 * u * (1 - u)
        if seg["kind"] == "fall":
            return y0 + (self.foot_y(x, ("floor", None)) - y0) * u * u
        return y1 if seg["ym1"] == seg["ym0"] else y0 + (y1 - y0) * u

    def state(self, t):
        i, seg = self._seg_at(t)
        pose, x = self._pose_in(seg, t)
        self._y = self.position_y(seg, t, x)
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
        fy = self._y * self.H
        floor_py = self.scene.floor_y(xn) * self.H
        tile_w, tile_h = int(S * 1.6), int(S * 1.7)
        ox, oy = tile_w / 2, tile_h * 0.82
        tile = Image.new("RGBA", (tile_w, tile_h), (0, 0, 0, 0))
        held = "none" if pose.get("hide_held") else self.holding
        lights = draw_figure(ImageDraw.Draw(tile), ox, oy, S, pose, face, emo,
                             self.color, self.outline, held, t,
                             boil=(frame_idx // 3) + self.idx * 97, look=self.look)
        # grainy, hand-made fill (only where the figure was drawn; the rest of the tile is empty)
        x0, y0, x1, y1 = tile.getbbox()
        a = np.array(tile.crop((x0, y0, x1, y1)))
        n = (max(tile_w, tile_h) // 64 + 1) * 64
        speckle = speckle_tile(n, 5 + self.idx)[y0:y1, x0:x1, 0]
        for c in range(3):
            a[..., c] = np.minimum(a[..., c] * speckle, 255)
        tile.paste(Image.fromarray(a), (x0, y0))
        if pose.get("spin"):  # flips: rotate around the body's middle
            cx_, cy_ = ox, oy - S * 0.5
            tile = tile.rotate(math.degrees(pose["spin"]) * (1 if face >= 0 else -1), resample=Image.BICUBIC,
                               center=(cx_, cy_))

        # contact shadow (shrinks and fades when airborne)
        lift = max(0.0, -pose["dy"]) if kind != "sit" else 0
        lift += max(0.0, (floor_py - fy) / S) * 0.5
        sh_w = S * 0.36 * (1 - min(0.6, lift * 2))
        sh = Image.new("L", (int(sh_w * 2), int(S * 0.12)), 0)
        ImageDraw.Draw(sh).ellipse([sh_w * 0.5, S * 0.035, sh_w * 1.5, S * 0.085], fill=int(90 * (1 - min(0.8, lift * 3))))
        from PIL import ImageFilter
        sh = sh.filter(ImageFilter.GaussianBlur(S * 0.02))
        world.paste((15, 12, 30), (int(fx - sh_w), int(floor_py - S * 0.06)), sh)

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


def draw_figure(d, ox, oy, S, pose, face, emo, color, outline, holding, t, boil=0, look=None):
    look = look or {"acc": set()}
    acc = look["acc"]
    body_col = look.get("body") or color
    body_out = shade(body_col, 0.55) if look.get("body") else outline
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
    _limb(d, legs_pts[1], LEG_W * S, shade(body_col, 0.85), body_out, ow)
    _limb(d, legs_pts[0], LEG_W * S, body_col, body_out, ow)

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

    # behind the head: ears and cheek fur
    if "pointy_ears" in acc:
        for sgn in (-1, 1):
            far = (sgn == -side) and abs(face) > 0.3
            reach = 1.85 if not far else 1.45
            tip = (hcx + sgn * hr * reach, hcy - hr * 0.95)
            b1 = (hcx + sgn * hr * 0.55, hcy - hr * 0.85)
            b2 = (hcx + sgn * hr * 0.85, hcy - hr * 0.1)
            d.polygon([b1, tip, b2], fill=outline)
            inner = [(b1[0] * 0.8 + tip[0] * 0.2, b1[1] * 0.8 + tip[1] * 0.2 + hr * 0.08),
                     (tip[0] * 0.9 + b2[0] * 0.1, tip[1] + hr * 0.08), b2]
            d.polygon([(b1[0] + sgn * ow, b1[1] + ow), (tip[0] - sgn * ow * 2, tip[1] + ow), (b2[0], b2[1] - ow)],
                      fill=shade(color, 0.92))
            d.polygon(inner, fill=shade(color, 0.72))
    if "fur_tufts" in acc:
        fur = shade(color, 1.12)
        for sgn in (-1, 1):
            pts = []
            for k in range(9):
                a = math.radians(-20 + k * 12.5) if sgn > 0 else math.radians(200 - k * 12.5)
                r = hr * (1.28 if k % 2 == 0 else 1.02)
                pts.append((hcx + math.cos(a) * r, hcy + math.sin(a) * r))
            pts.append((hcx, hcy))
            d.polygon(pts, fill=outline)
            d.polygon([(hcx + (x - hcx) * 0.96, hcy + (y - hcy) * 0.96) for x, y in pts], fill=fur)

    d.polygon(body_poly(ow), fill=body_out)
    d.ellipse([hcx - hr - ow, hcy - hr - ow, hcx + hr + ow, hcy + hr + ow], fill=outline)
    d.polygon(body_poly(0), fill=body_col)
    d.ellipse([hcx - hr, hcy - hr, hcx + hr, hcy + hr], fill=color)
    # soft belly highlight
    d.ellipse([bx - brx * 0.5 - side * brx * 0.2, by - bry * 0.7, bx + brx * 0.1 - side * brx * 0.2, by - bry * 0.1],
              fill=shade(body_col, 1.06))
    if "helmet" in acc:
        acc_col = look["accent"]
        hr2 = hr * 1.05
        d.chord([hcx - hr2, hcy - hr2, hcx + hr2, hcy + hr2], 192, 348, fill=acc_col, outline=shade(acc_col, 0.5), width=max(1, int(ow)))
        sx = hcx + face * hr * 0.35
        d.chord([sx - hr * 0.2, hcy - hr2, sx + hr * 0.2, hcy + hr2 * 0.2], 180, 360, fill=(70, 90, 160))
        d.chord([hcx - hr2, hcy - hr2, hcx + hr2, hcy + hr2], 192, 348, outline=shade(acc_col, 0.5), width=max(1, int(ow)))

    # face
    ink = (48, 30, 26)
    fxo = face * 0.075 * S
    look_y = pose["look_y"] * 0.012 * S
    spacing = 0.042 * S * (1 - 0.35 * abs(face))
    ey = hcy - 0.005 * S + look_y
    er = 0.0165 * S
    brow_in, brow_h, mouth = EMOTIONS.get(emo, EMOTIONS["neutral"])
    eyes = pose["eyes"]
    goggles = "goggles" in acc
    lens_lights = []
    if goggles:
        lr = er * 2.7
        d.line([(hcx - hr, ey), (hcx + hr, ey)], fill=(60, 50, 50), width=int(max(2, S * 0.022)))
    for k, sgn in enumerate((-1, 1)):
        ex = hcx + fxo + sgn * spacing * (1.35 if goggles else 1)
        if goggles:
            lc = look["lens"]
            d.ellipse([ex - lr * 1.22, ey - lr * 1.22, ex + lr * 1.22, ey + lr * 1.22], fill=(70, 62, 66), outline=ink)
            d.ellipse([ex - lr, ey - lr, ex + lr, ey + lr], fill=shade(lc, 0.75))
            d.ellipse([ex - lr * 0.7, ey - lr * 0.7, ex + lr * 0.7, ey + lr * 0.7], fill=lc)
            d.ellipse([ex - lr * 0.55, ey - lr * 0.6, ex - lr * 0.15, ey - lr * 0.2], fill=shade(lc, 1.6))
            lens_lights.append((ex, ey, S * 0.12, lc, 0.18))
            bh = ey - lr * 1.3 - 0.012 * S - brow_h * S
            inner, outer = ex - sgn * 0.024 * S, ex + sgn * 0.026 * S
            rise = brow_in * 0.03 * S
            d.line([(inner, bh - rise), (outer, bh + rise * 0.3)], fill=ink, width=int(max(2, S * 0.014)))
            continue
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
    if "big_grin" in acc:
        gw, gh = mw * 2.3, mw * (1.1 + 0.9 * mo)
        gx = hcx + fxo * 0.9
        box = [gx - gw, my - gh * 0.55, gx + gw, my + gh * 0.75]
        d.chord(box, 0, 180, fill=(250, 246, 235), outline=ink, width=lw)
        d.line([(gx - gw, my - gh * 0.55 + (box[3] - box[1]) / 2), (gx + gw, my - gh * 0.55 + (box[3] - box[1]) / 2)],
               fill=ink, width=max(1, lw // 2))
        mid = (box[1] + box[3]) / 2
        if mo > 0.15:
            d.chord([gx - gw * 0.8, mid - gh * 0.1, gx + gw * 0.8, box[3] - gh * 0.1], 0, 180, fill=(90, 30, 40))
        n = 7
        for i in range(1, n):
            tx = gx - gw + 2 * gw * i / n
            d.line([(tx, mid), (tx, mid + gh * 0.55)], fill=ink, width=max(1, lw // 2))
    elif mo > 0.15:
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
    lights = list(lens_lights)
    hx, hy = front_arm[-1]
    if pose.get("pulley"):
        bxp, byp = (front_arm[-1][0] + back_arm[-1][0]) / 2, min(front_arm[-1][1], back_arm[-1][1])
        r = S * 0.04
        d.ellipse([bxp - r, byp - r * 1.6, bxp + r, byp + r * 0.4], fill=(110, 105, 110), outline=ink, width=max(1, int(ow)))
    if holding == "bomb":
        r = S * 0.075
        bx_, by_ = hx + side * r * 0.4, hy - r * 0.6
        d.ellipse([bx_ - r, by_ - r, bx_ + r, by_ + r], fill=(185, 45, 48), outline=ink, width=max(1, int(ow)))
        d.chord([bx_ - r, by_ - r * 0.25, bx_ + r, by_ + r * 0.25], 0, 360, fill=(120, 30, 35))
        d.ellipse([bx_ - r * 0.55, by_ - r * 0.7, bx_ - r * 0.1, by_ - r * 0.3], fill=(235, 120, 110))
        fx_, fy_ = bx_ + r * 0.3, by_ - r * 1.05
        d.line([(bx_, by_ - r * 0.9), (fx_, fy_), (fx_ + r * 0.35, fy_ - r * 0.4)], fill=(60, 50, 40), width=max(2, int(S * 0.012)))
        sp = r * (0.35 + 0.15 * math.sin(t * 40))
        sx_, sy_ = fx_ + r * 0.35, fy_ - r * 0.4
        d.polygon([(sx_ + sp * math.cos(a) * (1 if i % 2 == 0 else 0.4), sy_ + sp * math.sin(a) * (1 if i % 2 == 0 else 0.4))
                   for i, a in enumerate([j * math.pi / 5 for j in range(10)])], fill=(255, 220, 90))
        lights.append((sx_, sy_, S * 0.4, (255, 180, 80), 0.45))
    elif holding == "lantern":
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
