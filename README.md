# prontend-stack

Skills for frontend work with Claude Code.

## Install

```
/plugin marketplace add Riyenz/prontend-stack
/plugin install prontend-stack@prontend-stack
```

## Skills

**design-loop** designs a screen with you before anyone builds it. It learns who uses the
screen and what it must do, shows 3 UX concepts, writes a design brief for the one you pick,
then shows A/B/C variants and repeats rounds of feedback until you say final.

Every round is one HTML file that opens in Prontend Studio, the design-loop studio. It holds the
real screen, built from your repo's own components, theme and layout, with demo data. Buttons,
tabs and modals work. Controls around it switch the round, the variant, the screen of that
variant, and between desktop, tablet and phone, fitted to the window or at actual size. A variant
switch keeps the same screen, so you compare one screen across variants. You open
it with a double-click; no server runs. Keep that one tab open: it moves to each new round by
itself.

To give feedback, press C or click Annotate. Hover outlines the component under the mouse, and a
click selects it for a numbered note, on the variant, screen and device you are looking at. The
note box lists the containers above it, so you can note a whole card or section instead. Add one
general note for the whole round if you like. Then press ⌘↵, or click Send to agent under the
notes. When your agent waits for notes, they go straight to it. Claude Code waits this way,
through a small helper it starts after each build. The line under the notes says whether an
agent is waiting. When none is, Send puts the notes on the clipboard as one message, and you
paste them into Claude Code or any other coding agent. Either way the agent applies each note in
the next round, and your tab moves to it. Notes stay in your browser, saved per round, so a
reload keeps them. When a variant is done, press F, or click Final above Send, and confirm in the
studio: your agent takes that variant as final, with any notes you have not sent, and builds it.
In a blockout round it exports it instead. The round list then tags that round Final.

To choose one concept or variant to carry forward, click the check at the right end of its tab, or
press K on the one on screen. The check fills, and a line above Send reads « Picked: B Counter »
with a Clear link. There is one pick per page: another check moves it, the same one again clears
it. With no notes, Send to agent reads Send pick and sends the pick alone; with notes, the pick goes
with them. The agent builds the next round from that one, or round 1 from a picked concept, without
asking again; a note on another concept, such as « take the headline from A », mixes them. The pick
is kept with the notes, so a reload keeps it, and after it is sent the round list tags the round
« Picked B ». Final stays its own action.

A line at the top of the left panel, or under the top bar on a phone, says which step the round is
at and what comes next, such as « Step 2 of 3 · Rounds — add notes, or pick the variant to carry
forward. » Once you pick, it reads « Picked B Counter · Send to build the next round from it. » The
step's one main action sits above Send and in the phone's bar: Pick, or Final when one variant is
left; a storyboard's is Approve script, then Approve shot.

A small badge after the Prontend Studio name says which kind of round is open: UI for a
design-loop screen, Blockout for an image. The studio is light or dark as your system is; the sun or
moon left of `?` (key L) switches it, and every round file then opens that way. Only the studio
changes: the screen or image keeps its own colours. The top bar says which round is open, such as
Round 3 of 3; the concepts page reads Concepts, and only numbered rounds count. ← → step through
every page, concepts included. Click the round, or press R, to list every iteration newest first,
down to Concepts. Pick one to look back; each shows what changed. To go back to one, open it and click
Continue from that round: the agent builds the next round from it, and the rounds after it stay
in the list.

Each round after the first lists what changed above Notes, as "Changes from round 2": for each of
your notes on the variant on screen, its pin, the note, whether the agent applied it, partly or not,
and what changed or why not. A pick or a general note has no pin, so it shows a small check or
speech bubble in the pin's place. Press H, or click Show changes, to outline every changed area of the
screen; click an entry to outline its area alone. The check step finds those areas itself by
comparing each screen with the round before, so they are there even when the agent wrote nothing.

```
1 Understand → 2 Requirements → 3 Concepts → you pick
→ 4 Brief → 5 Variants A/B/C → feedback → next round … → you say "final"
→ 6 Final → 7 Handoff
```

**create-design-lab** makes the one part that differs per repo: the lab, a small build that
turns a folder of variants into that HTML file. It reads the repo (framework, app shell,
sign-in, data calls, existing Storybook or test mocks), writes `.claude/skills/design-lab/`,
and proves it on one real screen before it hands over. `design-loop` runs it when a repo has
no lab.

**blockout** agrees on the layout of an image with you before an image model draws it: a
social post, a poster, a hero image, an ad, an app screen in a scene. Each blockout is a grey-box
wireframe at the image's exact size, where each part of the image is a named box with a label that says what goes there, such as "headline, 6 words" or "photo: cashier
tapping phone to clock in". It shows 3 compositions, then A/B/C variants and rounds of feedback in
Prontend Studio, which shows each image at its own size with no device switch. A pin on a box names
that part of the image; a pin on empty space names the whole image. To try another ratio, click the
size in the top bar and pick one (9:16, 21:9, Custom in pixels and more): a dashed frame shows the
new shape over the image, with what it cuts or adds shaded. **Change this image to 9:16** or **Add
9:16 as another size** puts a note in the round's notes, which Send to agent sends with the rest;
the next round draws the image again at that ratio, keeping its long side, or adds it as a second
size of the same variant. When you say final, it exports
two PNGs at the exact size, one with the labels for you and a clean one without them, and a
`prompt.md`. You need not wait for final: at any round, download the image on screen from the
studio's top bar, clean or with its labels, and take its prompt from the Image panel on the
right, with Copy (key G). The prompt says what the image is and how it looks, where each part sits,
and how to use the PNG. It leaves out the size and aspect ratio: the line above it gives them, to
set in the image tool. Send the clean PNG and the prompt together to an image model such as Gemini
Image or GPT Image, or press Generate (key I) under the prompt: it sends them to the image model you
pick on Atlas Cloud (key E), Nano Banana 2.1 by default, each priced for the image's size, sets
the size as that model's own setting, and shows what comes back as results under it. Key ] folds the Image panel for the whole canvas. Click one to see it on the canvas in
the blockout's place; Blockout | Result in the top bar (key B) switches between the two, Download
saves it as it came back, and pins and notes work on it as on the blockout. Results are kept in
`generated/` and packed into the round file. Generate needs an Atlas Cloud key: paste it into the
Connect Atlas Cloud card, which shows in its place until there is one, and the studio's helper checks it
and saves it in the macOS Keychain item `atlascloud`; the `ATLASCLOUD_API_KEY` environment variable
also works. The brief's `Medium` line picks how each variant is drawn. A photo or render of people or
things in a real space, such as a room, a table or a product on a surface, is a 3D scene drawn with
Three.js: a game-style greybox with a grey checker on every surface,
white lights, soft shadows and ambient occlusion, building parts such as walls with doors and
windows, columns, a recessed ceiling, stairs and counters, and a posable 1.75 m mannequin for scale,
seen through a camera with a lens in mm. A flat layout, such as a poster or an infographic, is one
SVG per variant. Files live in `.blockout/<image>/`, kept out of git.

Once you like a result, the agent sets the headline, captions and logo over it, never through the
image model, which misspells. It writes the words, fonts, colours and logo file per screen in a
text file from the brief's `Text:`, `Brand:` and `Logo:` lines and the repo, and `compose.mjs` draws
them over the result in Chromium at the exact size, with the real fonts inlined. It checks that each
text fits its region and line count, reads at 4.5:1 against the pixels under it, or 3:1 above
24 px, with a soft shade when it needs one, sits on a calm part of the image, and that the logo
exists and keeps its shape. The studio's Blockout | Result switch then has **With text** (key T),
also a card of its own above Results, which count only what the model made, and notes on it go to
the text file, not the scene. Final exports the image with its text as well.

```
1 Understand → 2 Concepts → you pick → 3 Variants A/B/C → feedback → next round … → a result you like
→ 4 Text and logo over it → notes … → you say "final"
→ 5 labelled + clean PNG, prompt.md, the image with its text → image model, or Generate at any round
```

**storyboard** plans a short video with you shot by shot before a video model makes it: an app
demo, a product ad, a social reel. It writes a brief, shows 3 concepts, then an A/V script timed at
2.5 words of VO a second, with the lines that run past their shot flagged. From the next round,
every shot has a grey-box frame drawn as a blockout and its prompts: a start frame for the image
model and one motion prompt, "The camera [one move, speed] as [subject] [one action]." A frame with
people or a place is a 3D set whose camera comes from the shot's size and angle, with real app
screens on its phone or laptop. Real app screens stay real: the screenshot is the start frame and
the screen stays locked. Prontend Studio shows the shots on a timeline, plays them as an animatic
with their camera moves drawn live in the 3D sets, VO and supers (Space), and shows the script in
plain words, a row a shot with what you see and what you hear (key V). Its shot panel says each shot in plain words (Story) and lists the steps that make it,
each with its price (Make). Notes go on a region of a frame or on a moment of the
video (key N). In a script round, Approve script (key A) approves the whole script: Send then reads
Send approval, and the agent builds the first board round from it without asking again. In a board
round, Approve shot (key A) locks a shot, and verify fails a later round that changes it.
Each round lists what changed since the last. At any round the studio can read the VO with Gemini
TTS, whose measured length then replaces the estimate, and make a shot's clip on Atlas Cloud: a
cheap draft on Kling 3.0, a final on Seedance 2.0, each priced on its button, played in the
animatic in the shot's place. When you say final, it exports each start frame as a clean PNG,
`shots.md` with every prompt and the tool settings beside it, and `script.md`. Files live in
`.storyboard/<video>/`, kept out of git.

```
1 Understand → 2 Concepts → you pick → 3 Script → 4 Board rounds → feedback, approve shots …
→ you say "final" → 5 start frames, shots.md, script.md → video model, or clips and VO at any round
```

### On a phone

Prontend Studio also opens on a phone over [Tailscale](https://tailscale.com), with nothing on the
public internet. Install Tailscale on the Mac and the phone, signed in to the same account, then:

```bash
node <skills>/design-loop/scripts/serve.mjs start    # runs now and at every login, until stop
node <skills>/design-loop/scripts/serve.mjs status   # whether it runs, and the phone link to each lab's latest round
node <skills>/design-loop/scripts/serve.mjs stop     # stops it, and it no longer starts at login
```

`start` installs a LaunchAgent, `~/Library/LaunchAgents/dev.prontend.studio.plist`, so launchd runs
the server: it outlives the agent session that started it, launchd starts it again if it stops, and
at login it waits for Tailscale to come up. Run `start` from another checkout and the plist moves
there. The server logs to `~/.cache/prontend/serve.log`, a stop included. The plist holds paths
only, no token or key, so Generate from the phone uses the Atlas Cloud key in the Keychain, never
one in `ATLASCLOUD_API_KEY`.

It listens on the Mac's Tailscale address and 127.0.0.1 only, and every link carries a random token
kept in `~/.cache/prontend/token`, mode 600. On the phone the studio has the step line under the top
bar and a bar at the foot with Notes, Image, the step's main action (Pick, Approve script, Approve
shot or Final; none when the step has none) and Send; Notes and Image open as sheets, a swipe changes variant, and a tap in
annotate mode pins a note. A storyboard shows the frame across the height, a tap on it plays or
pauses, and under it a row of play, the time and ⋯, then one strip of the board's shots. Send goes to a waiting agent; with none, to `bot:Pxel` in Orca when the
`orca` CLI is there (set another in `~/.cache/prontend/config.json` as `{"orcaTo": "bot:Nova"}`, or
`PRONTEND_ORCA_TO`), else it shows the notes to copy. Generate runs on the Mac; the Atlas Cloud key
is saved on the Mac only. The port is 4807, or `port` in the same file, or `PRONTEND_PORT`.

## Stacks

| Stack | Status |
|---|---|
| Nuxt 3 / 4 | Proven on a production app |
| Vite + React | Proven on a test repo |
| Vite + Vue, Svelte, Solid | Recipe, not yet proven |
| Next.js | Recipe, not yet proven |

## Requirements

Node 20 or later, and Playwright with Chromium in the repo for the check step
(`npm i -D playwright && npx playwright install chromium`).

## Tests

`node test/design-loop/studio.test.mjs [folder for screenshots]` builds 2 rounds with a small
fixture lab and drives the studio in Chromium: the variant tabs, keys, annotate mode, Final and
Send in a 1280 x 720 window, no Image panel in a UI round, notes after a reload and a new round,
and the copied message. It then runs `theme.test.mjs`, light and dark,
`changes.test.mjs`, the changed areas `verify.mjs` finds and the studio's Changes section, and
`pick.test.mjs`, the pick: by click and key, one per page, the tab's state, the Picked line and
Send's label, the message's Pick and Next lines on concepts and in rounds, copied and through a
waiting `inbox.mjs`, after a reload and a new round, and the round list's tag. Then
`step.test.mjs`, the step line and the main action: a storyboard's script round at 390 x 844 and
1440 x 900, light and dark, with Approve script in the bar, approve and undo, Send approval, and the
Approve script and Next lines copied and through a waiting `inbox.mjs`; then the concepts, a frames
round, a round with every shot locked, design-loop and blockout rounds, and a step with no main
action, whose slot is left out. Then
`serve.test.mjs`, the studio server with mock `tailscale`, `orca`, `security` and `launchctl` CLIs:
it refuses without Tailscale, installs a LaunchAgent with KeepAlive and no token or key in it, moves
it to another checkout, listens on the Tailscale address and 127.0.0.1 only, answers a wrong token
with 404 and another origin with 403, refuses to save the Atlas Cloud key, runs Generate on the Mac,
sends notes to a waiting agent or to the mocked `orca`, a served tab follows a new round, at login
it waits for Tailscale, and stop removes the LaunchAgent. Last
`phone.test.mjs`, the phone layout at 390 x 844 from the server's link: the bar, the sheets, a
swipe, a tap that pins, 44 px targets, no sideways scroll, Send to Orca, the copy sheet, both
themes, Generate in the Image sheet with a mocked key, at rest and in each state, its results with
each one's download always on, keys on a
tablet, and a 1440 x 900 page drawn exactly as without the phone's parts. Every test points
`~/.cache/prontend` at a temp folder. It uses the Playwright that `verify.mjs` installs.

`node test/blockout/blockout.test.mjs [folder for screenshots]` builds a blockout round, drives
it in the studio (sizes, pins on regions and on empty space, the copied message, the ratio menu,
its frame and notes), makes `verify.mjs` fail on each fault it guards, checks that `round.mjs` and
`verify.mjs` warn, and pass, when a round's files are not the brief's `Medium` or the brief has
none, and exports the final PNGs. It then runs
`test/blockout/scene.test.mjs`, which can also run on its own: 3D scenes, measured in their
renders (the checker, a shadow, ambient occlusion, a doorway cut through a wall, the light under a
bulb, the mannequin's height and poses), the faults `round.mjs` refuses, such as a colour, a
pin on each object, labels that never overlap or run off the image, with leaders only for labels
moved off their objects, the framing camera from a shot's size and angle and its moves, and labels
that keep off a storyboard's marks. It uses the same Playwright, and installs Three.js once into
`~/.cache/blockout/three`. Last it runs `test/blockout/generate.test.mjs`, which can also run on
its own: Generate against a mock of Atlas Cloud, so it needs no key and spends nothing. It checks
what is sent (the clean PNG, the prompt, the size setting, never the key), each model's fields
and the default, each model's price against what Atlas Cloud billed in `test/blockout/bills`,
`models.mjs --refresh` on a saved copy of the catalog and readmes in `test/blockout/atlas-catalog`,
the saved results and their packing, Generate at rest (its head with ⋯, the model, and the count
joined to the button with its total), the model picker with its keys, the count's menu, the Image
panel and its `]` rail, the studio's results (the count in the title, each at its own ratio, each
one's download, and S), switch and notes, the copied message with no
helper, and through the helper each state: running with Cancel and Esc, done, an Atlas Cloud error
with Retry and Details, an error with a key in it, a low balance, and both themes. Then
`test/blockout/text.test.mjs`, which can also run on its own: a text layer over a result at the
exact size, with a font from a local file and one from a mock of Google Fonts, inlined; the overflow,
line, contrast, missing and stretched logo checks; a shade that raises the contrast; the busy-image
warning; the studio's With text by key and by switch, in both themes and on a phone; notes on it and
their message; the round list; and Final's `.with-text.png`. Then
`test/blockout/atlas-key.test.mjs`, which can also run on its own, drives the Connect Atlas Cloud
card against the same mock and a mock `security`: the helper's token and Origin checks, a refused
key, a saved key and its balance under ⋯, Change key, Remove key, no helper, both themes, and that
the key is in no file, page, storage, log, reply or command line. Last it saves and removes a
test-only item in the real Keychain.

`node test/storyboard/storyboard.test.mjs` builds concepts, a script round and two board rounds
from a small fixture video, two of its frames 3D sets, and checks the timing, the prompt rules, the
lock and what changed. It drives the studio (the shot panel's tabs, approve, a note at a moment,
the animatic with a 3D set drawn live, a shot's camera move, the A/V script), makes a final clip
and VO for every line against a mock of Atlas Cloud, so it needs no key and spends nothing, checks
what is sent per model and that no file holds the key, plays the clip in the animatic, and
exports the final round. It needs ffmpeg. Then `phone.test.mjs`, which can also run on its own,
with a 9:16 reel of 3 concepts of 5 shots: at 390 x 844 in both themes, the frame at least 45% of the
height and whole, a tap on it that plays and pauses, the transport row with Sound, Note at and the
length under ⋯, one strip of the selected concept that scrolls inside itself, a tap on a card that
goes to that shot, 44 px targets and no sideways scroll; the ruler's labels that never touch at 701,
768 and 1440 px; durations that read "3 s"; and a desktop timeline as it was. Then
`make.test.mjs`, which can also run on its own: the Make tab against the mock with `inbox.mjs`,
each step's states (Not made, Making…, Waiting in line, Made ✓, Didn't work) and what comes back
landing in its card with no reload, three jobs side by side and a fifth waiting in line, silent
clips and `clipSound`, the key's one line and ⋮, notes on each prompt and their lines in the
message, the phone at 390 x 844, both themes, the same over HTTP as the phone link serves it, and a
note on a blockout round's prompt.

## License

MIT
