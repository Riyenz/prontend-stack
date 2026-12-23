// The notes of a storyboard's Make view, served by the studio server with mock tailscale, orca,
// security and launchctl CLIs, never the real ones. From the table, Add note offers a note on the shot
// on screen and a note on the whole film, each opening beside Add note on screen, and a note on a spot
// of the frame, which opens the film paused there; key C does the same. With the film open, Note at
// the playhead's moment is in its timeline. A reference image pasted into a note goes with it. Send
// saves the notes first and hands them to the chat in Orca that listens, every note in one message. On
// a phone at 390 x 844 the same three kinds from the Notes sheet. It fails if the Make view loses a kind
// of note. storyboard.test.mjs runs it after makeall.test.mjs.
// Run: node test/storyboard/make-notes.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateSync } from 'node:zlib'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { queuedNotes } from '../../skills/design-loop/scripts/listen.mjs'
import { studioSandbox } from '../design-loop/serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

// A reference picture to paste: a flat PNG.
function crc(bytes) {
  let value = ~0
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xEDB88320 & -(value & 1))
  }
  return ~value >>> 0
}
function png(width, height, [r, g, b]) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(4)
    head.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc(Buffer.concat([Buffer.from(type), data])))
    return Buffer.concat([head, Buffer.from(type), data, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))])
}
const reference = png(320, 200, [72, 140, 200])

// ---- A Make-step storyboard in a temp repo, the server with mocks, and a chat in Orca that listens.
const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
// Round 3 is round 2 with every shot approved: the Make step.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const boardFile = join(videoDir, 'round-3/A-tour.board.json')
const shotsJson = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of shotsJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(shotsJson, null, 2))
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: { ...env, PATH: `${env.PATH}:${process.env.PATH}` }, encoding: 'utf8' })
execFileSync(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo, env: { ...env, ORCA_AGENT_SESSION_ID: 'chat-nova' }, encoding: 'utf8' })
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const labId = Object.keys(labs).find(id => labs[id].dir === videoDir)
const link = `http://127.0.0.1:${port}/${sandbox.token()}/${labId}/round-3.html#b=make`
const sends = () => sandbox.orcaRuns().filter(run => run.args[1] === 'send')

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options) {
  const context = await browser.newContext({ ...options, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(link)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = async (page, name) => {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, name) })
}
// What the page shows: the view, whether its film is open, annotate, and the note box open, if any.
const now = page => page.evaluate(() => ({
  view: boardView,
  film: document.body.dataset.makeFilm,
  table: document.querySelector('.make-table').checkVisibility(),
  frame: document.getElementById('device').checkVisibility(),
  annotating,
  note: editor ? (editor.general ? 'film' : editor.pin.at !== undefined ? 'moment' : editor.pin.whole ? 'shot' : 'spot') : null,
}))
const words = locator => locator.evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()))
// Add note's menu, from the notes rail, or on a phone from the Notes sheet, then one of its rows.
async function addNote(page, row, phone = false) {
  if (phone) await page.locator('#bar-notes').tap()
  const button = page.locator('#annotate-button')
  await button.click()
  assert.deepEqual(await words(page.locator('#note-menu button')), [phone ? 'Tap the frame to mark a spot' : 'Click the frame to mark a spot C', 'Note on this shot', 'Note on the whole film'], 'Add note offers every kind of note on Make')
  await page.locator('#note-menu button', { hasText: row }).click()
}
// The note box: on screen, and with no frame to stand beside on a desktop, beside Add note, not over it.
async function noteBoxOnScreen(page, what, { besideAdd = false } = {}) {
  const box = await page.locator('#note-box').boundingBox()
  const viewport = page.viewportSize()
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, `${what}: the note box on screen: ${JSON.stringify(box)}`)
  const add = await page.locator('#annotate-button').boundingBox()
  if (besideAdd) assert.ok(box.x >= add.x + add.width || box.y >= add.y + add.height || box.y + box.height <= add.y, `${what}: beside Add note, not over it: ${JSON.stringify([box, add])}`)
}
async function write(page, text) {
  await page.locator('#note-text').fill(text)
  await page.locator('#note-text').press('Enter')
  await page.locator('#note-box').waitFor({ state: 'hidden' })
}
const paste = (page, bytes) => page.evaluate((base64) => {
  const data = new DataTransfer()
  data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'image.png', { type: 'image/png' }))
  document.querySelector('#note-text').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
}, bytes.toString('base64'))
async function clickFrame(page, phone = false) {
  const frame = await page.locator('#device').boundingBox()
  const [x, y] = [frame.x + frame.width * 0.6, frame.y + frame.height * 0.4]
  // The Notes sheet slides away over it first.
  await page.waitForFunction(([x, y]) => document.getElementById('device').contains(document.elementFromPoint(x, y)) || document.elementFromPoint(x, y)?.id === 'screen', [x, y])
  if (phone) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

// ---- On a desktop: the shot and the whole film from the table, a spot on the film, a moment in it.
const page = await open(DESKTOP)
assert.deepEqual(await now(page), { view: 'make', film: 'false', table: true, frame: false, annotating: false, note: null }, 'the Make view opens on its table')
await addNote(page, 'Note on this shot')
assert.equal((await now(page)).note, 'shot')
assert.match(await page.locator('#note-where').textContent(), /Shot 1 Hook/)
await noteBoxOnScreen(page, 'a note on the shot', { besideAdd: true })
await page.locator('#note-text').fill('The hook runs long; cut it like this.')
await paste(page, reference)
await page.waitForFunction(() => document.querySelectorAll('.note-box .note-image:not([data-loading]) img').length === 1, null, { timeout: 10000 })
await shoot(page, 'make-note-shot-1440.png')
await page.locator('#note-text').press('Enter')
await page.locator('#note-box').waitFor({ state: 'hidden' })
await addNote(page, 'Note on the whole film')
assert.deepEqual([(await now(page)).note, await page.locator('#note-title').textContent()], ['film', 'General note'])
await noteBoxOnScreen(page, 'a note on the whole film', { besideAdd: true })
await write(page, 'The music a touch lower everywhere.')
assert.deepEqual(await now(page), { view: 'make', film: 'false', table: true, frame: false, annotating: false, note: null }, 'both from the table, which stays')
ok('from the Make table, Add note offers the shot, the whole film and a spot; the shot\'s note, with an image pasted in, and the film\'s each open beside Add note, on screen')

// A spot: the film opens in the table's place, paused at the shot on screen, to click.
await addNote(page, 'Click the frame to mark a spot')
assert.deepEqual(await now(page), { view: 'make', film: 'true', table: false, frame: true, annotating: true, note: null }, 'the film opens to click on')
assert.equal(await page.locator('#stepper [data-view="make"]').getAttribute('aria-pressed'), 'true', 'still the Make step')
assert.equal(await page.evaluate(() => playing), null, 'paused')
await clickFrame(page)
assert.equal((await now(page)).note, 'spot')
await noteBoxOnScreen(page, 'a note on a spot')
await shoot(page, 'make-note-spot-1440.png')
await write(page, 'This corner looks soft.')
// A moment, from the film's timeline.
await page.locator('#board-note-here').click()
assert.equal((await now(page)).note, 'moment')
await write(page, 'Hold this a beat longer.')
// Esc ends annotating, then closes the film.
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
assert.deepEqual(await now(page), { view: 'make', film: 'false', table: true, frame: false, annotating: false, note: null }, 'Esc brings the table back')
// Key C on the table opens the film to click on too.
await page.keyboard.press('c')
assert.deepEqual(await now(page), { view: 'make', film: 'true', table: false, frame: true, annotating: true, note: null }, 'C opens the film to mark a spot')
assert.equal(await page.locator('#make-view .make-tabs button[aria-pressed="true"]').textContent(), 'Film', 'the switch shows Film')
await page.keyboard.press('Escape')
await page.locator('#make-view .make-tabs button:text("Shots")').click()
assert.deepEqual((await now(page)).film, 'false', 'Shots brings the table back')
ok('a spot opens the film in the table\'s place, paused, still on Make, from Add note or key C; Note at the playhead in its timeline; Esc or Shots brings the table back')

// Send: saved first, then to the chat in Orca that listens, every note in the message.
const sentBefore = sends().length
await page.keyboard.press('Meta+Enter')
await page.waitForFunction(() => /^Sent/.test(document.getElementById('toast').textContent), null, { timeout: 10000 })
assert.equal(sends().length, sentBefore + 1, 'one message to the chat')
const run = sends().at(-1)
assert.equal(run.args[2], 'orca_session_id:chat-nova')
const message = run.args[3]
for (const line of ['The hook runs long; cut it like this.', 'The music a touch lower everywhere.', 'This corner looks soft.', 'Hold this a beat longer.']) assert.ok(message.includes(line), `the message has "${line}":\n${message}`)
const image = /Reference image 1: (\S+)/.exec(message)?.[1]
assert.ok(image && existsSync(image) && image.startsWith(join(videoDir, 'notes-media/')), `the pasted image's path on this Mac: ${image}`)
assert.deepEqual(queuedNotes(videoDir), [], 'nothing left in the queue')
assert.ok(readdirSync(join(videoDir, 'notes')).some(name => name.endsWith('.md')), 'kept in the lab\'s notes')
await page.context().close()
ok('Send from the Make view: saved, then handed to the chat that listens, with the shot\'s, the film\'s, the spot\'s and the moment\'s notes and the pasted image\'s path')

// ---- On a phone: the same three kinds from the Notes sheet.
const phone = await open(PHONE)
await addNote(phone, 'Note on this shot', true)
assert.equal((await now(phone)).note, 'shot')
await noteBoxOnScreen(phone, 'a phone\'s note on the shot')
await write(phone, 'Shorter on the phone too.')
await addNote(phone, 'Note on the whole film', true)
assert.equal((await now(phone)).note, 'film')
await noteBoxOnScreen(phone, 'a phone\'s note on the whole film')
await write(phone, 'Warmer overall.')
await addNote(phone, 'Tap the frame to mark a spot', true)
assert.deepEqual(await now(phone), { view: 'make', film: 'true', table: false, frame: true, annotating: true, note: null }, 'a phone opens the film to tap on')
await shoot(phone, 'make-note-spot-phone.png')
await clickFrame(phone, true)
assert.equal((await now(phone)).note, 'spot')
await noteBoxOnScreen(phone, 'a phone\'s note on a spot')
await write(phone, 'Softer here.')
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth) <= 390, 'no sideways scroll')
await phone.context().close()
ok('on a phone, the Notes sheet\'s Add note: the shot, the whole film, and a spot on the film opened to tap on')

assert.deepEqual(errors, [])
await browser.close()
sandbox.serve(['stop'])
