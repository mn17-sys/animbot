#!/usr/bin/env python3
"""Make voiceover WAVs for scenes that have a "voiceover" line, using Kokoro (open-source TTS, Apache 2.0).

  pip install kokoro-onnx soundfile
  # model files: kokoro-v1.0.onnx + voices-v1.0.bin from
  #   https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
  python voice.py stories/ziggs_deadlock_pixel.json --models path/to/folder [--voice am_michael] [--speed 1.1]

Writes voice/<story>_<scene>.wav and stores the path in the scene as "voiceover_file", so rendering
never needs Kokoro: the WAV is just mixed into the soundtrack (music ducks under it).
"""

import argparse
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent


def synth(text, models, voice, speed, lang="en-us"):
    from kokoro_onnx import Kokoro
    k = Kokoro(str(Path(models) / "kokoro-v1.0.onnx"), str(Path(models) / "voices-v1.0.bin"))
    samples, sr = k.create(text, voice=voice, speed=speed, lang=lang)
    samples = np.asarray(samples, dtype=np.float32)
    # trim silence, short fades, normalise to -1 dBFS
    idx = np.where(np.abs(samples) > 0.01)[0]
    if len(idx):
        samples = samples[max(0, idx[0] - int(0.02 * sr)): idx[-1] + int(0.06 * sr)]
    f = int(0.01 * sr)
    samples[:f] *= np.linspace(0, 1, f)
    samples[-f:] *= np.linspace(1, 0, f)
    samples *= 0.89 / max(1e-6, np.abs(samples).max())
    return samples, sr


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("storyboard")
    ap.add_argument("--models", required=True, help="folder with kokoro-v1.0.onnx and voices-v1.0.bin")
    ap.add_argument("--voice", default="am_michael", help="Kokoro voice id, e.g. am_michael, am_puck, af_heart")
    ap.add_argument("--speed", type=float, default=1.1)
    args = ap.parse_args()
    import soundfile as sf

    path = Path(args.storyboard)
    board = json.loads(path.read_text())
    out_dir = HERE / "voice"
    out_dir.mkdir(exist_ok=True)
    for i, sc in enumerate(board["scenes"]):
        text = sc.get("voiceover")
        if not text:
            continue
        samples, sr = synth(text, args.models, sc.get("voice") or args.voice, args.speed)
        out = out_dir / f"{path.stem}_{i + 1}.wav"
        sf.write(out, samples, sr, subtype="PCM_16")
        sc["voiceover_file"] = out.relative_to(HERE).as_posix()
        print(f"scene {i + 1}: {len(samples) / sr:.2f}s -> {out.name}  \"{text}\"")
    path.write_text(json.dumps(board, indent=1))


if __name__ == "__main__":
    main()
