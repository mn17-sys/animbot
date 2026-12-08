#!/usr/bin/env python3
"""animbot: give it an idea or a script, get an animated MP4.

  python animbot.py "a cat who wants to fly to the moon"
  python animbot.py --script my_story.txt --seconds 30
  python animbot.py --storyboard out/cat.json        # re-render an edited storyboard
  python animbot.py --demo                           # offline sample, no API key needed
  python animbot.py --storyboard stories/x.json --hd   # renders with Remotion (default)
  python animbot.py --storyboard stories/x.json --hd --style pixel   # 2D pixel-art look
  python animbot.py --storyboard stories/x.json --hd --music sound.mp3 --music-start 12   # your own track
"""

import argparse
import json
import re
import sys
from pathlib import Path


EXAMPLES = Path(__file__).with_name("examples")


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "video"


def vertical_of(board, args):
    """Storyboards remember the format they were composed for; default is phone (9:16)."""
    fmt = board.get("format")
    if fmt in ("vertical", "landscape"):
        return fmt == "vertical"
    return not args.landscape


def main():
    ap = argparse.ArgumentParser(description="Generate animated videos from an idea or script.")
    ap.add_argument("idea", nargs="?", help="Idea or short script, in quotes")
    ap.add_argument("--script", help="Path to a text file with a script or story")
    ap.add_argument("--storyboard", help="Render an existing storyboard JSON (skips Claude)")
    ap.add_argument("--demo", action="store_true", help="Render the built-in sample (no API key)")
    ap.add_argument("--seconds", type=int, default=30, help="Target video length in seconds (default and max 30)")
    ap.add_argument("-o", "--out", help="Output .mp4 path (default out/<title>.mp4)")
    ap.add_argument("--landscape", action="store_true", help="16:9 instead of the default 9:16 phone format")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--fast", action="store_true", help="Quicker preview render (lower quality)")
    ap.add_argument("--preview", action="store_true", help="Only save a contact sheet of stills (fast)")
    ap.add_argument("--hd", action="store_true", help="Full HD: 1080x1920 (or 1920x1080 with --landscape)")
    ap.add_argument("--no-audio", action="store_true", help="Skip the soundtrack")
    ap.add_argument("--music", help='Audio file to use as the music (replaces the built-in score), or "none" for SFX + voice only')
    ap.add_argument("--music-volume", type=float, default=0.6, help="Level of --music (0-1, default 0.6)")
    ap.add_argument("--music-start", type=float, default=0.0, help="Start this many seconds into --music (e.g. at the drop)")
    ap.add_argument("--style", choices=["storybook", "pixel"],
                    help="Look: storybook (default) or pixel (2D pixel art). Defaults to the storyboard's \"style\"")
    ap.add_argument("--engine", choices=["remotion", "pillow"], default="remotion",
                    help="Renderer: remotion (default, needs Node.js) or the older pure-Python pillow renderer")
    args = ap.parse_args()

    if args.demo:
        board = json.loads((EXAMPLES / ("lamplighter.json" if args.landscape else "lamplighter_vertical.json")).read_text())
    elif args.storyboard:
        board = json.loads(Path(args.storyboard).read_text())
    else:
        text = Path(args.script).read_text() if args.script else args.idea
        if not text:
            ap.error("give an idea, --script FILE, --storyboard FILE or --demo")
        from storyboard import generate_storyboard
        print("Writing storyboard with Claude...")
        board = generate_storyboard(text, min(30, args.seconds), vertical=not args.landscape)

    out = Path(args.out) if args.out else Path("out") / f"{slugify(board.get('title', 'video'))}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    board_path = out.with_suffix(".json")
    if not args.storyboard:
        board_path.write_text(json.dumps(board, indent=2))
        print(f"Storyboard: {board_path}  ({len(board['scenes'])} scenes, \"{board.get('title', '')}\")")

    if args.preview:
        from render import preview
        sheet = out.with_suffix(".preview.png")
        preview(board, str(sheet), *((640, 360) if vertical_of(board, args) is False else (360, 640)))
        print(f"Preview: {sheet}")
        return
    board["format"] = "vertical" if vertical_of(board, args) else "landscape"
    print(f"Rendering with {args.engine}...")
    if args.engine == "remotion":
        from render_remotion import render as render_remotion
        render_remotion(board, str(out), hd=args.hd, fps=args.fps, music=not args.no_audio, style=args.style,
                        music_file=args.music, music_volume=args.music_volume, music_start=args.music_start)
    else:
        from render import render
        if vertical_of(board, args):
            w, h = (1080, 1920) if args.hd else (720, 1280)
        else:
            w, h = (1920, 1080) if args.hd else (1280, 720)
        render(board, str(out), w, h, args.fps, supersample=1.0 if args.fast else 1.5, music=not args.no_audio)
    print(f"Video: {out}")


if __name__ == "__main__":
    sys.exit(main())
