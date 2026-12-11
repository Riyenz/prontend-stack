import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { readAreas, readOwn } from './changes.mjs'
import { fixesOf, isImprove, nowLabelFor, nowPictures, readReview, screenName, screenOf } from './improve.mjs'

// The hand-off of an Improve loop's final variant: what changed from Now, the screen as it was when
// the loop began. For each screen and device, a Now and a final picture, then each change from Now:
// the review pin it fixes and the area that changed for it, read from verify.mjs's areas changed from
// Now, each tied to the nearest pin it fixes. Areas near no such pin are listed as other changes.
// It writes <screen folder>/handoff/: the pictures, handoff.md for the tracker, and handoff.html, the
// same as one page that opens with a double-click. Run it after verify.mjs on the final round.
// Run: node handoff.mjs <final round folder> [variant]

const DEVICES = ['desktop', 'tablet', 'phone']
const NEAR = 6

const [roundArg, variantArg] = process.argv.slice(2)
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <final round folder> [variant], e.g. .design-lab/loans/round-4 B-summary`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
const designDir = dirname(roundDir)
const round = basename(roundDir)
const fail = (line) => {
  console.error(line)
  process.exit(1)
}
if (!isImprove(designDir)) fail(`${relative(process.cwd(), join(designDir, 'brief.md'))} has no "Mode: improve" line: the hand-off compares with Now, which only Improve mode has.`)
const now = nowPictures(designDir)
if (!now) fail('Now has no pictures: build now/ with round.mjs and run verify.mjs on now.html.')
const shotsDir = join(designDir, `${round}-shots`)
const nowAreas = readOwn(roundDir).data?.nowAreas
if (!existsSync(shotsDir) || !nowAreas) fail(`${round} has no pictures or no areas changed from Now yet: run verify.mjs on ${relative(process.cwd(), join(designDir, `${round}.html`))} first.`)
const areas = readAreas(nowAreas)

// The final round's pictures, by label and device.
const shots = {}
for (const file of readdirSync(shotsDir)) {
  const [, device, label] = /^(desktop|tablet|phone)-(.+)\.png$/.exec(file) ?? []
  if (device) (shots[label] ??= {})[device] = join(shotsDir, file)
}
const variants = [...new Set(Object.keys(shots).map(label => label.split('--')[0]))].sort()
const variant = variantArg ?? (variants.length === 1 ? variants[0] : null)
if (!variant || !variants.includes(variant)) fail(`Name the final variant: ${variants.join(', ')}.`)
const labels = Object.keys(shots).filter(label => label === variant || label.startsWith(`${variant}--`)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

const { pins } = readReview(designDir, now.labels)
const fixed = fixesOf(designDir, round, variant)
const isFixed = pin => !pin.dropped && Boolean(fixed?.pins.includes(pin.pin))
const pinState = pin => pin.dropped ? 'dropped' : !fixed ? 'not recorded' : isFixed(pin) ? 'fixed' : 'not fixed'
const Device = device => device.charAt(0).toUpperCase() + device.slice(1)
const nameOf = screen => screen === 'Default' ? 'The screen' : screenName(screen)
const placeOf = pin => [now.labels.length > 1 ? nameOf(pin.screen) : '', pin.device ? Device(pin.device) : 'every device', pin.box ? '' : 'the whole screen'].filter(Boolean).join(', ')

// How far apart an area and a pin's box [x, y, w, h] are, in percent of the frame; 0 when they touch.
const gap = (area, [x, y, w, h]) => Math.hypot(Math.max(0, area.x - (x + w), x - (area.x + area.w)), Math.max(0, area.y - (y + h), y - (area.y + area.h)))
const tenth = number => Math.round(number * 10) / 10
function union(boxes) {
  const x = Math.min(...boxes.map(box => box.x))
  const y = Math.min(...boxes.map(box => box.y))
  return { x, y, w: tenth(Math.max(...boxes.map(box => box.x + box.w)) - x), h: tenth(Math.max(...boxes.map(box => box.y + box.h)) - y) }
}
const where = area => `${area.x}% across, ${area.y}% down, ${area.w}% wide, ${area.h}% high`

// One screen at one device: the changes, one per pin fixed there, and the areas near no such pin.
function changesAt(label, device) {
  const here = pins.filter(pin => !pin.dropped && pin.screen === screenOf(label) && (!pin.device || pin.device === device))
  const mended = here.filter(isFixed)
  const boxed = mended.filter(pin => pin.box)
  const near = new Map(mended.map(pin => [pin, []]))
  const other = []
  for (const area of (areas[label]?.[device] ?? []).filter(area => area.why !== 'new')) {
    const nearest = boxed.map(pin => ({ pin, apart: gap(area, pin.box) })).sort((a, b) => a.apart - b.apart)[0]
    if (nearest && nearest.apart <= NEAR) near.get(nearest.pin).push(area)
    else other.push(area)
  }
  return { changes: mended.map(pin => ({ pin, area: near.get(pin).length ? union(near.get(pin)) : null })), other }
}

const out = join(designDir, 'handoff')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const screens = labels.map((label) => {
  const nowLabel = nowLabelFor(label, now.labels)
  const devices = DEVICES.filter(device => shots[label][device]).map((device) => {
    const final = `${screenOf(label)}-${device}-final.png`
    copyFileSync(shots[label][device], join(out, final))
    const before = nowLabel && now.files[nowLabel][device]
    const nowFile = before ? `${screenOf(label)}-${device}-now.png` : null
    if (before) copyFileSync(before, join(out, nowFile))
    return { device, final, now: nowFile, ...(nowLabel ? changesAt(label, device) : { changes: [], other: [] }) }
  })
  const missed = nowLabel ? pins.filter(pin => !pin.dropped && pin.screen === screenOf(label) && !isFixed(pin)) : []
  return { label, name: nameOf(screenOf(label)), isNew: !nowLabel, devices, missed }
})

// The words for a change, the same in handoff.md and handoff.html.
const changeWhere = ({ pin, area }) => area ? `Changed: ${where(area)}.` : pin.box ? 'Nothing changed near its place on this screen, so check it.' : 'It is about the whole screen.'
const otherLine = other => other.length ? `${other.length} other ${other.length === 1 ? 'area' : 'areas'} changed that no pin asked for` : 'Nothing else changed from Now'
const missedLine = missed => `Not fixed on this screen: ${missed.map(pin => `pin ${pin.pin}, ${pin.note}`).join(' ')}`

const title = `Hand-off: ${basename(designDir)}, ${variant} in ${round}`
const rendered = new Date(now.rendered).toUTCString().slice(5, 16)
const lead = `Now is the screen as it was when the design loop began, rendered ${rendered}. The final is ${variant} in ${round}. Each change from Now is listed with the pin it fixes and the area that changed for it.`
const md = [`# ${title}`, '', lead, '', '## Pins', '']
for (const pin of pins) md.push(`- Pin ${pin.pin}, ${pinState(pin)}${pin.by ? ', the user\'s' : ''}: ${pin.note} (${placeOf(pin)})`)
if (!pins.length) md.push('- No review pins.')
for (const screen of screens) {
  md.push('', `## ${screen.name}`, '')
  if (screen.isNew) md.push('A new screen: Now has none like it, so there is nothing to compare.', '')
  if (screen.missed.length) md.push(missedLine(screen.missed), '')
  for (const { device, final, now: nowFile, changes, other } of screen.devices) {
    md.push(`### ${Device(device)}`, '', nowFile ? `| Now | Final |\n|---|---|\n| ![Now, ${device}](${nowFile}) | ![Final, ${device}](${final}) |` : `![Final, ${device}](${final})`, '')
    if (screen.isNew) continue
    changes.forEach((change, index) => md.push(`${index + 1}. Fixes pin ${change.pin.pin}: ${change.pin.note} ${changeWhere(change)}`))
    if (changes.length) md.push('')
    md.push(`${otherLine(other)}${other.length ? ', outlined in grey in handoff.html' : ''}.`, '')
  }
}
writeFileSync(join(out, 'handoff.md'), `${md.join('\n').trim()}\n`)

// The same as a page, the pictures inlined: where each pin was outlined on Now, what changed on the final.
const escape = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
const inline = file => `data:image/png;base64,${readFileSync(join(out, file)).toString('base64')}`
const outline = (box, kind, mark = '') => `<span class="area" data-kind="${kind}" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%">${mark ? `<b>${mark}</b>` : ''}</span>`
const figure = (caption, file, marks) => `<figure><figcaption>${caption}</figcaption><div class="shot"><img src="${inline(file)}" alt="${escape(caption)}">${marks.join('')}</div></figure>`
function devicePart(screen, { device, final, now: nowFile, changes, other }) {
  const pinMarks = changes.filter(change => change.pin.box).map(({ pin }) => outline({ x: pin.box[0], y: pin.box[1], w: pin.box[2], h: pin.box[3] }, 'pin', pin.pin))
  const finalMarks = [...other.map(area => outline(area, 'other')), ...changes.filter(change => change.area).map(({ pin, area }) => outline(area, 'change', pin.pin))]
  const pair = `<div class="pair ${device}">${nowFile ? figure('Now', nowFile, pinMarks) : ''}${figure('Final', final, screen.isNew ? [] : finalMarks)}</div>`
  if (screen.isNew) return `<h3>${Device(device)}</h3>${pair}`
  const list = changes.length ? `<ol class="changes">${changes.map(change => `<li><span class="n">${change.pin.pin}</span><span>${escape(change.pin.note)}<span class="where">${escape(changeWhere(change))}</span></span></li>`).join('')}</ol>` : ''
  const others = `<p class="quiet">${escape(otherLine(other))}${other.length ? ', outlined in grey.' : '.'}</p>`
  return `<h3>${Device(device)}</h3>${pair}${list}${others}`
}
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>
<style>
:root { color-scheme: light; --ink: #1c1a17; --ink-2: #4a453e; --ink-3: #6a645c; --line: #e2ddd4; --paper: #fbfaf7; --accent: #d9381e; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 15px/1.55 system-ui, -apple-system, sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 40px 24px 80px; }
h1 { margin: 0 0 8px; font-size: 26px; }
h2 { margin: 48px 0 12px; font-size: 20px; }
h3 { margin: 28px 0 10px; color: var(--ink-2); font-size: 14px; font-weight: 600; }
.lead { max-width: 760px; margin: 0; color: var(--ink-2); }
ol.pins, ol.changes { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
ol.changes { margin-top: 14px; }
ol.pins li, ol.changes li { display: grid; grid-template-columns: 28px 1fr; gap: 12px; align-items: start; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: #fff; }
.n { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: var(--ink); color: #fff; font-size: 11px; font-weight: 700; }
ol.changes .n { background: var(--accent); }
.state, .where { display: block; color: var(--ink-3); font-size: 12px; }
ol.pins li[data-state="not fixed"] .state { color: var(--accent); }
ol.pins li[data-state="dropped"] { opacity: 0.6; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.pair.phone { grid-template-columns: repeat(2, minmax(0, 300px)); }
.pair.tablet { grid-template-columns: repeat(2, minmax(0, 420px)); }
figure { margin: 0; }
figcaption { margin-bottom: 6px; color: var(--ink-3); font-size: 12px; font-weight: 600; }
.shot { position: relative; border: 1px solid var(--line); border-radius: 10px; background: #fff; }
.shot img { display: block; width: 100%; height: auto; border-radius: 10px; }
.area { position: absolute; border: 1.5px solid var(--accent); border-radius: 3px; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.85); }
.area[data-kind="pin"] { border-color: var(--ink); border-style: dashed; }
.area[data-kind="other"] { border: 1px dashed var(--ink-3); box-shadow: none; }
.area b { position: absolute; top: -10px; left: -10px; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 10px; }
.area[data-kind="pin"] b { background: var(--ink); }
.quiet { margin: 12px 0 0; color: var(--ink-3); font-size: 13px; }
.missed { margin: 0 0 12px; color: var(--accent); font-size: 13px; }
@media (max-width: 700px) { main { padding: 24px 16px 60px; } .pair, .pair.phone, .pair.tablet { grid-template-columns: 1fr; } }
</style></head><body><main>
<h1>${escape(title)}</h1>
<p class="lead">${escape(lead)} On Now, a dark outline is where a pin was; on the final, a red one is what changed for it.</p>
<h2>Pins</h2>
<ol class="pins">${pins.map(pin => `<li data-state="${pinState(pin)}"><span class="n">${pin.pin}</span><span>${escape(pin.note)}<span class="state">${escape(pinState(pin).charAt(0).toUpperCase() + pinState(pin).slice(1))}${pin.by ? ', the user\'s pin' : ''} · ${escape(placeOf(pin))}</span></span></li>`).join('') || '<li>No review pins.</li>'}</ol>
${screens.map(screen => `<h2>${escape(screen.name)}</h2>${screen.isNew ? '<p class="quiet">A new screen: Now has none like it, so there is nothing to compare.</p>' : ''}${screen.missed.length ? `<p class="missed">${escape(missedLine(screen.missed))}</p>` : ''}${screen.devices.map(part => devicePart(screen, part)).join('')}`).join('\n')}
</main></body></html>
`
writeFileSync(join(out, 'handoff.html'), html)

const parts = screens.flatMap(screen => screen.devices)
console.log(`${relative(process.cwd(), join(out, 'handoff.md'))}  ${screens.length} ${screens.length === 1 ? 'screen' : 'screens'}, ${parts.filter(part => part.now).length} Now and final pairs, ${parts.reduce((sum, part) => sum + part.changes.length, 0)} changes from Now tied to a pin`)
console.log(relative(process.cwd(), join(out, 'handoff.html')))
for (const pin of pins.filter(pin => pinState(pin) === 'not fixed')) console.log(`  pin ${pin.pin} not fixed: ${pin.note}`)
for (const screen of screens) {
  for (const { device, changes } of screen.devices) {
    for (const { pin } of changes.filter(change => change.pin.box && !change.area)) console.log(`  pin ${pin.pin} is marked fixed, yet nothing changed near it on ${screen.name}, ${device}`)
  }
}
