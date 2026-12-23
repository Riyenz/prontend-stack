---
name: design-loop
description: Design a screen with the user before anyone builds it - learn who uses it and what it must do, show 3 different UX concepts, write a design brief for the chosen one, then show A/B/C variants and repeat rounds of feedback until the user says final. Every round is one self-contained, interactive HTML file built from the repo's real components, theme and layout, with a Desktop/Tablet/Phone switch, opened with a double-click, no server running. Works in any repo through a per-repo lab made by /create-design-lab. Use when asked to design, redesign or explore a screen, "show me options", "A/B/C variants", "mock up", "UX discovery", or a design brief.
---

# Design loop

The user reviews designs as files, never as a running app. Each round is one HTML file that
opens in Prontend Studio, this skill's studio. Its top bar holds the screen and its rounds, by
title, on the left, and Desktop/Tablet/Phone and the zoom in the middle. The variants are tabs
above the screen. A left panel holds the screens of a variant when it has several, what changed
since the last round, and the round's notes with Annotate above them and Send notes under them.
The real screen, built from the repo's own components with
demo data, fills the rest at its true size, shrunk to fit: desktop is a 1440 x 900 laptop.
Buttons, tabs and modals work. Keys: ← → round, `r` list rounds, 1 to 9 variant, `k` pick the variant on
screen, ↑ ↓ screen, `d t p` device, `z` fit or actual size, `c` annotate, `Shift+C` hide notes, `⌘↵` or
`Ctrl+↵` send notes, `f` the step's primary, `l` light or dark studio, `?` all keys; in
[Improve mode](#improve-mode) also `0` Now and `n` Compare with now. Each variant tab has a Pick check
at its right end, the same as `k`; see [The pick](#the-pick). A variant switch keeps the screen with the same name. The user keeps one tab open for the
whole loop: it moves to each new round by itself.

A step bar under the top bar shows the steps, « ✓ Concepts — ● Rounds — ○ Final », one sentence of
what to do now, and at its right end the step's one primary, the only filled red button (key F):
Use concept B on the concepts page, and Mark B final in a round. Each opens a short confirm. On an
older round the primary reads « Go to round 5 », and the step's own action sits beside it, outlined,
behind a confirm that warns « You're on round 4. Round 5 is newer. Send from round 4 anyway? ».
The tab moves when a new round lands, with « Round 4 is ready » (« Open round 4 » while a dialog or
a Generate holds it). A tab moves forward only: an older round built again, such as round 3 while
round 4 is open, leaves it where it is. The status bar at the foot says where the notes are; see
[Status](#status). On a phone the bar folds to « Step 2 of 3 · Rounds
», which opens it, and the primary is the last button of the bar at the foot; the Notes sheet has
the Pick button there.

The user marks up a round in that tab. In annotate mode, hover outlines a component and a click
selects it for a numbered note, on that variant, screen and device. The note box lists the
containers above it, so a note can cover a whole card or section, or the whole screen. A click on
the space round the screen, or Add screen note in the panel, notes the whole screen. One general
note covers the whole round.
Send notes, under the notes, hands you every new note as one message for another round; it shows
only while there is something new to send. The studio saves the message, and hands it to you while
you listen ([Listening](references/listening.md)), else keeps it until you do. See
[Studio notes](#studio-notes). The primary sends the user's decision the same way, with any new
notes: Use concept B as a `Pick:` line ([The pick](#the-pick)), and Mark B final as the user's
"final" for the variant on screen ([Final message](#final-message)).

```
1 Understand → 2 Requirements → 3 Concepts (HTML) → user picks
→ 4 Brief → 5 Variants A/B/C (HTML) → feedback → next round … → user says "final"
→ 6 Final → 7 Handoff
```

The user decides at 3 points: the concept, the feedback on each round, and "final". Do not start
the next stage before that decision. To make a screen that exists better, [Improve
mode](#improve-mode) starts from the screen as it is and a review of it, in place of concepts.

## Before the first round

The repo needs a lab: `.claude/skills/design-lab/` with a `lab.json`. If it is missing, run the
`create-design-lab` skill first. Read the lab's SKILL.md before you write a variant; it names the
variant file type, the demo-data file and what the lab cannot show.

## Files

One folder per screen under `.design-lab/` at the repo root (`round.mjs` writes a `.gitignore`
there that ignores it all):

```
.design-lab/<screen>/
  brief.md            stages 1, 2, 4, plus one line per round and per studio note
  concepts/           one file per concept, plus demo data  → concepts.html
  round-1/            one file per variant, plus demo data  → round-1.html
  round-2/            copy of the round it builds on, then edited → round-2.html
  round-2-shots/      PNGs from verify.mjs
  rounds.js           list of built rounds; open tabs read it to follow new builds
  inbox.js            written by inbox.mjs while it waits in the background; open tabs read it
  status.js           what the agent is doing and where each sent note stands; the status bar reads it
  notes/              each message the user sent from the studio; notes/queue/ holds those not taken yet
  notes-media/        images the user pasted, dropped or added to notes, under random names
  now/                Improve mode: the real page as it is today → now.html, the Review page
    render/           Now frozen: the screen as first built and its PNGs, kept for the whole loop
  review.json         Improve mode: your review pins on Now
  handoff/            Improve mode: handoff.mjs's Now and final PNGs, handoff.md and handoff.html
```

Each variant is one file, labelled with its file name. A variant with several screens or states
has one file per screen, named `<variant>--<screen>`: `A-card--1-contract`, `A-card--2-photos`,
`A-card--empty`. The panel shows `A-card` once, as « A Card », with its screens under it as
« 1 Contract », « 2 Photos », « Empty », so 3 concepts of 4 screens are 3 variants, not 12. A
file with no `--` is the variant's only screen. Start a variant name with a capital letter and a
screen name with a number: the studio sorts numbers by value, so screen 10 comes after screen 9.
Use the same screen names in every variant: a variant switch keeps the screen with the same
name, so the user compares one screen across variants. Never edit an old round; copy it forward
so the user can go back.

## 1. Understand

Start from the repo's [brand file](references/brand-file.md), the user's rules and values for every
piece: `node <skill>/scripts/brand.mjs show .design-lab/<screen>`. Do not ask for what it holds, and
say in the brief what came from it. Each build prints the rules; go through them before the user sees
the round.

Find the repo's own description of its users (a users or personas doc, the README, the
project's CLAUDE.md or AGENTS.md) and name the screen's user. Read the current screen and its
components, its stories or tests with demo data, and the repo's UI rules. If the screen exists,
start `brief.md` with what is wrong with it today, from code or from what the user points at.

Write the screen's frame in `brief.md` under `## Frame`: its route, and each file that draws
round the part you design, from the app layout down to the page's own header, tabs, side menu
and back link. A screen that is new but lives in an existing page, such as a new settings
section, takes that page's frame, with a menu item of its own.

## 2. Requirements

Write in `brief.md`: the user, the one job of the screen, what must be on it, what is out of
scope, and the states that matter (empty, full, error, phone). Keep it short; the user reads it.

## 3. Concepts

Build 3 concepts in `concepts/` that differ in structure or flow, not in colour or spacing: a
table against cards against a step-by-step, one page against a modal. When a concept is a flow,
show its key screens as `<concept>--<screen>` files. Build, check and open them (see below). In the reply, give each concept one line on what it optimises for, and
recommend one. Wait for the pick. It comes in chat, or from the studio's Use concept as a `Pick:` line, such as
`Pick: concept 2 (C Timeline)` ([The pick](#the-pick)); act on that without asking again. A note on
another concept, such as « take the headline from A », means mix them: build from the picked
concept and take that part from the other.

## 4. Brief

Add to `brief.md`: the chosen concept, the reason, and every rule the user gave. Check each later
round against the brief.

## 5. Variants and rounds

`round-1/` holds 3 variants of the chosen concept that differ in hierarchy, density or emphasis.
Build, check, open. For each round, write one line in `brief.md` before you build it, as `-
round-2: <what the user said, what changed>` (`- concepts: ...` for the concepts). The studio
shows that line when the user points at the round's title, so keep it to one line. Copy the
chosen round to the next folder, apply the feedback, and repeat until the user says final. When
the user picks one variant, in chat or as a studio `Pick:` line, build the next round from that
variant only; it can hold just that variant and its states. Feedback comes as chat, as studio
notes, or both.

### The pick

The user picks the concept to carry forward with Use concept, the primary of the concepts page.
In a round of variants, the Pick check on a variant's tab, or key `k` on the one on screen, picks
the one to build the next round from; Send notes then carries it. There is one pick per page, and
Mark final stays its own action. The pick goes as a `Pick:` line right after the `Round:` line: `Pick: B Counter` in a round, `Pick:
concept 2 (C Timeline)` on the concepts page, by the concept's place in the tabs. It goes with every
send while it is picked. With no notes the message is the head, the pick and a `Next:` line:

```
Design notes from the design-loop studio.

Screen folder: .design-lab/billing
Round: round-2 (.design-lab/billing/round-2.html)
Pick: B Counter

Next: build the next round from B-counter only, applying any notes above. Use the design-loop skill: in .design-lab/billing, copy round-2/ to round-3/, log the pick in brief.md, then build and check round-3.
```

On the concepts page the `Next:` line reads `Next: build round-1 as 3 variants of the picked
concept, applying any notes above.` A storyboard sends `Approve script: round-2 (A Rounds)`,
`Approve sound: round-3 (A Rounds)` or `Approve frames: round-5 (A Rounds)` in the same place; the storyboard skill says how to apply them. Act on a `Pick:` line without asking again: it is the user's
decision for that stage. Notes in the same message apply as [studio notes](#studio-notes); a note
on another variant or concept, such as « take the headline from A », means mix them, taking that
part across. Log the pick in `brief.md` with the new round's line.

### Studio notes

Studio notes come as a message in your chat from Prontend Studio, as the output of `inbox.mjs`, or
pasted by the user. They start with
`Design notes from the design-loop studio.` The message names
the screen folder and the round. Then it lists the notes by variant, screen and device. Each
pin note gives its pin number and the element it is on: the tag, the visible text, the nearest
id, data attribute or classes, and the path of containers round it. It also gives the element's
box as a percent of the frame. Find the element by searching the named variant file in the round
folder for that text, hook or path. A pin marked `whole screen` names no element: it is about that
whole screen of that variant, as seen at that device.

**Reference images.** A note can carry up to 6 images the user pasted, dropped or added. Each one
comes under the note's words as `Reference image 1: /abs/path/.design-lab/<screen>/notes-media/<id>.png`.
Open every one with the Read tool before you act on its note: it shows what the note means (a
layout to copy, a colour, a crop). Never edit or delete files in `notes-media/`.

1. Tell the studio you have the notes and what you do first, with `status.mjs`
   ([Status](#status)). Copy the round folder the message names to the next round folder.
2. Apply each note to the variant, screen and device it names. A note on phone changes the
   phone layout only. The general note applies to every variant in the round.
3. Write one line per note in `brief.md`: the round, the pin number, the note, what changed. In
   the same step, write the same notes in the new round's `changes.json` ([below](#what-changed)).
4. Build and check the new round. The open tab moves to it by itself.
5. In the reply, give the pin number and the change for each note. Name each note you did not
   apply, and say why, and record it with `status.mjs --not-done`. A note you answer with no new
   round, such as a question, gets `status.mjs --answered` with your one-line reply: the user
   reads it under the note.

The user can open any older round from the round titles in the studio's top bar and go back to
it. Then the message has a `Go back:` line, and the Next line names the round to copy: the older
round, not the latest, into the round after the newest (round-1 to round-4 when round-3 exists).
It may hold no notes at all. Keep the rounds after it; the user can still open them. Log the
go-back in `brief.md` as that new round's line, and in its `changes.json`.

### What changed

The studio lists `<round>/changes.json` above Notes, as "Changes from round 2", and outlines what
changed on the screen. Write it in the new round folder with the brief lines, one entry per note,
the pick, the general note and a Go back included:

```json
{
  "round": "round-3",
  "from": "round-2",
  "notes": [
    { "pin": 1, "variant": "A-card", "screen": "Default", "device": "desktop", "note": "Make the total bigger",
      "status": "applied", "change": "The total is 28 px and bold", "box": [52, 30, 40, 6] },
    { "pin": 2, "variant": "B-list", "screen": "empty", "device": "phone", "note": "Add a filter",
      "status": "not applied", "reason": "The invoices API has no date filter" },
    { "pin": "general", "note": "Use the short date", "status": "partly",
      "change": "Dates read 15 Dec in the list", "reason": "The card's date comes from a shared component" }
  ]
}
```

- `round` is the new round and `from` the round it was built from: the round the message names,
  or after a Go back the older round. A `changes.json` that came along with a copied folder names
  the old round, and the studio ignores it.
- `pin` is the pin's number, from 1, `"pick"` for the `Pick:`, `Approve script:`, `Approve sound:` or `Approve frames:` line, `"general"` for the general
  note, `"go back"` for a Go back, or `null` for a note from chat. Never 0: the studio shows a
  number only for a pin. `variant`, `screen` and `device` come from the message's `## Variant`,
  `### Screen` and device lines; the pick's `variant` is the one picked. Leave them out for the
  general note and a Go back.
- `note` is the note's text. `status` is `applied`, `partly` or `not applied`. `change` is one line
  on what changed; `reason` says why when the note is not fully applied.
- `say` and `check` go on a note about how the voice says a word, `"say": { "word": "leafy.example",
  "spoken": "leafy dot example" }`, or one a storyboard check tests, `"check": "no-headline"`. The
  studio saves them with the note when the user keeps it.
- `propose` is what the studio asks the user to keep for every later piece, `{ "rule": "…" }` or, for a
  choice they made, `{ "values": { "Display font": "…" } }`. See below.
- `box` is the note's `Box:` line as `[across, down, wide, high]`; leave it out for a whole-screen
  note. A click on the entry then outlines the changed areas nearest it.

**Propose brand rules.** For an applied note that can hold for every later piece, a look, a word, a layout
or a way of saying something, add `propose` with the rule in short plain words that make sense alone. The
studio asks « Save as a brand rule? » under it. Good: « Put the main button at the bottom right. » from
"the button should be down here like on the basket". Bad, so no `propose`: "make this total bigger", a
fix to one screen, or « Same as this one », which says nothing alone. Do the same for a pick that could be the
brand's own, such as its colours or font. At most 3 a round, the most useful. Nothing is saved until the
user says yes, there or in chat: for « always … » or « never … again », ask « Save this as a brand rule? »
with its words first. [The brand file](references/brand-file.md#who-saves-a-rule) has the format and more
examples. A note with no question has a quiet **Always do this**.

`verify.mjs` adds `areas` to the file: it compares each screen with the same variant, screen and
device in `from` and keeps the boxes that changed. Leave them; the next check writes them again.

The notes stay in the user's browser, saved per round, so always build the changes as a new
round. A rebuild of the same round keeps its old pins, which can then point at moved elements.

### Final message

A message that starts `Design final from the design-loop studio.` is the user's "final" for one
variant, sent with the studio's Mark final. It names the screen folder, the round and the
variant, and lists the variant's screens. Then it gives the notes the user had not sent yet, in
the studio notes format, and ends with a `Next:` line. Do not ask again whether it is final. Do
these steps in order:

1. Notes first. Copy the round it names to the next round folder with only that variant's files.
   Apply the general note and the notes on that variant as [studio notes](#studio-notes), and log
   each in `brief.md`. In the reply, name each note on another variant as not applied: that
   variant is not final. With no notes, copy the variant alone the same way, or, when the round
   already holds only that variant, take that round as the final round.
2. Build the final round and run [6. Final](#6-final) on it. Log it in `brief.md` as that
   round's line.
3. Run [7. Handoff](#7-handoff). Its rule still holds: upload images to a public host only after
   the user says yes.
4. Build the screen in the repo. Follow the repo's normal flow and the brief.

## 6. Final

The final round holds one variant and its states. Run `verify.mjs` on it for desktop and phone
PNGs. Then stop listening for the screen's notes, as [Listening](references/listening.md#stop-listening)
says: `node <skill>/scripts/inbox.mjs .design-lab/<screen> --stop`.

## 7. Handoff

Write the brief, the final PNGs and the path of the final HTML into the repo's tracker (a GitHub
issue with `gh issue create` when the repo uses GitHub). Images uploaded to a public host need
the user's yes first. The real build then follows the repo's normal flow. The variant code is a
starting point, not shippable code. In Improve mode, run `handoff.mjs` first and put its
`handoff.md` in the tracker; see [Improve mode](#improve-mode).

## Improve mode

For a screen that exists, when the user wants it better, not new. The loop starts from Now, the
screen as it is in the repo today, and a review of what is wrong with it, in place of concepts.
`brief.md` says so on one line under its title:

```
Mode: improve
```

A brief without that line runs the loop as above. The steps read « Review — Rounds — Final ».
Do 1. Understand and 2. Requirements as usual, then:

1. **Now.** Put the real page file in `now/` unchanged, one file per screen, named `Now` or
   `Now--<screen>` with the screen names the rounds will use (`Now--1-loans`), at its real route
   with the same demo data as the variants. The lab's SKILL.md says how, under Now. Build and
   check it like a round:

   ```bash
   node <skill>/scripts/round.mjs .design-lab/<screen>/now
   node <skill>/scripts/verify.mjs .design-lab/<screen>/now.html
   ```

   The first build keeps the screen it built in `now/render/`, and the first check keeps its PNGs
   there. Now is then frozen for the whole loop: a later code change, even one made for this loop,
   does not move it, and every later build of `now` reuses it and says so. Only when the user asks,
   `round.mjs .design-lab/<screen>/now --again` builds it from the code as it is, and every compare
   starts again from there.

2. **Review.** Write `review.json` in the screen folder: numbered pins on what is wrong with Now.

   ```json
   { "pins": [
     { "pin": 1, "screen": "1-loans", "device": "phone",
       "note": "Renew all sits below the fold on a phone, so members miss it and pay late fees." },
     { "pin": 2, "screen": "1-loans", "device": "desktop", "box": [17, 22, 3, 10],
       "note": "Overdue loans are marked only by a small red dot, so members who can't tell red from grey miss them." }
   ] }
   ```

   - One plain sentence per pin: what is wrong and why it matters to the person who uses the
     screen. No design words such as hierarchy, affordance or contrast ratio: say what they see and
     what it costs them.
   - At most 8 or so, most harmful first. Pin 1 is the worst.
   - `screen` is Now's screen name without `Now--`, or leave it out when Now has one screen.
     `device` is where it shows; leave it out for every device. `box` is `[across, down, wide,
     high]` in percent of that device's frame, read off Now's PNG in `now/render/`; leave it out
     for the whole screen. A box needs a device.

   Build `now` again so the Review page shows the pins, then open `now.html` as the first build.
   The user reads the pins on Now, drops one they disagree with, and adds their own with annotate
   (C), numbered after yours. « Make variants » (F) sends the kept pins: build `round-1` as A, B and
   C, each fixing them in a different way. « Rethink it » asks for 3 concepts that fix them
   instead: build them as in [3. Concepts](#3-concepts), and the loop goes on as above, with Now and
   Compare still there. Either message says which pins the user dropped and which they added: mark
   each dropped pin `"dropped": true` in `review.json`, and add each of theirs with `"by": "you"`,
   its words as its `note` and its `Box:` line as its `box`. Log the kept pins in `brief.md`.

3. **Rounds.** Every round's `changes.json` names the pins each variant fixes, as `fixes`:

   ```json
   { "round": "round-1", "fixes": { "A-clear": [1, 2, 3], "B-summary": [1, 2, 3, 6], "C-light": [1, 3] } }
   ```

   The studio shows « Fixes 1, 2, 3 · 6 not fixed » over the screen. A later round with no `fixes`
   keeps each variant's from the round it came from; write them again when a change fixes
   another pin. Feedback then runs as in [5. Variants and rounds](#5-variants-and-rounds).

   In every round, Now is the first tab, before A (key `0`). It cannot be marked final. A note on
   Now comes under `## Now`: it is about the screen as it is today, so apply it to every variant.
   Compare with now (N) splits the variant on screen against Now, the same screen at the same
   device, Now on the left, with a divider to drag, and its labels just above the frame.
   `verify.mjs` outlines the areas that changed from Now: what is new, restyled or taken away, not
   rows that a new line only pushed down. It keeps them as `nowAreas` in `changes.json` and prints a
   `changes from now` line, worth the same look as `changes since`. On a phone, holding the screen shows Now. A screen that
   Now does not have reads « New screen, nothing to compare ».

4. **Final.** After [6. Final](#6-final), write the hand-off:

   ```bash
   node <skill>/scripts/handoff.mjs .design-lab/<screen>/round-4 B-summary
   ```

   It writes `handoff/`: a Now and a final PNG per screen and device, and `handoff.md` and
   `handoff.html`, which list each change from Now with the pin it fixes and the area that
   changed, then the pins not fixed. It prints a line for a pin marked fixed where nothing changed
   near it: look at that before the hand-off. Give the path of `handoff.html`, and put
   `handoff.md` with its PNGs in the tracker as [7. Handoff](#7-handoff) says.

## Writing a variant

Use only what the repo has: its component library, its own components, its layout, its theme,
and its UI rules. A variant that needs a new component builds it inside the round folder. Demo
data looks like a real customer of this product, never lorem ipsum. Start from the repo's
stories, fixtures or seed data.

Every variant shows its screen inside the frame from `brief.md`, so it looks like the page the
user knows. Render the real page at its real route, opened on this screen's section or tab with
its menu item selected; the lab's SKILL.md says how to set the route, and when it does not, find
out once and add it there. To change a part inside the page, copy the page file into the round
folder and swap only that part, written as the section's content under the page's own header.
Before the user sees a round, hold one desktop PNG of each screen against the frame: the same
header, menu, selected item and back link.

Some variants come from outside the repo: another person's prototype, or a product that the
user names. Name the variant after its source (`B-pierre`, `C-harvey`). When the user asks to
restyle another person's prototype, change only the look. Keep each flow, step, field, tab,
panel type and text. Before the round, list every change that is not a look change, and ask. To
show an outside HTML prototype as it is, put its file into the variant (an `<iframe srcdoc>`
works); the page must not load it over the network. For a variant based on another product, say
in the reply which parts come from its public pages and which are guesses.

Avoid the patterns in [references/ui-slop.md](references/ui-slop.md): side stripes on boxes,
cards inside cards, chip soup, emoji icons, gradients, tracked uppercase labels and the rest.
Read it before the first variant of a loop, and check every screen against it before the user
sees a round.

## Build, check, open

`<skill>` is this skill's folder, the base directory shown when the skill loads.

```bash
node <skill>/scripts/round.mjs .design-lab/<screen>/round-1
node <skill>/scripts/verify.mjs .design-lab/<screen>/round-1.html
# first build of the screen only: from the studio server on this Mac, else the file
node <skill>/scripts/serve.mjs open .design-lab/<screen> || open .design-lab/<screen>/concepts.html
```

`round.mjs` runs the lab's build, packs fonts, images, scripts and styles into one file, wraps
it in the viewer, prints one line and exits. `verify.mjs` opens the file with no server, clicks
every screen of every variant at desktop (1440 px), tablet and phone (390 px), saves PNGs, and exits 1 on any console
error, any network request, or a screen that never loads. Fix every problem it prints before
the user sees the file. It also prints a `slop:` line for each side stripe, gradient text,
frosted panel or emoji icon it finds. Fix each one that comes from the variant's code; one in
the repo's own shell stays. At each device it prints a `layout:` line for text squeezed to one
word a line, a label cut to a few letters, or a page wider than the screen. Fix each one; most
show only at phone size. It uses the repo's Playwright, or installs one once into
`~/.cache/design-loop/playwright`. Look at a PNG only to judge a layout problem; the user looks
at the HTML. It compares each PNG with the same one from the round this one came from, stores the
changed boxes in `changes.json` and the built file, and prints a `changes since` line: a screen you
changed that it does not name, or one it names that you did not touch, is worth a look. Last, it
turns on annotate mode on the first screen and clicks a text element. It fails when the note names
no element, when typing in the note switches variant or device, or when Esc leaves a pin.

Open it only for the first build of a screen. After that the open tab checks `rounds.js`
every 1.5 s and moves to the new round within 2 seconds, so never open it again: a second
`open` gives the user a second tab. `serve.mjs open` opens the latest round from the studio server
at 127.0.0.1 when it runs ([On the phone](#on-the-phone)), so Send always has somewhere to go; it
exits 1 when the server does not run, and the file opens instead. In the reply, say the round is
in their open tab and give the path in case they closed it. On macOS `open` shows the file;
elsewhere give the path.

Then listen for the user's notes, as [Listening](references/listening.md) says:

```bash
node <skill>/scripts/inbox.mjs .design-lab/<screen>
```

In a chat in Orca, run it as a plain command. It records the chat as the screen's listener and
returns at once. The studio server then sends each note to the chat as a message, even after your
turn ends. Anywhere else, run it in the background: Bash with `run_in_background` and a timeout of
7200000. It waits up to 110 minutes and ends with the notes. When it ends with none, start it again
in one quiet turn whose final message is only `NO_REPLY`.

Run it again after each build and after each note you handle. A second run from the same chat
changes nothing. The studio saves every send in the screen's `notes/queue/` first, so a note sent
while no one listens waits there, and `inbox.mjs` prints it as it starts. Once the screen is final,
or handed to another agent, stop with `inbox.mjs .design-lab/<screen> --stop`.

The studio names who gets a send. Started by an Orca bot, `inbox.mjs` and each build record the bot
as the lab's builder (`PRONTEND_AGENT=bot:Scout` names it outright), so the status bar reads
« Scout is listening ». The studio copies the message only when it cannot reach the studio server,
and says « Couldn't reach your agent. The message is copied: paste it in its chat. » A helper that
misses one call is asked again for about 10 s before the studio lets it go. It is taken back as soon
as it answers.

In a blockout round the studio's Generate also goes through the inbox: it runs the blockout
skill's `generate.mjs` for the image on screen and streams its steps back, and the inbox keeps
waiting for notes. A message that starts `Generate <variant> in <round> with <model>` comes from a
studio with no inbox: run `generate.mjs` as its `Next:` line says, then build that round again, as
the blockout skill's [Generate](../blockout/SKILL.md#generate) says.

### Status

One status bar sits at the foot of every studio view, on the Mac and on the phone. It says what the
agent is doing now and what is queued, and a click opens the queue: Now (your line and the notes you
have), Queued (notes not taken yet, and Make jobs with their progress) and Done recently. Each sent note carries a chip in place of
"sent": Sent, Scout has it, Working on it, In round 4 (a click opens it), Answered (the reply shows
under the note) or Not done (with the reason). It reads the lab's `status.js` and follows it live,
from the file or the studio server, with no reload.

Most of it is automatic. Send saves the note: Sent while an agent listens, Saved while none does.
While none does, the bar says « Your note is saved; Scout gets it when it listens again ». Once the
agent takes the note, the chip reads Scout has it. With no note open, the bar says « Scout is
listening » while a chat in Orca listens for the lab, or while `inbox.mjs` waits with a fresh
heartbeat in `inbox.js`. Otherwise it says « Scout isn't listening now ». A round build records « Scout is making round 4 » with its progress, and once built it
marks every note taken before it as In round 4. Notes open for 15 minutes with no word read « No
word from Scout for 15 min ».

What only you know, you say with `status.mjs`, from the repo root:

```bash
node <skill>/scripts/status.mjs .design-lab/<screen> 'moving the total under the rows'
node <skill>/scripts/status.mjs .design-lab/<screen> --answered 3 'The total already sits under the rows on phone.'
node <skill>/scripts/status.mjs .design-lab/<screen> --not-done general 'Needs the new icon set first.'
node <skill>/scripts/status.mjs .design-lab/<screen> --done
```

- Right after notes come, say what you do first: the bar reads « Scout has your note and is working
  on it: moving the total under the rows · 3 min ».
- At each new step, say the new one. Plain words for the user, a few words, no file names.
- `--answered <note> '<one line>'` for a note you answer with no new round, such as a question or a
  check. `--not-done <note> '<reason>'` for a note you did not apply. `<note>` is `general`, `pick`,
  `final`, `post`, `captions`, a pin's number such as `3`, or `all` for every note of the newest send. `post` is
  a blockout Design's or a storyboard's Ready to post: answer it once the posts are up or scheduled,
  as [Ready to post](references/ready-to-post.md) says. Answer in the status, not only in your chat:
  the user watches the studio.
- `--done` clears your line when you stop with nothing to build. A build clears it by itself.

### On the phone

The user can open the studio on their phone over Tailscale, from `serve.mjs`. After `start`, launchd
runs it, starts it again if it stops and at every login, until `stop`. Start or stop it only when
the user asks. After an update, `start` has launchd start it again on the new code, and says so.

A stop or a restart cuts off every job the server runs, such as a film render or a paid clip, for every
piece of every repo. So while one runs, `stop` and `start` change nothing, exit 1 and name the piece and
the job. Then run the same command with `--wait`, in the background, as a job can take minutes: it goes
on once no job runs. `--anyway` cuts the jobs off: only when the user says so, after you told them which.
Never stop the server another way, such as with `kill` or `launchctl`.

After each build, check it:

```bash
node <skill>/scripts/serve.mjs status .design-lab/<screen>
```

While it runs, this prints the link to the lab's latest round, such as
`http://<mac>.<tailnet>.ts.net:4807/<token>/<lab>/round-2.html`: give it to the user with the
round's path. The link holds a secret: write it only in your reply to the user. Not running, it
exits 1; give the path alone. `start` refuses with one line when Tailscale is not up on the Mac.

On the phone, Send notes goes the same way as on the Mac: the studio saves it in the lab's
`notes/queue/`, then hands it to the agent that listens. A message that the server sends to a chat
in Orca ends with three more lines, `Lab folder:`, `Repo:` and `Saved to`. Apply it as
[studio notes](#studio-notes) to that lab, in that repo. Generate from the
phone runs on the Mac with its key; the key can only be saved on the Mac.

How the lab and the viewer talk: [references/lab-contract.md](references/lab-contract.md).
