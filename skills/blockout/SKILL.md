---
name: blockout
description: Block out an image with the user at its exact output size, as one of three kinds - a Photo (a Three.js 3D grey-box scene) or a Graphic (a flat SVG grey-box), each part a named, labelled box that an image model then draws, or a Design (an HTML page with the real words, the brand's colours, fonts and logo, final as the studio shows it, as in Canva) - shown as 3 compositions, then A/B/C variants and rounds of feedback in Prontend Studio until final. A Photo or Graphic is exported as a label-free PNG and a prompt for Gemini Image, GPT Image or another image model, or generated on Atlas Cloud from the studio's Generate button; a Design's words and background are edited in the studio and its PNGs exported from there. For photos of people, rooms and products, social posts, posters, quote cards, lists and text carousels, hero images, ads and app screens. Use when asked to block out, wireframe or lay out an image, for a layout or reference image before generating one, or for a words-only post or carousel.
---

# Blockout

Before an image model draws anything, the user and you agree where everything in the image goes.
A blockout is that agreement: a grey-box wireframe at the image's exact size, where each part of
the image is a named box with a short label. It ends at a PNG of the chosen blockout without its
labels, for the image model, and the prompt that goes with it. At any round the studio's Generate
sends that PNG and prompt to an image model on Atlas Cloud and shows what comes back beside the
blockout; see [Generate](#generate).

A blockout is one of three kinds. The Medium line of `brief.md` picks it, and the studio names it in
plain words:

- **Photo**, `Medium: 3D`: a Three.js grey-box scene. An image model draws the photo.
- **Graphic**, `Medium: SVG`: a flat grey-box SVG. An image model draws the art.
- **Design**, `Medium: HTML`: a page in HTML at the exact size, with the real words, the brand's
  colours, fonts and logo, and the app's screens when it shows them. What the studio shows is the
  final image: no image model, no prompt. [Design](#design) says what differs.

Each round is one file that opens in Prontend Studio, design-loop's studio. In a blockout round it
shows each image at its own size, fitted to the window, with no Desktop/Tablet/Phone switch. The
variants are tabs above the image; the left panel holds the changes since the last round and the
notes, and the **Image** panel on the right holds the prompt, Generate and the results. `]` folds
the Image panel to a thin rail for the whole canvas and opens it again; the studio remembers the
choice, and in a window under 1280 px wide it starts folded. In
annotate mode a click on a box selects its region for a numbered note, and a click on empty space
selects the whole image. Keys: ← → round, `r` list rounds, 1 to 9 variant, ↑ ↓ size, `z` fit or
actual size, `c` annotate, `Shift+C` hide notes, `⌘↵` or `Ctrl+↵` send notes, `f` export, at the
Text and logo step only, `s` download the clean PNG, `g` copy its prompt, `i` generate, `b` blockout
or result, `t` the result with its text layer, `]` fold or open the Image panel, `l` light or dark
studio, `e` edit words, in a Design, `?` all keys. A step bar under the top bar shows the steps, « ✓ Concepts — ● Rounds — ○ Text
and logo — ○ Final », one sentence of what to do now, and at its right end the step's one primary,
the only filled red button, for the variant on screen. The steps cannot be skipped:

- On the concepts page: **Use concept B**.
- In a round, while the variant on screen has no picture: **Make the picture · $0.06**, which runs
  [Generate](#generate) with the model and count picked under it (key I).
- Once it has one: **Use this picture**, for the result on the canvas, which sends a
  [Use picture](#use-picture) line: you set the words and the logo on it and the round moves to
  Text and logo. With no `Text:` and no `Logo:` line in the brief it reads **Use this picture and
  export** and goes straight to the [Final message](#final-message).
- At Text and logo: **Export** (key F), whose confirm lists the files `export.mjs` writes; see
  [Final message](#final-message). There is no Final and no F before this step.

Send notes, under the notes, is outlined and shows only with something to send; in a round with
variants it names the variant on screen as the pick, « Send 2 notes · next round from B », or
« Next round from B » with no notes. On an older round the primary is « Go to round 5 », and the
step's own action sits beside it, outlined, behind a confirm that says a newer round exists. After a
press the tab moves to the new round when it lands, and the status bar at the foot says where the
notes are, as in design-loop's [Status](../design-loop/SKILL.md#status). On a phone the bar folds to « Step 2 of
4 · Rounds », which opens it, and the primary is the last button of the bar at the foot. The size in the top bar opens the ratios the image
can take ([Ratio notes](#ratio-notes)). The user keeps one tab open for the whole loop: it moves to
each new round by itself.

```
1 Understand → 2 Concepts (Photo, Graphic or Design, from the Medium line) → user picks
→ 3 Variants A/B/C, in the same kind → Make the picture → notes → next round …
  → Use this picture
→ 4 Text and logo over that picture, from the brief → notes … → Export
→ 5 Final: PNG + prompt.md, and the image with its text → hand on

A Design: 2 Concepts → 3 Variants, edited in the studio → notes → next round … → Ready to post:
each place's post with its caption → Approve and send: the PNGs and captions in final/<place>/, to you
```

The user decides at 4 points: the concept, the feedback on each round, the picture to use, and the
export. Do not start the next stage before that decision.

## Files

One folder per image under `.blockout/` at the repo root (`round.mjs` writes a `.gitignore` there
that ignores it all):

```
.blockout/<image>/
  brief.md            the Output and Medium lines, the Style paragraph, stage 1, one line per round and per studio note
  concepts/           one SVG, .scene.json or .html per concept  → concepts.html
  round-1/            one SVG, .scene.json or .html per variant  → round-1.html
  round-2/            copy of the round it builds on, then edited → round-2.html
  round-2-shots/      one PNG per image from verify.mjs (a Design's from round.mjs), at the exact size
  final/              labelled and clean PNGs, layout.md and prompt.md, from export.mjs;
                      a Design's PNGs, and a zip for a carousel
  final/<place>/      a Design's files for one place to post, and its caption.md, from Ready to post
  captions.json       a Design's captions, per place and language, for Ready to post
  generated/          what the image model drew, from generate.mjs: <round>-<label>-<n>.png and .json
  round-3/B-closer.text.json       the text layer over a result: headline, captions, logo
  round-3-shots/B-closer.text.png  that layer composed over the result, from compose.mjs
  round-3-shots/B-closer.text.check.json  what compose.mjs's check found, for the studio
  rounds.js, inbox.js, status.js, notes/, notes-media/   as in design-loop
```

Each variant is one SVG, `.scene.json` or `.html`, as the Medium line says, labelled with its file
name: `A-split.svg`, `A-split.scene.json` or `A-split.html` shows as « A Split ». When the image comes in several sizes,
each size is a screen of the variant, named by its size: `A-split--1080x1350.svg` and
`A-split--1080x1920.svg`. Give every variant the same sizes, so a variant switch keeps the size. A
screen of a size the Output line does not list, from a ratio note, gives it in its file name: by
ratio, as the studio names it, `A-split--9x16.svg`, or in pixels, `A-split--1200x628.svg`. A 3D
scene gives its size in `size`. Never edit an old round; copy it forward so the user can go back.

## 1. Understand

Start from the repo's [brand file](../design-loop/references/brand-file.md), the user's rules and
values for every piece: `node <design-loop skill>/scripts/brand.mjs show .blockout/<image>`. Do not ask
for what it holds, and say in the brief what came from it. Its colours and looks still go into the
Style paragraph by name, as the prompt opens with that. Each build prints the rules; go through them
before the user sees the round.

Find out, from the user or the repo, and write in `brief.md`:

- What the image is for and where it runs: a feed post, a story, a poster, a landing page hero.
- The size, as one line that `verify.mjs` reads: `Output: 1080x1350`, or every size on the one line:
  `Output: 1080x1350, 1080x1920`. It holds the sizes the image starts with. A variant or screen
  that a ratio note gives another size keeps the line as it is: its file name or its scene gives
  the size, and `verify.mjs` accepts it.
- The kind, as one line that `round.mjs` and `verify.mjs` read: `Medium: 3D` for a Photo,
  `Medium: SVG` for a Graphic, `Medium: HTML` for a Design. Pick it by what the image is:
  - **Design**: the words are the image. A words-only post, a quote card, a list, a calendar, a
    price card, a text carousel, or the brand's logo and the app's real screens set flat.
  - **Photo**: people, places or things in a real space, such as a room, a table, a street, a
    product on a surface, or a person at a desk. Camera angle, depth and light decide these images.
  - **Graphic**: flat art an image model draws, such as a flat illustration, a drawn poster or an
    infographic drawn as a picture. It holds no photo: a person, a place or a thing in a real
    space makes it a Photo, and verify fails a Graphic whose Style paragraph or labels ask for one.
  - **Mixed**, such as a photo with a headline over it: a Photo. Hold the headline's space with a
    `flat` band over the scene, or a clear area named in a label, and say in the Style paragraph
    to keep it plain, so the prompt asks for it. The words go on later as a text layer.
  - When the user names one, use it: « 3D » or « photo » is a Photo; « like Canva », « just
    words », « text only » or « HTML » is a Design; « SVG » or « illustration » is a Graphic.
  - When you cannot tell, ask the user in one line, with this rule.

  An ad photo of a family at a table, with the owner on a laptop at one end, is a Photo. Five tips
  for brewing tea as a carousel is a Design. Your first message about the blockout says in one line
  which kind you chose and that the studio can switch it: « A Design: words and colours, made here.
  The switch over the concepts changes it. »
- The subject: who or what is in it, and the one thing a viewer must get from it.
- The text it carries, as a `Text:` line, and whether the image model draws it or it is set later as
  a text layer ([4. Text and logo](#4-text-and-logo)). Image models misspell, so text set later is
  safer; then the blockout keeps clear space for it, in a region named for it.
- The brand it must fit. Look in the repo for a brand or design doc, logo files, colour tokens,
  fonts and earlier marketing images. Write the colours, type and logo file in the brief. They go
  into the Style paragraph, never into the blockout.
- The look, as one paragraph that starts `Style:` and ends at a blank line: what the image is, its
  mood, its light, its medium and how it fits the brand, with the brand colours by name and hex, and
  any words the image model must draw. Plain sentences, no markdown, about 60 words. Leave out the
  size, ratio and resolution: the image tool sets them in its own settings, and `verify.mjs` warns
  when the paragraph gives one. It opens the prompt the studio shows for every image of the round. A
  variant that needs a look of its own gets its own paragraph, `Style B-counter:`, named by the
  variant's file name. Its medium agrees with the Medium line: a photo or 3D render for
  `Medium: 3D`, a flat illustration or graphic for `Medium: SVG`. A Design has no Style paragraph:
  give it a `Colours:` line instead, the brand's colours by name and hex, as
  `Colours: Paper #F4EFE6, Ink #1E2A24, Moss #5B7F5E`, which the studio's Background offers. With no
  such line it offers the brand file's Brand colours.

Keep it short; the user reads it. Keep the Style paragraph current: when the user's feedback is
about the look rather than the layout, change it, and rebuild the round so the studio's prompt
shows it.

Stage 1 is done when `brief.md` has the Output line, the Medium line and the Style paragraph, and
the Style paragraph's medium agrees with the Medium line. For a Design: the Output line, the
Medium line, the `Colours:` line and the brand's fonts and logo.

## 2. Concepts

Build 3 concepts in `concepts/`, in the medium of the Medium line. They differ in composition, not
in style: what is where, what is biggest, and where the eye goes first.

- `Medium: SVG`: 3 SVGs of flat art, such as one big drawn icon against a row of small ones, a big
  headline against a big drawing, centred against split. [Writing a blockout](#writing-a-blockout)
  shows how.
- `Medium: 3D`: 3 `.scene.json` files of the same place that differ in camera (lens, height,
  angle) and in placement: who is where, and what is nearest the camera.
  [3D scenes](#3d-scenes) has the format. A small table scene, the owner at a laptop with the
  family behind, seen across the table's near end:

  ```json
  {
    "size": [1080, 1350],
    "camera": { "at": [1.4, 1.4], "eye": 1.3, "lookAt": [-0.4, 1, -1.4], "lens": 32 },
    "objects": [
      { "id": "floor", "label": "floor, tiled", "shape": "plane", "size": [8, 10] },
      { "id": "back-wall", "label": "back wall, kitchen", "shape": "wall", "from": [-4, -4.5], "to": [4, -4.5], "height": 2.8 },
      { "id": "table", "label": "long table, holiday food", "shape": "table", "size": [0.9, 0.75, 2.4], "position": [0, 0, -1.6] },
      { "id": "chair", "label": "chair", "shape": "chair", "position": [-0.8, 0, -0.7], "rotation": [0, 90, 0] },
      { "id": "owner", "label": "owner, working", "shape": "mannequin", "pose": "sitting", "position": [-0.75, 0, -0.7], "rotation": [0, 90, 0] },
      { "id": "laptop", "label": "laptop, open", "shape": "laptop", "position": [-0.2, 0.75, -0.7], "rotation": [0, -90, 0] },
      { "id": "family", "label": "family, cheering", "shape": "mannequin", "pose": "arms-out", "position": [-0.9, 0, -3.4], "repeat": { "count": 3, "step": [0.9, 0, 0] } }
    ]
  }
  ```

  The other two concepts might put the camera low at the table's far end, past the family to the
  owner, or high over the owner's shoulder, with the family filling the frame.
- `Medium: HTML`: 3 pages of the same words that differ in layout: a big headline against a calm
  list, words on a dark ground, one big number per screen. [Writing a Design](#writing-a-design)
  shows how.

Over the concepts the studio shows the kind switch, « Photo · Graphic · Design », with the Medium
line's kind on. A click on another kind sends a message, `Kind: Design, Medium: HTML`, `Make the
concepts again as a Design`, with a `Next:` line: change the Medium line, log it as
`- concepts: made again as a Design`, make 3 new concepts in `concepts/` in place of the files there,
build and check, and say in one line that they are a Design now. Act on it without asking again.

Build, check and open them (see below). In the reply, give each concept one line on where the eye
goes first, and recommend one. Wait for the pick. It comes in chat, or from the studio as a `Pick:`
line, such as `Pick: concept 2 (C Timeline)`, with `Next: build round-1 as 3 variants of the
picked concept`; act on that without asking again. A note on another concept, such as « take the
headline from A », means mix them: build from the picked concept and take that part from the other.

## 3. Variants and rounds

`round-1/` holds 3 variants of the chosen concept in the same medium, as the Medium line says,
that differ in scale, placement or crop; for 3D, in camera and placement. A Design's `round-1` comes
with its captions: write `captions.json`, one for each place and language, as
[Ready to post](../design-loop/references/ready-to-post.md#give-the-step-its-captions) says, or
`round.mjs` stops. For each
round, write one line in `brief.md` before you build it, as `- round-2: <what the user said, what
changed>` (`- concepts: ...` for the concepts). The studio shows that line when the user points at
the round's title. Copy the chosen round to the next folder, apply the feedback, and repeat until
the user uses a picture. When the user picks one variant, the next round is built from that variant
only, and can hold just it. In a round with variants, Send takes the variant on screen as the pick,
as design-loop's pick does ([The pick](../design-loop/SKILL.md#the-pick)): a `Pick: B Counter` line
after the `Round:` line, alone or with notes, and `Next: build the next round from B-counter only,
applying any notes above.` Act on it without asking again; a note on another variant means take that
part across.

Studio notes start with `Design notes from the blockout studio.` Each pin names its region as
`Region: #headline, labelled "headline, 6 words"`, with a `Path:` line when the region sits inside
another, and its box in percent of the image. Find the region by its id in the SVG the note names.
In a Design it is `Region: data-region="headline", saying "3 ways to brew"`, in the page the note
names.
A pin marked `whole image` is about the whole composition at that size. Apply them as design-loop
applies its [studio notes](../design-loop/SKILL.md#studio-notes): copy the round, apply each note to
the variant and size it names, log one line per note in `brief.md` and, in the same step, in the new
round's [`changes.json`](../design-loop/SKILL.md#what-changed), with no `device`, build and check,
and give the change per pin in the reply.

**Propose brand rules.** For an applied note that can hold for every later image, a look, a word, a layout
or a way of saying something, add `propose` to its entry in `changes.json`, with the rule in short plain
words that make sense alone. The studio asks « Save as a brand rule? » under it. Good: « Leave no empty band
above the photo. » from "no white space up here". Bad, so no `propose`: "move this pot left", a fix to one
picture. After a pick, propose the choice in it that could be the brand's own, on the `"pick"` entry, as
`"propose": { "values": { "Brand colours": "leaf green #2f9e44, sun #fcc419" } }`. At most 3 a round, the
most useful. Nothing is saved until the user says yes, there or in chat: for « always … » or « never …
again », ask « Save this as a brand rule? » with its words first. The format and more examples:
[The brand file](../design-loop/references/brand-file.md#who-saves-a-rule).

**Reference images.** A note can carry up to 6 images the user pasted, dropped or added, listed under
its words as `Reference image 1: /abs/path/.blockout/<image>/notes-media/<id>.png`. Open every one
with the Read tool before you act on its note. When a note asks the picture to look like its image
(the light, a pose, a material), you may send that image to the image model too: write a line in
`brief.md`, `References B-counter: notes-media/<id>.png` for one variant or `References:` for all,
and name it in that variant's Style paragraph by its number, such as `Reference 2 shows the lighting
to match.` Reference 1 is the clean PNG; the References images follow in the order the line lists
them. Generate sends them, its price counts them, and export copies them into `final/` and lists
them in `prompt.md`. Say in the reply when you added one, and leave `notes-media/` as it is.

The user can also take any image out of the studio: **Download** at the right of the top bar (key
S) saves the variant and size on screen as a PNG at its exact output size without labels, the
same as `export.mjs`'s clean PNG; **Download with labels** under its ▾ (Shift+S) saves it with
them. The files are named `<image>_<round>_<variant>[--<size>].png`, with `_labels` before `.png`
for the labelled one. It needs no server or network and leaves notes and pins as they are.

The **Prompt** section of the Image panel shows the prompt for the image on screen, the one to send
with its clean PNG. **Copy** (key G) puts it on the clipboard. It has three plain paragraphs: the
Style paragraph of the brief; the layout, from the regions back to front, each by its label with its
place and size in words, and for a 3D scene the camera's lens, height and tilt and where the lights
are; then the rules: use the PNG only for layout and camera, replace every grey shape with the real
thing, draw no text from it, and for a 3D scene, draw no checker and read the mannequin as a real
person. Sizes are parts of the image, such as a third of the width, never pixels. The prompt leaves
out what the image tool sets in its own settings: the size in pixels, the aspect ratio and the
resolution. The line above it, such as `Set in your image tool: 16:9, 1600 x 900`, gives those for
the tool's settings; Copy leaves it out. `round.mjs` writes the prompt from the brief and the
regions, so rebuild the round after you change the Style paragraph. Without a Style paragraph the
prompt opens with a placeholder that asks for one, and `verify.mjs` warns.

The prompt is text to read and copy, not a field. **Note** in its head, or **Add note** beside
words selected in it, leaves a note on it, which comes under `## Prompt notes` as `- Pin 3, B
Counter · prompt, on “warm light”: make it cooler.` with a `Prompt of` line. Apply it where the
words come from: the Style paragraph in `brief.md`, or a region's label. Build the round again so
the prompt changes, and say in `brief.md` what changed. Generate nothing until the user presses
Generate.

### Use picture

**Use this picture** sends the result on the canvas as the picture the words and the logo go on:

```
Round: round-2 (.blockout/new-year/round-2.html)
Use picture: round-2 B-closer, generated/round-2-B-closer-1.png

Next: use the blockout skill, 4. Text and logo, without asking again. In .blockout/new-year, write round-2/B-closer.text.json from the brief's Text and Logo lines, over generated/round-2-B-closer-1.png, compose and check it with compose.mjs .blockout/new-year --round round-2 --variant B-closer --result 1, log it in brief.md, then build round-2 again: it opens at the Text and logo step. Give the composed PNG's path in your reply.
```

Act on it without asking again, in the round it names, with no new round: [4. Text and
logo](#4-text-and-logo) says how. Log it in `changes.json` as `"pin": "pick"`. Notes sent with it
are about that picture: apply in the text file what the text layer can, and say in the reply which
need a new picture. A note on a picture before then about its headline or logo needs no new
picture: the studio tells the user the words go on in the next step.

### Ratio notes

The size in the studio's top bar, such as `1600 × 900 · 67%`, opens a menu of ratios: 1:1, 4:5,
3:4, 2:3, 9:16, 16:9, 3:2, 4:3, 21:9, and Custom in pixels, with the image's own marked. A ratio
shows at once as a dashed frame of the new size, centred on the image at the image's scale: the
parts of the image it would cut are dark, and the space it would add is hatched. For a 3D scene
that is exactly what the same camera renders at the new size. The image stays as it is. Under the
frame, **Change this image to 9:16** or **Add 9:16 as another size** leaves a whole-image note,
sent with the other notes. A ratio keeps the image's long side, so 1600 x 900 at 9:16 is 900 x
1600; Custom keeps the pixels typed. The note has a `Ratio:` line, and makes a new round like any
note:

- `Ratio: change 9:16, 900 × 1600, in place of 1600 × 900` gives that screen the new size. Name an
  SVG by the ratio, or by the pixels for Custom: `A-split--9x16.svg` or `A-split--1200x628.svg`
  takes the place of `A-split.svg`. A 3D scene keeps its file name and changes its `size`.
- `Ratio: add 9:16, 900 × 1600, as the new screen A-split--9x16` keeps that screen and adds a
  screen of that name to the variant, so one variant holds 16:9 and 9:16. For a 3D scene it is
  `A-split--9x16.scene.json` with the variant's own fields and the new `size`: for a variant
  `{ "from": "hall.json", "camera": "wide" }`, `{ "from": "hall.json", "camera": "wide", "size":
  [900, 1600] }`.

An SVG at a new ratio is composed again, never stretched or squeezed: move and resize the regions
for the new frame, and keep the hierarchy, so the biggest thing stays biggest and the eye goes to
the same place first. A tall frame stacks what a wide one sets side by side. A 3D scene changes
`size` only and keeps the camera's position, look-at point and lens, so the frame widens or
narrows round the same centre. When the new frame would cut the subject, say so in the reply and
offer a camera move; never move the camera silently. `round.mjs` warns about an object the camera
no longer sees. The Prompt section's size line follows each screen's own size.

## 4. Text and logo

Image models misspell, so the words and the logo never go through one. On a
[Use picture](#use-picture) line, set them over that result as a text layer, drawn in Chromium at the
image's exact size with the real fonts and the logo file. Do it then, unasked: it is the next step,
and the studio has no Final before it.

1. Write `<round>/<label>.text.json` in the round that holds the result, one layer for each
   headline, subline or caption, call to action and logo, each in the blockout region it fills:

   ```json
   {
     "layers": [
       { "id": "headline", "region": "#headline", "text": "Media noche na,\nnagko-compute ka pa rin\nng cut-off? Ang sakit, ’no?",
         "font": "Sora", "weight": 700, "size": 64, "color": "#FFFFFF", "align": "left", "valign": "top",
         "lineHeight": 1.1, "letterSpacing": -0.02, "lines": 3,
         "shade": { "kind": "gradient", "color": "#0F2028", "opacity": 0.75 } },
       { "id": "logo", "region": "#logo", "logo": "marketing/brand/mark-dark.svg", "text": "Acme",
         "font": "Sora", "weight": 700, "size": 38, "color": "#FFFFFF", "valign": "middle" }
     ]
   }
   ```

   The words are the brief's `Text:` line, exactly. With no `Text:` line, write the copy from the
   brief's subject and audience, in the brief's language, and add it to `brief.md` as a `Text:` line
   for the user to see. Fonts, colours and the logo come from the brief's `Brand:` and `Logo:` lines
   and the repo: its brand docs, its logo files, the fonts the app loads. Take the logo made for the
   image's tone, such as the white one on a dark image. Paths are from the repo root.

   `size` is in pixels at the output size, `lineHeight` a multiple, `letterSpacing` in em, `align`
   left, center or right, `valign` top, middle or bottom, and `lines` the most lines the brief
   allows. Break lines with `\n` where words must stay together, such as cut-off. `fontFile` names a
   local font file; without it the family comes from Google Fonts once, kept in
   `~/.cache/blockout/fonts` and inlined, so nothing loads at view time. A logo layer with `text` sets
   that name beside the logo as a lockup. Give a logo its `height` only, so it keeps its shape.
   `shade` puts a soft shade behind the words: `gradient` from the image's nearest edge (or `from`),
   or `darken`, a soft darker area round them; a `box` only when the brief asks for one.

2. Compose and check it:

   ```bash
   node <skill>/scripts/compose.mjs .blockout/<image> --round 3 --variant B-closer [--screen 9x16] [--result 2]
   ```

   It sets the layer over the result `--result` names, else the one the text file's `result` names,
   else the newest, and writes it into `result`, so the studio and Final use the same one. It saves
   `<round>-shots/<label>.text.png` and what the check found beside it as `<label>.text.check.json`,
   which the studio words for the user, prints one line per layer, then one per problem, and exits 1 on
   a problem: `overflow:` or `lines:` when a text does not fit its region or its line count,
   `contrast:` when the words fall under 4.5:1 against the pixels under them (3:1 above 24 px), with
   a shade that would reach it, `logo:` for a missing or stretched logo, and `font:` for a font that
   did not load. `calm:` warns when the image is busy under a layer. Fix each in the text file: a
   stronger shade or another brand colour, smaller or shorter words.

3. Build the round again. It opens at the Text and logo step on **With text** (key T): the
   composed image at its exact size, also in its own With text card above the Results, which count
   only what the model made. The Image panel leads with the text layer: each layer's words with a
   Note button, its font, colour and logo, and the check in plain words, such as « Fits on 3 lines ·
   contrast 7.2:1 »; the picture's prompt, Generate and Results fold under it as The picture. The
   round list names the text layers. Log it in `brief.md` as `- round-3 text: headline and logo over result 1`, and give the
   user the composed PNG's path.

4. Notes on With text say `on the text layer`, with a `Text layer:` line naming the text file. A
   note from a layer's Note button lists under `## Notes on the words`, with the layer's id and the
   words it quotes.
   Change only the text file, in place: never the scene, the Style paragraph or the prompt, and do
   not copy the round, as the result belongs to it. Log each note in `brief.md` as
   `- round-3 text: <the note, what changed>`, compose, build the round again, and repeat until the
   user exports. The studio's step bar is then at Text and logo, with Export (key F) as its
   primary; an export from here is the user's final, as [Final message](#final-message) says.

A carousel or an image in several sizes has one text file per screen, such as
`A-split--1080x1920.text.json`, each set in that screen's own regions.

## 5. Final

The final round holds one variant. Export it:

```bash
node <skill>/scripts/export.mjs .blockout/<image>/round-4 A-split
```

For each size of the variant it writes two PNGs at the exact output size: `final/<variant>.png`
with the labels, for the user and the brief, and `final/<variant>.clean.png` with the same grey
shapes and layering and no labels, for the image model. It also writes `final/layout.md`: each
region from back to front, with its label, where it sits in words, and its size and place in
percent. And it writes `final/prompt.md`: for each size, under the clean PNG's name, a `>` line with
the size to set in the image tool, then the prompt the studio shows for it, built from the same
regions and without the size. Do not write it by hand; to change it, change
the Style paragraph or the labels, and export again. A size with a text file also gets
`final/<label>.with-text.png`: its text layer over the result the file names, checked as
`compose.mjs` checks it. A logo goes on after generation, in [4. Text and logo](#4-text-and-logo):
label its box `logo, placed later` and say in the Style paragraph to keep its space plain.

### Final message

A message that starts `Blockout final from the blockout studio.` is the user's "final" for one
variant, sent with the studio's Export at the Text and logo step, or with Use this picture and
export when the brief has no `Text:` and no `Logo:` line: then a `Use picture:` line follows the
`Round:` line, and that generated file is the finished image, whose path goes in the reply too. It
names the image folder, the round and the variant, and lists the variant's sizes. Then it gives the notes the user had not sent yet, in the
studio notes format, and ends with a `Next:` line. Do not ask again whether it is final. Do these
steps in order:

1. Notes first. When it holds notes, copy the round it names to the next round folder with only
   that variant's files, apply the general note and the notes on that variant, and log each in
   `brief.md`. Build and check that round. In the reply, name each note on another variant as not
   applied: that variant is not final. Notes on the text layer alone change its text file in
   place, as in [4. Text and logo](#4-text-and-logo), with no new round.
2. Export the variant with `export.mjs`, from the round step 1 built, or from the round the
   message names when it holds no notes.
3. In the reply, give the paths of the clean PNGs, the labelled PNGs and `prompt.md`, and of each
   `.with-text.png` when the message lists a `Text layer:`.

Then [hand on](#hand-on) as usual. An image model that needs the image at a public URL still
needs the user's yes first.

## Hand on

The clean PNG and its prompt go to an image model together: `<variant>.clean.png` as the
reference or input image, its section of `prompt.md` without the `>` line as the prompt, one size
per call, with the tool's aspect ratio and size set from that `>` line. The labelled PNG stays with
the user and the brief. To draw it on Atlas Cloud, offer [Generate](#generate) on the final round;
run it only on the user's yes. Without an Atlas Cloud key, give the user the paths of the clean PNG
and `prompt.md`.

## Design

A Design is final as the studio shows it. Its steps are « Concepts · Rounds · Ready to post », with no
Make the picture, Generate, model, prompt, Atlas Cloud cost or Text and logo. The right panel is
**Design**:

- **Edit words** (key E): a click or tap on words in the image opens them to type. Enter or a click
  away saves them; Esc puts them back. The studio server writes them into that screen's page in the
  round, renders its shot again, and logs the edit in the round's `changes.json` as
  `"pin": "edit"`, `"status": "applied"`. The status bar says when it is saved.
- **Background**: the `Colours:` line's swatches, and Another colour, set `--bg` in that screen's
  page the same way.
- Moving and resizing stay notes, as in any round.

Only the newest round takes edits. Opened as a file with no studio server, an edit comes to you as a
note, such as `Change the words to: "Warm rolls at 6"`. When notes come, copy the newest round as
usual: it already holds the user's edits, so keep them.

**Ready to post** (key F) is the primary of every round. It shows the variant on screen as each
place will post it, with its caption under the post, which the user edits in place. You write the
captions in `captions.json` with `round-1`; the user never does. When a message says `Write captions:`,
the user is waiting on that page: write them at once and build the round again. **Approve and send** saves each
place's PNGs and caption to `final/<place>/` and sends you a message: post them and answer with
`status.mjs --answered post`. [Ready to post](../design-loop/references/ready-to-post.md) has the
file's format, the message and what to do with it. Its quiet **Download** link renders every screen
of the variant to `final/` and downloads it: one PNG, or a zip for a carousel; a phone opens its
share sheet. No message comes to you for that. `node <skill>/scripts/export.mjs
.blockout/<image>/round-2 A-paper` does the same. A Design never puts an image into `generated/`: no
model draws it.

## Generate

**Generate** (key I), in the Image panel under the prompt, sends the clean PNG of the image on
screen and its prompt to an image model on Atlas Cloud (atlascloud.ai). At rest it shows 3 things:
its head, whose ⋯ menu holds the Atlas Cloud balance, Change key and Remove key; the model picker
(key E); and one split control of the count (1 to 4) and the button, which shows the total to the
cent, such as `Generate 2 · $0.12`, with the exact estimate in its tooltip. The model picker lists
each model with its Default and Newest tags, its price for the image on screen at the size that
model is sent, and a line on how it did in our test. A price marked "about" is one whose docs do not
explain its bill. Other text shows only in a state: while it runs, the button counts the seconds
over a thin track, with Cancel (or Esc); when images come back it says Added for about 2 s; an error
leaves one plain line under the row, with Retry and Details for the full message; and when the
balance is known and below the total, the button says Not enough balance, with Top up. What comes
back shows in Results, with the count in its title, two to a row, newest first, each at its own
ratio, with its model, then the time it came back and its cost when Atlas Cloud returned one; the
tooltip has its number, how long it took and the bill, and the newest rings once as it scrolls
into view. A click on one shows it on the canvas in the blockout's place, at the image's size;
**Blockout | Result** beside Fit (key B) switches between the two, so they line up. The download
button in a result's corner, on hover and always on the one shown, saves it as it came back, and
key S saves the one shown. Pins and image notes work on a result as on the blockout: a pin names the blockout's
region under it.

Notes on a result come marked `on the generated image <file>`, with a `Generated image:` line.
They are about what the model drew from the blockout, so fix the cause upstream: the blockout, the
Style paragraph or a label. Apply and log them like any studio note, build the next round, and
generate again from it.

The studio generates through the studio server, `serve.mjs`, which runs `generate.mjs` and streams its
steps back, whether or not `inbox.mjs` waits for notes: the button shows the progress and a Cancel,
and an error shows in plain words with its message under Details, the blockout kept, also when the
server cannot be reached. When the studio server was never set up on this Mac, Generate copies a
message instead:

```
Generate B Counter in round 4 with Nano Banana 2.1

Image folder: .blockout/greybox-hall
Round: round-4 (.blockout/greybox-hall/round-4.html)
Image: B-counter, 16:9, 1600 × 900
Model: google/nano-banana-2.1/edit, 1 image

Next: use the blockout skill. Run generate.mjs .blockout/greybox-hall --round round-4 --variant B-counter --model google/nano-banana-2.1/edit --count 1, then build round-4 again so the studio shows the images.
```

Run what it says, then build that round again so the open tab reloads with the images:

```bash
node <skill>/scripts/generate.mjs .blockout/<image> --round 4 --variant B-counter [--screen 9x16] [--model <id>] [--count 1-4] [--seed <n>]
node <skill>/scripts/round.mjs .blockout/<image>/round-4
```

`generate.mjs` takes the image and its prompt from the built round file, as the studio shows them,
draws the clean PNG at the exact size, uploads it to Atlas Cloud, sends one request per image with
the size as the model's own parameter and never in the prompt, and waits. It saves each image as
`generated/<round>-<label>-<n>.png`, as it came back, with a `.json` beside it: the model, the
prompt, the image's size and the size parameters sent, the pixels, the seed when given, the time,
and the cost when the API returns one. Nothing is overwritten: a new image takes the next n. It
packs the round's images into the round file, and `round.mjs` packs them on every build, so they
show with no server. It uploads the image and prompt and costs money: run it only when the user
presses Generate or asks for it, never on a build.

| Model | How Atlas Cloud bills it | At 1280 × 1600 | Reference image | Size parameter | Seed |
|---|---|---|---|---|---|
| `google/nano-banana-2.1/edit` (default) | $0.05, $0.075 or $0.14 by `resolution`, + $0.00168 a reference image, at 80% | $0.061 | `reference_images` | `aspect_ratio` and `resolution` 1k, 2k or 4k | yes |
| `google/nano-banana-pro/edit` | $0.14 an image | $0.14 | `images` | `aspect_ratio` and `resolution` 1k, 2k or 4k | yes |
| `openai/gpt-image-2.6-flare/edit` | OpenAI's token prices, at 80% | about $0.040 | `images` | `size` in pixels, steps of 16, up to 2560 a side | no |
| `bytedance/seedream-v5.5/edit` | $0.02, $0.035 or $0.079 by the megapixels of `size`, + $0.008 a reference image, at 80% | $0.022 | `reference_images` | `size`, the nearest of its sizes | no |
| `black-forest-labs/flux-3/edit` | $0.0226 at 1k, billed $0.0275 | about $0.028 | `reference_images` | `aspect_ratio`, `resolution` kept at 1k | no |
| `qwen-image-3.0/edit` | $0.03 an image | $0.03 | `reference_image_urls` | `size`, 512 to 1440 a side | yes |

The image's model is the one a `Model: <id>` line in `brief.md` names, else the default; the
studio's picker and `--model` choose another for one call. The models and how each maps its fields
are in `scripts/models.mjs`, with the edit models left out on purpose and why. When the user asks
for the newest models or for prices, run `node <skill>/scripts/models.mjs --refresh`: it reads Atlas
Cloud's public catalog, each model's `llms.txt` and its readme, needs no key, and prints each
model's pricing as Atlas Cloud gives it now, marked CHANGED where its price or discount moved from
`models.mjs`, then the edit models not in the list, each with its price, pricing and reference image
field. Each model's pricing rule in `models.mjs` sets the studio's prices: per image, by a size tier,
by megapixels or by tokens. To add a model, read its `llms.txt` at
`https://www.atlascloud.ai/models/<id>/llms.txt` and the Pricing section of its readme, and add a
row; never run it on a build.

The API key comes from the `ATLASCLOUD_API_KEY` environment variable, or else the macOS Keychain
item `atlascloud`. The user pastes it into the studio's Connect Atlas Cloud card, which shows in
place of the Generate row when there is no key, on the Mac: from a round file, or a round
`serve.mjs open` showed from the studio server. The studio server checks it with Atlas
Cloud's read-only balance and saves it in that item through `security`'s stdin. The phone cannot
save or remove it. Never ask the user for the key, never print it and never write it to a file.
Without a key, `generate.mjs` says where it goes and sends nothing: pass that on, and start
the studio server with `serve.mjs start` so the card can take it.

## Writing a blockout

An SVG blockout, for `Medium: SVG`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" font-family="system-ui, sans-serif" font-size="28" fill="#4d4d4d">
  <rect width="1080" height="1350" fill="#f2f2f2"/>
  <g id="art">
    <rect width="1080" height="760" fill="#d9d9d9"/>
    <text x="40" y="64">art: big clock face, morning sun, flat shapes</text>
  </g>
  <g id="phone">
    <rect x="680" y="420" width="320" height="640" rx="44" fill="#9a9a9a"/>
    <text x="704" y="470">phone, flat drawing</text>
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
- A label describes what goes in the region: `headline, 6 words`, `art: clock face with a tick`,
  `button, 2 words`. The prompt names each region by its label, so write it as you
  would describe the thing to the image model. The real words to draw, if any, go in the Style
  paragraph.
- Flat greys only: the look goes in the Style paragraph. A darker grey sits in front of a lighter one.
- Empty space is part of the composition. It needs no region; a pin on it notes the whole image.

## Writing a Design

One `.html` page per screen, for `Medium: HTML`: `A-paper.html` for one image, `A-paper--1-cover.html`
and `A-paper--2-list.html` for a carousel, `A-paper--1-cover--1080x1350.html` with a size.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
@font-face { font-family: "Kin Serif"; src: url("../../../brand/kin-serif.woff2"); }
:root { --bg: #F4EFE6; --ink: #1E2A24; --accent: #5B7F5E; }
html, body { margin: 0; width: 1080px; height: 1350px; overflow: hidden; }
body { position: relative; box-sizing: border-box; padding: 110px 100px; background: var(--bg); color: var(--ink); font-family: system-ui, sans-serif; }
.kicker { margin: 0; font-size: 30px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent); }
h1 { margin: 36px 0 0; font: 700 108px/1.05 "Kin Serif", serif; }
.logo { position: absolute; left: 100px; bottom: 90px; height: 64px; }
</style>
</head>
<body>
<p class="kicker" data-region="kicker">Brew guide</p>
<h1 data-region="headline">3 ways to brew a better cup</h1>
<img class="logo" data-region="logo" src="../../../brand/logo.svg" alt="Kettle &amp; Kin">
</body>
</html>
```

- `html` and `body` have `margin: 0` and the Output size as `width` and `height` in px.
- The background is `--bg` on `:root`, used by `body`: the studio's Background sets it.
- Every part the user may talk about has `data-region="<name>"`, such as `headline`, `step-2` or
  `logo`. A region of only words (text, `<br>`, `<span>`, `<em>`, `<strong>`) can be edited in the
  studio.
- The words are the real ones: the brief's `Text:` line exactly, in its language.
- The brand comes from the repo by a path from the round's folder: fonts by `@font-face`, the logo
  and app screens as `<img>`. Nothing from the network: no web fonts, no CDN, no script.

## 3D scenes

`Medium: 3D` makes every concept and variant a 3D scene. The rule, as in
[1. Understand](#1-understand): 3D is a photo or render of people or things in a real space, such
as a room, a table, a street, a product on a surface, or a person at a desk. Camera angle, depth
and light decide these images. SVG is a flat layout, such as a type-led poster, a graphic social
post, an infographic, an app screen or a flat illustration. A photo with a headline over it is 3D,
with a `flat` band for the headline.

A 3D variant is a `<variant>.scene.json` in the round folder instead of an SVG. `round.mjs` draws
it with Three.js from its camera, at the exact size, the way a game greybox looks: every surface in
a two-grey checker of a fixed size in metres, so scale and the angle of each surface read at a
glance, under white lights with soft shadows and ambient occlusion. It writes the render with
each object's label on it as an SVG in `.build/<round>/`, and prints how long each render took:
about 2 to 6 s at 1600 x 900. Three.js and its add-ons are installed once into
`~/.cache/blockout/three` and inlined, so nothing loads over the network. In the studio a pin on
an object names it like a region; verify and export work as for an SVG.

Labels never overlap, run off the image or lose words. Each sits on its object where it fits. One
whose object is too small or too crowded, and the person's own, moves to the nearest free space with
a thin leader line to a dot on the object; labels keep off the person (`mannequin`) where they can.
The same scene always gives the same layout. The clean PNG has no labels or leaders.

`round.mjs` stops on a colour, a texture, a coloured light or any other field the format does
not have, an unknown shape, pose or joint, an opening that runs past its wall or overlaps
another, and a camera name `cameras` does not have. An object the camera does not see is a
warning, not an error, so variants can show one room from different shots. So is one the camera
cannot show well: in frame but hidden behind another object, or half of it or more hidden, and a
phone or laptop turned 65° to 115° from the camera, which shows as a sliver. Each warning names the
object in front and says to move one of them or `turn` the camera. A part inside an object's box,
such as a door on a shopfront or a phone in a hand, counts as that object, and the room (`plane`,
`wall`, `ceiling`) and furniture (`counter`, `table`, `chair`, `shelves`, `stairs`) may sit behind
a person, as they do in a real room.

```json
{
  "size": [1600, 900],
  "checker": 0.5,
  "light": { "fill": 0.2, "sky": 0.06, "points": [{ "position": [0, 4.5, -3], "power": 2 }] },
  "cameras": {
    "wide": { "at": [0, 6], "eye": 1.7, "lookAt": [0, 2, -6], "lens": 18 },
    "counter": { "at": [-2, -1], "eye": 1.6, "lookAt": [0, 1.1, -5], "lens": 35 }
  },
  "camera": "wide",
  "objects": [
    { "id": "floor", "label": "floor, polished concrete", "shape": "plane", "size": [12, 16] },
    { "id": "back-wall", "label": "back wall, one door", "shape": "wall", "from": [-6, -6], "to": [6, -6], "height": 5,
      "openings": [{ "at": 6, "width": 1.2, "height": 2.2 }] },
    { "id": "column", "label": "square column", "shape": "box", "size": [0.8, 5, 0.8], "position": [3, 2.5, 0],
      "mirror": "x", "repeat": { "count": 2, "step": [0, 0, -4] }, "each": true },
    { "id": "ceiling", "label": "ceiling, octagonal recess", "shape": "ceiling", "size": [12, 16], "position": [0, 5, -2],
      "recess": { "sides": 8, "radius": 2.5, "depth": 1, "steps": 2, "at": [0, -3] } },
    { "id": "counter", "label": "counter", "shape": "counter", "size": [3, 1.05, 0.8], "position": [0, 0, -5] },
    { "id": "person", "label": "person for scale, 1.75 m", "shape": "mannequin", "pose": "leaning", "position": [0, 0, -4.2], "rotation": [0, 180, 0] },
    { "id": "bulb", "label": "bare bulb", "shape": "bulb", "position": [0, 3.5, -4], "cord": 1.5 }
  ]
}
```

Units are metres and degrees; y is up and the camera usually looks towards -z. The Output line and
the file name sizes hold as for an SVG; `size` is the image's.

**Scene fields.** `checker` is the square size in metres (default 0.5), `{ "size", "greys" }` with
two greys from 0 to 1, `"floor"` for the plain look (every surface plain, each in its own grey a
little apart from the next, and a faint metre grid on the floor only, for depth), or `false` for
plain grey. `light` holds `sun` (true, false or
`{ "from": [x, y, z], "power" }`; on by default when there is no `light`), `fill` (the soft light
from everywhere), `points` (lights with no bulb drawn: `{ "position", "power" }`), `sky` (the grey
seen through openings), `ao` (false turns ambient occlusion off) and `exposure`. Lights are white;
there is no colour field. `from` names another `.json` in the same folder whose fields this file
starts from, one level deep: put the room in `room.json`, then each variant is
`{ "from": "room.json", "camera": "wide" }`. `flat` lists bands laid on the image over the render,
such as where a headline or a super goes: `{ "id": "super", "label": "super, 2 words", "box": [x,
y, width, height] }` in pixels. Each is a region with a dashed outline; the clean PNG has none.

**Panels.** A split screen, picture in picture or any image of several views is one scene with
`panels` in place of `camera`, `cameras` and `objects`: each `{ "box": [x, y, width, height],
"camera", "objects" }`, a box of the image in pixels with a camera and a set of its own, and
`light` or `checker` when it differs from the image's. Each panel is drawn from its own camera at
its box's size; later panels lie over earlier ones, white shows between them, and no region or
label of a panel goes under a later one. A panel's `"from": "cafe.json"` takes the camera and
objects of a `.json` in the same folder, its own fields over them. An id names one region in the
whole image, and `flat` bands lie over every panel. The prompt names each panel's camera by where
its box sits: « A split screen of two panels, each its own shot. The top panel: ... ».

```json
{ "size": [1080, 1350],
  "panels": [
    { "box": [0, 0, 1080, 670], "from": "kitchen.json" },
    { "box": [0, 680, 1080, 670], "camera": { "at": [0, 3], "eye": 1.5, "lookAt": [0, 1, 0], "lens": 35 },
      "objects": [{ "id": "owner", "label": "owner at her counter", "shape": "mannequin", "position": [0, 0, 0] }] }
  ],
  "flat": [{ "id": "headline", "label": "headline, 4 words", "box": [80, 600, 920, 150] }] }
```

**Camera.** `at` [x, z] on the floor plan with `eye` the height (default 1.6), or `position`
[x, y, z]; `lookAt` [x, y, z]; `lens` in mm on a full-frame camera (default 28: 18 is wide, 50 is
normal, 85 is close), or `fov` in degrees. `camera` is one camera, or the name of a preset in
`cameras`.

A framing camera places itself: `{ "frame": "ana", "size": "MS", "angle": "eye level", "turn": -8 }`
frames the object `ana` at a shot size (ECU, CU, MCU, MS, MWS, WS, EWS) and angle (`eye level`,
`high`, `low`, `overhead`, with `slightly`), from its front, turned `turn` degrees round it towards
its left. A person's size is measured from its head down, so MS shows it from the waist up; a
thing fills the frame by its size. `lens` defaults to the size's: 24 mm for EWS up to 85 mm for
ECU. `round.mjs` measures the object and puts the camera there; a camera that stands inside an
object gives a warning, and `turn` moves it out.

**Every object** has `id`, `label`, `shape`, and may have `position` [x, y, z], `rotation` [x, y, z]
in degrees, `shade` (0 dark to 1 light, default 0.75), `checker` (false for plain grey; true puts
the checker on a mannequin), `repeat` `{ "count", "step": [x, y, z] }`, `mirror` ("x",
"z" or "xz": a copy across that plane through 0), and `each` (true makes each copy its own region,
`<id>-1`, `<id>-2` and on; otherwise all copies are one region).

| Shape | Fields | Placed by |
|---|---|---|
| `box` | `size` [width, height, depth] | its centre |
| `plane` | `size` [width, depth], lying flat | its centre |
| `sphere` | `size` [radius] | its centre |
| `cylinder`, `cone` | `size` [radius, height] | its centre |
| `wall` | `from`, `to` [x, z], `height`, `thick` (0.2), `openings`: `{ "at", "width", "height", "sill" }` with `at` metres along the wall to the opening's middle; no sill is a door | its line on the floor |
| `ceiling` | `size` [width, depth], `thick` (0.3), `recess`: `{ "sides": 8, "radius" }` or `{ "points": [[x, z], ...] }`, with `at`, `depth`, `steps`, `inset` | its underside's middle |
| `stairs` | `size` [width, rise, run], `steps`; climbs towards -z | its floor middle |
| `extrude` | `points` [[x, z], ...] outline, `height` | the outline's 0 point on the floor |
| `counter`, `table`, `chair`, `shelves` | `size` [width, height, depth]; `shelves` takes `boards`. The counter's front and the chair's seat face +z | its floor middle |
| `mannequin` | `pose`, `joints`, `height` (1.75), faces +z | its feet |
| `phone` | `size` [width, height, thickness] (0.072 × 0.152 × 0.008), screen facing +z; `hand` names a mannequin whose right hand holds it, and `position` and `rotation` are then an offset from the hand | its centre |
| `laptop` | `size` [width, lid height, depth] (0.31 × 0.21 × 0.22), `open` the lid's angle in degrees (110), screen facing +z | its base middle |
| `bulb` | `cord` (0.6), `power` (1), `radius` (0.06): a glowing bulb that lights the room | the bulb |

**Mannequin.** A figure of capsules and spheres, 1.75 m tall unless `height` says otherwise, plain
grey. Poses: `standing`, `arms-out`, `walking`, `sitting` (seat height 0.45 m), `leaning` (both
hands on a counter in front), `phone` (looking at a phone in the right hand). `joints` sets single
joints over the pose, in degrees: `waist` and `neck` [bend forward, turn left, lean left];
`left-shoulder`, `right-shoulder`, `left-hip`, `right-hip` [forward, out, twist inward];
`left-elbow`, `right-elbow`, `left-wrist`, `right-wrist`, `left-knee`, `right-knee`,
`left-ankle`, `right-ankle` a bend. For example `"joints": { "right-shoulder": [0, 90] }` raises
the right arm out to the side.

**Screens.** A `phone` or `laptop` draws its screen plain light grey. The storyboard skill lays a
real app screenshot on the one whose id is `screen`, unlit so it reads as it is, filling the screen
from its top; the render stays grey everywhere else.

## Build, check, open

`<skill>` is this skill's folder, the base directory shown when the skill loads. `<design-loop>` is
the design-loop skill's folder next to it.

```bash
node <skill>/scripts/round.mjs .blockout/<image>/round-1
node <skill>/scripts/verify.mjs .blockout/<image>/round-1.html
# first build of the image only: from the studio server on this Mac, else the file
node <design-loop>/scripts/serve.mjs open .blockout/<image> || open .blockout/<image>/concepts.html
```

`round.mjs` packs every SVG, scene and page of the round into the studio, prints one line and
exits. For a Design it also renders each page to `round-1-shots/` in a muted Chromium, at the exact
size and scale 1, once its fonts and images load, and from `round-1` it stops while a caption is
missing in `captions.json`, and says which.
`verify.mjs` opens each SVG on its own at its exact size, saves its PNG to `round-1-shots/`, then
drives the studio and pins every region. It exits 1 on each problem it prints: a size the Output
line does not list, unless the file name gives it or it is a 3D scene; a file name whose size or
ratio differs from its viewBox; a region with no id or no label, a region no pin can reach, a
colour, an image, a network request. For a Design: a page whose size is not the Output size, a
`missing file:`, a font or image that does not load, a script, a region with no name or a name used
twice, no `--bg`. Fix every problem, and every `layout:`, `copy:`, `prompt:` and `medium:` line,
before the user sees the round. `verify.mjs` fails a round whose files are not the kind the Medium
line names, and its `medium:` line says the fix; `round.mjs` only warns, so an older lab still
builds. Both warn when `brief.md` has no Medium line. Under `Medium: SVG`, `verify.mjs` also fails
a Style paragraph that asks for a photo and a region labelled as one, such as `photo: owner at her
counter`: people, places and things in a real space are a Photo, and the `medium:` line says to
change the Medium line to `Medium: 3D`. `verify.mjs`
also draws the round this one came from again, compares each image with its own there, and stores the changed
boxes for the studio's Show changes; an image whose size changed counts as changed all over. It uses
design-loop's Playwright. Look at a PNG only to judge the composition; the user looks at the studio.

Open it only for the first build of an image: the open tab moves to each new round by itself.
`serve.mjs open` opens the latest round from the studio server at 127.0.0.1, where Send and
Generate always have the server to go to; it exits 1 when the server does not run, and the file
opens instead.
Then listen for the user's notes, after each build and after each note you handle, as
[Listening](../design-loop/references/listening.md) says:

```bash
node <design-loop>/scripts/inbox.mjs .blockout/<image>
```

In a chat in Orca, run it as a plain command: the studio then sends each note to your chat, even
after your turn ends. Anywhere else, run it in the background. Once the image is final or handed off,
stop with `--stop`. Right after notes come, and at each new step, say what you are doing with
`node <design-loop>/scripts/status.mjs .blockout/<image> '<what you are doing>'`, and answer a note
that needs no new round with `--answered`, as design-loop's [Status](../design-loop/SKILL.md#status)
says: the user watches the studio's status bar, not your chat.

On the phone: after each build, run `node <design-loop>/scripts/serve.mjs status .blockout/<image>`.
While the studio server runs it prints the round's phone link: give it to the user with the round's
path. A message from the studio in your chat names its lab on a `Lab folder:` line: apply it to that
lab, in the repo its `Repo:` line names. Design-loop's
[On the phone](../design-loop/SKILL.md#on-the-phone) says more.
