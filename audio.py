"""Procedural soundtrack: soft pad + music-box melody + synced sound effects."""

import random
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

import effects

SR = 44100


def _env(n, attack, release):
    e = np.ones(n, np.float32)
    a, r = int(attack * SR), int(release * SR)
    if a:
        e[:a] = np.linspace(0, 1, a)
    if r:
        e[-r:] *= np.linspace(1, 0, r)
    return e


def _note(freq, dur, kind="pad"):
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    if kind == "pad":
        w = sum(np.sin(2 * np.pi * freq * d * t) for d in (0.997, 1.0, 1.004)) / 3
        w += 0.25 * np.sin(2 * np.pi * freq * 2 * t)
        return w * _env(n, dur * 0.35, dur * 0.4)
    if kind == "pluck":
        w = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2 * t) + 0.1 * np.sin(2 * np.pi * freq * 3 * t)
        return w * np.exp(-t * 3.2) * _env(n, 0.004, 0.05)
    if kind == "bell":
        w = sum(a * np.sin(2 * np.pi * freq * m * t) for m, a in ((1, 1), (2.76, 0.4), (5.4, 0.2), (8.9, 0.1)))
        return w * np.exp(-t * 2.5) * _env(n, 0.002, 0.05)
    raise ValueError(kind)


def _noise_burst(dur, lp=0.5, decay=40, seed=0):
    n = int(dur * SR)
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(n).astype(np.float32)
    k = max(1, int(1 / max(lp, 1e-3)))
    x = np.convolve(x, np.ones(k) / k, mode="same")
    t = np.arange(n) / SR
    return x * np.exp(-t * decay)


def _add(buf, sig, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i < 0:
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G
SCALE = [69, 72, 74, 76, 79, 81, 84]                             # A minor pentatonic


def load_audio(path, start=0.0, length=None, channels=1):
    """Decode any audio file (mp3, m4a, wav...) to float32 at SR with ffmpeg. Shape (n,) or (n, 2)."""
    ff = shutil.which("ffmpeg")
    if not ff:
        raise RuntimeError("ffmpeg is needed to read audio files")
    cmd = [ff, "-v", "error", "-ss", str(max(0.0, start)), "-i", str(path)]
    if length:
        cmd += ["-t", str(length)]
    cmd += ["-f", "f32le", "-ac", str(channels), "-ar", str(SR), "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    return x.reshape(-1, 2) if channels == 2 else x


def _smooth_env(n, spans, low, ramp=0.15):
    """1.0 everywhere except `low` during spans [(a, b)] (seconds), with short ramps."""
    env = np.ones(n, np.float32)
    r = int(ramp * SR)
    for a, b in spans:
        i, j = max(0, int(a * SR)), min(n, int(b * SR))
        env[i:j] = np.minimum(env[i:j], low)
        if r:
            k0 = max(0, i - r)
            env[k0:i] = np.minimum(env[k0:i], np.linspace(1, low, i - k0))
            k1 = min(n, j + r)
            env[j:k1] = np.minimum(env[j:k1], np.linspace(low, 1, k1 - j))
    return env


def soundtrack(timeline, total, path, seed=0, music_file=None, music_volume=0.6, music_start=0.0, root="."):
    """music_file: None = built-in music, "none" = no music (SFX + voice only), else a path to any audio file
    that replaces the built-in music (e.g. a sound you have the rights to). Voiceover WAVs come from each
    scene's "voiceover_file"; music and effects duck under the voice."""
    rng = random.Random(seed)
    n = int((total + 1.5) * SR)
    music = np.zeros(n, np.float32)
    sfx = np.zeros(n, np.float32)
    voice = np.zeros(n, np.float32)
    spans = []
    for start, dur, sc, _ in timeline:
        vf = sc.get("voiceover_file")
        if vf and (Path(root) / vf).exists():
            v = load_audio(Path(root) / vf)
            at = start + float(sc.get("voiceover_at", 0.12))
            v = v[: max(0, int((start + dur - at) * SR))]  # never spill into the next scene
            _add(voice, v, at, 1.0)
            spans.append((at, at + len(v) / SR))

    # music: 4-chord progression, 2 bars each at ~66 bpm
    beat = 60 / 66
    bar = beat * 4
    t, ci = 0.0, 0
    while music_file is None and t < total + 1:
        chord = CHORDS[ci % 4]
        for m in chord:
            _add(music, _note(midi(m - 12), bar * 2 + 1.0, "pad"), t, 0.10)
        _add(music, _note(midi(chord[0] - 24), bar * 2 + 1.0, "pad"), t, 0.08)
        for b in range(8):
            for half in (0, 0.5):
                if rng.random() < (0.45 if half == 0 else 0.18):
                    m = rng.choice([x for x in SCALE if (x - chord[0]) % 12 in (0, 3, 4, 7, 9, 10) or rng.random() < 0.2])
                    _add(music, _note(midi(m), 2.5, "pluck"), t + (b + half) * beat, 0.11)
        t += bar * 2
        ci += 1

    # sound effects synced to the picture
    for start, dur, sc, actors in timeline:
        kinds = {p.get("kind") for p in sc.get("props") or []}
        if kinds & {"big_clock", "wall_clock", "pendulum", "tower"}:
            for k in range(int(dur)):
                tick = _noise_burst(0.06, lp=0.3 if k % 2 else 0.5, decay=90, seed=k % 2)
                _add(sfx, tick, start + k + 0.05, 0.25)
        if start > 0:  # soft whoosh into each scene
            w = _noise_burst(0.9, lp=0.05, decay=3, seed=9) * np.sin(np.linspace(0, np.pi, int(0.9 * SR)))
            _add(sfx, w, start - 0.45, 0.10)
        for a in actors:
            for s in a.segs:
                if s["t1"] > 1e8:
                    continue
                if s["kind"] in ("walk", "run", "climb") and abs(s["x1"] - s["x0"]) > 1e-3:
                    step = 0.27 if s["kind"] == "run" else 0.42
                    tt = s["t0"] + 0.15
                    while tt < min(s["t1"], dur) - 0.1:
                        _add(sfx, _noise_burst(0.08, lp=0.08, decay=60, seed=int(tt * 10)), start + tt, 0.35)
                        tt += step
                elif s["kind"] in ("cheer", "jump", "surprised"):
                    for k, m in enumerate((76, 79, 84)):
                        _add(sfx, _note(midi(m), 2.0, "bell"), start + s["t0"] + 0.1 + k * 0.09, 0.07)
        for at, kind, size in effects.effect_events(sc.get("effects")):
            at += start
            if kind in ("boom", "mega"):
                big = kind == "mega"
                L = 2.5 if big else 1.2
                tt = np.arange(int(L * SR)) / SR
                f0 = 38 if big else 55 + 30 * (1 - min(1, size / 0.3))
                thump = np.sin(2 * np.pi * (f0 + 60 * np.exp(-tt * 15)) * tt) * np.exp(-tt * (1.6 if big else 4))
                crack = _noise_burst(L, lp=0.25, decay=2.5 if big else 6, seed=int(at * 100) % 97)
                g = 1.0 if big else min(0.75, 0.3 + size * 1.5)
                _add(sfx, thump * 0.9 + crack * 0.6, at, g)
            elif kind == "bounce":
                _add(sfx, _noise_burst(0.15, lp=0.4, decay=70, seed=3) + _note(midi(64), 0.15, "pluck") * 0.5, at, 0.3)
            elif kind == "beep":
                _add(sfx, _note(midi(93), 0.12, "pluck"), at, 0.12)
            elif kind == "throw":
                w = _noise_burst(0.35, lp=0.08, decay=5, seed=8) * np.sin(np.linspace(0, np.pi, int(0.35 * SR)))
                _add(sfx, w, at, 0.3)
        for a in actors:  # fuse hiss + giggle cue on laughs
            for s_ in a.segs:
                if s_["kind"] == "laugh" and s_["t1"] < 1e8:
                    for k in range(4):
                        _add(sfx, _note(midi(84 - k * 2), 0.25, "pluck"), start + s_["t0"] + 0.08 + k * 0.13, 0.08)
        st = sc.get("stat")
        if st and st.get("show"):
            _add(sfx, _note(midi(88), 0.6, "bell"), start + 0.25, 0.05)
        if sc.get("set") == "title":
            for k, _ in enumerate(sc.get("title_text") or ""):
                _add(sfx, _note(midi(81 + (k % 3) * 2), 0.8, "pluck"), start + 0.4 + k * 0.12, 0.08)

    # the hook: low boom on frame 1, a riser into the cut, then the music drops in
    hook = next(((st, du) for st, du, sc, _ in timeline if sc.get("hook_text")), None)
    if hook:
        hs, hd = hook
        tt = np.arange(int(1.6 * SR)) / SR
        boom = np.sin(2 * np.pi * (48 + 40 * np.exp(-tt * 12)) * tt) * np.exp(-tt * 3.5)
        _add(sfx, boom, hs, 0.9)
        _add(sfx, _noise_burst(0.25, lp=0.2, decay=18, seed=4), hs, 0.35)
        rl = min(0.9, hd * 0.6)
        rn = int(rl * SR)
        riser = _noise_burst(rl, lp=0.15, decay=0, seed=5) * np.linspace(0, 1, rn) ** 2
        _add(sfx, riser, hs + hd - rl, 0.12 if spans else 0.25)
        _add(sfx, boom[: int(0.8 * SR)], hs + hd, 0.5)
        env = np.ones(n, np.float32)
        a, b = int(hs * SR), int((hs + hd) * SR)
        env[a:b] = 0.25
        env[b:b + int(0.4 * SR)] = np.linspace(0.25, 1, len(env[b:b + int(0.4 * SR)]))
        music *= env

    # gentle low-pass on the music for warmth
    music = np.convolve(music, np.ones(6) / 6, mode="same")
    mix = music + sfx
    if np.abs(mix).max() > 1e-6:
        mix /= np.abs(mix).max() / 0.8
    # slight stereo width: delay one channel a few ms
    d = int(0.012 * SR)
    right = np.concatenate([np.zeros(d, np.float32), mix[:-d]]) * 0.9 + mix * 0.1
    st = np.stack([mix, right], axis=1)
    if music_file and music_file != "none":
        ext = load_audio(music_file, music_start, total + 1.5, channels=2)
        ext /= max(1e-6, np.abs(ext).max())
        buf = np.zeros_like(st)
        buf[: min(n, len(ext))] = ext[:n]
        st = st * 0.85 + buf * music_volume
    duck = _smooth_env(n, spans, 0.4)
    st = st * duck[:, None] + voice[:, None] * 0.9
    fade = int(1.5 * SR)
    st[n - fade:] *= np.linspace(1, 0, fade)[:, None]
    st = st[: int(total * SR)]
    peak = np.abs(st).max()
    if peak > 0.97:
        st *= 0.97 / peak
    stereo = (st * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(stereo.tobytes())
