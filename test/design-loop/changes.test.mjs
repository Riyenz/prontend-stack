// What changed since the round a round was built from. Builds two design-loop rounds and two blockout
// rounds in a temp repo, then checks: verify.mjs finds a moved element and a changed heading, leaves
// an unchanged screen empty, calls a new variant all new and a ratio change all changed; the studio's
// Changes section lists the agent's word for the variant on screen and follows a variant switch; Show
// changes (key H) outlines the right boxes over the design; a click on an entry outlines its area
// alone, on its own screen and device; the section folds and stays folded; a round with no
// changes.json, or one that came along with a copy, shows nothing; only a pin has a number, and a
// note with no pin, even one an agent wrote as pin 0, has a grey mark instead; light and dark.
// studio.test.mjs runs it.
// Run: node test/design-loop/changes.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

const repo = mkdtempSync(join(tmpdir(), 'studio-changes-test-'))
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
function run(script, arg) {
  const result = spawnSync(process.execPath, [join(skills, script), arg], { cwd: repo, encoding: 'utf8' })
  const out = result.stdout + result.stderr
  assert.equal(result.status, 0, `${script} ${arg}:\n${out}`)
  return out
}
const readChanges = file => JSON.parse(readFileSync(join(repo, file), 'utf8'))

const browser = await launchChromium()
const errors = []
async function open(file) {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(pathToFileURL(join(repo, file)).href)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const settle = page => page.evaluate(() => new Promise((done) => {
  const screenWindow = document.getElementById('screen').contentWindow
  screenWindow.addEventListener('message', function onPing(event) {
    if (event.data !== 'test:settle') return
    screenWindow.removeEventListener('message', onPing)
    done()
  })
  screenWindow.postMessage('test:settle', '*')
}))
const view = page => page.evaluate(() => `${document.body.dataset.variant} ${document.body.dataset.device}`)
// Each entry as it reads: its pin's number, or for a note with no pin the kind of its mark, its note,
// then its status line.
const entries = page => page.locator('#changes-list .change-row').evaluateAll(rows => rows.map(row => [row.querySelector('.change-pin')?.textContent ?? row.querySelector('.change-mark').dataset.kind, row.querySelector('.change-note').textContent, row.querySelector('.change-result').textContent]))
// The outlines on screen, in percent of the frame, as the areas in changes.json give them.
const outlines = page => page.evaluate(() => {
  const frame = document.getElementById('device').getBoundingClientRect()
  return [...document.querySelectorAll('#change-boxes .change-box')].map((box) => {
    const rect = box.getBoundingClientRect()
    return [rect.left - frame.left, rect.top - frame.top, rect.width, rect.height].map((value, index) => Math.round(value / (index % 2 ? frame.height : frame.width) * 1000) / 10)
  })
})
const asList = boxes => boxes.map(({ x, y, w, h }) => [x, y, w, h])
const near = (seen, expected) => seen.length === expected.length && seen.every((box, index) => box.every((value, side) => Math.abs(value - expected[index][side]) <= 0.2))
const contains = ([x, y, w, h], [left, top, width, height]) => x <= left + 0.5 && y <= top + 0.5 && x + w >= left + width - 0.5 && y + h >= top + height - 0.5
const overlaps = ([x, y, w, h], [left, top, width, height]) => x < left + width && left < x + w && y < top + height && top < y + h
async function shot(page, name) {
  if (!shotsDir) return
  await settle(page)
  await page.screenshot({ path: join(shotsDir, name) })
}

// An element's box in the screen, in percent of the frame at the device on screen.
const elementBox = (page, selector) => page.frameLocator('#screen').locator(selector).first().evaluate((element) => {
  const rect = element.getBoundingClientRect()
  return [rect.left / innerWidth, rect.top / innerHeight, rect.width / innerWidth, rect.height / innerHeight].map(value => Math.round(value * 1000) / 10)
})

// Round 1, and the boxes of the heading and the buttons, as a pin's Box line gives them.
const billing = join(repo, '.design-lab/billing')
cpSync(join(here, 'round-1'), join(billing, 'round-1'), { recursive: true })
run('design-loop/scripts/round.mjs', '.design-lab/billing/round-1')
const firstVerify = run('design-loop/scripts/verify.mjs', '.design-lab/billing/round-1.html')
assert.ok(!/^changes/m.test(firstVerify), `round 1 comes from no round:\n${firstVerify}`)
const first = await open('.design-lab/billing/round-1.html')
await settle(first)
const headingBox = await elementBox(first, 'h1')
const actionsBox = await elementBox(first, '.actions')
assert.equal(await first.locator('#changes-panel').isVisible(), false, 'round 1 has no changes section')
await first.keyboard.press('h')
assert.deepEqual([await first.evaluate(() => document.body.dataset.changes), await first.locator('.change-box').count()], ['hidden', 0], 'H does nothing in round 1')
await first.keyboard.press('?')
assert.ok((await first.locator('#help').textContent()).includes('Show changes: outline what changed since the round this one came from'), '? lists key H')
await first.context().close()
console.log('ok  round 1 has no changes: no section, H does nothing, and ? lists H')

// Round 2: a heading and the buttons move on A-card, B-list stays, C-note is new. The agent's
// changes.json, as it writes it with the brief line.
cpSync(join(billing, 'round-1'), join(billing, 'round-2'), { recursive: true })
const card = readFileSync(join(billing, 'round-1/A-card.html'), 'utf8')
writeFileSync(join(billing, 'round-2/A-card.html'), card.replace('<h1>Invoice INV-2041</h1>', '<h1>Invoice INV-2041, paid in full</h1>').replace('<div class="actions">', '<div class="actions" style="margin-top: 120px">'))
cpSync(join(billing, 'round-1/B-list--empty.html'), join(billing, 'round-2/C-note.html'))
const longNote = 'Make the total bigger and bolder on phone, so the amount due reads first when the owner checks it at the counter'
const notes = [
  { pin: 1, variant: 'A-card', screen: 'Default', device: 'desktop', note: 'Give the buttons room', status: 'applied', change: 'The buttons sit 120 px lower', box: actionsBox },
  { pin: 2, variant: 'A-card', screen: 'Default', device: 'phone', note: longNote, status: 'partly', change: 'The buttons moved with pin 1', reason: 'The total is the lab\'s own component; its size is a theme token' },
  { pin: 3, variant: 'B-list', screen: 'Default', device: 'desktop', note: 'Add a filter by month', status: 'not applied', reason: 'The invoices API has no date filter' },
  { pin: 4, variant: 'A-card', screen: 'Default', device: 'desktop', note: 'Say it is paid', status: 'applied', change: 'The heading reads paid in full', box: headingBox },
  { pin: 'general', note: 'Use the short date everywhere', status: 'applied', change: 'Dates read 15 Dec' },
]
writeFileSync(join(billing, 'round-2/changes.json'), JSON.stringify({ round: 'round-2', from: 'round-1', notes }, null, 2))
assert.ok(!run('design-loop/scripts/round.mjs', '.design-lab/billing/round-2').includes('changes.json'), 'a good changes.json builds with no warning')
const verified = run('design-loop/scripts/verify.mjs', '.design-lab/billing/round-2.html')
const saved = readChanges('.design-lab/billing/round-2/changes.json')
assert.deepEqual([saved.round, saved.from, saved.notes], ['round-2', 'round-1', notes], 'verify.mjs keeps what the agent wrote')
const areas = saved.areas
for (const device of ['desktop', 'tablet', 'phone']) {
  for (const label of ['B-list', 'B-list--empty', 'A-card--empty']) assert.deepEqual(areas[label][device], [], `${label} at ${device} did not change`)
  assert.deepEqual(areas['C-note'][device], [{ x: 0, y: 0, w: 100, h: 100, why: 'new' }], `C-note is new at ${device}`)
  assert.ok(areas['A-card'][device].length >= 2, `A-card at ${device}: a heading and the buttons changed, apart: ${JSON.stringify(areas['A-card'][device])}`)
}
assert.match(verified, /^changes since round-1: A-card \(desktop \d, tablet \d, phone \d\), C-note \(new\)$/m)
console.log(`ok  verify.mjs: ${verified.split('\n').find(line => line.startsWith('changes'))}; B-list and the empty screens show no change`)

// The studio on round 2: the section, its entries for the variant on screen, and a variant switch.
const page = await open('.design-lab/billing/round-2.html')
await settle(page)
const movedButton = await elementBox(page, '[data-testid="send-invoice"]')
const newHeading = await elementBox(page, 'h1')
assert.ok(areas['A-card'].desktop.some(area => contains([area.x, area.y, area.w, area.h], movedButton)), `an area holds the moved button ${movedButton}: ${JSON.stringify(areas['A-card'].desktop)}`)
assert.ok(areas['A-card'].desktop.some(area => overlaps([area.x, area.y, area.w, area.h], newHeading)), `an area is on the new heading ${newHeading}`)
assert.equal(await page.locator('#changes-title').textContent(), 'Changes from round 1')
const [changesBox, notesBox] = await Promise.all(['#changes-panel', '#notes-panel'].map(selector => page.locator(selector).boundingBox()))
assert.ok(changesBox.y + changesBox.height <= notesBox.y, 'the section sits above Notes')
assert.deepEqual(await entries(page), [
  ['1', 'Give the buttons room', 'Applied · The buttons sit 120 px lower'],
  ['2', longNote, 'Partly · The buttons moved with pin 1. The total is the lab\'s own component; its size is a theme token'],
  ['4', 'Say it is paid', 'Applied · The heading reads paid in full'],
  ['note', 'General note: Use the short date everywhere', 'Applied · Dates read 15 Dec'],
])
const status = await page.locator('.change-status').first().evaluate(element => ({ fill: getComputedStyle(element).backgroundColor, mark: Boolean(element.querySelector('svg')) }))
assert.deepEqual(status, { fill: 'rgba(0, 0, 0, 0)', mark: true }, 'a status is text with a small mark, no fill')
assert.ok(!/\p{Extended_Pictographic}/u.test((await entries(page)).flat().join(' ')), 'no emoji')
const longRow = page.locator('#changes-list .change-row').nth(1)
const longText = await longRow.evaluate(row => [...row.querySelectorAll('.change-note, .change-result')].map(element => ({ cut: element.scrollWidth > element.clientWidth || getComputedStyle(element).textOverflow === 'ellipsis', lines: Math.round(element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight)) })))
assert.ok(longText.every(text => !text.cut && text.lines >= 2), `a long note and its result wrap in full, with no ellipsis: ${JSON.stringify(longText)}`)
assert.ok((await longRow.getAttribute('title')).includes(longNote) && (await longRow.getAttribute('title')).includes('Why: The total is the lab'), 'and the hover title has all of it')
await page.keyboard.press('2')
assert.deepEqual(await entries(page), [['3', 'Add a filter by month', 'Not applied · The invoices API has no date filter'], ['note', 'General note: Use the short date everywhere', 'Applied · Dates read 15 Dec']], 'the entries follow a variant switch')
await page.keyboard.press('3')
assert.deepEqual([await page.locator('#changes-hint').textContent(), await page.locator('#changes-hint').isVisible()], ['New in this round.', true])
await page.keyboard.press('1')
console.log('ok  Changes from round 1 above Notes: the entries for the variant on screen, quiet statuses, long text wrapped in full; a variant switch changes them')

// Show changes: every changed area on screen as a dashed outline over the design, which stays as it was.
await settle(page)
const designBefore = await page.frameLocator('#screen').locator('body').innerHTML()
await page.keyboard.press('h')
assert.equal(await page.evaluate(() => document.body.dataset.changes), 'shown')
assert.ok(near(await outlines(page), asList(areas['A-card'].desktop)), `the outlines are the desktop areas: ${JSON.stringify(await outlines(page))}`)
const outline = await page.locator('.change-box').first().evaluate(element => [getComputedStyle(element).borderTopStyle, Number.parseFloat(getComputedStyle(element).borderTopWidth) <= 2, getComputedStyle(element).pointerEvents])
assert.deepEqual(outline, ['dashed', true, 'none'], 'a thin dashed line that clicks pass through')
const [frameBox, layerBox] = await Promise.all([page.locator('#screen').boundingBox(), page.locator('#change-boxes').boundingBox()])
assert.ok(Math.abs(frameBox.x - layerBox.x) < 1 && Math.abs(frameBox.width - layerBox.width) < 1, 'the outlines sit over the frame')
assert.equal(await page.frameLocator('#screen').locator('body').innerHTML(), designBefore, 'the design is unchanged')
assert.equal(await page.locator('#changes-panel h2 #changes-button').getAttribute('aria-pressed'), 'true', 'the toggle in the section header shows it is on')
await page.keyboard.press('p')
assert.ok(near(await outlines(page), asList(areas['A-card'].phone)), 'at phone, the phone areas')
await page.keyboard.press('d')
await shot(page, 'changes-light.png')
console.log(`ok  Show changes (key H) outlines ${areas['A-card'].desktop.length} areas over the frame, the phone's at phone, and the design is unchanged`)

// A click on an entry outlines its area alone; Esc goes back to all of them.
await page.locator('#changes-list .change-row').nth(2).click()
const heading = areas['A-card'].desktop.filter(area => overlaps([area.x, area.y, area.w, area.h], newHeading))
assert.ok(near(await outlines(page), asList(heading)), `pin 4 outlines the heading only: ${JSON.stringify(await outlines(page))}`)
assert.equal(await page.locator('#changes-list .change-row').nth(2).getAttribute('aria-pressed'), 'true')
await page.locator('#changes-list .change-row').nth(0).click()
const buttons = await outlines(page)
assert.ok(buttons.length && buttons.every(box => !heading.some(area => near([box], [[area.x, area.y, area.w, area.h]]))) && buttons.some(box => contains(box, movedButton)), `pin 1 outlines the buttons, not the heading: ${JSON.stringify(buttons)}`)
await page.locator('#changes-list .change-row').nth(1).click()
assert.equal(await view(page), 'A-card phone', 'pin 2 opens the phone')
assert.ok(near(await outlines(page), asList(areas['A-card'].phone)), 'with the phone areas')
await page.keyboard.press('Escape')
assert.equal(await page.locator('#changes-list .change-row[aria-pressed="true"]').count(), 0, 'Esc lets go of the entry')
assert.ok(near(await outlines(page), asList(areas['A-card'].phone)), 'Show changes stays on')
await page.keyboard.press('d')
await page.keyboard.press('z')
await page.locator('#changes-list .change-row').nth(0).click()
const [stageBox, focusedBox] = await Promise.all([page.locator('#stage').boundingBox(), page.locator('.change-box').last().boundingBox()])
assert.ok(focusedBox.y >= stageBox.y && focusedBox.y + focusedBox.height <= stageBox.y + stageBox.height + 1, 'at actual size the area scrolls into view')
await page.keyboard.press('z')
await page.locator('#changes-list .change-row').nth(0).click()
console.log('ok  a click on an entry outlines its area alone, on its screen and device, scrolled into view; Esc goes back')

// The section folds, and stays folded for this viewer in every round file.
await page.click('#changes-collapse')
assert.deepEqual([await page.locator('#changes-list').isVisible(), await page.locator('#changes-collapse').getAttribute('aria-expanded')], [false, 'false'])
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await page.locator('#changes-list').isVisible(), false, 'a reload keeps it folded')
assert.equal(await page.evaluate(() => document.body.dataset.changes), 'shown', 'and keeps Show changes on')
await page.keyboard.press('h')
await page.keyboard.press('h')
assert.ok((await outlines(page)).length > 0, 'H works while folded')
await page.click('#changes-collapse')
assert.equal(await page.locator('#changes-list').isVisible(), true)
console.log('ok  the section folds and stays folded after a reload; H works while folded')

// Light and dark: the entries keep 4.5:1, and the outline keeps the design's colours.
const lineColour = () => page.locator('.change-box').first().evaluate(element => getComputedStyle(element).borderTopColor)
const lightLine = await lineColour()
for (const theme of ['light', 'dark']) {
  if (await page.evaluate(() => document.documentElement.dataset.theme) !== theme) await page.keyboard.press('l')
  const ratios = await page.evaluate(() => {
    const rgb = (text) => {
      const probe = document.createElement('canvas').getContext('2d')
      probe.fillStyle = text
      const value = probe.fillStyle
      return value.startsWith('#') ? [1, 3, 5].map(at => Number.parseInt(value.slice(at, at + 2), 16)) : value.match(/[\d.]+/g).map(Number)
    }
    const behind = (element) => {
      for (let at = element; at; at = at.parentElement) {
        const color = rgb(getComputedStyle(at).backgroundColor)
        if (color[3] !== 0) return color
      }
      return [255, 255, 255]
    }
    const luminance = color => color.slice(0, 3).map(value => value / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index], 0)
    return Object.fromEntries(['.change-pin', '.change-mark', '.change-note', '.change-result', '.change-status', '#changes-title'].map((selector) => {
      const element = document.querySelector(selector)
      const [high, low] = [luminance(rgb(getComputedStyle(element).color)), luminance(behind(element))].sort((a, b) => b - a)
      return [selector, Math.round((high + 0.05) / (low + 0.05) * 100) / 100]
    }))
  })
  assert.ok(Object.values(ratios).every(ratio => ratio >= 4.5), `${theme} contrast: ${JSON.stringify(ratios)}`)
  assert.equal(await lineColour(), lightLine, `${theme}: the outline keeps its colour on the design`)
  await shot(page, `changes-${theme}-focused.png`)
  console.log(`ok  ${theme}: ${Object.entries(ratios).map(([selector, ratio]) => `${selector} ${ratio}`).join(', ')}`)
}
await page.context().close()

// A round folder copied with its changes.json shows nothing until this round's is written.
cpSync(join(billing, 'round-2'), join(billing, 'round-3'), { recursive: true })
assert.match(run('design-loop/scripts/round.mjs', '.design-lab/billing/round-3'), /changes\.json is for round-2, not round-3: it came with the copy/)
const copied = await open('.design-lab/billing/round-3.html')
assert.equal(await copied.locator('#changes-panel').isVisible(), false, 'a copied changes.json shows nothing')
await copied.context().close()
console.log('ok  a changes.json that came with the copy is refused and shows nothing')

// A blockout: fixed canvas, a ratio change all changed, a moved region found, and a 3D scene that did
// not change shows no change, though its ambient occlusion is drawn from noise.
const hero = join(repo, '.blockout/hero')
cpSync(join(here, '../blockout/ratio'), join(hero, 'round-1'), { recursive: true })
cpSync(join(here, '../blockout/scene/A-desk.scene.json'), join(hero, 'round-1/B-desk.scene.json'))
writeFileSync(join(hero, 'brief.md'), 'Output: 1600x900, 900x1600\n\nStyle: A bright photo of a barista handing over a cup.\n')
run('blockout/scripts/round.mjs', '.blockout/hero/round-1')
run('blockout/scripts/verify.mjs', '.blockout/hero/round-1')
cpSync(join(hero, 'round-1'), join(hero, 'round-2'), { recursive: true })
const tall = readFileSync(join(hero, 'round-1/A-hero--9x16.svg'), 'utf8')
writeFileSync(join(hero, 'round-2/A-hero.svg'), tall)
writeFileSync(join(hero, 'round-2/A-hero--9x16.svg'), tall.replace('<rect x="80" y="1360"', '<rect x="520" y="1360"').replace('<text x="112" y="1414"', '<text x="552" y="1414"'))
writeFileSync(join(hero, 'round-2/changes.json'), JSON.stringify({ round: 'round-2', from: 'round-1', notes: [
  { pin: 1, variant: 'A-hero', screen: 'Default', note: 'Change A-hero to 9:16, 900 × 1600', status: 'applied', change: 'A-hero is 900 x 1600' },
  { pin: 2, variant: 'A-hero', screen: '9x16', note: 'Put the button on the right', status: 'applied', change: 'The button sits on the right', box: [8.9, 85, 33.3, 5.5] },
  // A pick and a general note as an agent wrote them, with pin 0, then a note from chat and a Go back.
  { pin: 0, variant: 'A-hero', screen: 'Default', note: 'Pick: A Hero', status: 'applied', change: 'Round 2 holds A Hero only' },
  { pin: 0, variant: 'A-hero', screen: 'Default', note: 'Make it a real cafe, not just walls', status: 'applied', change: 'Shelves and a menu board behind the counter' },
  { pin: null, variant: 'A-hero', screen: 'Default', note: 'Warmer light', status: 'applied', change: 'The light is warmer' },
  { pin: 'go back', note: 'Build from round 1', status: 'applied', change: 'Round 2 is built from round 1' },
] }))
const heroBuilt = run('blockout/scripts/round.mjs', '.blockout/hero/round-2')
assert.match(heroBuilt, /changes\.json: note 3: pin is 0, read as "pick"; pins start at 1\. Write "pick" for the pick or an approval of the script, the sound or the frames, "general" for the general note, or null for a note from chat/)
assert.match(heroBuilt, /changes\.json: note 4: pin is 0, read as "general"/)
const heroOut = run('blockout/scripts/verify.mjs', '.blockout/hero/round-2')
assert.match(heroOut, /^changes since round-1: A-hero--9x16 \(2 areas\), A-hero \(size\)$/m)
const heroAreas = readChanges('.blockout/hero/round-2/changes.json').areas
assert.deepEqual(heroAreas['B-desk'].image, [], 'the 3D scene that did not change shows no change')
assert.deepEqual(heroAreas['A-hero'].image, [{ x: 0, y: 0, w: 100, h: 100, why: 'size' }], 'a ratio change makes all of the image changed')
const moved = [520 / 900 * 100, 1360 / 1600 * 100, 300 / 900 * 100, 88 / 1600 * 100]
assert.ok(heroAreas['A-hero--9x16'].image.some(area => contains([area.x, area.y, area.w, area.h], moved)), `an area holds the moved button: ${JSON.stringify(heroAreas['A-hero--9x16'].image)}`)
const image = await open('.blockout/hero/round-2.html')
await image.keyboard.press('h')
assert.ok(near(await outlines(image), [[0, 0, 100, 100]]), 'the whole image outlined after a ratio change')
await image.locator('#changes-list .change-row').nth(1).click()
assert.equal(await view(image), 'A-hero--9x16 image', 'pin 2 opens its size')
assert.ok(near(await outlines(image), asList(heroAreas['A-hero--9x16'].image)), `pin 2 outlines where the button was and is: ${JSON.stringify(await outlines(image))}`)
// Only a pin has a number. A note with no pin has a small grey mark in the pin's place, with no ring:
// a check for the pick, a speech bubble for the general note or a note from chat, and an arrow for a
// Go back. The tooltip and what a screen reader hears name no pin either.
const unpinned = await image.locator('#changes-list .change-row').evaluateAll(rows => rows.map((row) => {
  const mark = row.querySelector('.change-mark')
  return [row.querySelector('.change-pin')?.textContent ?? mark.dataset.kind, row.querySelector('.change-note').textContent, row.title.split('\n')[1], mark ? [getComputedStyle(mark).borderTopStyle, getComputedStyle(mark).backgroundColor, mark.textContent, mark.querySelector('svg').getAttribute('aria-hidden')] : null]
}))
const plain = ['none', 'rgba(0, 0, 0, 0)', '', 'true']
assert.deepEqual(unpinned, [
  ['1', 'Change A-hero to 9:16, 900 × 1600', 'Pin 1: Change A-hero to 9:16, 900 × 1600', null],
  ['2', 'Put the button on the right', 'Pin 2: Put the button on the right', null],
  ['pick', 'Pick: A Hero', 'Pick: A Hero', plain],
  ['note', 'General note: Make it a real cafe, not just walls', 'General note: Make it a real cafe, not just walls', plain],
  ['note', 'From chat: Warmer light', 'From chat: Warmer light', plain],
  ['go back', 'Go back: Build from round 1', 'Go back: Build from round 1', plain],
], 'a number for a pin only, and a mark for each note with no pin')
const markColour = await image.locator('.change-mark').first().evaluate(mark => [getComputedStyle(mark).color, getComputedStyle(document.querySelector('.change-result')).color])
const heard = await image.locator('#changes-list').ariaSnapshot()
assert.ok(!/"0 /.test(heard) && /button "Pick: A Hero Applied/.test(heard) && /button "1 Change A-hero/.test(heard), `a screen reader hears no 0, and a pin's number:\n${heard}`)
await image.locator('#changes-list .change-row').nth(2).scrollIntoViewIfNeeded()
await shot(image, 'changes-unpinned-light.png')
await image.keyboard.press('l')
await shot(image, 'changes-blockout-dark.png')
await image.context().close()
console.log(`ok  blockout: ${heroOut.split('\n').find(line => line.startsWith('changes'))}, and none in the unchanged 3D scene; the outlines fit the fixed canvas`)
console.log(`ok  only a pin has a number; round.mjs reads pin 0 as the pick or the general note, and warns; the pick has a check, a general note or one from chat a speech bubble, a Go back an arrow, grey (${markColour[0]}), with no ring`)

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('changes checks passed')
