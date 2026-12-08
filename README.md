# animbot

Give it an idea or a script, and it makes a storybook-style animated video (MP4 with sound):
dim painterly scenes, warm glowing lights, a rigged bean-shaped character who walks, climbs,
reaches, thinks and cheers, handwritten text, slow camera moves, fog, grain and a soft
generated soundtrack.

How it works:
1. `storyboard.py`: Claude (`claude-opus-5-5`) turns your idea or script into a storyboard JSON
   file with scenes, sets, props, character actions and emotions, camera keyframes and text.
2. `render.py`: draws every frame (sets in `world.py`, character rig in `character.py`, look in
   `style.py`), adds the soundtrack (`audio.py`) and encodes the result with ffmpeg.

## Phone format (default)
Videos are vertical 9:16 for TikTok, Reels and Shorts: 720x1280 by default, or 1080x1920 with `--hd`.
- Claude composes every scene for the tall frame: subject in the middle, props stacked vertically,
  text in the top area, and nothing important in the bottom 20% where the app's buttons sit.
- Text is sized for phones and wraps across several lines. There are no letterbox bars.
- `--landscape` makes a 16:9 video instead. Each storyboard JSON records which format it was
  written for (`"format"`), and re-rendering it uses that format.

## The hook (first 2 seconds)
Every video opens with a hook of 2.5 seconds or less, built to stop people scrolling away:
- Claude writes a curiosity-gap line of 7 words or fewer, such as a surprising claim, a bold question
  or the dramatic middle of the story. The answer is held back until the end. The 1-2 key words
  are shown in gold.
- The text is on screen in the very first frame (no fade from black), slams in with a small
  camera shake, and the camera punches in on the subject while the character reacts.
- Sound: a low boom on frame 1, a riser, then a hard cut into the story where the music starts.
- If a storyboard has no hook (for example, one you wrote by hand), one is built from its first
  headline. To change the hook, edit `hook_text` / `hook_emphasis` in the storyboard JSON.

## Pixel-art style

Add `--style pixel` (or `"style": "pixel"` in the storyboard) for a 2D pixel-art look:

- Every frame is drawn on a 135x240 canvas and scaled up 8x with square pixels (no smoothing).
- Limited palettes, picked with `"palette"`: `moss` (plum, olive, mustard; default), `ember` (rust night), `pocket` (4 greens).
- Characters are chibi sprites with a 1px outline and two-tone shading. Poses step at 12 fps; positions snap to the pixel grid.
- Explosions are stepped frames (impact flash, fireball, smoke, debris), with smear frames on fast throws.
- Text uses the Pixelify Sans font (SIL Open Font License) with typewriter captions.
- Same storyboard format and soundtrack as the storybook style. The camera pans but does not zoom.
- Night-city sets (use with `"palette": "apple"`): `apple_street` (brick walk-ups, neon signs, wet road),
  `apple_park` (gothic spires, dead trees, stone bridge, green lamps), `apple_garden` (emerald trees, pillars, beams).

```
python animbot.py --storyboard stories/ziggs_deadlock_pixel.json --hd
```

## Voiceover

Give a scene a `"voiceover"` line, then make the WAV once with Kokoro (open-source, Apache 2.0):

```
pip install kokoro-onnx soundfile
python voice.py stories/x.json --models FOLDER --voice am_michael
```

`FOLDER` holds `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the kokoro-onnx GitHub releases (model-files-v1.0).
The WAV goes in `voice/` and its path is saved in the scene as `"voiceover_file"`, so rendering never needs Kokoro.
The music and effects duck under the voice.

## Your own music (e.g. a TikTok sound)

```
python animbot.py --storyboard stories/x.json --hd --music sound.mp3 --music-start 12 --music-volume 0.6
```

`--music` replaces the built-in score with any audio file (sound effects and voice stay on top);
`--music-start` skips into the track, e.g. to the drop. `--music none` keeps only effects + voice,
which is what you want if you will add a trending sound inside the TikTok app instead.

## Setup
```bash
pip install -r requirements.txt     # also needs ffmpeg
export ANTHROPIC_API_KEY=...        # or: ant auth login (only for idea/script -> storyboard)
```
Videos are rendered with **[Remotion](https://www.remotion.dev)** (React), so you also need
**Node.js LTS** from https://nodejs.org. The first render installs Remotion into `remotion/`
automatically (or run `npm install` in `remotion/` yourself).

## How rendering works
- Python turns your idea into a storyboard JSON (Claude), applies the hook and the 30 s limit,
  and writes the synced soundtrack.
- Remotion (`remotion/src`) draws every frame as SVG/HTML: sets, props, the rigged character,
  explosions, camera moves, handwritten text, paper grain and glows.
- Live preview while editing a storyboard: `cd remotion && npm run studio`
  (it opens `stories/ziggs_deadlock.json` by default; edit the props panel to try others).
- The old pure-Python renderer is still there: add `--engine pillow`.

Remotion is free for individuals and companies of up to 3 people; bigger companies need a
Remotion company license.

## Use
```bash
python animbot.py "why compound interest is like a snowball"
python animbot.py --script my_script.txt --seconds 30   # never more than 30 s
python animbot.py "..." --preview          # just a contact sheet of stills (seconds)
python animbot.py --storyboard out/x.json  # re-render after editing the JSON (no API call)
python animbot.py --demo                   # built-in example (vertical), no API key needed
```
Options: `--hd` (1080x1920), `--landscape` (16:9), `--fast` (quick draft), `--no-audio`, `-o file.mp4`.

A 30 s HD video renders in a few minutes.

Fonts: Kalam and Caveat (SIL Open Font License, see `assets/fonts/OFL-*.txt`).
