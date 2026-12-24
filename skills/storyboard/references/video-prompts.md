# Prompts for image-to-video

How the storyboard writes each shot's prompts, and how each model on Atlas Cloud reads them.
Limits and prices are in `scripts/video-models.mjs`, from each model's
`https://www.atlascloud.ai/models/<id>/llms.txt`, read 2026-12-05.

## The start frame

The image model gets the clean frame (the blockout without labels) and a prompt in four
paragraphs, which `board.mjs` puts together from the shot's `start`:

1. What the frame shows: size, angle, subject, setting, then each named subject's description.
2. The Look paragraph from the brief.
3. The layout: each region, back to front, with its place and size as parts of the image.
4. The rules: keep the reference's layout and camera; a real screen stays exactly as it is; the
   super band stays plain.

Write `start` as one sentence of what the camera sees, in the order size, angle, subject, action,
place: "Medium shot at eye level of Ana at the glass door of a small tea house, keys in one hand
and her phone in the other, a quiet street behind her."

## The motion prompt

The video model already has the start image; the prompt says only what moves.

- Shape: "The camera [one move, speed] as [subject] [one action]." A second sentence may add
  small background motion: "Leaves sway on the street behind her."
- One camera move, the one the shot's `move` names. Two moves in one clip come out as neither.
- One action for the subject, small and physical: turns the key, lifts the mug, looks up and
  smiles. A clip of 3 to 5 s holds one.
- Name subjects by their label, as the start prompt does.
- For a real screen, `board.mjs` adds "The screen stays locked, with minimal subject motion."
- No size, ratio, resolution or length: the request sets them. No quoted words and no super
  text: the model would try to draw them.
- Sound cues go in `audio`, as "SFX: a soft tap." or "Ambient noise: a quiet street.". They are
  notes for the edit: clips are made silent, and the cues reach the model only for a shot with
  `"clipSound": true`, on a model that makes sound.

## The models

The studio's Make step picks one for the whole video, in the Clip column; with no pick, clips are
made on Kling 3.0 Std. A pick sticks to the video and changes only the clips made after it.

| Model | Lengths | Price a second | End frame | Sound | Notes |
|---|---|---|---|---|---|
| Kling 3.0 Std (default) | 3–15 s | $0.0714, $0.1071 with sound | `end_image` | `sound` | keeps the start image's layout and text; 720p; prompt up to 2,500 characters |
| Kling 3.0 Pro | 3–15 s | $0.0952, $0.1428 with sound (inferred) | `end_image` | `sound` | Std's finer tier |
| Seedance 2.0 | 4–15 s | $0.09 | `last_image` | `generate_audio` | 1080p, ratio adaptive; `return_last_frame` sends its last frame back for a continuous shot |
| Veo 3.1 | 4, 6 or 8 s | $0.40 | `last_image` | `generate_audio` | `negative_prompt`; 16:9 or 9:16 only |
| Wan 3.0 Prime | 2–30 s | $0.0612 | `last_image` | `audio` | long takes; prompt up to 5,000 characters |
| MiniMax H3 Max | 5–15 s | $0.38 | `end_image` | none | no sound |

For a shot where someone speaks on camera the model is another pick, HeyGen Avatar 6 by default ($0.11 a
second; Turbo $0.055). It takes `image`, `audio` and `motion_prompt`, no length and no end frame: the sound sent
sets the length. Its `motion` is the same one sentence, about what the person does as they talk. A 2.7 s Turbo
clip took 39 s to make and came back 1072x1920 at 25 fps, with a first frame close to the picture sent, not equal.

Kling's page lists only the silent rate. A real 3 s Kling 3.0 Std clip with sound was billed
$0.3213 on 2026-12-05, 1.5 times it; the Pro rate with sound assumes the same factor.

Each clip is the shortest length the model takes that covers the shot; the editor trims it.
A shot longer than the model's longest clip is split.

## The voice

Gemini 2.5 Pro TTS (`google/gemini-2.5-pro-tts`) reads plain text, $0.08 for 1,000 characters,
and returns a 24 kHz WAV. It takes its direction as words before the lines. A board's whole
voice-over is one request, so every line has the same read: the brief's Voice paragraph, then
"Read the lines after the colon in order as one continuous voiceover, nothing else, with a
one-second pause between lines:", then each line as spoken on a row of its own. Without "nothing
else" it may read the direction aloud. A real take held pauses of 0.4 to 0.6 s between lines, and
breaths inside a line up to 0.45 s, which is why the cutting places each break by where it should
fall, not by the longest pauses alone. Spell out what must be said differently from how it is
written with a Say line: `Say acme.example: acme dot example`.
