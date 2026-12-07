"""Turn an idea or script into a storyboard for the storybook renderer, using Claude."""

import json

import anthropic

from character import ACCESSORIES, EMOTIONS, GESTURES
from world import PROPS

MODEL = "claude-opus-5-5"

SETS = ["night_city", "dusk_city", "interior", "interior_warm", "workshop", "stairwell",
        "notebook", "night_field", "day_field", "forest_night", "lane", "title", "dark"]
HOLDING = ["none", "lantern", "book", "letter", "phone", "coin", "flower", "cup", "pen", "bomb"]
EFFECTS = ["explosion", "bomb", "bounce_bomb", "mines", "mega_bomb", "flash"]


def _obj(props):
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


NUM, STR, INT, BOOL = {"type": "number"}, {"type": "string"}, {"type": "integer"}, {"type": "boolean"}

ACTION = _obj({
    "type": {"type": "string", "enum": sorted(GESTURES)},
    "start": NUM, "end": NUM,
    "to_x": NUM, "to_y": NUM,
    "emotion": {"type": "string", "enum": [""] + sorted(EMOTIONS)},
    "face": {"type": "string", "enum": ["", "left", "right", "camera"]},
})
CHARACTER = _obj({
    "name": STR, "color": STR, "size": NUM, "x": NUM,
    "face": {"type": "string", "enum": ["left", "right", "camera"]},
    "emotion": {"type": "string", "enum": sorted(EMOTIONS)},
    "holding": {"type": "string", "enum": HOLDING},
    "accessories": {"type": "array", "items": {"type": "string", "enum": ACCESSORIES}},
    "accent_color": STR, "lens_color": STR, "body_color": STR,
    "actions": {"type": "array", "items": ACTION},
})
PROP = _obj({
    "kind": {"type": "string", "enum": sorted(PROPS)},
    "x": NUM, "y": NUM, "size": NUM, "front": BOOL, "on_table": BOOL, "color": STR, "text": STR,
    "to_x": NUM, "to_y": NUM, "collapse_at": NUM, "die_at": NUM, "count": INT, "speed": NUM,
})
EFFECT = _obj({
    "type": {"type": "string", "enum": EFFECTS},
    "start": NUM, "end": NUM, "x": NUM, "y": NUM, "to_x": NUM, "to_y": NUM,
    "size": NUM, "bounces": INT, "count": INT, "explode": BOOL,
})
CAMKEY = _obj({"time": NUM, "x": NUM, "y": NUM, "zoom": NUM, "cut": BOOL})
STAT = _obj({"show": BOOL, "from": NUM, "to": NUM, "decimals": INT, "suffix": STR, "sub": STR, "highlight": BOOL,
             "count_start": NUM, "count_end": NUM})
SCENE = _obj({
    "duration": NUM,
    "set": {"type": "string", "enum": SETS},
    "transition": {"type": "string", "enum": ["fade", "dissolve", "cut"]},
    "label": STR, "caption": STR, "headline": STR,
    "hook_text": STR, "hook_emphasis": STR,
    "title_text": STR, "subtitle": STR,
    "notebook_lines": {"type": "array", "items": STR},
    "stat": STAT,
    "camera": {"type": "array", "items": CAMKEY},
    "props": {"type": "array", "items": PROP},
    "effects": {"type": "array", "items": EFFECT},
    "characters": {"type": "array", "items": CHARACTER},
})
STORYBOARD_SCHEMA = _obj({"title": STR, "scenes": {"type": "array", "items": SCENE}})

SYSTEM_PROMPT = f"""You direct short, quiet, storybook-style animated explainers: a dim, painterly
indigo world lit by warm lamps, one small bean-shaped character with stick limbs and a very
expressive face, handwritten text, slow camera moves. Think gentle, wordless, well-timed.
Turn the user's idea or script into a storyboard the renderer can execute exactly.

WORLD COORDINATES: x and y run 0..1 across the set, (0,0) top-left. The camera zooms into
this world. Floor line: y=0.82 indoors (interior, interior_warm, workshop), 0.84 in fields,
0.88 in city sets. In "stairwell" the floor is a staircase rising from bottom-left (x=0,
y~1.0) to top-right (x=1, y~0.36): use the "climb" action with to_x to go up.

SETS: {", ".join(SETS)}.
 - "title": closing/opening title card. Put the title in title_text (short, 1-2 words,
   uppercase looks great) and 1-2 short subtitle lines in subtitle (separated by \\n).
 - "notebook": an open journal fills the frame; notebook_lines are handwritten one after
   another (with a hand and pen), good for recaps, lists, logs. No characters needed.
 - City sets: put the character small (size ~0.12) for establishing shots.

CHARACTERS: size is height as a fraction of the frame's short side (0.30-0.40 for normal shots; smaller for
wide shots). Use the SAME name and color for the same character in every scene (default
warm orange "#e8a65a"). Usually one character; at most three. x is the start position.
holding: {", ".join(HOLDING)} (a lantern glows and is great for night scenes).
ACTIONS (seconds within the scene; don't overlap them; leave small idle gaps for breathing
room): {", ".join(sorted(GESTURES))}.
 - walk/run/climb need to_x (destination). Walking speed looks natural at about 0.12-0.18 of
   the frame width per second; run about 0.3. Feet are synced to the ground automatically.
 - Gestures (reach, point, think, cheer, shrug, write, talk, wave, nod, sad, surprised, jump,
   sit, sleep, pick_up, knock, dance, look_around) play in place.
 - emotion changes the face from that action on: {", ".join(sorted(EMOTIONS))}.
   Use emotion to act the story: worried when something is wrong, determined when fixing,
   joyful when it works. face turns the character ("" keeps current).
 - throw (wind-up and toss what they hold), laugh. Air moves need to_x: launch (a flipping
   leap; lands on a zipline cable if the scene has one, or at to_y if to_y >= 0, else the
   floor), zipline (ride the cable to to_x), fall (drop to the floor).
 - Character looks: accessories ({", ".join(ACCESSORIES)}), accent_color (helmet), lens_color
   (goggles), body_color (outfit); [] / "" for the defaults.
 - For to_x/to_y on actions that don't use them, and for any unused field, use -1. Use "" for unused text.

PROPS: {", ".join(sorted(PROPS))}.
 Floor props sit on the floor automatically (set y to -1). Wall/sky props (big_clock,
 wall_clock, window, picture, moon, sun, stars, cloud, gear) need y. pendulum's y is where it
 hangs from. size is the prop height as a fraction of the frame's short side, or 0 for the default.
 on_table=true lifts small props (lantern, candle, lamp, books, cup, laptop, coins) onto a
 table. front=true draws it in front of characters. color "" = default; text is for signs.
 Game props: zipline (a cable from x,y to to_x,to_y), walker (giant guardian; collapse_at = time it
 topples, -1 never), troopers (count small soldiers marching at speed widths/s; die_at), urn.
 Unused numbers: -1 (count 0).
 Glowing props (lantern, candle, lamp, window, streetlamp, moon, sun, house, tower,
 big_clock, laptop) light the scene, so use them to build mood.

CAMERA: keyframes [{{time, x, y, zoom, cut}}], x/y = point to centre on (0..1), zoom 1.0 = whole
set, up to ~2.5 for close-ups. Slow push-ins (1.0 -> 1.1 over the scene) feel cinematic;
use a second keyframe with cut=true to cut to a close-up of a detail mid-scene, or ease to
follow a walking character. Always give at least two keyframes.

TEXT: label = small corner tag that tracks progress (e.g. "Day 1", "Step 2", "1999"),
keep it consistent across scenes. caption = one short line at the top (under 50 chars,
optional). headline = big opening statement for the first scene (under 40 chars).
stat = a big number that counts from "from" to "to" (e.g. -2.0 -> -0.8 with suffix " s"
and a short sub line); show=false when unused.

THE HOOK (most important; viewers decide in the first 2 seconds whether to keep watching):
Scene 1 MUST be the hook: duration 1.5-2.5 s, transition "cut", hook_text set, and every
other scene's hook_text "". The hook_text is on screen from the very first frame, so it
must work instantly:
 - At most 7 words. A curiosity gap, never a summary: a surprising claim, a bold
   question, a stakes statement, or the dramatic middle of the story ("This clock is
   wrong on purpose.", "He fixed it with one penny.", "Why does this lamp keep dying?").
 - Promise a payoff and hold it back: the answer comes later in the video, never in
   the hook itself.
 - hook_emphasis = the 1-2 words that carry the surprise (shown in gold).
 - The picture must show something intriguing at once: the key prop or the character
   mid-reaction (surprised, worried, pointing). The hook text sits in the top third, so
   frame the subject in the lower two thirds (camera y a little above the subject). Use a punchy camera: zoom 1.0 -> ~1.2
   over the hook, centred on the subject.
 - Do NOT open on a slow establishing shot, a title card, or empty scenery.
Scene 2 then starts the story; open it with the headline.

EFFECTS: [{{type, start, end, x, y, to_x, to_y, size, bounces, count, explode}}] (seconds, world
coords; y/to_y -1 = on the floor; size = blast radius as a fraction of the short side ~0.1-0.3).
explosion at x,y at start; bomb arcs x,y -> to_x,to_y over start..end then explodes if explode;
bounce_bomb hops `bounces` times then explodes; mines scatters `count` blinking mines from x to to_x
(explode=true sets them all off at end); mega_bomb = huge bomb, giant blast + chain blasts + flash;
flash = white flash from start to end. Time effects to match throw actions (release ~45% through).

LENGTH: NEVER more than 30 seconds in total (hard limit; longer storyboards get squeezed).
PACING: 4-7 scenes, each 2-6 seconds, totalling the requested length (max 30 s). After the hook,
open with an establishing shot + headline, build a small problem, show effort/change across scenes,
resolve it, and end on a "title" card. Pay off the hook's question clearly near the end. transition: "fade" between moments, "dissolve" for
passing time, "cut" for quick continuity."""


VERTICAL_NOTES = """
FORMAT: VERTICAL 9:16 PHONE VIDEO (TikTok / Reels / Shorts). Compose for a tall, narrow frame:
 - The set is 9 wide by 16 tall. x spans the narrow width, y the tall height. All sizes are
   fractions of the WIDTH, so a character of size 0.55 stands about a third of the frame tall.
 - Character size: 0.5-0.65 for normal shots, 0.7-0.9 for close-ups, 0.18-0.25 for wide
   city/field shots. Keep the main character near the horizontal centre (x 0.35-0.65).
 - Stack the composition vertically: sky/wall props (moon, big_clock, gears, window) in the
   middle third (y 0.3-0.55), character and floor props in the lower part. Use 2-4 props
   per scene; there is little horizontal room, so spread props only between x 0.1 and 0.9.
   big_clock ~0.6, pendulum ~0.45, table ~0.2, gear ~0.15-0.25.
 - Walks are short in this frame: go 0.2-0.4 of the width, about 0.15 of the width per second.
 - Text sits in the top 30% and the phone app's buttons cover the bottom 20%, so keep
   characters' feet and key action between y 0.45 and 0.8 of the frame (camera y ~0.55).
 - Captions should be short: they wrap to 2-3 lines on a phone.
 - In the stairwell, stairs climb gently from bottom-left to the right.
"""


def generate_storyboard(text: str, seconds: int = 30, vertical: bool = True) -> dict:
    client = anthropic.Anthropic()
    with client.beta.messages.stream(
        model=MODEL,
        max_tokens=64000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        thinking={"type": "adaptive"},
        output_config={"effort": "high", "format": {"type": "json_schema", "schema": STORYBOARD_SCHEMA}},
        system=SYSTEM_PROMPT + (VERTICAL_NOTES if vertical else "\nFORMAT: landscape 16:9.\n"),
        messages=[{"role": "user", "content": f"Target length: about {min(30, seconds)} seconds (never over 30).\n\nIdea or script:\n{text}"}],
    ) as stream:
        response = stream.get_final_message()
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude declined to storyboard this. Try a different prompt.")
    if response.stop_reason == "max_tokens":
        raise RuntimeError("Storyboard was cut off. Try a shorter video.")
    text_out = next(b.text for b in response.content if b.type == "text")
    board = json.loads(text_out)
    board["format"] = "vertical" if vertical else "landscape"
    return normalize(board)


def normalize(board: dict) -> dict:
    """Turn the schema's placeholder values (-1, 0, "") into 'use the default'."""
    from render import ensure_hook
    for sc in board.get("scenes", [])[1:]:
        sc["hook_text"] = ""  # only the opening scene is a hook
    for sc in board.get("scenes", []):
        for p in sc.get("props", []):
            if p.get("y") is not None and p["y"] < 0:
                p["y"] = None
            for f in ("to_x", "to_y", "collapse_at", "die_at", "speed"):
                if p.get(f) is not None and p[f] < 0 and f != "speed":
                    p[f] = None
            if not p.get("speed"):
                p.pop("speed", None)
            if not p.get("size"):
                p["size"] = None
            if not p.get("color"):
                p.pop("color", None)
        for c in sc.get("characters", []):
            if not c.get("color"):
                c["color"] = "#e8a65a"
            if not c.get("size"):
                c["size"] = 0.34
            for a in c.get("actions", []):
                for f in ("to_x", "to_y"):
                    if a.get(f) is not None and a[f] < 0:
                        a[f] = None
            for f in ("accent_color", "lens_color", "body_color"):
                if not c.get(f):
                    c.pop(f, None)
        for e in sc.get("effects") or []:
            for f in ("x", "to_x"):
                if e.get(f) is not None and e[f] < 0:
                    e[f] = None
        st = sc.get("stat")
        if st and not st.get("show"):
            sc["stat"] = None
    from render import enforce_max_duration
    return enforce_max_duration(ensure_hook(board))
