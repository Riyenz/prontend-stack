import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readAreas, readOwn } from './changes.mjs'

// Improve mode: a design loop on a screen that exists. brief.md says so on one line, `Mode: improve`.
// The loop then starts from Now, the screen as it is in the repo today, kept frozen in now/:
//
//   now/                 the real page file, copied unchanged, one file per screen: Now, Now--1-list
//     render/            written once, then never again, so every round compares with where the loop began
//       screen.html      the screen as round.mjs built it, every file inlined
//       <device>-<label>.png   verify.mjs's pictures of each screen at each device
//       now.json         { built, rendered, labels }
//   now.html             the Review page: Now, with the agent's review pins
//   review.json          the agent's review pins, numbered from 1
//
// review.json is { "pins": [{ pin, screen, device, box, note, dropped, by }] }: pin its number, from 1;
// screen Now's screen name, "Default" for a screen with no name; device where it shows, or none for
// every device; box [across, down, wide, high] in percent of that device's frame, or none for the
// whole screen; note one plain sentence, what is wrong and why it matters to the user; dropped true once
// the user dropped it; by "you" for a pin the user added on the Review page.

export const NOW = 'now'
export const NOW_LABEL = /^Now(?:--|$)/
const DEVICES = ['desktop', 'tablet', 'phone']
const MOST_PINS = 8
const SCREEN_SEPARATOR = '--'

export function isImprove(designDir) {
  const brief = join(designDir, 'brief.md')
  return existsSync(brief) && /^\s*(?:[-*]\s*)?\**mode\**:\s*\**improve\**\s*$/im.test(readFileSync(brief, 'utf8'))
}

export function nowPaths(designDir) {
  const render = join(designDir, NOW, 'render')
  return { dir: join(designDir, NOW), render, screen: join(render, 'screen.html'), info: join(render, 'now.json') }
}

function readInfo(designDir) {
  try {
    return JSON.parse(readFileSync(nowPaths(designDir).info, 'utf8'))
  }
  catch {
    return {}
  }
}

export function writeInfo(designDir, update) {
  const { render, info } = nowPaths(designDir)
  mkdirSync(render, { recursive: true })
  writeFileSync(info, `${JSON.stringify({ ...readInfo(designDir), ...update }, null, 2)}\n`)
}

// Starts Now again from the code as it is: --again. Only the render goes; the page files stay.
export function forgetNow(designDir) {
  rmSync(nowPaths(designDir).render, { recursive: true, force: true })
}

// The screen as round.mjs first built it, or null before that.
export function frozenScreen(designDir) {
  const { screen } = nowPaths(designDir)
  return existsSync(screen) ? { html: readFileSync(screen, 'utf8'), built: readInfo(designDir).built ?? null } : null
}

export function saveScreen(designDir, html) {
  const { screen } = nowPaths(designDir)
  mkdirSync(nowPaths(designDir).render, { recursive: true })
  writeFileSync(screen, html)
  writeInfo(designDir, { built: new Date().toISOString() })
}

const shotPattern = /^(desktop|tablet|phone)-(.+)\.png$/

// Now's pictures once verify.mjs took them: { labels, rendered, files: { label: { device: path } } }, or null.
export function nowPictures(designDir) {
  const { render } = nowPaths(designDir)
  if (!existsSync(render)) return null
  const files = {}
  for (const file of readdirSync(render).sort()) {
    const [, device, label] = shotPattern.exec(file) ?? []
    if (device) (files[label] ??= {})[device] = join(render, file)
  }
  const info = readInfo(designDir)
  const labels = (Array.isArray(info.labels) ? info.labels : Object.keys(files)).filter(label => files[label.replace(/[^\w.-]+/g, '_')])
  if (!labels.length || !info.rendered) return null
  return { labels, rendered: info.rendered, files: Object.fromEntries(labels.map(label => [label, files[label.replace(/[^\w.-]+/g, '_')]])) }
}

// The screen part of a label: "1-list" for "A-tidy--1-list", "Default" for "A-tidy".
export function screenOf(label) {
  const cut = label.indexOf(SCREEN_SEPARATOR)
  return cut < 0 ? 'Default' : label.slice(cut + SCREEN_SEPARATOR.length)
}

// Now's label for the screen a variant's label names, or null when Now has no such screen.
export function nowLabelFor(label, nowLabels) {
  return nowLabels.find(now => screenOf(now) === screenOf(label)) ?? null
}

const text = value => typeof value === 'string' ? value.trim() : ''

// The review pins, read and checked: { pins, problems }. problems are lines for round.mjs to print.
export function readReview(designDir, nowLabels = null) {
  const file = join(designDir, 'review.json')
  if (!existsSync(file)) return { pins: [], problems: [] }
  const problems = []
  const say = line => problems.push(`review.json: ${line}`)
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    say(`not valid JSON: ${error.message}`)
    return { pins: [], problems }
  }
  if (!Array.isArray(data?.pins)) {
    say('holds no "pins" list')
    return { pins: [], problems }
  }
  const pins = []
  const screens = nowLabels?.map(screenOf)
  for (const [index, entry] of data.pins.entries()) {
    const at = `pin ${index + 1}`
    const pin = Number.isInteger(entry?.pin) && entry.pin > 0 ? entry.pin : null
    if (!pin) { say(`${at}: "pin" is ${JSON.stringify(entry?.pin)}; number the pins 1, 2, 3 in order`); continue }
    if (pins.some(other => other.pin === pin)) { say(`pin ${pin} comes twice; give each pin its own number`); continue }
    const note = text(entry.note)
    if (!note) say(`pin ${pin}: no "note"; write one plain sentence, what is wrong and why it matters to the user`)
    const screen = /^(default)?$/i.test(text(entry.screen)) ? 'Default' : text(entry.screen)
    if (screens && !screens.includes(screen)) say(`pin ${pin} is on screen "${screen}", which Now does not have: ${screens.join(', ')}`)
    const device = text(entry.device).toLowerCase() || null
    if (device && !DEVICES.includes(device)) say(`pin ${pin}: device "${entry.device}"; write desktop, tablet or phone, or leave it out for every device`)
    const box = Array.isArray(entry.box) && entry.box.length === 4 && entry.box.every(Number.isFinite) ? entry.box : null
    if (entry.box !== undefined && entry.box !== null && !box) say(`pin ${pin}: "box" is not [across, down, wide, high] in percent`)
    if (box && !device) say(`pin ${pin} has a box but no device: a box is where it sits at one device`)
    pins.push({ pin, screen, device: DEVICES.includes(device) ? device : null, box: box && DEVICES.includes(device) ? box : null, note, dropped: entry.dropped === true, by: entry.by === 'you' ? 'you' : null })
  }
  pins.sort((a, b) => a.pin - b.pin)
  const review = pins.filter(pin => !pin.by && !pin.dropped)
  if (review.length > MOST_PINS) say(`${review.length} pins; keep the ${MOST_PINS} or so that hurt the user most, most harmful first`)
  return { pins, problems }
}

// The review pins each variant of a round fixes, from its changes.json: { variant: [pins] }, or null.
function readFixes(roundDir, problems) {
  const fixes = readOwn(roundDir).data?.fixes
  if (fixes === undefined) return null
  if (!fixes || typeof fixes !== 'object' || Array.isArray(fixes)) {
    problems.push('changes.json: "fixes" is not { "A-tidy": [1, 2, 4] }')
    return null
  }
  const read = {}
  for (const [variant, pins] of Object.entries(fixes)) {
    if (!Array.isArray(pins) || !pins.every(pin => Number.isInteger(pin) && pin > 0)) problems.push(`changes.json: fixes of ${variant} is not a list of pin numbers`)
    else read[variant] = [...new Set(pins)].sort((a, b) => a - b)
  }
  return read
}

// The fixes of a variant in a round, or in the round it came from, back to round 1: a later round that
// did not write them keeps its variant's.
export function fixesOf(designDir, round, variant) {
  const seen = new Set()
  for (let at = round; at && !seen.has(at); at = text(readOwn(join(designDir, at)).data?.from) || before(designDir, at)) {
    seen.add(at)
    const fixes = readFixes(join(designDir, at), [])
    if (fixes?.[variant]) return { round: at, pins: fixes[variant] }
  }
  return null
}

function before(designDir, round) {
  const number = Number(/^round-(\d+)$/.exec(round)?.[1])
  return number > 1 && existsSync(join(designDir, `round-${number - 1}`)) ? `round-${number - 1}` : null
}

// What a page of an Improve loop carries: improve, small, for the studio's IMPROVE; nowShots, Now's
// pictures as data URLs by label and device, for every page but the Review page, which shows Now live.
// problems are lines for round.mjs to print.
export function readImprove(designDir, round) {
  const problems = []
  const pictures = nowPictures(designDir)
  const { pins, problems: reviewProblems } = readReview(designDir, pictures?.labels ?? null)
  problems.push(...reviewProblems)
  const roundDir = join(designDir, round)
  const own = round === NOW ? null : readOwn(roundDir).data
  const improve = {
    now: pictures ? { labels: pictures.labels, rendered: pictures.rendered } : null,
    review: { pins },
    fixes: round === NOW ? null : readFixes(roundDir, problems),
    nowAreas: own?.nowAreas ? readAreas(own.nowAreas) : null,
    concepts: existsSync(join(designDir, 'concepts')) || existsSync(join(designDir, 'concepts.html')),
  }
  if (round !== NOW && !pictures) problems.push(`Now has no pictures yet: build ${NOW}/ with round.mjs and run verify.mjs on ${NOW}.html first`)
  const nowShots = round === NOW || !pictures ? null : Object.fromEntries(pictures.labels.map(label => [label, Object.fromEntries(Object.entries(pictures.files[label]).map(([device, file]) => [device, `data:image/png;base64,${readFileSync(file).toString('base64')}`]))]))
  return { improve, nowShots, problems }
}

// "1-list" as a person reads it: "List", without the number that orders it.
export function screenName(screen) {
  const words = screen.replace(/^\d+[-_ ]+(?=.)/, '').replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
