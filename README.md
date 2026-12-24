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
general note for the whole round if you like. Then press ⌘↵, or click Send notes under the
notes, for another round. The agent that built the round listens for them. After each build it
runs `inbox.mjs`. In a chat in Orca, that records the chat, and the studio server hands each note to
it with `orca agent send`, which wakes it even after its turn has ended, at no cost while it waits.
Anywhere else, `inbox.mjs` waits in the background and ends with the notes. The studio saves every
send in the lab's `notes/queue/` first. A note sent while no agent listens waits there, and the next
agent to listen gets it at once. The status bar says « Your agent is listening », or « Your note is
saved; your agent gets it when it listens again ». A helper that misses one call is asked again for
about 10 s before the studio lets it go, and taken back once it answers. Only when the studio server
cannot be reached does the studio copy the message, and it says so: « Couldn't reach your agent. The
message is copied: paste it in its chat. » The line under the notes says which of these it is.
[Listening](skills/design-loop/references/listening.md) has the details. After each send the step bar says who it went to and what is being built,
« Sent to Scout at 16:28 · building round 4… », the tab moves to the new round when it lands with «
Round 4 is ready », and after 3 minutes with none it says so. Notes stay in your browser, saved per round, so a
reload keeps them. Send notes shows only while there is something new to send.

A step bar under the top bar shows where you are, such as « ✓ Concepts — ● Rounds — ○ Final », says
in one sentence what to do now, and holds the step's one next button at its right end, the only
filled red button (key F): Use concept B on the concepts page, Mark B final in a round. It opens a
short confirm, then sends your decision with any notes you have not sent: the agent builds 3
variants of the concept, or takes that variant as final and builds it, without asking again. The
primary then reads Sent, and the round list tags the round. A blockout's steps are Concepts,
Rounds, Text and logo and Final, and none can be skipped: Make the picture, with its price, while
the variant has no picture; Use this picture once it has one, which has the agent set the headline
and the logo on it from the brief; and Export at Text and logo only. A storyboard's steps are Idea,
Script, Sound & voice, Board, Make and Ready to post: Use idea, Approve script, Approve sound and Approve frames are its red buttons, and
in a board round each step opens its view, with « Next: Make → » or « Next: Export → » at the right
end once the step's work is done; the film is rendered and downloaded in the Export view (key X or
F). A done step links to its newest round. On an older round the primary reads « Go to round 5 », and the step's own
action stays beside it, outlined, behind a confirm that says a newer round exists.

In a blockout round with variants, Send takes the variant on screen: « Send 2 notes · next round from
B ». In a UI round, to carry one variant forward for another round, click the check at the right end
of its tab, or press K on the one on screen. The check fills, and a line above Send notes reads « Picked: B
Counter » with a Clear link. There is one pick per page: another check moves it, the same one again
clears it. With no notes, Send notes reads Send pick and sends the pick alone; with notes, the pick
goes with them. The agent builds the next round from that one without asking again; a note on
another variant, such as « take the headline from A », mixes them. The pick is kept with the notes,
so a reload keeps it, and after it is sent the round list tags the round « Picked B ».

A small badge after the Prontend Studio name says which kind of round is open: UI for a
design-loop screen, Blockout for an image. The studio is light or dark as your system is; the sun or
moon left of `?` (key L) switches it, and every round file then opens that way. Only the studio
changes: the screen or image keeps its own colours. The top bar says which round is open, such as
Round 3 of 3; the concepts page reads Concepts, and only numbered rounds count. ← → step through
every page, concepts included. Click the round, or press R, to list every iteration newest first,
down to Concepts. Pick one to look back; each shows what changed. To go back to one, open it and click
Continue from that round, or send notes from it: the agent builds the next round from it, and the
rounds after it stay in the list.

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
9:16 as another size** puts a note in the round's notes, which Send notes sends with the rest;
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
Connect Atlas Cloud card, which shows in its place until there is one, and the studio server checks it
and saves it in the macOS Keychain item `atlascloud`; the `ATLASCLOUD_API_KEY` environment variable
also works. The brief's `Medium` line picks the kind, which the studio names in plain words. A
**Photo** (`Medium: 3D`), people or things in a real space, such as a room, a table or a product on a
surface, is a 3D scene drawn with Three.js: a game-style greybox with a grey checker on every surface,
white lights, soft shadows and ambient occlusion, building parts such as walls with doors and
windows, columns, a recessed ceiling, stairs and counters, and a posable 1.75 m mannequin for scale,
seen through a camera with a lens in mm. A **Graphic** (`Medium: SVG`), flat art an image model
draws, such as an illustrated poster or an infographic, is one SVG per variant. A **Design**
(`Medium: HTML`), for a words-only post, a quote card, a list or a text carousel, is a page in HTML
at the exact size with the real words and the repo's own fonts, colours and logo, final as the studio
shows it, with no image model and no prompt. Its steps are Concepts, Rounds and Final: Edit words
(key E) changes the words you click on the image, Background sets a brand colour from the brief, and
Export (key F) renders every screen to `final/` and downloads it, one PNG or a zip. Over the
concepts, the switch Photo · Graphic · Design asks the agent to make them again as another kind.
Files live in `.blockout/<image>/`, kept out of git.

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
demo, a product ad, a social reel. It writes a brief, shows 3 concepts, or 3 in the shape of a reel you like, given as a link or a video
and studied on this Mac for free, never copied, then an A/V script timed at
2.5 words of VO a second, with the lines that run past their shot flagged. Next you make the
voice-over and the music, before any frame is drawn, and listen. From the round after,
every shot is as long as its line in the voice-over and
has a grey-box frame drawn as a blockout and its prompts: a start frame for the image
model and one motion prompt, "The camera [one move, speed] as [subject] [one action]." A frame with
people or a place is a 3D set whose camera comes from the shot's size and angle, with real app
screens on its phone or laptop. Real app screens stay real: the screenshot is the start frame and
the screen stays locked. Prontend Studio shows the shots on a timeline, plays them as an animatic,
over the made voice-over and music, with their camera moves drawn live in the 3D sets, VO and supers (Space), and shows the script in
plain words, a row a shot with what you see and what you hear (key V). Its shot panel says each shot in plain words (Story) and lists the steps that make it,
each with its price (Make). Notes go on a region of a frame or on a moment of the
video (key N). The step bar walks the video through Idea, Script, Sound & voice, Board, Make and Ready to post. In a
script round, Approve script approves the whole script and opens Sound & voice (key J): the
voice-over, one take of every line, and the music, each with its model, price, takes and notes, and
the only place either is made again. In a story with more than one speaker each person has a
voice of their own, picked by ear from 30, and one press makes them all and lays the talk in order. A take that leaves a line out says which, and the film
warns before it is made with one. Approve sound there has the agent draw the frames, timed to the
voice. In a board round, Approve this shot (key A) locks one shot while you change
the others, and verify fails a later round that changes it; Approve frames locks them all and moves
the video to Make, where each shot's picture and clip are made, and the Export view renders
the film on this Mac, to download. The
Make view (key M), which the Make step opens on, is a table of every shot's picture and clip,
each cell with its state and its own button to make it again. One press of Make all
makes everything left with no confirm, priced as the step bar's sentence: the pictures at once, with the
voice-over and the music when they were never made, each clip as soon as its picture is made (with How many over 1, once one is
picked), for the rows ticked when some are; past this week's Atlas limit it does not start and says
what does not fit. The line under the table says what was spent and about what is left. On a phone it
is a list of cards, with each column's model in a sheet. A click on a
made picture or clip opens it large, over the page, to judge it, step through its takes and choose
one. Shots | Film beside the title, in the same place in both, switches between the table and the film: Film, or Space, plays it from its start in the
table's place, on Result, with everything made so far, its voice, music, motion graphics and
subtitles; Shots or Esc stops it and brings the table back. A shot with nothing made yet shows its sketch, as the rendered film does. Add note there
notes the shot on screen, the whole film, or a spot on the frame, which opens the film to click on. The
music card in Sound & voice has the script's music line (mood, tempo, instruments, where it lifts, what to
avoid), a model with its price, up to 3 takes at once that land as small players, the first made
playing under the film at once and Use this on another, how loud it sits under the voice, and a file
of your own. The animatic plays it from
0:00, lower while the narrator speaks, as the exported film does.
Each film is checked once it is rendered, on this Mac and for free, while you can already watch it: a
line of the voice cut off, missing or over another, empty or stuck pictures, a weak first 2 seconds,
text the apps cover, and words out of step with the voice. All clear is a quiet Checked; else the
list of checks has each with its moment, a still, and whether your agent mends it for free or what it
costs, and a press goes to that moment.
Each round lists what changed since the last. In a board round the studio can make a shot's clip on Atlas Cloud: a
cheap draft on Kling 3.0, a final on Seedance 2.0, each priced on its button, played in the
animatic in the shot's place. In the Idea step you choose how the whole video is told: a voice-over, where a
narrator speaks over the pictures; UGC, one person who talks to the camera; or a drama, people who talk to each
other. One is chosen already, and the script, the pictures and the clips follow it. The script says under each line who says
it on camera, and you can change that there, or the whole kind, which first says what stays and what it would cost.
Where someone speaks on camera, the clip
is made on HeyGen Avatar 6 from their picture and their own line of the voice-over, so they say it in the film; Veo 3.1
can speak the line itself, and that shot then plays the clip's own voice. When you say final, it exports each start frame as a clean PNG,
`shots.md` with every prompt and the tool settings beside it, and `script.md`. Files live in
`.storyboard/<video>/`, kept out of git.

The agent writes the captions for Ready to post, in a storyboard and in a Design; you only edit them. If
one is missing when you open the step, the studio asks the agent for it by itself.

```
1 Understand → 2 Concepts → you pick → 3 Script → 4 Sound & voice → 5 Board rounds → feedback, approve shots …
→ Make: pictures and clips → Ready to post, or 6 start frames, shots.md, script.md for another editor
```

### Your rules, on every piece

A note you keep giving, such as « no text at the top, the subtitles already say it », needs giving
once. When a note could hold for every later piece, the studio asks under it, in Changes from round N,
« Save as a brand rule? », with the rule in plain words. **Save** keeps it for every later video, image and
screen in the repo, with Undo; **Not this time** keeps nothing and is not asked again in that piece. It asks
the same about your choices, « Use this voice for every video? », at most 3 questions a round. Any other
applied note has a quiet **Always do this**. A rule or a value that would replace another says which.
**Your rules**, in the top bar once you have one, lists them with where each came from, to edit or remove.

The rules sit in `.brand/brand.md` in the repo's main checkout, with your brand's values: how words are
said, colours, font, logo, looks, voice, music and price. It is plain Markdown to read and edit, shared
by every worktree, and out of git until you delete the `.gitignore` beside it. A new piece starts from
it; its own `brief.md` wins where the two differ. Builds test the rules they can, and list the rest for
the agent to go through. It starts empty, and nothing goes in it unless you were asked and said yes, in the
studio or in chat. If you want one, your agent can draft a first file from your past pieces; it counts
once you say it is right.
[The brand file](skills/design-loop/references/brand-file.md) has the details.

### On a phone

Prontend Studio also opens on a phone over [Tailscale](https://tailscale.com), with nothing on the
public internet. Install Tailscale on the Mac and the phone, signed in to the same account, then:

```bash
node <skills>/design-loop/scripts/serve.mjs start    # runs now and at every login, until stop
node <skills>/design-loop/scripts/serve.mjs status   # whether it runs, and the phone link to each lab's latest round
node <skills>/design-loop/scripts/serve.mjs stop     # stops it, and it no longer starts at login
```

While a Make, a Generate or a film render runs, `stop` and a restart do nothing but say which. Add
`--wait` to go on once it is done, or `--anyway` to cut it off.

`start` installs a LaunchAgent, `~/Library/LaunchAgents/dev.prontend.studio.plist`, so launchd runs
the server: it outlives the agent session that started it, launchd starts it again if it stops, and
at login it waits for Tailscale to come up. Run `start` from another checkout and the plist moves
there; run it after an update and launchd starts the server again on the new code, which `start`
says in one line. The server logs to `~/.cache/prontend/serve.log`, a stop included. The plist holds paths
only, no token or key, so Generate from the phone uses the Atlas Cloud key in the Keychain, never
one in `ATLASCLOUD_API_KEY`.

It listens on the Mac's Tailscale address and 127.0.0.1 only, and every link carries a random token
kept in `~/.cache/prontend/token`, mode 600. On the phone the step bar folds to one line under the
top bar, « Step 2 of 4 · Rounds », which opens the steps. In a storyboard the top bar's tabs, Script,
Sound, Board, Make and Post, are the steps instead, each with the step bar's mark, and the line under them
is the sentence, whole on a tap, with the checks; ⋯ holds Idea and light or dark. A bar at the foot holds Notes with its
count, Image or Shot, Send notes while there are new notes, and the step's primary, last; Notes and
Image open as sheets, the Notes sheet has Pick, a swipe changes variant, and a tap in
annotate mode pins a note. A storyboard shows the frame across the height, a tap on it plays or
pauses, and under it a row of play, the time and ⋯, then one strip of the board's shots. Send notes
goes the same way as on the Mac: saved in the lab's `notes/queue/`, then to the agent that listens
(`PRONTEND_AGENT=bot:Scout` on a build names the agent outright). Round files on the Mac reach the
same server at 127.0.0.1 when no helper answers, and
`serve.mjs open <lab folder>` opens the latest round from it. Every Make and Generate runs in this server,
from a round file and from the phone, whether or not an agent's `inbox.mjs` waits for notes; a job it
was running when it stopped tells its page so, with Try again, and nothing runs twice. The Atlas Cloud key
is saved and removed from the Mac only, from a round file or a round the server shows at 127.0.0.1,
never over Tailscale. The port is 4807, or `port` in the same file, or `PRONTEND_PORT`.

Every call to Atlas Cloud, from the studio and from the command line, goes through one gate,
`skills/blockout/scripts/atlas.mjs`. It picks the address and the key, refuses a paid call for a lab
in a temporary folder (the system's temp folders or a Claude scratchpad), and writes each paid job to
`~/.cache/prontend/atlas-spend.jsonl`: what Atlas Cloud billed, else the estimate. Atlas Cloud gives a
key no usage it can read, so this ledger is the studio's count; the first time, it is filled from the
job records in the labs the server knows, leaving out labs in temporary folders and records the fake
wrote. With the fake on, every job record says `fake: true` and costs 0, and the fake's ledger is its
own. The week is Atlas Cloud's, from Monday 00:00 UTC, which is 8:00 AM in Manila. Before each Make the
step bar's sentence, and on a phone the line under each Make, says what this week cost so far,
« This week $6.40 », and with a weekly limit set, « This week $6.40 of $10 ». What a Make costs is on its own button. A Make that would go past the limit
reads Make anyway and says so in a line right under it, on its card; Make all past it does not start,
and says what is left this week and what does not fit; a 429 for
the key's weekly quota says when it resets. The limit is `atlasLimit` in `config.json`, set under ⋮
beside the key, on the Mac only; saving it asks Atlas Cloud nothing.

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

For storyboard subtitles that keep time with the voice: `uv` (`brew install uv`) and the word
aligner, installed once with `node skills/storyboard/scripts/align.mjs --install`, a 317 MB model in
`~/.cache/storyboard/aligner` and about 50 MB of Python packages. Without it, the subtitles follow
the words as speech-to-text heard them, and the build says so.

To use your own videos and photos in a storyboard: ffmpeg. Everything else it needs is in macOS. For
free stock clips, press « Find a free clip » on a shot in the studio on your Mac and paste a free
[Pexels API key](https://www.pexels.com/api/), which is kept in the macOS Keychain item `pexels`; the
words you search for are all that is sent. The Pexels licence allows ads and needs no credit, but the
people and brands in a clip must not seem to back your product.

To start a storyboard from a video you like: ffmpeg, `yt-dlp` for links (`brew install yt-dlp`), and
`whisper-cli` for the words (`brew install whisper-cpp`, with a model in `~/models/ggml-small.bin`).
Without yt-dlp you drop the video in; without whisper-cli it is studied by its pictures alone. After
installing one, run `node skills/design-loop/scripts/serve.mjs start` again so the studio finds it.

For the free draft voice, which reads a storyboard's lines until its voice-over is made: a Mac with
Apple silicon and 16 GB of memory, `uv`, `ffmpeg`, and this once:

```bash
node skills/storyboard/scripts/draft.mjs --install
```

It downloads VoxCPM2 (Apache-2.0), 3.2 GB, and about 500 MB of Python packages into
`~/.cache/prontend/draft-voice`; delete that folder to remove it. The word aligner above makes its cuts
better. Nothing downloads it by itself: without it, or on another machine, the browser's voice reads the
lines, in the brief's language. `PRONTEND_DRAFT_VOICE=none` turns it off.

## Tests

`node test/run.mjs [design-loop|blockout|storyboard ...] [--shots <folder>]` runs every suite side by
side with a canary: macOS's `security`, the `orca` CLI and any atlascloud.ai address are made to
fail and logged, so the run fails when a test reaches for the Keychain, a real Orca chat or the real
Atlas Cloud, even if it swallowed the error. The canary also fails a run that would sound on this Mac: `say` without a file, an audio
player, or a browser started unmuted or able to speak. A page's `speechSynthesis` talks through the
Mac's own voice, past every audio switch, so `launchChromium` starts each browser with
`--disable-blink-features=ScriptedSpeechSynthesis` and gives every page a stand-in that keeps what
it was asked to say; HyperFrames' renderer gets the same switch from `silent-chrome.mjs`. Before the
suites, `test/speech.test.mjs` proves each kind of browser says nothing. Every test imports `test/fake-env.mjs` first, which sets `PRONTEND_ATLAS=fake` for it and each
process it starts: the gate then reads no key from `ATLASCLOUD_API_KEY` or the Keychain and sends
nothing past this Mac, where `test/atlas-fake.mjs` answers as Atlas Cloud does, with small generic
files from `test/atlas-fake/`. `node test/atlas-fake.mjs` runs the fake on its own, for screenshots.

`node test/design-loop/studio.test.mjs [folder for screenshots]` builds 2 rounds with a small
fixture lab and drives the studio in Chromium: the variant tabs, keys, annotate mode, the step's
primary in a 1280 x 720 window, no Image panel in a UI round, notes after a reload and a new round,
the copied message, and Mark final copied and through a waiting `inbox.mjs`. It then runs `theme.test.mjs`, light and dark,
`changes.test.mjs`, the changed areas `verify.mjs` finds and the studio's Changes section, and
`pick.test.mjs`, the pick: by click and key, one per page, the tab's state, the Picked line and
Send notes' label, Use concept and Mark final, the message's Pick and Next lines on concepts and in
rounds, copied and through a waiting `inbox.mjs`, after a reload and a new round, and the round
list's tag. Then `step.test.mjs`, the step bar: each storyboard step with a decision, Idea, Script,
Sound & voice and Board, at 390 x 844 and 1440 x 900, light and dark, with the stepper, the sentence, the primary,
its confirm and message, and on the phone the tabs with the steps' marks, the one quiet line and ⋯
with Idea and light or dark; in a board round each step opening its view,
by click and by M, J, X, F and V, the Make step's « Next: Make → » not red, and Save these files sending
the export, copied and through a waiting `inbox.mjs`; Send notes only with notes, and notes going
with an approval, also through a waiting `inbox.mjs`; Approve this shot; the round list's steps and
the Idea step's link; and design-loop and blockout rounds. Then
`serve.test.mjs`, the studio server with mock `tailscale`, `orca`, `security` and `launchctl` CLIs:
it refuses without Tailscale, installs a LaunchAgent with KeepAlive and no token or key in it, moves
it to another checkout, listens on the Tailscale address and 127.0.0.1 only, answers a wrong token
with 404 and another origin with 403, starts again on new code, saves and removes the Atlas Cloud
key from 127.0.0.1 and refuses it over Tailscale, runs Generate on the Mac,
saves every send in `notes/queue/` first and hands it to a waiting `inbox.mjs`, to one that starts
later, or to the chat that listens, through the mocked `orca`, again once Orca answers and never to a
chat Orca no longer has, answers a round opened from its file on 127.0.0.1 with the key in its `studio.js`,
opens the latest round with `open`, a served tab follows a new round, at login it waits for
Tailscale, and stop removes the LaunchAgent. Then
`serve-jobs.test.mjs`, which can also run on its own: with a fake film render running, `stop` and a
restart refused, waiting and forced. Then
`phone.test.mjs`, the phone layout at 390 x 844 from the server's link: the bar, the sheets, a
swipe, a tap that pins, 44 px targets, no sideways scroll, Send saved while no agent listens and
taken by the chat that listens next, the copy sheet once the studio stops, both
themes, Generate in the Image sheet with a mocked key, at rest and in each state, its results with
each one's download always on, keys on a
tablet, and a 1440 x 900 page drawn exactly as without the phone's parts. Then
`images.test.mjs`, which can also run on its own: reference images in a note, pasted, dropped and
added with Add image, at most 6, each checked by its first bytes (an SVG and a renamed file are
refused), 10 MB at most, the server's token required, each image's path in the sent and the copied
message, and the thumbnails after sending, on a phone at 390 x 844 and a desktop at 1440 x 900 in
both themes. Every test points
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
`test/blockout/note-references.test.mjs`, which can also run on its own: a note's image named on the
brief's References line, packed with the prompt, sent after the clean PNG with its own type, refused
when it is not there, and copied into `final/` with its place in `prompt.md`; and a storyboard
shot's `referenceImages` sent after each look and the shot it continues from. Then
`test/blockout/text.test.mjs`, which can also run on its own: a text layer over a result at the
exact size, with a font from a local file and one from a mock of Google Fonts, inlined; the overflow,
line, contrast, missing and stretched logo checks; a shade that raises the contrast; the busy-image
warning; the studio's With text by key and by switch, in both themes and on a phone; notes on it and
their message; the round list; and Export's `.with-text.png`. Then
`test/blockout/atlas-key.test.mjs`, which can also run on its own, drives the Connect Atlas Cloud
card against the same mock and a mock `security`: the helper's token and Origin checks, a refused
key, a saved key and its balance under ⋯, Change key, Remove key, no helper, both themes, and that
the key is in no file, page, storage, log, reply or command line. With
`PRONTEND_TEST_REAL_KEYCHAIN=1` it last saves and removes a test-only item in the real Keychain. Then
`test/blockout/gate.test.mjs`: the gate with the fake on, reading no key and refusing every address
but this Mac's, and off, refusing a lab in a temporary folder; the ledger, Atlas Cloud's week, the
first fill from the labs, never a temporary lab's or a record the fake wrote, a record the fake
wrote marked so at no price, and a 429 for the weekly quota, sent once. Then `test/blockout/steps.test.mjs`, which can also run on its
own: the step bar's one primary (Make the picture with its price, Use this picture, Use this picture
and export for a brief with no Text or Logo line) and no Final or F before Text and logo; Use
picture's confirm and message; the hint on a note about the words on a picture; after a send through
a helper that missed one call, the line with the agent's name, the time and the round being built, the
tab moving when the round lands, Open round N while a note holds it, and the line after 3 minutes; an
older round's Go to round N and the confirm that warns; a helper that stops answering and comes back;
at 1440 x 900 and 390 x 844 in both themes. Then `test/blockout/design.test.mjs`, which can also run
on its own: a Design's pages built and checked, each shot at the exact size with the brand's font
loaded, not the fallback; verify.mjs failing a page of the wrong size, a font or image that does not
load, and files of another kind than the Medium line; the kind switch on the concepts and its message
to the agent; a Design's round with no Generate, model, prompt or Text and logo; an edit as a note
with no studio server; Edit words, Background and Export through the studio server, into the page,
its shot, changes.json and final/; and the phone at 390 px.

`node test/storyboard/storyboard.test.mjs` builds concepts, a script round and two board rounds
from a small fixture video, two of its frames 3D sets, and checks the timing, the prompt rules, the
lock and what changed. It drives the studio (the shot panel's tabs, approve, a note at a moment,
the animatic with a 3D set drawn live, a shot's camera move, the script's beat table), makes a final clip
and the voice-over, one take of every line cut per shot, against a mock of Atlas Cloud, so it needs no key and spends nothing, checks
what is sent per model and that no file holds the key, plays the clip in the animatic, and
exports the final round. A round built from an older round is checked against the round its
`changes.json` names in `from`. It needs ffmpeg, and macOS's `say` for speech. Then `reel.test.mjs`,
which can also run on its own: starting from a video you like, on videos made with ffmpeg and `say`
and a stand-in for yt-dlp, so no site is asked. The exact cuts, the words, Taglish, no one talking,
no sound, an iPhone's HEVC `.mov`, the first 3 minutes of a longer one; a link got with no cookies or
login, and one that can't be read; six words in a row or a still of the video refused in an idea; an
upload in pieces with one lost; and in the studio, on a desktop, a phone and from the file, the two
tabs, stop, a line turned off, and Make 3 ideas like this. Then `own.test.mjs`, which can also run on
its own: real footage as a take of a shot, on videos and photos made with ffmpeg as phones save them,
HEVC, HDR, sideways, 60 fps, with no sound, HEIC: each converted, cut from the second chosen, centred on
its subject, and cut again when the shot gets longer; the film and the export; and in the studio, on a
desktop and a phone, a file dropped or chosen, its progress, Trim and move, what to film, free clips from
a stand-in for Pexels with its key saved on the Mac alone, and what the prices, the counts and Make all
leave out. Then `phone.test.mjs`, which can also run on its own,
with a 9:16 reel of 3 concepts of 5 shots: at 390 x 844 in both themes, the frame at least 45% of the
height and whole, a tap on it that plays and pauses, the transport row with Sound, Note at and the
length under ⋯, one strip of the selected concept that scrolls inside itself, a tap on a card that
goes to that shot, 44 px targets and no sideways scroll; the ruler's labels that never touch at 701,
768 and 1440 px; durations that read "3 s"; and a desktop timeline as it was. Then
`play.test.mjs`, which can also run on its own, with fixture pictures and clips, so it spends
nothing: a Make-step board of a shot with pictures only, one with a preview, one with a final and one
with nothing, which opens on Result and plays the picture with its camera move, the preview, the final
and the sketch, each told by its colour on screen, the slate over the frame saying only the shot and
the time; the picked picture in place
of the newest; on Blockout every sketch; the timeline's cards as they play; and the switch never
turning through the board, at 1440 x 900 and 390 x 844, light and dark. Last `make.test.mjs`, which
can also run on its own: the Make tab against the mock, run by the studio server, each step's states (Not
made, Starting…, Making…, Waiting in line, Made ✓, Didn't work) and what comes back landing in its card with no
reload, the voice-over and pictures side by side and a fifth waiting in line, silent clips and `clipSound`, the key's
one line and ⋮, notes on each prompt and their lines in the message, the phone at 390 x 844, both
themes, the same over HTTP as the phone link serves it, and a note on a blockout round's prompt. Then
`studio-make.test.mjs`, which can also run on its own: Make from a round file run by the studio
server with no helper, the picture in place; with a helper, made once, and a page built before, whose
job the helper passes on, made once; a restart mid-job, stopped with Try again and nothing sent again;
each failure in plain words (the studio down, no answer in 6 s, no Atlas key, no Atlas credit, no studio
set up); Make while annotating; and the phone from the Tailscale link. Last
`makeview.test.mjs`, which can also run on its own: the Make view against the same mock, with fixture
pictures and clips. It opens by itself in the Make step and by M or its tab; each cell's states and
price; no make buttons in the column heads; Make all for what is missing only, and for the rows
selected, at the step bar's price; Stop and a cell's own Cancel; 4 jobs at a time with the rest
waiting in line, landing in their cells with no reload; How many 2 waiting for a pick before its clip;
a picture chosen from a cell, on the canvas and the one the clip starts from; Shots | Film in the same
place in both, by click, key and tap, the film in the table's place, and while it makes; the totals, the step bar's sentence and « Next: Ready to post » once everything is made; the phone's cards
and Models sheet at 390 x 844; light and dark. Then `large.test.mjs`, which can also run on its own: a picture and a clip opened
large, whole and in their own shape, the takes stepped through and chosen, by key, click, swipe, pinch
and Back, and a take that lands meanwhile. Then `makeall.test.mjs`, which can also run on its own:
one press of Make all on a reel with music, a voice-over and four shots, each clip started from the
picture the press made, a hand-made picture left alone, the film playing on meanwhile, and a pick
starting the last clip; before, while making and all made at 1440 x 900 and 390 x 844. Then
`make-notes.test.mjs`, which can also run on its own: from the Make view, a note on the shot on
screen, on the whole film with a pasted picture, on a spot of the frame and at a moment, sent to the
chat that listens in one message; the same three kinds from a phone's Notes. Then
`brand.test.mjs`, which can also run on its own: one brand file for every worktree, what wins over it,
the rules each skill's build prints and the checks test, a rule that replaces one it disagrees with, the
draft from past pieces, and Always do this and Your rules in the studio at 1280 x 860 and 390 x 844. Then
`ready-captions.test.mjs`, which can also run on its own: a locked board with no captions that an agent's
build stops on and the studio's own build goes past; Ready to post asking the agent for them once, from
two pages at once, saved and then being written; the captions there to edit after the build, with the
rendered film still good; one the user emptied; and why, when the agent cannot. Then
`brand-ask.test.mjs`, which can also run on its own: the question under a note or a pick, saved, undone,
refused and not asked again, a value or rule that replaces another, and a round with none. Then
`spend.test.mjs`, which can also run on its own: the week's Atlas spend in the step bar's Make
sentence and under each Make on a phone, read from the ledger and the limit in the settings; the bar with
changed words, a check kept and everything left to make, its sentence whole and the week on one line
from 720 to 1440 px; past the
limit, Make anyway with the warning right under it on a card while the step bar stays quiet, and it
still makes; Make all that does not start and says what does not fit; a 429 for the weekly quota with when it resets and Try again; the
limit under ⋮, saved without asking Atlas Cloud; and, with the fake off, a lab in a temporary folder refused on its
card with nothing sent; at 1440 x 900 and 390 x 844, light and dark. Last
`voice.test.mjs`, which can also run on its own: the voice-over as one take, against the mock with real
speech made on the Mac with `say`, line by line, so each word's time is known and the mock's
speech-to-text sends it back; it spends nothing. One request with every line in order and one for its
word times; each break after its line's last word, an unusually short line and a breath longer than a
real break among them; a break far from its line's share of the characters; lines that run on with no
pause, cut at the quietest point between the words; never a pause after the next line's first word, as
after a short "at" heard early, and a cut where that word starts failing its check; the longest
pauses when no word times come back;
`whisper-cli` when it is on the Mac; a new take replacing every cut, and an older one picked to play; a
line's words changed; its card in Sound & voice and the timeline; the animatic
playing the take in time from shot 1 and shot 3, a cut playing on past its shot under the next line,
pause and scrub; and export's `voice-over.mp3`. Then `sound.test.mjs`, which can also run on its own: the storyboard's
order from the script to Make. The script's approval asking for Sound & voice and no frames; the voice-over and the
music made there, with the shots taking their lengths from the take; listening, and notes on a line, the
music, a moment and the film; the board playing both under its frames, in step; a silent shot between
two lines; Make with neither, and Make all making them only when they never were; a lab from before
this order; a board drawn before its sound, whose Sound & voice says what to do there; and the narrator's
line under the frame, whole at 1440x900 and 1280x720; its steps' screenshots on a desktop and a phone. Then
`draft.test.mjs`, which can also run on its own, with a script in place of the model: the draft voice made by
itself while the film plays with its captions, landing in the open page, read once for the same words and
again for changed ones, one read at a time, setting the lengths where the voice does; in no take, spend log
or export; the browser's voice where it can't be made; and one press on a phone. Then `voices.test.mjs` and
`voices-studio.test.mjs`, which can also run on their own, on a made-up drama of three voices, each a tone of its
own: a take for each speaker, the lines laid in order with their pauses, as loud as each other; one person
read again; a voice changed, shared or failed; the hand-off; and the card, the script and a note on one line,
on a desktop and a phone. `talking.test.mjs` and `talking-studio.test.mjs`, on the same drama, have a person who speaks on
camera: who, the line sent to the model, a clip that speaks for itself, and the studio's switch, picker and Make all.
`told.test.mjs` and `told-studio.test.mjs`, which can also run on their own, have how a video is told: who speaks in each
kind, the choice over an agent's older brief, a change after clips are made and back again, and the studio's choice, script and
word before a clip is paid for, on a desktop and a phone.
Then `words.test.mjs`, which can also run on its own: a line, how it is said and a
headline changed in the studio, written to the board file and kept from an agent building meanwhile; the
fit while typing, the new words in the draft voice and never the old audio, Undo, a paid voice out of date for its
own speaker alone, and what Approve script then sends, on a desktop and a phone. Then `beats.test.mjs`, which can also run on its own,
with a generic 5-shot ad reel: the script as a beat table, its columns, a row opening its shot, a note
on a cell (its button on hover, the note under the cell with the caret in it, its number on the cell
and its row in Notes, Add note quoting words selected, a tap on a phone) and the headline's other
options in the message, Say as in the voice text only, and no voice-over
to make until the script is approved; the cards on a phone; each check catching its case, their count in
the step bar and their list; the brand colours in a picture as they look, in Lab, a charcoal or black
never a near-black teal; the safe zones over a 9:16 frame and a 4:5 one; the phrases under the voice
track, as blocks that never overlap, cut short with an ellipsis and whole on hover or focus, at 1440,
1024 and 390 px; Fit shots to the voice; every take kept, failed ones too, with what each cost; both themes.
Then `motion.test.mjs`, which can also run on its own: a 5-shot reel that mixes a filmed hook, motion
graphics written for the test with GSAP (installed once into `~/.cache/prontend/test-gsap`), a
filmed shot with a caption over it, and an end card, joined by a match, a cut, a fade and a push.
It checks each shot's kind and `transitionIn`; each composition's still at its key moment as the
motion shot's frame; the kinds in the strip, the shot panel, the script and the Make view; the chips
at the cuts, their menu and the note it sends; a note on a motion shot naming its composition and
time; the animatic seeking each composition within a frame of the playhead and two shots overlapping
through a transition; a match's clip ending on the next shot's first frame, sent as Kling's
`end_image` and Seedance's `last_image` to the mock, and a match out of motion graphics starting
from their last frame; the canvas tag, the kind said once, the chips clear of the cards and the
menu's looping previews; the phone at 390 x 844; light and dark. Then `motion-notes.test.mjs`, which
can also run on its own: C holding a composition at the playhead, a pin and a box on it, the element
under each named in plain words, the time inside the composition, pins shown only near their
moment, the About graphics | footage switch on a filmed shot with graphics over it, the note's line,
and the still with the box drawn in red, at 390 x 844 and 1440 x 900 in both themes. Then
`pause.test.mjs`, which can also run on its own, on the same 5-shot reel with a clip for the filmed
hook and one under the owner shot's graphics, each a moving test pattern, and the film rendered with
HyperFrames on this Mac at no cost. At 1440 x 900 and 390 x 844 it pauses in a filmed shot, a motion
shot, a filmed shot under graphics, mid-fade, mid-push and mid-way through a headline the panel's
composition types in, and checks the frame after Pause against the last frame drawn before it and
against the film's frame at that time; then it scrubs and steps while paused, and no start picture,
sketch or seeking clip shows in between. Then the Blockout | Result switch: what each kind shows
under each, at rest, playing, on the strip and in the shot panel; the Board step opening on
Blockout until anything is made, then on Result, and Make on Result; and the user's switch kept on
another shot, through Play and over a reload in the step. Last a second film, with no clips: a still
pattern as the hook's picture, pushing in under its super, and as the owner's, panning under its
graphics, paused mid-move against the film, with the super's box matching the film's. Then
`film.test.mjs`, which can also
run on its own, renders the whole film with HyperFrames on this Mac, at no cost: a 6 s board of a
filmed shot and one composition played as two shots by range, the last the end card, with a take
spoken with `say`, a music take and the subtitles in a display font from this Mac. It checks which
subtitles show, the word being said and their look, in the animatic and burnt into the film, the
same frame in both; the composition's
range, within a frame, and its sound effect in step; the Export view's Render film through the
helper, mid-render and done, at 1440 x 900 and 390 x 844 in both themes; the MP4's length, frames,
music evened by its take's gain, the bed carved under the voice, and loudness of about -15 LUFS read
back; and a board of a shot for each fallback, with what it says is missing.
Then `film-check.test.mjs`, which can also run on its own: the check of a finished film, on films made
there with known faults, a voice spoken with `say` whose line is cut, gone, over another or swapped, black
frames, a clip that ran out, a long still, an empty, still or silent opening, and text in a zone the apps
cover, off the screen, too small, over other words or late, and on good ones, where it finds nothing,
such as graphics whose line builds word by word, leaves letter by letter or slides under a cover; words
the film's own sound cannot time are not checked;
then who mends each and its price, a reason that keeps one, and Ready to post at 1280 x 800 and 390 x
844: the film playing on while it is checked, Checked, the list, and a press that goes to the moment.
Then `bed.test.mjs`, which can also run on its own: the Quiet, Normal and Loud values; a take's
loudness measured once and kept beside it, and the gain both the animatic and the export play it by;
a film of one still at Normal, with a `say` voice and a made-up groove, rendered with HyperFrames,
its bed carved under the voice and faded in and out, the voice about 13 dB above the music on these
sounds, -15 LUFS and peaks under -1.5 dBTP; the bed alone, rendered with the voice silenced, down by
the dip the animatic plays and no more than 18 dB under the voice; and the dip the bed takes where
the carve cannot load. Then `heard.test.mjs`, which can also run on its own: the animatic listened
to through the tab's own sound, captured in Chromium, as a file and from the studio server, at 1440 x
900 and 390 x 844, on Result and on Blockout: the music alone where its level and dip put it and
heard under the voice, and Sound off silent. Then `silence.test.mjs`,
which can also run on its own: no sound without a press. Opening a board, a build of it under the open
tab, a newer round landing and the tab hidden and shown start nothing; a switch of view or of shot,
Pause and a build under it stop the animatic, a line, the whole take and the music played from their
cards; played to its end, the last line plays out and nothing starts again; and a play from outside
the page, as Chrome sends one from the Mac's media keys, starts nothing, while a pause from outside
stops the board.
Then `verify-media.test.mjs`, which can also run on its own, on the same film with a file in every
folder a round loads from beside it (clips, voice, voice-takes, music, cast, generated, final,
notes-media and motion): `verify.mjs` passes with a music take chosen, nothing blocked; each of those
folders loads from the round's file and through the studio server, a folder that holds no media
does not; every file the built board names is allowed; and the page plays the music take under the
animatic, from its file and served.
Then `cast.test.mjs`, which can also run on its own, on a 4-shot board of a bike repair shop with two
people in more than one shot: the cast and the Cast strip's states, making options and approving a
look, the images each picture sends (each person's look and the picture of the shot it continues
from), only the models that take that many images, the prompt parts joined, each prompt check and a
clean prompt, the picture check's warnings against the mock, clip lengths, and the phone at 390 x 844
and the desktop at 1440 x 900, light and dark. A shot that starts from a real app screen is never sent
to a picture model. Then `subtitles.test.mjs`, which can
also run on its own, with the Leafy reel and no Subtitles line, so they are on: phrases of 3 words at
most from word times, broken at pauses; each word moved onto the film's timeline by its shot's cut,
and never two phrases at once; the words as written, punctuation kept, not as Say as has the voice
say them; a take cut by hand, its words heard once from the whole take; none on the logo beat, the
end card or a shot turned off, and on under a headline that says the same words; the check for
subtitles on a caption, and for a headline that says the whole line; the word being said marked within a frame of the voice; the Subtitles switch; the phrase
at the playhead's time when paused, scrubbed, stepped to another shot or just opened, with the camera
move's chip out of the picture; the super in the same frame-space layer, fitted to its box, paused as
playing, the same at a 1440 px window and a phone as in a 1080 x 1920 render; their look and place
inside a 9:16 frame on a desktop and a phone, light and dark, white over footage and on a white pill
over motion graphics; a phrase on two lines with a clear gap between them at 1080 x 1920, and the
word being said, and the white ones, at 3:1 or more against their edge on a bright and a dark frame.
Last `music.test.mjs`, which can also run on its own, on the same 5-shot reel as the others: the
board's music line, its row under the beat table, Suno v6's request, with the Avoid part as
its negative tags and a note on it in the message; Sound & voice's
music card in each state, Suno v6 picked first and priced in Make and the Make sentence, another
model picked and kept for the video, and a video whose takes were made with another model opening on
it, two takes made at once against the mock and landing in place, the first
playing by itself, No music and the step bar's Pick the music, one that fails, Use this on another,
the level, a file of your own, and the brief's Music: file when no take is chosen;
every take kept, with its loudness; the Make sentence with no music; the
animatic's music evened, faded in and out, and dipping while the narrator speaks, within a frame; Sound off silencing it; the phone at 390 x 844; light
and dark.

## License

MIT
