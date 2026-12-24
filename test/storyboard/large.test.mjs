// A made picture or clip opened large from the Make view, with serve.mjs and no Atlas: whole and as
// tall as the window lets it be, in its own shape, as the thumbnails are too; a clip playing in a loop,
// muted, with play, a scrubber and a sound button only when it has sound; the film stopped; the arrows
// and « 2 of 3 »; Use this picture and Use this clip, kept for the video; Esc, the X and a click
// outside, back where the page was with the focus on the thumbnail; a take that lands while it is
// open; and on a phone, the whole screen, a swipe, two fingers and Back. Desktop at 1280 x 800 and a
// phone at 390 x 844. storyboard.test.mjs runs it after makeview.test.mjs.
// Run: node test/storyboard/large.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-large-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const added = { PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const quiet = { ...process.env, ...added }

// Round 3, the Make step: shot 1 with three pictures, one of them tall, and three clips, one with
// sound and one tall. Media are drawn by ffmpeg.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const boardFile = join(videoDir, 'round-3/A-tour.board.json')
const board = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of board.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(board, null, 2))
for (const dir of ['generated', 'clips']) mkdirSync(join(videoDir, dir))
const label = 'A-tour--hook'
for (const [n, size] of [[1, '1920x1080'], [2, '1920x1080'], [3, '1080x1920']]) {
  const file = `round-3-${label}-${n}.png`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=1`, '-frames:v', '1', join(videoDir, 'generated', file)])
  writeFileSync(join(videoDir, 'generated', file.replace('.png', '.json')), JSON.stringify({ file, round: 'round-3', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'fixture', size: size.split('x').map(Number), created: `2026-12-01T1${n}:00:00.000Z`, seconds: 20, cost: 0 }))
}
for (const [n, size, sound] of [[1, '640x360', false], [2, '640x360', true], [3, '360x640', false]]) {
  const file = `hook-clip-${n}.mp4`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=24`, ...(sound ? ['-f', 'lavfi', '-i', 'sine=frequency=330', '-c:a', 'aac'] : []), '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips', file)])
  writeFileSync(join(videoDir, 'clips', file.replace('.mp4', '.json')), JSON.stringify({ file, shot: 'hook', label, round: 'round-3', model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', prompt: board.shots[0].motion, seconds: 2, start: { kind: 'still', file: `round-3-${label}-3.png` }, sound, estimate: 0, cost: 0, created: `2026-12-02T1${n}:00:00.000Z` }))
}
const studio = await startStudio(added)
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })

const browser = await launchChromium()
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-3.html')).href
const DESKTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options) {
  const context = await browser.newContext(options)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${roundUrl}#b=make`)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => studioKnown())
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const large = page => page.locator('#large-view')
const thumb = (page, file) => page.locator(`.make-row[data-shot="${label}"] [data-file="${file}"]`)
const picture = n => `round-3-${label}-${n}.png`
const clip = n => `hook-clip-${n}.mp4`
const said = page => large(page).evaluate(view => ({ open: view.open, title: view.querySelector('.large-title').textContent, about: view.querySelector('.large-about').textContent, count: view.querySelector('.large-count').textContent, use: view.querySelector('.large-use').textContent, file: (src => results.find(result => result.src === src)?.file ?? src?.split('/').pop() ?? null)(view.querySelector('.large-media')?.src) }))
const focused = page => page.evaluate(() => document.activeElement.dataset.file ?? null)
// The picture or clip on screen: whole in the window, in its own shape, and as big as the room lets it.
async function whole(page, shape) {
  await page.waitForFunction(() => document.querySelector('.large-media').style.height)
  const [media, stage] = await Promise.all(['.large-media', '.large-stage'].map(selector => page.locator(selector).boundingBox()))
  assert.ok(Math.abs(media.width / media.height - shape) < 0.01, `its own shape: ${JSON.stringify(media)}`)
  assert.ok(media.x >= stage.x - 1 && media.y >= stage.y - 1 && media.x + media.width <= stage.x + stage.width + 1 && media.y + media.height <= stage.y + stage.height + 1, `not cropped: ${JSON.stringify([media, stage])}`)
  assert.ok(stage.width - media.width < 2 || stage.height - media.height < 2, `as big as the room: ${JSON.stringify([media, stage])}`)
  return media
}

const page = await open(DESKTOP)
// ---- The thumbnails: the whole frame in its own shape, and each says that it opens.
for (const [file, shape] of [[picture(1), 16 / 9], [picture(3), 9 / 16], [clip(1), 16 / 9], [clip(3), 9 / 16]]) {
  const media = thumb(page, file).locator('img, video')
  await media.evaluate(node => node.tagName === 'IMG' ? node.decode() : node.readyState > 0 || new Promise(done => node.addEventListener('loadedmetadata', done, { once: true })))
  const box = await media.boundingBox()
  assert.ok(Math.abs(box.width / box.height - shape) < 0.05, `${file} whole: ${JSON.stringify(box)}`)
  assert.equal((await thumb(page, file).boundingBox()).height, 44, 'no taller than before')
}
assert.equal(await thumb(page, picture(3)).getAttribute('aria-label'), 'Picture 3 of shot 1, chosen. Open it large')
assert.equal(await thumb(page, clip(1)).getAttribute('aria-label'), 'Clip 1 of shot 1. Open it large')
ok('the thumbnails show the whole frame in its own shape, wide or tall, no taller than before, and each says that it opens large')

// ---- A picture: open, step, choose, leave.
await page.locator('#make-view').evaluate((view) => { view.scrollTop = 60 })
const scrolled = await page.locator('#make-view').evaluate(view => view.scrollTop)
await thumb(page, picture(3)).click()
assert.deepEqual(await said(page), { open: true, title: 'Shot 1 · Hook', about: 'Picture 3 · Nano Banana 2.1', count: '1 of 3', use: 'Chosen ✓', file: picture(3) })
const tall = await whole(page, 9 / 16)
assert.ok(tall.height > 600, `large: ${tall.height}`)
assert.ok(!/\$|Make/.test(await large(page).innerText()), 'no price and no Make in there')
await page.keyboard.press('ArrowLeft')
assert.equal((await said(page)).count, '1 of 3', 'nothing before the first')
await page.keyboard.press('ArrowRight')
assert.deepEqual([(await said(page)).about, (await said(page)).count, (await said(page)).use], ['Picture 2 · Nano Banana 2.1', '2 of 3', 'Use this picture'])
await whole(page, 16 / 9)
await shoot(page, 'large-picture-1280.png')
assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.large'), '::backdrop').backgroundColor), 'rgb(0, 0, 0)', 'nothing of the page is read behind its words')
assert.equal(await page.evaluate(() => chosenResult('A-tour--hook').file), picture(3), 'looking at it does not choose it')
await page.keyboard.press('Enter')
assert.deepEqual([(await said(page)).use, await page.evaluate(() => chosenResult('A-tour--hook').file)], ['Chosen ✓', picture(2)], 'Enter chooses it')
assert.equal(await page.evaluate(() => startImageFor(BOARD.shots['A-tour--hook']).still), picture(2), 'the clip starts from it')
// The focus stays inside, both ways round.
for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
  await page.keyboard.press(key)
  assert.ok(await page.evaluate(() => document.getElementById('large-view').contains(document.activeElement)), 'the focus stays inside')
}
// The studio's own keys do nothing under it.
await page.keyboard.press('m')
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
await page.keyboard.press('Escape')
assert.deepEqual([(await said(page)).open, await focused(page), await page.locator('#make-view').evaluate(view => view.scrollTop)], [false, picture(3), scrolled], 'Esc: back where it was, the focus on the thumbnail')
assert.equal(await thumb(page, picture(2)).getAttribute('aria-current'), 'true', 'the ring is on the one chosen')
await page.keyboard.press('Enter')
assert.equal((await said(page)).file, picture(3), 'Enter on a thumbnail opens it')
await page.mouse.click(120, 250)
assert.deepEqual([(await said(page)).open, await page.evaluate(() => chosenResult('A-tour--hook').file)], [false, picture(2)], 'a click outside closes it, and chooses nothing')
await thumb(page, picture(1)).click()
await page.locator('.large-media').click()
assert.equal((await said(page)).open, true, 'a click on the picture does not')
await page.getByRole('dialog', { name: 'Shot 1 · Hook' }).getByRole('button', { name: 'Close', exact: true }).click()
assert.equal((await said(page)).open, false, 'the X closes it')
ok('a picture opens large and whole, with its shot, model and « 1 of 3 »; the arrows step, Enter chooses, Esc, the X or a click outside goes back with the focus and the scroll where they were; the focus and the keys stay inside')

// ---- A clip: it stops the film and plays at once, muted, in a loop.
await page.keyboard.press(' ')
assert.equal(await page.evaluate(() => document.body.dataset.playing), 'true')
await page.evaluate((file) => { document.querySelector(`[data-file="${file}"]`).click() }, clip(3))
assert.equal(await page.evaluate(() => document.body.dataset.playing), 'false', 'the film stops')
await page.waitForFunction(() => document.querySelector('.large-media').currentTime > 0.3)
await page.keyboard.press('Escape')
await page.locator('#make-view .make-tabs button:text("Shots")').click()
await thumb(page, clip(3)).click()
await page.waitForFunction(() => document.querySelector('.large-media').currentTime > 0.3)
assert.deepEqual(await page.locator('.large-media').evaluate(video => [video.paused, video.muted, video.loop]), [false, true, true])
assert.deepEqual(await said(page), { open: true, title: 'Shot 1 · Hook', about: 'Clip 3 · Kling 3.0 Std', count: '1 of 3', use: 'Chosen ✓', file: clip(3) })
await whole(page, 9 / 16)
assert.equal(await page.locator('.large-sound').isVisible(), false, 'no sound button: it has no sound')
await page.keyboard.press(' ')
assert.equal(await page.locator('.large-media').evaluate(video => video.paused), true, 'Space pauses')
assert.equal(await page.locator('.large-play').getAttribute('aria-label'), 'Play')
await page.locator('.large-scrub').fill('1.5')
await page.waitForFunction(() => Math.abs(document.querySelector('.large-media').currentTime - 1.5) < 0.05)
await page.locator('.large-play').click()
assert.equal(await page.locator('.large-media').evaluate(video => video.paused), false)
await page.locator('.large-next').click()
await page.locator('.large-sound').waitFor()
assert.deepEqual([(await said(page)).about, await page.locator('.large-media').evaluate(video => video.muted)], ['Clip 2 · Kling 3.0 Std', true], 'one with sound starts muted, with a sound button')
await whole(page, 16 / 9)
await shoot(page, 'large-clip-1280.png')
await page.locator('.large-sound').click()
assert.deepEqual([await page.locator('.large-media').evaluate(video => video.muted), await page.locator('.large-sound').getAttribute('aria-label')], [false, 'Turn the sound off'])
await page.locator('.large-use').click()
assert.deepEqual([(await said(page)).use, await page.evaluate(() => clipToPlay(BOARD.shots['A-tour--hook']).file)], ['Chosen ✓', clip(2)])
const useFile = join(videoDir, 'clips/use.json')
for (const end = Date.now() + 15000; !existsSync(useFile) || JSON.parse(readFileSync(useFile, 'utf8')).hook !== clip(2);) {
  if (Date.now() > end) throw new Error('the clip was not kept in use.json')
  await new Promise(done => setTimeout(done, 50))
}
ok('a clip plays at once in a loop, muted, and stops the film; Space, the button and the scrubber work it; a sound button only on the one with sound; Use this clip is kept for the video')

// ---- A take that lands joins the steps and never swaps what is on screen; the old one still opens
// while a new one is being made.
const before = await page.locator('.large-media').evaluate((video) => { video.dataset.same = 'yes'; return video.src })
await page.evaluate(() => {
  const shot = BOARD.shots['A-tour--hook']
  shot.clips = [{ ...shot.clips[0], file: 'hook-clip-4.mp4', take: 4 }, ...shot.clips]
  shot.clipChosen = 'hook-clip-4.mp4'
  renderBoard()
})
assert.deepEqual([(await said(page)).about, (await said(page)).count, (await said(page)).use, await page.locator('.large-media').evaluate(video => [video.src, video.dataset.same])], ['Clip 2 · Kling 3.0 Std', '3 of 4', 'Use this clip', [before, 'yes']])
await page.keyboard.press('Escape')
await page.evaluate(() => {
  jobs.set('A-tour--hook picture', { key: 'A-tour--hook picture', label: 'A-tour--hook', kind: 'picture', state: 'waiting', price: 0 })
  renderMakeView()
})
assert.equal(await page.locator(`.make-row[data-shot="${label}"] .make-cell[data-kind="picture"] .board-progress`).count(), 1, 'a new one is being made')
await thumb(page, picture(2)).click()
assert.equal((await said(page)).file, picture(2), 'and the old one opens')
await page.context().close()
ok('a take that lands while a clip is open joins the steps, « 3 of 4 », and the clip on screen stays; while a new picture is being made the old one opens')

// ---- A phone: the whole screen, a swipe, two fingers and Back.
const phone = await open(PHONE)
const touch = await phone.context().newCDPSession(phone)
const fingers = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
await thumb(phone, picture(3)).tap()
await whole(phone, 9 / 16)
assert.deepEqual(await large(phone).boundingBox(), { x: 0, y: 0, width: 390, height: 844 }, 'it fills the screen')
const small = await large(phone).evaluate(view => [...view.querySelectorAll('button')].filter(button => button.checkVisibility()).map(button => button.getBoundingClientRect()).filter(box => box.width < 44 || box.height < 44).length)
assert.equal(small, 0, 'every target is 44 px or more')
await shoot(phone, 'large-picture-390.png')
await fingers('touchStart', [[180, 400], [210, 400]])
await fingers('touchMove', [[120, 400], [270, 400]])
await fingers('touchMove', [[105, 400], [285, 400]])
await fingers('touchEnd', [])
const zoomed = await phone.evaluate(() => large.zoom.scale)
assert.ok(zoomed > 4 && zoomed <= 5, `two fingers zoom the picture: ${zoomed}`)
await fingers('touchStart', [[195, 400]])
await fingers('touchMove', [[95, 380]])
await fingers('touchEnd', [])
assert.ok(await phone.evaluate(() => large.zoom.x) < -50, 'a drag moves the picture zoomed in')
assert.equal((await said(phone)).count, '1 of 3', 'and does not step')
await phone.keyboard.press('ArrowRight')
assert.equal(await phone.evaluate(() => large.zoom.scale), 1, 'the next one is whole again')
const swipe = async (from, to) => {
  await fingers('touchStart', [[from, 400]])
  await fingers('touchMove', [[(from + to) / 2, 402]])
  await fingers('touchMove', [[to, 402]])
  await fingers('touchEnd', [])
}
await swipe(300, 120)
assert.equal((await said(phone)).count, '3 of 3', 'a swipe to the left steps on')
await swipe(120, 300)
assert.equal((await said(phone)).count, '2 of 3', 'and to the right back')
const round = phone.url().replace(/#.*/, '')
await phone.goBack()
assert.deepEqual([(await said(phone)).open, phone.url().replace(/#.*/, ''), await phone.evaluate(() => document.body.dataset.boardView)], [false, round, 'make'], 'Back closes it and stays on the round')
await thumb(phone, clip(1)).tap()
await phone.waitForFunction(() => document.querySelector('.large-media').currentTime > 0.2)
await whole(phone, 16 / 9)
await shoot(phone, 'large-clip-390.png')
const length = await phone.evaluate(() => history.length)
await phone.locator('.large-close').tap()
await phone.waitForFunction(() => history.state === null)
assert.deepEqual([(await said(phone)).open, await phone.evaluate(() => history.length)], [false, length], 'the X goes back too, so Back then leaves the round as before')
await phone.context().close()
ok('on a phone it fills the screen; two fingers zoom a picture and a drag moves it; a swipe steps; Back closes it and stays on the round')

assert.deepEqual(errors, [], 'no page errors')
await browser.close()
await studio.stop()
console.log('large view checks passed')
