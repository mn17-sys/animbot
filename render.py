"""Storybook renderer: storyboard dict -> MP4 (with soundtrack)."""

import math
import os
import random
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageDraw

import audio
import effects
from character import Actor, ease_in_out, ease_out_back
from style import (CREAM, GOLD, INK, add_glow, font, fog_texture, grain_bank,
                   paper_texture, vignette, wobbly_line)
from world import Scene

FADE = 0.45


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


# ------------------------------------------------------------------ camera

def camera_at(keys, t):
    """keys: [{time,x,y,zoom,cut}] -> (x, y, zoom) eased between keyframes."""
    if not keys:
        keys = [{"time": 0, "x": 0.5, "y": 0.5, "zoom": 1.0}, {"time": 30, "x": 0.5, "y": 0.5, "zoom": 1.12}]
    keys = sorted(keys, key=lambda k: k.get("time", 0))
    if t <= keys[0].get("time", 0) or len(keys) == 1:
        k = keys[0]
        return k["x"], k["y"], k["zoom"]
    for a, b in zip(keys, keys[1:]):
        ta, tb = a.get("time", 0), b.get("time", 0)
        if t < tb:
            if b.get("cut"):
                return a["x"], a["y"], a["zoom"]
            u = ease_in_out((t - ta) / max(1e-3, tb - ta))
            return tuple(a[k] + (b[k] - a[k]) * u for k in ("x", "y", "zoom"))
    k = keys[-1]
    return k["x"], k["y"], k["zoom"]


def camera_box(cam, t, W, H):
    x, y, z = cam
    z = clamp(z, 1.0, 3.5)
    x += 0.0025 * math.sin(t * 0.63) / z  # subtle handheld drift
    y += 0.0020 * math.sin(t * 0.47 + 1) / z
    vw, vh = W / z, H / z
    cx = clamp(x * W, vw / 2, W - vw / 2)
    cy = clamp(y * H, vh / 2, H - vh / 2)
    return (cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2)


# ------------------------------------------------------------------ text

def reveal_text(d, xy, text, f, fill, t0, t, cps=28, rise=0.0):
    """Draw text appearing character by character (fade + small rise per char)."""
    x, y = xy
    for i, ch in enumerate(text):
        a = clamp((t - t0 - i / cps) / 0.18, 0, 1)
        if a > 0:
            d.text((x, y + rise * (1 - a)), ch, font=f, fill=fill[:3] + (int(255 * a),))
        x += d.textlength(ch, font=f)
    return x


def ensure_hook(board):
    """Every video opens with a <=2.5s hook. If the storyboard has none, build one."""
    import copy
    scenes = board.get("scenes") or []
    if not scenes:
        return board
    first = scenes[0]
    if first.get("hook_text"):
        first["duration"] = clamp(float(first.get("duration", 2)), 1.5, 2.5)
        return board
    text = first.get("headline") or first.get("caption") or board.get("title") or ""
    if not text:
        return board
    hook = copy.deepcopy(first)
    hook.update({"duration": 2.0, "hook_text": text.replace("\n", " "), "hook_emphasis": "",
                 "label": "", "caption": "", "headline": "", "stat": None, "transition": "cut",
                 "camera": [{"time": 0, "x": 0.5, "y": 0.5, "zoom": 1.0}, {"time": 2, "x": 0.5, "y": 0.5, "zoom": 1.15}]})
    for c in hook.get("characters") or []:
        c["actions"] = [{"type": "surprised", "start": 0.1, "end": 0.8, "emotion": "surprised", "face": "camera"}]
    scenes.insert(0, hook)
    return board


MAX_SECONDS = 30.0


def enforce_max_duration(board, limit=MAX_SECONDS):
    """Hard cap: squeeze every non-hook scene (and all its timings) so the video fits in `limit` s."""
    scenes = board.get("scenes") or []
    dur = lambda sc: clamp(float(sc.get("duration", 4)), 0.5, 30)
    total = sum(dur(sc) for sc in scenes)
    if total <= limit:
        return board
    fixed = sum(dur(sc) for sc in scenes if sc.get("hook_text"))
    k = max(0.1, (limit - fixed) / max(1e-6, total - fixed)) * 0.999
    for sc in scenes:
        if sc.get("hook_text"):
            continue
        sc["duration"] = dur(sc) * k
        for c in sc.get("characters") or []:
            for a in c.get("actions") or []:
                for f in ("start", "end"):
                    if a.get(f) is not None:
                        a[f] *= k
        for key in sc.get("camera") or []:
            key["time"] = key.get("time", 0) * k
        for e in sc.get("effects") or []:
            for f in ("start", "end"):
                if e.get(f) is not None:
                    e[f] *= k
        for p in sc.get("props") or []:
            for f in ("collapse_at", "die_at"):
                if p.get(f) is not None and p[f] >= 0:
                    p[f] *= k
        st = sc.get("stat")
        if st:
            for f in ("count_start", "count_end"):
                if st.get(f) is not None:
                    st[f] *= k
    return board


def draw_hook(d, sc, t, OW, OH):
    """Big punchy text that is fully on screen from frame 1 and slams into place."""
    U = min(OW, OH)
    portrait = OH > OW
    text = sc.get("hook_text") or ""
    emph = {w.strip(".,!?\"'").lower() for w in (sc.get("hook_emphasis") or "").split()}
    k = clamp(t / 0.18, 0, 1)
    scale = 1 + 0.14 * (1 - ease_out_back(k, 2.2)) if k < 1 else 1.0
    base = U * (0.13 if portrait else 0.105)
    size = base * scale
    f = font(size, "bold")
    lines = wrap(text, d, font(base, "bold"), OW * (0.86 if portrait else 0.78))[:4]
    lh = size * 1.12
    y = OH * (0.12 if portrait else 0.09)  # top area, clear of the subject and phone UI
    stroke = max(2, int(size * 0.07))
    for line in lines:
        words = line.split(" ")
        w_total = d.textlength(line, font=f)
        x = (OW - w_total) / 2
        for wi, word in enumerate(words):
            hot = word.strip(".,!?\"'").lower() in emph
            col = GOLD if hot else (250, 240, 220)
            d.text((x + size * 0.04, y + size * 0.05), word, font=f, fill=(10, 8, 25, 140))
            d.text((x, y), word, font=f, fill=col + (255,), stroke_width=stroke, stroke_fill=(20, 16, 40, 230))
            ww = d.textlength(word, font=f)
            if hot:
                u = ease_in_out((t - 0.2) / 0.3)
                if u > 0:
                    wobbly_line(d, [(x, y + size * 1.12), (x + ww * u, y + size * 1.08)], GOLD + (255,),
                                size * 0.07, seed=wi)
            x += ww + d.textlength(" ", font=f)
        y += lh


def draw_overlays(layer, sc, t, dur, OW, OH):
    d = ImageDraw.Draw(layer)
    U = min(OW, OH)
    portrait = OH > OW
    out_a = clamp((dur - t) / FADE, 0, 1)
    if sc.get("hook_text"):
        draw_hook(d, sc, t, OW, OH)
        return
    top = OH * (0.055 if portrait else 0.07)
    # label (top-left, with hand-drawn underline)
    label = sc.get("label") or ""
    if label:
        f = font(U * (0.06 if portrait else 0.045), "bold")
        x, y = OW * 0.05, top
        d.text((x, y), label, font=f, fill=CREAM + (int(255 * out_a),))
        w = d.textlength(label, font=f)
        k = ease_in_out(t / 0.5)
        if k > 0:
            fh = f.size
            wobbly_line(d, [(x - U * 0.005, y + fh * 1.35), (x + (w + U * 0.02) * k, y + fh * 1.28)],
                        CREAM + (int(220 * out_a),), U * 0.006, seed=3)
    # caption (top centre; wraps to several lines on a phone)
    cap = sc.get("caption") or ""
    next_y = OH * 0.17 if portrait else 0.0  # where text below the caption may start (phone)
    if cap:
        f = font(U * (0.064 if portrait else 0.042), "bold")
        col = CREAM + (int(255 * out_a),)
        y = OH * 0.115 if portrait else top
        t0 = 0.35
        for line in wrap(cap, d, f, OW * (0.86 if portrait else 0.6)):
            w = d.textlength(line, font=f)
            reveal_text(d, ((OW - w) / 2, y), line, f, col, t0, t, cps=32, rise=U * 0.01)
            t0 += len(line) / 32
            y += f.size * 1.25
        next_y = max(next_y, y + U * 0.02)
    # headline (big; left on landscape, centred on a phone)
    head = sc.get("headline") or ""
    if head:
        f = font(U * (0.092 if portrait else 0.085), "bold")
        lines = wrap(head, d, f, OW * (0.9 if portrait else 0.42))
        t0 = 0.4
        for li, line in enumerate(lines):
            col = (CREAM if li == 0 and len(lines) > 1 else GOLD)
            col = col[:3] + (int(255 * out_a),)
            if portrait:
                xy = ((OW - d.textlength(line, font=f)) / 2, next_y + li * f.size * 1.2)
            else:
                xy = (OW * 0.05, OH * (0.27 + li * 0.11))
            reveal_text(d, xy, line, f, col, t0, t, cps=20, rise=U * 0.015)
            t0 += len(line) / 20 + 0.15
        if portrait:
            next_y += len(lines) * f.size * 1.2 + U * 0.02
    # stat (big counting number; right on landscape, centred under the caption on a phone)
    st = sc.get("stat")
    if st and st.get("show"):
        cx, cy = (OW * 0.5, max(OH * 0.27, next_y + U * 0.15 * 0.6)) if portrait else (OW * 0.82, OH * 0.25)
        c0, c1 = float(st.get("count_start", 0.3)), float(st.get("count_end", 1.6))
        k = clamp((t - c0) / max(0.1, c1 - c0), 0, 1)
        k = 1 - (1 - k) ** 3
        frm, to = float(st.get("from", 0)), float(st.get("to", 0))
        v = frm + (to - frm) * k
        dec = int(clamp(st.get("decimals", 1), 0, 3))
        txt = f"{v:+.{dec}f}" if (frm < 0 or to < 0 or st.get("sign")) else f"{v:.{dec}f}"
        txt = txt.replace("-", "\u2212") + (st.get("suffix") or "")
        pop = ease_out_back(clamp((t - 0.2) / 0.4, 0, 1))
        big = U * (0.15 if portrait else 0.085)
        if pop > 0:
            f = font(big * max(0.3, pop), "bold")
            w = d.textlength(txt, font=f)
            col = (GOLD if st.get("highlight") else CREAM) + (int(255 * out_a * min(1, pop)),)
            d.text((cx - w / 2, cy - big * 0.6), txt, font=f, fill=col)
        sub = st.get("sub") or ""
        if sub:
            f2 = font(U * (0.05 if portrait else 0.034), "bold")
            w2 = d.textlength(sub, font=f2)
            a = clamp((t - 0.7) / 0.4, 0, 1) * out_a
            d.text((cx - w2 / 2, cy + big * 0.75), sub, font=f2, fill=CREAM[:3] + (int(230 * a),))
    # title card
    if sc.get("set") == "title":
        title = sc.get("title_text") or ""
        tsize = U * 0.15
        f = font(tsize, "bold")
        while d.textlength(title, font=f) > OW * 0.9 and tsize > 10:
            tsize *= 0.92
            f = font(tsize, "bold")
        w = d.textlength(title, font=f)
        x0 = (OW - w) / 2
        y0 = OH * (0.4 if portrait else 0.36)
        x = x0
        step = min(0.12, 0.6 / max(1, len(title)))
        for i, ch in enumerate(title):
            a = clamp((t - 0.4 - i * step) / 0.15, 0, 1)
            if a > 0:
                s_ = ease_out_back(a)
                fs = font(tsize * (0.6 + 0.4 * s_), "bold")
                cw = d.textlength(ch, font=f)
                cw2 = d.textlength(ch, font=fs)
                d.text((x + (cw - cw2) / 2, y0 + (tsize - tsize * (0.6 + 0.4 * s_)) * 0.6), ch, font=fs,
                       fill=(250, 238, 215, int(255 * a * out_a)))
            x += d.textlength(ch, font=f)
        t_ul = 0.4 + len(title) * step + 0.2
        k = ease_in_out((t - t_ul) / 0.8)
        if k > 0:
            pts = [(x0 + w * u, y0 + tsize * 1.35 + U * 0.008 * math.sin(u * 22)) for u in np.linspace(0, k, 60)]
            d.line(pts, fill=(170, 140, 240, int(255 * out_a)), width=int(U * 0.009), joint="curve")
        f2 = font(U * (0.05 if portrait else 0.034), "bold")
        y = y0 + tsize * 1.8
        for li, sub in enumerate([s_ for s_ in (sc.get("subtitle") or "").split("\n") if s_][:3]):
            a = clamp((t - t_ul - 0.1 - li * 0.3) / 0.35, 0, 1) * out_a
            col = (250, 238, 215) if li == 0 else (170, 140, 240)
            for line in wrap(sub, d, f2, OW * 0.86):
                w2 = d.textlength(line, font=f2)
                d.text(((OW - w2) / 2, y), line, font=f2, fill=col + (int(255 * a),))
                y += f2.size * 1.3


def wrap(text, d, f, max_w):
    out = []
    for para in text.split("\n"):
        line = ""
        for word in para.split():
            test = (line + " " + word).strip()
            if d.textlength(test, font=f) > max_w and line:
                out.append(line)
                line = word
            else:
                line = test
        if line:
            out.append(line)
    return out


def draw_notebook(world, scene, sc, t, dur, char_color):
    """Handwritten list on the left page, with a hand + pen writing it."""
    lines = sc.get("notebook_lines") or []
    if not lines or not hasattr(scene, "notebook_rect"):
        return
    x0, y0, x1, y1 = scene.notebook_rect
    W, H = world.size
    U = min(W, H)
    d = ImageDraw.Draw(world, "RGBA")
    f = font(U * 0.046 * (1.25 if H > W else 1), "bold")
    total = sum(len(l) for l in lines)
    write_time = max(1.0, dur - 1.2)
    cps = max(10, total / write_time)
    tt, pen = 0.4, None
    for i, line in enumerate(lines):
        x, y = x0 + U * 0.07, y0 + U * 0.12 + i * f.size * 1.45
        end = reveal_text(d, (x, y), line, f, (60, 50, 60, 255), tt, t, cps=cps)
        n = int(clamp((t - tt) * cps, 0, len(line)))
        if 0 < n:
            pen = (x + d.textlength(line[:n], font=f), y + f.size * 0.85)
        tt += len(line) / cps + 0.25
    if pen:
        px, py = pen
        px += math.sin(t * 25) * U * 0.004
        # arm reaching in from the bottom-right, curving up to the pen
        sx, sy = W * 0.72, H + U * 0.08
        cx, cy = px + U * 0.28, py + U * 0.12
        pts = []
        for u in np.linspace(0, 1, 30):
            a, b = (1 - u) ** 2, 2 * u * (1 - u)
            pts.append((a * sx + b * cx + u * u * px, a * sy + b * cy + u * u * py))
        w = int(U * 0.05)
        outline = tuple(int(c * 0.55) for c in char_color)
        d.line([(px, py + H * 0.01), (px + U * 0.06, py - U * 0.09)], fill=(60, 50, 60), width=int(U * 0.009))
        d.line(pts, fill=outline, width=w + int(U * 0.008), joint="curve")
        d.line(pts, fill=char_color, width=w, joint="curve")
        r = U * 0.03
        d.ellipse([px - r * 0.2, py - r * 0.3, px + r * 1.6, py + r * 1.5], fill=char_color, outline=outline, width=int(U * 0.004))


def dust(arr, t, OW, OH, seed):
    rng = random.Random(seed)
    for _ in range(14):
        x0, y0 = rng.uniform(0, OW), rng.uniform(0.1, 0.8) * OH
        sp = rng.uniform(0.004, 0.012)
        x = (x0 + t * sp * OW * 0.4 + math.sin(t * 0.7 + x0) * OW * 0.01) % OW
        y = (y0 - t * sp * OH * 0.3 + math.sin(t * 0.5 + y0) * OH * 0.01) % OH
        b = 0.5 + 0.5 * math.sin(t * rng.uniform(0.5, 1.5) + x0)
        add_glow(arr, x, y, min(OW, OH) * 0.004 * (1 + b), (255, 225, 180), 0.18 + 0.2 * b)


# ------------------------------------------------------------------ frame

ROWS = 32  # full-frame maths runs in strips this tall so the working data stays in the CPU cache


def film_look(arr, paper, vig, grain, flash):
    """Paper, vignette, grain and white flash on a float (H,W,3) frame -> uint8 (H,W,3)."""
    out = np.empty(arr.shape, np.uint8)
    for y in range(0, arr.shape[0], ROWS):
        rows = slice(y, y + ROWS)
        a = arr[rows].transpose(2, 0, 1).copy()  # one colour at a time is far faster for numpy
        a *= paper[rows, :, 0]
        a *= vig[rows, :, 0]
        a += grain[rows, :, 0]
        if flash > 0:
            a *= 1 - flash * 0.85
            a += np.array([255, 244, 220], np.float32)[:, None, None] * flash * 0.85
        out[rows] = np.clip(a, 0, 255, out=a).transpose(1, 2, 0)
    return out


def compose(scene, actors, sc, si, t, dur, fi_global, char_color, W, H, OW, OH, tex):
    paper, vig, grains, fogtex = tex
    world = scene.bg.copy()
    lights = scene.draw_dynamic(world, t)
    for a in actors:
        lights += a.draw(world, t, fi_global)
    lights += scene.draw_dynamic(world, t, front=True)
    fx_l, flash, fx_shake = effects.draw_effects(ImageDraw.Draw(world, "RGBA"), scene, sc.get("effects"), t)
    lights += fx_l
    draw_notebook(world, scene, sc, t, dur, char_color)

    box = camera_box(camera_at(sc.get("camera"), t), t, W, H)
    amp = min(W, H) * 0.008 * (1 - t / 0.35) if sc.get("hook_text") and t < 0.35 else 0.0
    amp = max(amp, min(W, H) * fx_shake)
    if amp > 0:
        dx, dy = amp * math.sin(t * 90), amp * math.cos(t * 75)
        # inset first (a slight zoom) so the shaken view never leaves the world
        ax, ay = amp * 1.05, amp * 1.05 * (box[3] - box[1]) / (box[2] - box[0])
        box = (box[0] + ax + dx, box[1] + ay + dy * 0.56, box[2] - ax + dx, box[3] - ay + dy * 0.56)
        box = (max(0, box[0]), max(0, box[1]), min(W, box[2]), min(H, box[3]))
    frame = world.resize((OW, OH), Image.BICUBIC, box=box)
    arr = np.asarray(frame, np.float32).copy()
    sx = OW / (box[2] - box[0])
    for (lx, ly, r, col, inten) in lights:
        add_glow(arr, (lx - box[0]) * sx, (ly - box[1]) * sx, r * sx, col, inten)
    if scene.fog > 0:
        off = int((t * OW * 0.012 + si * 200) % OW)
        for y in range(0, OH, ROWS):
            rows = arr[y:y + ROWS]
            half = fogtex[y:y + ROWS, off:off + OW] * scene.fog * 0.5
            keep = 1 - half
            for c, col in enumerate((150, 140, 175)):
                rows[..., c] = rows[..., c] * keep + col * half
    if scene.dust:
        dust(arr, t, OW, OH, si)
    img = Image.fromarray(film_look(arr, paper, vig, grains[(fi_global // 2) % len(grains)], flash))

    layer = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
    draw_overlays(layer, sc, t, dur, OW, OH)
    box = layer.getbbox()
    if box:  # blend only the part that has text on it
        text = Image.alpha_composite(img.crop(box).convert("RGBA"), layer.crop(box))
        img.paste(text.convert("RGB"), box[:2])
    return img


def preview(board, out_path, width=360, height=640, at=0.6):
    """Contact sheet: one still per scene at fraction `at` of its duration."""
    W, H = int(width * 1.5), int(height * 1.5)
    tex = (paper_texture(width, height), vignette(width, height), grain_bank(width, height), fog_texture(width, height))
    stills = []
    enforce_max_duration(ensure_hook(board))
    for si, sc in enumerate(board["scenes"]):
        dur = clamp(float(sc.get("duration", 4)), 0.5, 30)
        scene = Scene(sc, W, H, seed=si + 1)
        actors = [Actor(c, scene, W, H, i) for i, c in enumerate(sc.get("characters") or [])]
        col = actors[0].color if actors else (232, 166, 90)
        tt = 0.5 if sc.get("hook_text") else dur * at
        stills.append(compose(scene, actors, sc, si, tt, dur, 0, col, W, H, width, height, tex))
    cols = 3 if width > height else 5
    rows = math.ceil(len(stills) / cols)
    sheet = Image.new("RGB", (cols * width, rows * height))
    for i, im in enumerate(stills):
        sheet.paste(im, ((i % cols) * width, (i // cols) * height))
    sheet.save(out_path)


# ------------------------------------------------------------------ main

def render(board, out_path, width=720, height=1280, fps=30, supersample=1.5, progress=True, music=True):
    OW, OH = width, height
    W, H = int(OW * supersample), int(OH * supersample)
    scenes = enforce_max_duration(ensure_hook(board)).get("scenes") or []
    if not scenes:
        raise ValueError("Storyboard has no scenes")
    tmp = tempfile.mkdtemp(prefix="animbot_")
    vid_path = os.path.join(tmp, "video.mp4")
    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{OW}x{OH}", "-r", str(fps), "-i", "-",
         "-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p", "-crf", "18", vid_path],
        stdin=subprocess.PIPE,
    )
    paper = paper_texture(OW, OH)
    vig = vignette(OW, OH)
    grains = grain_bank(OW, OH)
    fogtex = fog_texture(OW, OH)
    bar = int(OH * 0.055) if OW > OH else 0
    total_frames = sum(int(clamp(float(s.get("duration", 4)), 0.5, 30) * fps) for s in scenes)
    fi_global, prev_last, timeline = 0, None, []

    for si, sc in enumerate(scenes):
        dur = clamp(float(sc.get("duration", 4)), 0.5, 30)
        scene = Scene(sc, W, H, seed=si + 1)
        actors = [Actor(c, scene, W, H, i) for i, c in enumerate(sc.get("characters") or [])]
        char_color = actors[0].color if actors else (232, 166, 90)
        trans = sc.get("transition", "fade")
        timeline.append((fi_global / fps, dur, sc, actors))
        nframes = int(dur * fps)
        last = None
        for fi in range(nframes):
            t = fi / fps
            img = compose(scene, actors, sc, si, t, dur, fi_global, char_color, W, H, OW, OH,
                          (paper, vig, grains, fogtex))

            # transitions (frame 1 of the video is never black; the hook hard-cuts out)
            after_hook = si > 0 and bool(scenes[si - 1].get("hook_text"))
            if after_hook:  # hard cut with a 3-frame flash, no fade from black
                if t < 0.1:
                    img = Image.blend(img, Image.new("RGB", (OW, OH), (255, 236, 200)), 0.22 * (1 - t / 0.1))
            elif trans == "dissolve" and prev_last is not None and t < 0.6:
                img = Image.blend(prev_last, img, ease_in_out(t / 0.6))
            elif si > 0 and trans not in ("cut", "dissolve") and t < FADE:
                img = Image.blend(Image.new("RGB", (OW, OH)), img, ease_in_out(t / FADE))
            nxt = scenes[si + 1].get("transition", "fade") if si + 1 < len(scenes) else "fade"
            if nxt == "fade" and dur - t < FADE and not sc.get("hook_text"):
                img = Image.blend(Image.new("RGB", (OW, OH)), img, ease_in_out((dur - t) / FADE))
            a = np.asarray(img).copy()
            if bar:
                a[:bar] = 0
                a[OH - bar:] = 0
            ff.stdin.write(a.tobytes())
            last = img
            fi_global += 1
            if progress and fi_global % fps == 0:
                print(f"\r  rendering {fi_global}/{total_frames} frames", end="", flush=True)
        prev_last = last
        scene.bg = None  # the soundtrack still needs the actors (and their scene), but not the painting
    ff.stdin.close()
    if ff.wait() != 0:
        raise RuntimeError("ffmpeg failed")
    if progress:
        print(f"\r  rendered {fi_global} frames ({fi_global / fps:.1f}s)            ")

    if music:
        wav = os.path.join(tmp, "audio.wav")
        audio.soundtrack(timeline, fi_global / fps, wav, seed=len(board.get("title", "")))
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", vid_path, "-i", wav, "-c:v", "copy",
                            "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out_path])
        if r.returncode != 0:
            raise RuntimeError("ffmpeg mux failed")
    else:
        os.replace(vid_path, out_path)
