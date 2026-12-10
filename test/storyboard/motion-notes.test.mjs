// Notes on motion graphics, on the mix fixture served by the studio server with mock tailscale, orca,
// security and launchctl CLIs. At 1440 x 900, light and dark: C on a motion shot holds its composition
// at the playhead, with a see-through layer over it that takes every click; a click pins and a drag
// draws a box; each note names the element under it from the composition's document, its file and the
// time inside it, and the box in frame pixels; no click reaches the composition; C while the animatic
// plays stops it where it is; a pin shows only within half a second of its time; a note opened from the
// Notes list takes the playhead to its moment; on the footage + motion shot a click on the graphics is
// about them and one beside them about the footage, and the About switch changes it; the message's
// lines; and the still the server draws with the box on it. At 390 x 844, light and dark: a tap pins,
// the corner handle draws the box, 44 px targets and no sideways scroll. Nothing is spent.
// storyboard.test.mjs runs it after motion.test.mjs.
// Run: node test/storyboard/motion-notes.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { studioSandbox, TAILSCALE_NAME } from '../design-loop/serve-mocks/studio-server.mjs'
import { gsapFile } from './gsap.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const videoDir = join(repo, '.storyboard/mix')
cpSync(join(here, 'mix'), videoDir, { recursive: true })
mkdirSync(join(videoDir, 'motion/vendor'))
cpSync(gsapFile(), join(videoDir, 'motion/vendor/gsap.min.js'))
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/mix/round-2'], { cwd: repo, env: { ...env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const token = sandbox.token()
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const labId = Object.keys(labs).find(id => labs[id].dir === videoDir)
const L = id => `A-reel--${id}`

const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, host = '127.0.0.1' } = {}) {
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`http://${host}:${port}/${token}/${labId}/round-2.html#b=board`)
  await page.waitForSelector('body[data-ready="true"]')
  // Every composition loaded, with its timeline.
  assert.ok(await page.evaluate(async () => {
    prepareMotion(currentBoard())
    const ready = () => [...motionGroups.values()].every(group => group.ready)
    for (const deadline = Date.now() + 10000; Date.now() < deadline && !ready();) await new Promise(done => setTimeout(done, 50))
    return ready()
  }), 'the compositions load')
  return page
}
const shoot = async (page, name) => {
  if (!shotsDir) return
  await page.evaluate(() => { document.getElementById('toast').hidden = true })
  await page.screenshot({ path: join(shotsDir, name) })
}
// To a moment of the board, as a click on the timeline does.
const seekTo = (page, seconds) => page.evaluate(at => seek(currentBoard(), at), seconds)
const shotIn = (page, id) => page.evaluate(label => BOARD.shots[label].in, L(id))
// A point of the 1080 x 1920 frame, on the screen.
async function framePoint(page, x, y) {
  const box = await page.locator('.device-wrap').boundingBox()
  return [box.x + x * box.width / 1080, box.y + y * box.height / 1920]
}
const editing = page => page.evaluate(() => editor?.pin && JSON.parse(JSON.stringify(editor.pin)))
const pinsShown = page => page.locator('#pins .pin:visible').count()

// ---- A motion shot at 1440 x 900.
const page = await open()
await page.click(`.board-block[data-shot="${L('panel')}"]`)
const panelIn = await shotIn(page, 'panel')
await seekTo(page, panelIn + 1.6)
// Clicks inside the composition are counted: none may land there.
await page.evaluate(label => {
  window.compositionClicks = 0
  for (const type of ['pointerdown', 'click']) motionGroups.get(label).frame.contentDocument.addEventListener(type, () => window.compositionClicks++, true)
}, L('panel'))
await page.keyboard.press('c')
assert.deepEqual(await page.evaluate(() => [document.body.dataset.motionHold, motionCatch.hidden, heldLabel]), ['true', false, L('panel')], 'C holds the composition, with the layer over it')
assert.equal(await page.locator('#notes-hint').innerText(), 'Click the graphics to pin a note, or drag to draw a box round them. Esc stops.')
const held = await page.evaluate(label => {
  const doc = motionGroups.get(label).frame.contentDocument
  return Math.round(doc.getElementById('panel').getBoundingClientRect().top)
}, L('panel'))
assert.equal(held, 620, 'the composition holds at 1.6 s, the panel risen')
// A click on the button pins it.
await page.mouse.click(...await framePoint(page, 540, 1218))
await page.locator('#note-text').waitFor()
let pin = await editing(page)
assert.equal(pin.label, L('panel'))
assert.equal(pin.at, Math.round((panelIn + 1.6) * 100) / 100, 'the moment of the video')
assert.deepEqual({ ...pin.motion, element: pin.motion.element.words }, { file: 'motion/panel.html', path: '.storyboard/mix/motion/panel.html', range: null, t: 1.6, size: [1080, 1920], box: { x: 540, y: 1218, w: 0, h: 0 }, element: 'the tap \'Clock in\'', about: 'graphics' })
assert.equal(pin.motion.element.selector, '#tap')
assert.equal(await page.locator('#note-target').innerText(), 'The tap \'Clock in\' · motion/panel.html at 1.60 s (at x 540, y 1218)')
assert.equal(await page.locator('.motion-about').isVisible(), false, 'a motion shot has no footage to be about')
await page.locator('#note-text').fill('Make the button wider.')
await page.locator('#note-text').press('Enter')
// A drag draws a box round the heading.
const [fromX, fromY] = await framePoint(page, 190, 680)
const [toX, toY] = await framePoint(page, 520, 780)
await page.mouse.move(fromX, fromY)
await page.mouse.down()
await page.mouse.move((fromX + toX) / 2, (fromY + toY) / 2, { steps: 4 })
assert.equal(await page.locator('.motion-draft').isVisible(), true, 'the box shows as it is drawn')
await page.mouse.move(toX, toY, { steps: 4 })
await page.mouse.up()
await page.locator('#note-text').waitFor()
pin = await editing(page)
const { box } = pin.motion
assert.ok(Math.abs(box.x - 190) <= 4 && Math.abs(box.y - 680) <= 4 && Math.abs(box.w - 330) <= 6 && Math.abs(box.h - 100) <= 6, JSON.stringify(box))
assert.equal(pin.motion.element.words, 'the text \'Monday\' in the panel')
assert.equal(pin.motion.element.selector, '#panel > h2')
assert.match(await page.locator('#note-target').innerText(), /^The text 'Monday' in the panel · motion\/panel\.html at 1\.60 s \(x 1\d\d–5\d\d, y 6\d\d–7\d\d\)$/)
await page.locator('#note-text').fill('Bigger and bolder.')
await shoot(page, 'motion-box-note-light.png')
assert.equal(await page.evaluate(() => window.compositionClicks), 0, 'no click reached the composition')
await page.locator('#note-text').press('Enter')
ok('C holds a motion shot\'s composition at the playhead; a click pins the button, a drag boxes the heading, each named from the composition with its file, time and box; no click reaches the composition')

// The still: the server draws the moment with the box on it.
await page.waitForFunction(() => notes.pins.filter(pin => pin.motion && pin.still).length === 2, null, { timeout: 30000 })
const stills = await page.evaluate(() => notes.pins.map(pin => pin.still))
for (const still of stills) {
  assert.match(still.file, /^notes-media\/[0-9a-f]{24}\.png$/)
  assert.equal(still.path, join(videoDir, still.file))
  const bytes = readFileSync(still.path)
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1080, 1920], 'the still is the frame\'s size')
}
// The box is red where the heading's box was drawn, and the panel is there under it.
const pixels = await page.evaluate(async ({ file, box }) => {
  const image = new Image()
  image.src = file
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const at = (x, y) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)]
  return { edge: at(box.x + 2, box.y + box.h / 2), inside: at(box.x + box.w / 2, box.y + box.h + 120), outside: at(40, 40) }
}, { file: stills[1].file, box })
assert.ok(pixels.edge[0] > 200 && pixels.edge[1] < 90 && pixels.edge[2] < 90, `the box is drawn in red: ${pixels.edge}`)
assert.deepEqual(pixels.inside, [255, 255, 255], 'the panel is white under it: the still is the composition at 1.6 s')
assert.deepEqual(pixels.outside, [238, 249, 247], 'the backdrop round it')
await page.click('#notes-list .note-row >> nth=1')
await page.locator('.motion-still-open img').waitFor()
assert.match(await page.locator('.motion-still').innerText(), /Still of 1\.60 s with the box, for your agent/)
await page.keyboard.press('Escape')
ok('the server draws a still of each note\'s moment with its box in red, kept with the note')

// The message.
const message = await page.evaluate(() => agentMessage(outgoing(false)))
const n = (await page.evaluate(label => BOARD.shots[label].n, L('panel')))
assert.match(message, new RegExp(`\\n- Pin 1: Shot ${n} · motion/panel\\.html at 1\\.60 s · the tap 'Clock in' \\(at x 540, y 1218\\): Make the button wider\\.\\n  Composition: \\.storyboard/mix/motion/panel\\.html, 1\\.60 s into it\\. Edit that composition at that time for this note\\.\\n  Element: #tap, "Clock in" \\(div\\)\\n  Box: at x 540, y 1218 of the 1080 × 1920 frame\\.\\n  Still: ${join(videoDir, 'notes-media')}/[0-9a-f]{24}\\.png, that moment with the box drawn in red\\.\\n`), message)
assert.match(message, new RegExp(`\\n- Pin 2: Shot ${n} · motion/panel\\.html at 1\\.60 s · the text 'Monday' in the panel \\(x 1\\d\\d–5\\d\\d, y 6\\d\\d–7\\d\\d\\): Bigger and bolder\\.\\n  Composition: `), message)
assert.doesNotMatch(message, /into the video\.\n/, 'no line of a note at a moment of the video')
ok('the message names the shot, the file, the time, the element and the box, then where to edit and the still')

// A pin shows within half a second of its time.
await page.keyboard.press('Escape')
assert.equal(await page.evaluate(() => annotating), false)
assert.equal(await pinsShown(page), 2, 'at its moment')
assert.equal(await page.evaluate(() => document.body.dataset.motionHold), 'true', 'its moment held under it')
await seekTo(page, panelIn + 2.0)
assert.equal(await pinsShown(page), 2, '0.4 s after it')
await seekTo(page, panelIn + 0.9)
assert.equal(await pinsShown(page), 0, '0.7 s before it, none')
assert.equal(await page.evaluate(() => document.body.dataset.motionHold), 'false', 'nor anything held')
// A note opened from the Notes list goes to its moment.
await page.click('#notes-list .note-row >> nth=0')
assert.equal(await page.evaluate(() => playhead), Math.round((panelIn + 1.6) * 100) / 100)
assert.equal(await pinsShown(page), 2)
await page.keyboard.press('Escape')
ok('a motion note\'s pin shows within half a second of its time, over its moment; opened from the list, it takes the playhead there')

// C while the animatic plays stops it where it is.
await seekTo(page, panelIn)
await page.keyboard.press(' ')
await page.waitForTimeout(700)
await page.keyboard.press('c')
const paused = await page.evaluate(label => ({ playing: Boolean(playing), playhead, wanted: motionGroups.get(label).wanted, held: heldLabel, shotIn: BOARD.shots[label].in }), L('panel'))
assert.equal(paused.playing, false)
assert.ok(paused.playhead > paused.shotIn + 0.3 && paused.playhead < paused.shotIn + 1.5, JSON.stringify(paused))
assert.ok(Math.abs(paused.wanted - (paused.playhead - paused.shotIn)) < 0.02, `held at the playhead: ${JSON.stringify(paused)}`)
await page.keyboard.press('Escape')
ok('C while it plays stops the animatic at the playhead and holds the composition there')

// ---- Footage + motion: the graphics or the footage, and the About switch.
await page.click(`.board-block[data-shot="${L('owner')}"]`)
await page.frameLocator('#screen').locator('#mia').waitFor({ state: 'attached' })
const ownerIn = await shotIn(page, 'owner')
await seekTo(page, ownerIn + 1.5)
await page.keyboard.press('c')
await page.mouse.click(...await framePoint(page, 540, 1515))
await page.locator('#note-text').waitFor()
pin = await editing(page)
assert.deepEqual([pin.motion.about, pin.motion.element.words], ['graphics', 'the card \'Mia sees who is in\''], 'a click on the caption is about the graphics')
assert.equal(await page.locator('.motion-about').isVisible(), true)
assert.equal(await page.locator('.motion-about-option[aria-pressed="true"]').innerText(), 'graphics')
await page.click('.motion-about-option[data-about="footage"]')
assert.equal((await editing(page)).motion.about, 'footage')
assert.match(await page.locator('#note-target').innerText(), /^#.+ · the footage at \d+\.\d\d s \(at x 540, y 1515\)$/, 'it leads with the sketch\'s region, as a pin on any frame does')
await page.locator('#note-text').fill('Her face is too dark.')
await shoot(page, 'motion-about-switch.png')
await page.locator('#note-text').press('Enter')
await page.mouse.click(...await framePoint(page, 540, 500))
await page.locator('#note-text').waitFor()
pin = await editing(page)
assert.deepEqual([pin.motion.about, pin.motion.element], ['footage', null], 'a click beside the graphics is about the footage')
await page.click('.motion-about-option[data-about="graphics"]')
assert.match(await page.locator('#note-target').innerText(), /^The background · motion\/owner\.html at 1\.50 s/)
await page.click('.motion-about-option[data-about="footage"]')
await page.locator('#note-text').fill('Warmer light behind her.')
await page.locator('#note-text').press('Enter')
const ownerN = await page.evaluate(label => BOARD.shots[label].n, L('owner'))
const footageMessage = await page.evaluate(() => agentMessage(outgoing(false)))
assert.match(footageMessage, new RegExp(`\\n- Pin 3: Shot ${ownerN} · the footage at \\d+\\.\\d\\d s · .*\\(at x 540, y 1515\\): Her face is too dark\\.\\n  About: the filmed footage under the graphics of \\.storyboard/mix/motion/owner\\.html, not the graphics\\.`), footageMessage)
assert.match(footageMessage, /\n- Pin 4: Shot \d · the footage at .*: Warmer light behind her\.\n/)
await page.keyboard.press('Escape')
ok('footage + motion: a click on the caption is about the graphics, one beside it about the footage, and About switches it; the message says which')

// Dark, at 1440 x 900.
const dark = await open({ colorScheme: 'dark' })
await dark.click(`.board-block[data-shot="${L('panel')}"]`)
await seekTo(dark, panelIn + 1.6)
await dark.keyboard.press('c')
await dark.mouse.move(...await framePoint(dark, 190, 680))
await dark.mouse.down()
await dark.mouse.move(...await framePoint(dark, 520, 780), { steps: 6 })
await dark.mouse.up()
await dark.locator('#note-text').waitFor()
assert.equal((await editing(dark)).motion.element.words, 'the text \'Monday\' in the panel')
await dark.locator('#note-text').fill('Bigger and bolder.')
await shoot(dark, 'motion-box-note-dark.png')
await dark.context().close()
ok('dark at 1440 x 900: the same box note')

// ---- The phone: a tap pins, the corner handle draws the box.
for (const colorScheme of ['light', 'dark']) {
  const phone = await open({ colorScheme, options: PHONE, host: TAILSCALE_NAME })
  await phone.evaluate(label => showShot(label), L('panel'))
  await seekTo(phone, panelIn + 1.6)
  await phone.locator('#bar-notes').tap()
  await phone.locator('#annotate-button').tap()
  await phone.locator('#note-menu .generate-menu-row', { hasText: 'Tap the frame to mark a spot' }).tap()
  await phone.waitForTimeout(300)
  assert.equal(await phone.locator('#annotate-text').innerText(), 'Tap the graphics to pin a note, then drag its corner to draw a box.')
  await phone.touchscreen.tap(...await framePoint(phone, 300, 720))
  await phone.locator('#note-text').waitFor()
  pin = await editing(phone)
  assert.deepEqual([pin.motion.box.w, pin.motion.element.words], [0, 'the text \'Monday\' in the panel'], 'a tap pins')
  const handle = await phone.locator('.motion-handle').boundingBox()
  assert.ok(handle.width >= 44 && handle.height >= 44, `the handle is a 44 px target: ${JSON.stringify(handle)}`)
  const cdp = await phone.context().newCDPSession(phone)
  const from = [handle.x + handle.width / 2, handle.y + handle.height / 2]
  const to = await framePoint(phone, 560, 800)
  const touch = (type, [x, y]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', from)
  for (let step = 1; step <= 8; step++) await touch('touchMove', [from[0] + (to[0] - from[0]) * step / 8, from[1] + (to[1] - from[1]) * step / 8])
  await touch('touchEnd', to)
  await cdp.detach()
  pin = await editing(phone)
  assert.ok(pin.motion.box.w > 200 && pin.motion.box.h > 50, `the handle draws the box: ${JSON.stringify(pin.motion.box)}`)
  assert.equal(pin.motion.box.x, 300)
  assert.match(await phone.locator('#note-target').innerText(), /^The .* · motion\/panel\.html at 1\.60 s \(x 300–5\d\d, y 720–8\d\d\)$/)
  assert.equal(await phone.evaluate(() => document.body.dataset.sheet || null), null)
  const small = await phone.evaluate(() => [...document.querySelectorAll('.note-box button, .motion-handle')].filter(button => button.offsetParent && button.getBoundingClientRect().bottom > 0).map(button => [button.className || button.id, button.getBoundingClientRect()]).filter(([, rect]) => rect.width < 43.5 || rect.height < 43.5).map(([name, rect]) => `${name} ${Math.round(rect.width)}x${Math.round(rect.height)}`))
  assert.deepEqual(small, [], 'every target of the note is 44 px or more')
  assert.ok(await phone.evaluate(() => document.scrollingElement.scrollWidth <= 390), 'no sideways scroll')
  await phone.locator('#note-text').fill('Bigger.')
  await shoot(phone, `motion-phone-${colorScheme}.png`)
  await phone.context().close()
}
ok('390 x 844, light and dark: a tap pins, the corner handle draws the box, 44 px targets, no sideways scroll')

assert.deepEqual(errors, [])
await browser.close()
assert.equal(sandbox.serve(['stop']).code, 0)
assert.ok(!existsSync(join(videoDir, 'notes-media', 'nothing')))
writeFileSync(join(sandbox.root, 'done'), '')
ok('no page errors')
