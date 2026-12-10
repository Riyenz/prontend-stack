// The storyboard studio on a phone, with a 9:16 reel of 3 concepts of 5 shots each. At 390x844 with
// touch, light and dark: the frame takes most of the height, whole and at its ratio; a tap on it plays
// and pauses; one transport row of play, the time and ⋯, whose menu holds Sound, Note at and the
// length; one strip of the selected concept's shots that scrolls inside itself, each card its number
// and time, with the name for a screen reader; a tap on a card goes to that shot; a tab or a swipe
// picks the strip; 44 px targets and no sideways scroll. At 768, 1440 and the narrowest desktop the
// ruler's labels never touch and the first and last stay inside it, and on a desktop the timeline
// keeps its layout: every concept's lane with its name, the head in one row, no ⋯. Durations and
// times read "3 s" and "0:00" in the studio's font with even-width figures.
// Run: node test/storyboard/phone.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const repo = mkdtempSync(join(tmpdir(), 'storyboard-phone-'))
cpSync(join(here, 'reel'), join(repo, '.storyboard/reel'), { recursive: true })
execFileSync(process.execPath, [resolve(here, '../../skills/storyboard/scripts/round.mjs'), '.storyboard/reel/concepts'], { cwd: repo, encoding: 'utf8' })
const url = pathToFileURL(join(repo, '.storyboard/reel/concepts.html')).href
const ok = text => console.log(`ok  ${text}`)

const browser = await launchChromium()
const errors = []
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

async function open(options, colorScheme = 'light') {
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

const box = (page, selector) => page.locator(selector).first().boundingBox()
const shown = (page, selector) => page.locator(selector).first().isVisible()
const isPlaying = page => page.evaluate(() => document.body.dataset.playing === 'true')
const current = page => page.evaluate(() => document.querySelector('.board-block[aria-pressed="true"]')?.dataset.shot)
const clock = page => page.locator('#board-time').textContent()
const tap = async (page, selector) => {
  const { x, y, width, height } = await box(page, selector)
  await page.touchscreen.tap(x + width / 2, y + height / 2)
}
const shoot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, `${name}.png`) })

// The ruler's labels: none touches the next, the first and last sit inside the ruler, the last is the
// board's length.
async function checkRuler(page, where) {
  const { ruler, labels, total } = await page.evaluate(() => {
    const ruler = document.querySelector('.board-ruler')
    const rect = node => { const { left, right } = node.getBoundingClientRect(); return { left, right } }
    return { ruler: rect(ruler), labels: [...ruler.children].map(label => ({ ...rect(label), text: label.textContent })), total: Number(ruler.dataset.total) }
  })
  assert.ok(labels.length >= 2, `${where}: the ruler has a first and a last label`)
  assert.equal(labels[0].text, '0:00', where)
  assert.equal(labels.at(-1).text, `0:${String(total).padStart(2, '0')}`, `${where}: the last label is the length`)
  assert.ok(labels[0].left >= ruler.left - 0.5 && labels.at(-1).right <= ruler.right + 0.5, `${where}: the first and last labels sit inside the ruler`)
  for (let index = 1; index < labels.length; index++) assert.ok(labels[index].left >= labels[index - 1].right + 4, `${where}: ${labels[index - 1].text} and ${labels[index].text} do not touch: ${JSON.stringify(labels)}`)
  return labels.map(label => label.text)
}

// Durations and times in the studio's font with even-width figures, never the monospace.
async function checkNumbers(page, selector, where) {
  const style = await page.locator(selector).first().evaluate(node => ({ family: getComputedStyle(node).fontFamily, figures: getComputedStyle(node).fontVariantNumeric }))
  assert.doesNotMatch(style.family, /mono/i, `${where}: ${selector} is not in a monospace font`)
  assert.match(style.figures, /tabular-nums/, `${where}: ${selector} has even-width figures`)
}

// ---- The phone, light and dark.
for (const theme of ['light', 'dark']) {
  const page = await open(PHONE, theme)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
  const view = { width: 390, height: 844 }

  // The main view: at least 45% of the height, the whole 9:16 frame inside it.
  const stage = await box(page, '.stage')
  const device = await box(page, '#device')
  assert.ok(stage.height >= 0.45 * view.height, `the main view is ${stage.height} px of ${view.height}`)
  assert.ok(device.height >= 400, `a 9:16 frame is ${device.height} px tall`)
  assert.ok(Math.abs(device.width / device.height - 1080 / 1920) < 0.01, 'the frame keeps its ratio')
  assert.ok(device.x >= stage.x - 0.5 && device.y >= stage.y - 0.5 && device.x + device.width <= stage.x + stage.width + 0.5 && device.y + device.height <= stage.y + stage.height + 0.5, 'the whole frame shows')
  const onCard = await page.evaluate(() => {
    const svg = document.getElementById('screen').contentDocument.querySelector('svg')
    const card = svg.querySelector('#card rect').getBBox()
    return [...svg.querySelectorAll('#card text')].every(text => { const { x, width } = text.getBBox(); return x >= card.x && x + width <= card.x + card.width })
  })
  assert.ok(onCard, 'a tall card\'s words stay on the card')
  const timeline = await box(page, '#board-timeline')
  assert.ok(timeline.y >= stage.y + stage.height - 0.5, 'the timeline sits under the main view')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= view.width, 'no sideways scroll')
  ok(`${theme}: the main view is ${Math.round(stage.height)} px of 844, the frame ${Math.round(device.width)} x ${Math.round(device.height)}, whole`)

  // The transport row: play, the time and ⋯; Sound, Note at and the length only in ⋯'s menu.
  const row = await box(page, '.board-timeline-head')
  assert.ok(row.height <= 48, `the transport row is ${row.height} px`)
  for (const selector of ['#board-play', '#board-transport-more']) {
    const target = await box(page, selector)
    assert.ok(target.width >= 44 && target.height >= 44, `${selector} is ${target.width} x ${target.height}`)
  }
  assert.equal(await page.locator('#board-play').getAttribute('aria-label'), 'Play')
  assert.equal(await shown(page, '#board-play .label'), false, 'play is an icon')
  assert.equal(await clock(page), '0:00 / 0:20')
  await checkNumbers(page, '#board-time', theme)
  for (const selector of ['.board-voice', '#board-note-here', '.board-pill']) assert.equal(await shown(page, selector), false, `${selector} is under ⋯`)
  await tap(page, '#board-transport-more')
  assert.equal(await page.locator('#board-transport-more').getAttribute('aria-expanded'), 'true')
  for (const selector of ['#board-extras .board-voice', '#board-extras #board-note-here', '#board-extras .board-pill']) assert.ok(await shown(page, selector), `${selector} shows in ⋯'s menu`)
  assert.deepEqual([await page.locator('#board-extras .board-voice').innerText(), await page.locator('#board-extras .board-voice').getAttribute('aria-pressed')], ['Sound', 'true'])
  assert.equal(await page.locator('#board-note-here .label').textContent(), 'Note at 0:00')
  assert.equal(await page.locator('#board-extras .board-pill').textContent(), '20 s of 20 s')
  for (const selector of ['#board-extras .board-voice', '#board-note-here']) assert.ok((await box(page, selector)).height >= 44, `${selector} is 44 px tall`)
  const menu = await box(page, '#board-extras')
  assert.ok(menu.x >= 0 && menu.x + menu.width <= view.width && menu.y >= stage.y, 'the menu stays on screen, over the main view')
  await shoot(page, `phone-${theme}-menu`)
  await tap(page, '#board-extras .board-voice')
  assert.equal(await page.locator('#board-extras .board-voice').getAttribute('aria-pressed'), 'false', 'Sound switches in the menu')
  assert.ok(await shown(page, '#board-extras'), 'the menu stays open after Sound')
  await page.keyboard.press('Escape')
  assert.equal(await shown(page, '#board-extras'), false, 'Escape closes the menu')
  await tap(page, '#board-transport-more')
  await tap(page, '#board-extras .board-voice')
  await tap(page, '.stage')
  assert.equal(await shown(page, '#board-extras'), false, 'a tap on the main view closes the menu')
  assert.equal(await isPlaying(page), false, 'and does not play')
  ok(`${theme}: one transport row of play, the time and ⋯; Sound, Note at and the length in its menu, 44 px rows`)

  // One strip, of the selected concept, scrolling inside itself.
  const strips = () => page.locator('.board-track').evaluateAll(tracks => tracks.filter(track => track.offsetParent).map(track => track.dataset.variant))
  assert.deepEqual(await strips(), ['A-rounds'], 'only the selected concept\'s strip shows')
  assert.equal(await shown(page, '.board-track-name'), false)
  const strip = await page.locator('.board-track[data-current="true"]').evaluate(node => ({ scroll: node.scrollWidth, width: node.clientWidth, overflow: getComputedStyle(node).overflowX }))
  assert.equal(strip.overflow, 'auto')
  assert.ok(strip.scroll > strip.width, `the strip scrolls: ${strip.scroll} px in ${strip.width}`)
  await page.locator('.board-track[data-current="true"]').evaluate(node => { node.scrollLeft = 60 })
  assert.equal(await page.locator('.board-track[data-current="true"]').evaluate(node => node.scrollLeft), 60)
  assert.equal(await page.evaluate(() => scrollX), 0, 'the page stays put')
  const cards = await page.locator('.board-track[data-current="true"] .board-block').evaluateAll(blocks => blocks.map(block => { const { width, height } = block.getBoundingClientRect(); return { width, height, text: block.querySelector('.board-block-short').innerText, label: block.getAttribute('aria-label'), title: block.title } }))
  assert.deepEqual(cards.map(card => card.text), ['1 · 3 s', '2 · 3 s', '3 · 4 s', '4 · 6 s', '5 · 4 s'], 'each card reads its number and time')
  assert.equal(cards[0].label, 'Shot 1, Hook, 3 s', 'a screen reader hears the name')
  assert.equal(cards[0].title, cards[0].label)
  for (const card of cards) assert.ok(card.height >= 56 && card.height <= 72 && card.width >= 44, `a card is ${card.width} x ${card.height}`)
  assert.ok(cards[3].width > cards[0].width * 1.8, 'a card is as wide as its time')
  await checkNumbers(page, '.board-block-short', theme)
  for (const selector of ['.board-block-name', '.board-block-meta', '.board-ruler']) assert.equal(await shown(page, selector), false, `${selector} is not on the phone`)
  ok(`${theme}: one strip of the selected concept, scrolling inside itself, cards of "1 · 3 s" with the name for a screen reader`)

  // A tap on a card goes to that shot; the strip keeps it in view.
  await page.locator('.board-track[data-current="true"]').evaluate(node => { node.scrollLeft = 0 })
  await page.locator('.board-block[data-shot="A-rounds--end"]').scrollIntoViewIfNeeded()
  await tap(page, '.board-block[data-shot="A-rounds--end"]')
  assert.equal(await current(page), 'A-rounds--end', 'a tap on a card goes to that shot')
  assert.equal(await clock(page), '0:16 / 0:20', 'at its start')
  await tap(page, '.board-block[data-shot="A-rounds--live"]')
  assert.equal(await current(page), 'A-rounds--live')
  const kept = await page.evaluate(() => {
    const card = document.querySelector('.board-block[aria-pressed="true"]').getBoundingClientRect()
    const strip = document.querySelector('.board-track[data-current="true"]').getBoundingClientRect()
    return card.left >= strip.left - 0.5 && card.right <= strip.right + 0.5
  })
  assert.ok(kept, 'the shot on screen keeps its card in view')
  ok(`${theme}: a tap on a card goes to that shot, at its start, and keeps it in view`)

  // A tap on the main view plays and pauses; the playing shot is the marked card.
  await tap(page, '#device')
  assert.equal(await isPlaying(page), true, 'a tap on the frame plays')
  assert.equal(await page.locator('#board-play').getAttribute('aria-label'), 'Pause')
  await page.waitForFunction(() => document.querySelector('.board-block[aria-pressed="true"]')?.dataset.shot === 'A-rounds--end', null, { timeout: 8000 })
  await shoot(page, `phone-${theme}-playing`)
  await tap(page, '#device')
  assert.equal(await isPlaying(page), false, 'a second tap pauses')
  ok(`${theme}: a tap on the frame plays and pauses, the playing shot marked in the strip`)

  // A tab or a swipe picks the strip; another board stops the one playing.
  await tap(page, '#variants [data-index="2"]')
  assert.deepEqual(await strips(), ['C-map'], 'the tab picks the strip')
  assert.equal(await clock(page), '0:19 / 0:23', 'on the same shot of the other board')
  await tap(page, '#device')
  assert.equal(await isPlaying(page), true)
  const frame = await box(page, '#device')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const middle = frame.y + frame.height / 2
  // A finger to the right shows the concept before.
  await touch('touchStart', frame.x + 20, middle)
  for (let step = 1; step <= 8; step++) await touch('touchMove', frame.x + 20 + step * 25, middle)
  await touch('touchEnd', frame.x + 220, middle)
  await cdp.detach()
  await page.waitForTimeout(200)
  assert.deepEqual(await strips(), ['B-chats'], 'a swipe on the main view picks the strip')
  assert.equal(await isPlaying(page), false, 'another board stops the one playing')
  await page.evaluate(() => showVariant(0))
  ok(`${theme}: a tab or a swipe picks the strip; another board stops the one playing`)

  // Note at, from the menu, opens a note at the playhead's moment.
  await tap(page, '.board-block[data-shot="A-rounds--switch"]')
  await tap(page, '#board-transport-more')
  assert.equal(await page.locator('#board-note-here .label').textContent(), 'Note at 0:06')
  await tap(page, '#board-note-here')
  assert.ok(await shown(page, '#note-box'), 'Note at opens a note')
  assert.equal(await shown(page, '#board-extras'), false, 'and closes the menu')
  await page.keyboard.press('Escape')
  ok(`${theme}: Note at in the menu opens a note at the playhead`)

  // Every visible control in the timeline is 44 px or more.
  const small = await page.evaluate(() => [...document.querySelectorAll('#board-timeline button')].filter(node => node.offsetParent).map(node => { const { width, height } = node.getBoundingClientRect(); return { id: node.id || node.className, width, height } }).filter(({ width, height }) => width < 44 || height < 44))
  assert.deepEqual(small, [], 'every timeline target is 44 px')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= view.width, 'no sideways scroll')
  await shoot(page, `phone-${theme}`)
  await page.context().close()
}

// ---- Wider screens: the ruler at 768, 1440 and the narrowest desktop; a desktop keeps its layout.
for (const [width, height] of [[701, 900], [768, 1024], [1440, 900]]) {
  const page = await open({ viewport: { width, height } })
  for (const index of [0, 2]) {
    await page.evaluate(i => showVariant(i), index)
    const labels = await checkRuler(page, `${width} px, concept ${index + 1}`)
    if (width === 1440 && index === 0) assert.deepEqual(labels, ['0:00', '0:02', '0:04', '0:06', '0:08', '0:10', '0:12', '0:14', '0:16', '0:18', '0:20'], 'a wide ruler keeps a label every 2 s')
    if (width === 1440 && index === 2) assert.equal(labels.at(-2), '0:20', 'the label before the end that would touch it is skipped')
  }
  // Through a phone's width and back: the ruler lays its labels out again for the width.
  const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.setViewportSize({ width: 420, height: 900 })
  await frames()
  await page.setViewportSize({ width, height })
  await frames()
  await checkRuler(page, `${width} px after a resize`)
  await checkNumbers(page, '.board-block-meta', `${width} px`)
  await checkNumbers(page, '.board-tick', `${width} px`)
  await checkNumbers(page, '#board-time', `${width} px`)
  assert.equal(await page.locator('.board-block-meta').first().textContent(), '3 s')
  if (width === 1440) await shoot(page, 'desktop')
  ok(`${width} px: the ruler's labels never touch, the first and last inside it`)

  // A desktop keeps its timeline: every concept's lane and name, the head in one row, no ⋯, no strip.
  if (width !== 1440) {
    await page.context().close()
    continue
  }
  await page.evaluate(() => showVariant(0))
  assert.equal(await page.locator('.board-track').evaluateAll(tracks => tracks.filter(track => track.offsetParent).length), 3, 'every concept\'s lane shows')
  assert.deepEqual(await page.locator('.board-track-name').allTextContents(), ['A Rounds · 20 s', 'B Chats · 20 s', 'C Map · 23 s'])
  assert.equal(await page.locator('#board-extras').evaluate(node => getComputedStyle(node).display), 'contents')
  assert.equal(await shown(page, '#board-transport-more'), false, 'no ⋯ on a desktop')
  assert.equal(await shown(page, '.board-block-short'), false)
  assert.deepEqual(await page.locator('.board-track[data-current="true"] .board-block-name').allTextContents(), ['1 Hook', '2 Problem', '3 Turn', '4 Proof', '5 CTA'])
  // Under 1600 px Play leaves its key, Space, to its tooltip, so the head keeps one row.
  assert.equal(await page.locator('#board-play').innerText(), '▶\nPlay')
  assert.match(await page.locator('#board-play').getAttribute('title'), /key Space$/)
  const rowTop = (await box(page, '#board-play')).y
  for (const selector of ['.board-pill', '.board-voice', '#board-note-here']) {
    const part = await box(page, selector)
    assert.ok(part && Math.abs(part.y + part.height / 2 - (rowTop + (await box(page, '#board-play')).height / 2)) < 8, `${selector} sits in the head's row`)
  }
  const lanes = await page.locator('.board-track').evaluateAll(tracks => tracks.map(track => ({ scroll: track.scrollWidth, width: track.clientWidth })))
  for (const lane of lanes) assert.ok(lane.scroll <= lane.width, 'a desktop lane fits its width')
  const stage = await box(page, '.stage')
  const timeline = await box(page, '#board-timeline')
  // At 900 px high, under the top bar and the step bar, and over the timeline and the status bar.
  assert.ok(stage.height > 280 && timeline.height > 380, `the stage and the full timeline: ${stage.height} ${timeline.height}`)
  await page.keyboard.press('n')
  assert.ok(await shown(page, '#note-box'), 'N still notes at the playhead')
  await page.keyboard.press('Escape')
  await page.context().close()
  ok('1440 px: a desktop keeps every lane and its name, the head in one row, Play with its key in its tooltip, no ⋯')
}

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('phone checks passed')
