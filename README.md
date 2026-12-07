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

## Setup
```bash
pip install -r requirements.txt     # also needs ffmpeg
export ANTHROPIC_API_KEY=...        # or: ant auth login
```

## Use
```bash
python animbot.py "why compound interest is like a snowball"
python animbot.py --script my_script.txt --seconds 60
python animbot.py "..." --preview          # just a contact sheet of stills (seconds)
python animbot.py --storyboard out/x.json  # re-render after editing the JSON (no API call)
python animbot.py --demo                   # built-in example (vertical), no API key needed
```
Options: `--hd` (1080x1920), `--landscape` (16:9), `--fast` (quick draft), `--no-audio`, `-o file.mp4`.

Rendering runs at about 2x the video's length on a laptop-class CPU (a 45s video takes about 90s).

Fonts: Kalam and Caveat (SIL Open Font License, see `assets/fonts/OFL-*.txt`).
