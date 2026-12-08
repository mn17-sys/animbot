"""Render a storyboard with Remotion (React). Python writes the soundtrack; Remotion draws every frame."""

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import audio
from character import Actor
from render import clamp, enforce_max_duration, ensure_hook
from world import Scene

HERE = Path(__file__).resolve().parent
PROJECT = HERE / "remotion"


def _npx():
    exe = shutil.which("npx") or shutil.which("npx.cmd")
    if not exe:
        raise RuntimeError("Remotion needs Node.js. Install it from https://nodejs.org (LTS), then run this again.")
    return exe


def _ensure_installed():
    if (PROJECT / "node_modules" / "remotion").exists():
        return
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if not npm:
        raise RuntimeError("Remotion needs Node.js. Install it from https://nodejs.org (LTS), then run this again.")
    print("First run: installing Remotion (one time)...")
    subprocess.run([npm, "install"], cwd=PROJECT, check=True)


def _soundtrack(board, fps, wav_path, music_file=None, music_volume=0.6, music_start=0.0):
    """Same synced soundtrack as before: timing comes from the storyboard (scene lengths in whole frames)."""
    timeline, t = [], 0.0
    for i, sc in enumerate(board["scenes"]):
        dur = int(clamp(float(sc.get("duration", 4)), 0.5, 30) * fps) / fps
        scene = Scene(sc, 360, 640, seed=i + 1)
        actors = [Actor(c, scene, 360, 640, j) for j, c in enumerate(sc.get("characters") or [])]
        timeline.append((t, dur, sc, actors))
        t += dur
    audio.soundtrack(timeline, t, str(wav_path), seed=len(board.get("title", "")),
                     music_file=music_file, music_volume=music_volume, music_start=music_start, root=HERE)


def render(board, out_path, hd=False, fps=30, music=True, style=None, music_file=None, music_volume=0.6, music_start=0.0):
    """style: "storybook" (default) or "pixel"; falls back to board["style"]."""
    _ensure_installed()
    board = enforce_max_duration(ensure_hook(json.loads(json.dumps(board))))
    if not board.get("scenes"):
        raise ValueError("Storyboard has no scenes")
    board["fps"] = fps
    style = style or board.get("style") or "storybook"
    comp = "PixelStory" if style == "pixel" else "Story"
    public = PROJECT / "public"
    audio_name = ""
    if music:
        audio_name = "_soundtrack.wav"
        _soundtrack(board, fps, public / audio_name, music_file, music_volume, music_start)
    tmp = Path(tempfile.mkdtemp(prefix="animbot_"))
    props = tmp / "props.json"
    props.write_text(json.dumps({"board": board, "audio": audio_name, "hd": bool(hd)}))
    out = Path(out_path).resolve()
    cmd = [_npx(), "remotion", "render", "src/index.ts", comp, str(out), f"--props={props}",
           "--codec=h264", "--crf=18", "--pixel-format=yuv420p"]
    r = subprocess.run(cmd, cwd=PROJECT, env=dict(os.environ))
    if music:
        (public / audio_name).unlink(missing_ok=True)
    shutil.rmtree(tmp, ignore_errors=True)
    if r.returncode != 0:
        raise RuntimeError("Remotion render failed (see the messages above)")
