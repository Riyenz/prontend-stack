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
reload keeps them.

The top bar lists every iteration by title, oldest first: Concepts, Round 1, Round 2 and on.
Click one to look back; point at it to see what changed. To go back to one, open it and click
Continue from that round: the agent builds the next round from it, and the rounds after it stay
in the list.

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
fixture lab and drives the studio in Chromium: keys, annotate mode, notes after a reload and a
new round, and the copied message. It uses the Playwright that `verify.mjs` installs.

## License

MIT
