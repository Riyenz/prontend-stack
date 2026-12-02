---
name: blockout
description: Block out an image with the user before an image model draws it - a grey-box wireframe at the exact output size, each part a named, labelled box, shown as 3 compositions, then A/B/C variants and rounds of feedback in Prontend Studio until final, then exported as a label-free PNG and a prompt.md for Gemini Image, GPT Image or another image model. For social posts, posters, hero images, ads and app screens in a scene, and 3D scenes where camera and depth matter. Use when asked to block out, wireframe or lay out an image, or for a layout or reference image before generating one.
---

# Blockout

Before an image model draws anything, the user and you agree where everything in the image goes.
A blockout is that agreement: a grey-box wireframe at the image's exact size, where each part of
the image is a named box with a short label. It ends at a PNG of the chosen blockout without its
labels, for the image model, and `prompt.md`. Generating the image is the next step, not this
skill's; [Hand on](#hand-on) says how.

Each round is one file that opens in Prontend Studio, design-loop's studio. In a blockout round it
shows each image at its own size, fitted to the window, with no Desktop/Tablet/Phone switch. In
annotate mode a click on a box selects its region for a numbered note, and a click on empty space
selects the whole image. Keys: ← → round, `r` list rounds, 1 to 9 variant, ↑ ↓ size, `z` fit or
actual size, `c` annotate, `Shift+C` hide notes, `⌘↵` or `Ctrl+↵` send notes, `?` all keys. The
user keeps one tab open for the whole loop: it moves to each new round by itself.

```
1 Understand → 2 Concepts (SVG) → user picks
→ 3 Variants A/B/C (SVG) → feedback → next round … → user says "final"
→ 4 Final: PNG + prompt.md → hand on
```

The user decides at 3 points: the concept, the feedback on each round, and "final". Do not start
the next stage before that decision.

## Files

One folder per image under `.blockout/` at the repo root (`round.mjs` writes a `.gitignore` there
that ignores it all):

```
.blockout/<image>/
  brief.md            the Output line, stage 1, one line per round and per studio note
  concepts/           one SVG per concept                    → concepts.html
  round-1/            one SVG per variant                    → round-1.html
  round-2/            copy of the round it builds on, then edited → round-2.html
  round-2-shots/      one PNG per SVG from verify.mjs, at the exact size
  final/              labelled and clean PNGs and layout.md from export.mjs, your prompt.md
  rounds.js, inbox.js, notes/   as in design-loop
```

Each variant is one SVG, labelled with its file name: `A-split.svg` shows as « A Split ». When the
image comes in several sizes, each size is a screen of the variant, named by its size:
`A-split--1080x1350.svg` and `A-split--1080x1920.svg`. Give every variant the same sizes, so a
variant switch keeps the size. Never edit an old round; copy it forward so the user can go back.

## 1. Understand

Find out, from the user or the repo, and write in `brief.md`:

- What the image is for and where it runs: a feed post, a story, a poster, a landing page hero.
- The size, as one line that `verify.mjs` reads: `Output: 1080x1350`, or every size on the one line:
  `Output: 1080x1350, 1080x1920`.
- The subject: who or what is in it, and the one thing a viewer must get from it.
- The text it carries, and whether the image model draws it or it is set later in a design tool.
  Image models misspell, so text set later is safer; then the blockout keeps clear space for it.
- The brand it must fit. Look in the repo for a brand or design doc, logo files, colour tokens,
  fonts and earlier marketing images. Write the colours, type and logo file in the brief. They go
  into `prompt.md`, never into the blockout.

Keep it short; the user reads it.

## 2. Concepts

Build 3 blockouts in `concepts/` that differ in composition, not in style: what is where, what is
biggest, and where the eye goes first. A person against a product, a big headline against a big
photo, centred against split. Build, check and open them (see below). In the reply, give each
concept one line on where the eye goes first, and recommend one. Wait for the pick; the user may
mix two.

## 3. Variants and rounds

`round-1/` holds 3 variants of the chosen concept that differ in scale, placement or crop. For each
round, write one line in `brief.md` before you build it, as `- round-2: <what the user said, what
changed>` (`- concepts: ...` for the concepts). The studio shows that line when the user points at
the round's title. Copy the chosen round to the next folder, apply the feedback, and repeat until
the user says final. When the user picks one variant, the next round can hold just that variant.

Studio notes start with `Design notes from the blockout studio.` Each pin names its region as
`Region: #headline, labelled "headline, 6 words"`, with a `Path:` line when the region sits inside
another, and its box in percent of the image. Find the region by its id in the SVG the note names.
A pin marked `whole image` is about the whole composition at that size. Apply them as design-loop
applies its [studio notes](../design-loop/SKILL.md#studio-notes): copy the round, apply each note to
the variant and size it names, log one line per note in `brief.md`, build and check, and give the
change per pin in the reply.

## 4. Final

The final round holds one variant. Export it:

```bash
node <skill>/scripts/export.mjs .blockout/<image>/round-4 A-split
```

For each size of the variant it writes two PNGs at the exact output size: `final/<variant>.png`
with the labels, for the user and the brief, and `final/<variant>.clean.png` with the same grey
shapes and layering and no labels, for the image model. It also writes `final/layout.md`: each
region from back to front, with its label, where it sits in words, and its size and place in
percent. The image model never sees a label, so `prompt.md` names each region by that place and
size. Write `final/prompt.md` from the brief and `layout.md`, in this shape:

```markdown
# <image>

Layout reference: A-split--1080x1350.clean.png, 1080 x 1350, 4:5. The PNG is a layout reference
only. Take from it where each part sits and how big it is, and nothing else: draw every part as
described below, in full colour and detail, with only the text this prompt asks for.

<One paragraph: the subject, the setting, the light, the mood, the medium (photo, 3D render, flat
illustration), and the brand colours by name and hex.>

- Top left, 52% wide and 20% high, from 6% across and 4% down: <what is there, as the image
  model should draw it>.
- ...

Text: <the exact words to draw and where>, or "No text. Keep the top left clear for a headline
added later."
```

Give one line per region of `layout.md`, opened by its place and size from there, and describe it
as a picture, not as a box: "a cashier in a green apron holds a phone out to the camera, its
screen facing us", not "photo region". A logo is better placed after generation: say so in its
line and keep its space clear.

## Hand on

The clean PNG and `prompt.md` go to an image model together: `<variant>.clean.png` as the
reference or input image, `prompt.md` as the prompt, one size per call at the PNG's aspect ratio.
The labelled PNG stays with the user and the brief. With the `treg` skill, search for an image
endpoint that takes a reference image (Gemini Image, GPT Image edit), read its parameters, and
call it. An endpoint that needs the image at a public URL means an upload: ask the user first.
Without treg, give the user the paths of the clean PNG and `prompt.md`.

## Writing a blockout

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" font-family="system-ui, sans-serif" font-size="28" fill="#4d4d4d">
  <rect width="1080" height="1350" fill="#f2f2f2"/>
  <g id="photo">
    <rect width="1080" height="760" fill="#d9d9d9"/>
    <text x="40" y="64">photo: cashier at a cafe counter, morning light</text>
  </g>
  <g id="phone">
    <rect x="680" y="420" width="320" height="640" rx="44" fill="#9a9a9a"/>
    <text x="704" y="470">phone, held up</text>
    <g id="phone-screen">
      <rect x="704" y="500" width="272" height="520" rx="20" fill="#e6e6e6"/>
      <text x="724" y="544">app: clock-in button</text>
    </g>
  </g>
  <g id="headline">
    <rect x="60" y="860" width="560" height="200" fill="#bfbfbf"/>
    <text x="84" y="910">headline, 6 words</text>
  </g>
</svg>
```

- `viewBox="0 0 W H"` at the output size from the Output line. A `width` and `height`, when given,
  match it.
- Every part of the image is a region: a `<g id>` holding a plain grey box and a `<text>` label.
  The box is a `rect`, or an `ellipse` or `path` for a person or a round thing. The id is the short
  name the user and you say: `headline`, `phone`, `person`, `logo`, `cta`. A region may sit inside
  another (`phone-screen` in `phone`); every `<g>` is a region, so a `<g>` with no id is an error.
- Layering is document order: the background first, then each thing in front of it.
- A label describes what goes in the region: `headline, 6 words`, `photo: cashier tapping phone
  to clock in`, `button, 2 words`. Labels are for the user and you; the real words go in
  `prompt.md`, where the image model is asked for them.
- Flat greys only: the look goes in `prompt.md`. A darker grey sits in front of a lighter one.
- Empty space is part of the composition. It needs no region; a pin on it notes the whole image.

## 3D scenes

Use a 3D blockout only when camera angle and depth decide the image: a product shot, a room, a
desk scene. It is a smaller mode; for anything flat, draw an SVG.

A 3D variant is a `<variant>.scene.json` in the round folder instead of an SVG. `round.mjs` draws
it with Three.js from its fixed camera, grey primitives under soft light, and writes the render
with each object's label on it as an SVG in `.build/<round>/`. Three.js is installed once into
`~/.cache/blockout/three` and inlined, so nothing loads over the network. In the studio a pin on
an object names it like a region, and verify and export work as for an SVG. `round.mjs` stops on
a colour or any other field the format does not have, an unknown shape, or an object the camera
does not see.

```json
{
  "size": [1600, 900],
  "camera": { "position": [3.2, 2.1, 4.4], "lookAt": [0, 0.9, 0], "fov": 35 },
  "objects": [
    { "id": "floor", "label": "floor, warm wood", "shape": "plane", "size": [8, 8] },
    { "id": "desk", "label": "desk, light oak", "shape": "box", "size": [1.6, 0.05, 0.8], "position": [0, 0.75, 0] },
    { "id": "laptop", "label": "laptop, open, screen to camera", "shape": "box", "size": [0.34, 0.22, 0.02], "position": [0, 0.89, -0.1], "rotation": [-10, 0, 0] },
    { "id": "mug", "label": "mug", "shape": "cylinder", "size": [0.045, 0.1], "position": [0.4, 0.83, 0.1] }
  ]
}
```

Units are metres and degrees; y is up. Shapes and their `size`: `box` [width, height, depth],
`plane` [width, depth] (lies flat), `sphere` [radius], `cylinder` and `cone` [radius, height].
`position` is the object's centre, `rotation` turns it in degrees round x, y and z, and `shade`
(0 dark to 1 light, default 0.75) sets its grey. The Output line and the file name sizes hold as
for an SVG; `size` is the image's.

## Build, check, open

`<skill>` is this skill's folder, the base directory shown when the skill loads. `<design-loop>` is
the design-loop skill's folder next to it.

```bash
node <skill>/scripts/round.mjs .blockout/<image>/round-1
node <skill>/scripts/verify.mjs .blockout/<image>/round-1.html
open .blockout/<image>/concepts.html     # first build of the image only
```

`round.mjs` packs every SVG of the round into the studio, prints one line and exits. `verify.mjs`
opens each SVG on its own at its exact size, saves its PNG to `round-1-shots/`, then drives the
studio and pins every region. It exits 1 on each problem it prints: a size that differs from the
Output line, a region with no id or no label, a region no pin can reach, a colour, an image, a
network request. Fix every problem, and every `layout:` and `copy:` line, before the user sees
the round. It uses design-loop's Playwright. Look at a PNG only to judge the composition; the user
looks at the studio.

Run `open` only for the first build of an image: the open tab moves to each new round by itself.
Then start the inbox in the background, as design-loop does after each build:

```bash
node <design-loop>/scripts/inbox.mjs .blockout/<image>
```

When it ends with notes, apply them and start it again after the next build. Design-loop's
[Build, check, open](../design-loop/SKILL.md#build-check-open) says how long it waits and where
it cannot run.
